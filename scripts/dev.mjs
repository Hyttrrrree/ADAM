import {BUCKET} from './local-bucket.mjs'
import {createServer} from 'node:http'
import {localDb} from './local-db.mjs'
import './build.mjs'
const {default:worker}=await import('../dist/server/index.js')
const DB=localDb('local.sqlite')
function arg(name,fallback){const i=process.argv.indexOf('--'+name);return i>0?process.argv[i+1]:fallback}
const port=Number(arg('port',4173))
createServer(async(req,res)=>{
  const chunks=[]
  for await(const part of req)chunks.push(part)
  const request=new Request('http://localhost:'+port+req.url,{method:req.method,headers:req.headers,body:chunks.length?Buffer.concat(chunks):undefined})
  const response=await worker.fetch(request,{DB,BUCKET})
  res.writeHead(response.status,Object.fromEntries(response.headers))
  res.end(Buffer.from(await response.arrayBuffer()))
}).listen(port,arg('host','127.0.0.1'),()=>console.log('Listening on port',port))
