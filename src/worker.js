import {api} from './api.js'
const files=ASSETS
files['/']=['text/html','<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ADAM — материалы для учителей</title><link rel="icon" type="image/svg+xml" href="/logo.svg?v=cap"><link rel="stylesheet" href="/style.css?v=school3"><link rel="modulepreload" href="/app.js?v=school3"><script type="module" src="/app.js?v=school3"></script></head><body><div id="root"></div></body></html>']
export default {
  async fetch(req,env,ctx){
    const path=new URL(req.url).pathname
    if(path.startsWith('/api/')){
      try{return await api(req,env.DB,env.BUCKET,env,ctx)}
      catch(e){console.error(e.name);return Response.json({error:'Не удалось выполнить действие. Повторите попытку.'},{status:500})}
    }
    if(!Object.hasOwn(files,path))return new Response('Страница не найдена',{status:404})
    const [mime,body]=files[path],font=mime==='font/woff2'
    const cache=path==='/'?'no-store':font?'public, max-age=604800, stale-while-revalidate=259200': 'public, max-age=3600, stale-while-revalidate=86400'
    return new Response(font?Uint8Array.from(atob(body),c=>c.charCodeAt(0)):body,{headers:{
      'Content-Type':mime+(font?'':'; charset=utf-8'),
      'X-Content-Type-Options':'nosniff',
      'Cache-Control':cache,
      'Content-Security-Policy':"default-src 'self'; img-src 'self' blob: data:; base-uri 'none'; object-src 'none'; form-action 'self'"
    }})
  }
}
