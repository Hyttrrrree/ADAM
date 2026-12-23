import {build} from 'esbuild'
import {readFile,mkdir,cp} from 'node:fs/promises'
const client=await build({entryPoints:['src/app.jsx'],bundle:true,format:'esm',minify:true,write:false,define:{'process.env.NODE_ENV':'"production"'}})
const assets={'/app.js':['text/javascript',client.outputFiles[0].text]}
for(const f of ['art.svg','logo.svg','style.css'])assets['/'+f]=[f.endsWith('svg')?'image/svg+xml':'text/css',await readFile('src/'+f,'utf8')]
assets['/font-license.txt']=['text/plain',await readFile('node_modules/@fontsource-variable/manrope/LICENSE','utf8')]
for(const name of ['latin','cyrillic'])assets['/'+name+'.woff2']=['font/woff2',(await readFile('node_modules/@fontsource-variable/manrope/files/manrope-'+name+'-wght-normal.woff2')).toString('base64')]
await mkdir('dist/.openai',{recursive:true})
await cp('.openai/hosting.json','dist/.openai/hosting.json')
await cp('drizzle','dist/drizzle',{recursive:true})
await build({entryPoints:['src/worker.js'],format:'esm',bundle:true,target:'es2022',outfile:'dist/server/index.js',define:{ASSETS:JSON.stringify(assets)}})
