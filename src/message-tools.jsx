import React,{useEffect,useRef,useState} from 'react'
import {Check,CheckCheck,Copy,Ellipsis,Eye,Forward,MessageCircle,Pencil,Reply,Search,Users,Globe2,Trash2} from 'lucide-react'
import {Modal,request,message} from './ui.jsx'

// Track only incoming bubbles visible inside the open conversation and the viewport.
export function useViews(list,room,count){
  const reported=useRef(new Set())
  useEffect(()=>{
    const box=list.current
    if(!box||!count)return
    function inspect(){
      if(document.hidden||!document.hasFocus()||document.querySelector('dialog[open]'))return
      const frame=box.getBoundingClientRect()
      const top=Math.max(frame.top,0),bottom=Math.min(frame.bottom,window.innerHeight)
      const ids=[]
      for(const node of box.querySelectorAll('[data-incoming]')){
        const id=Number(node.dataset.incoming)
        if(reported.current.has(id))continue
        const rect=node.getBoundingClientRect()
        if(Math.min(bottom,rect.bottom)-Math.max(top,rect.top)<Math.min(36,rect.height/2))continue
        ids.push(id);reported.current.add(id)
        if(ids.length===100)break
      }
      if(ids.length)request('viewed',{room,ids}).catch(()=>ids.forEach(id=>reported.current.delete(id)))
    }
    const timer=setInterval(inspect,700)
    return ()=>clearInterval(timer)
  },[room,count])
}

export function Bubble({m,mine,group,open,time}){
  const touch=useRef(null)
  function stop(){clearTimeout(touch.current?.timer);touch.current=null}
  useEffect(()=>stop,[])
  function show(e){
    e.preventDefault();stop()
    const pos=e.currentTarget.getBoundingClientRect()
    open({type:'actions',m,x:e.clientX||pos.left,y:e.clientY||pos.bottom})
  }
  return <div className={'bubble'+(mine?' own':'')} data-incoming={mine?undefined:m.id}
    onContextMenu={show} onPointerDown={e=>{
      if(e.pointerType==='mouse')return
      const {clientX:x,clientY:y}=e
      stop()
      touch.current={x,y,timer:setTimeout(()=>open({type:'actions',m,x,y}),500)}
    }} onPointerCancel={stop} onPointerUp={stop} onPointerMove={e=>{
      if(touch.current&&Math.hypot(e.clientX-touch.current.x,e.clientY-touch.current.y)>10)stop()
    }}>
    {!mine&&group&&<b>{m.nickname||'Участник'}</b>}
    {!!m.forwarded&&<small className="forward-label"><Forward/>Переслано</small>}
    {m.reply_to&&<blockquote><strong>{m.replyName||'Участник'}</strong><span>{m.quote}</span></blockquote>}
    <div>{m.body}</div>
    <footer>
      <button title="Действия с сообщением" aria-label="Действия с сообщением" onClick={show}><Ellipsis/></button>
      {m.edited&&<span>изменено</span>}<time>{time}</time>
      {mine&&<button className="read-check" title={m.isRead?'Прочитано':'Не прочитано'} aria-label={m.isRead?'Прочитано':'Не прочитано'}
        onClick={()=>open({type:'readers',m})}>{m.isRead?<CheckCheck/>:<Check/>}</button>}
    </footer>
  </div>
}

export function MessageMenu({menu,mine,canDelete,act}){
  const ref=useRef()
  useEffect(()=>{
    const el=ref.current
    el.showModal()
    const {width,height}=el.getBoundingClientRect()
    el.style.left=Math.max(8,Math.min(menu.x,window.innerWidth-width-8))+'px'
    el.style.top=Math.max(8,Math.min(menu.y,window.innerHeight-height-8))+'px'
    return ()=>el.close()
  },[menu])
  return <dialog className="message-menu" aria-label="Действия с сообщением" ref={ref}
    onCancel={()=>act('close')} onClick={e=>{if(e.target===ref.current)act('close')}}>
    <button onClick={()=>act('reply')}><Reply/>Ответить</button>
    <button onClick={()=>act('forward')}><Forward/>Переслать</button>
    <button onClick={()=>act('copy')}><Copy/>Копировать</button>
    {mine&&<button onClick={()=>act('edit')}><Pencil/>Изменить</button>}
    {mine&&<button onClick={()=>act('readers')}><Eye/>Кто прочитал</button>}
    {canDelete&&<button className="delete-message" onClick={()=>act('confirm-remove')}><Trash2/>Удалить сообщение</button>}
  </dialog>
}

export function Readers({room,id,close}){
  const [people,set]=useState(null),[error,fail]=useState('')
  useEffect(()=>{
    const load=()=>request('readers?room='+room+'&id='+id).then(data=>{set(data.people);fail('')}).catch(e=>fail(message(e)))
    load()
    const timer=setInterval(load,5000)
    return ()=>clearInterval(timer)
  },[room,id])
  return <Modal title="Кто прочитал" close={close}>
    {error&&<p role="alert">{error}</p>}
    {!people&&!error&&<p>Загрузка…</p>}
    {people?.length===0&&<p>Пока нет отметок о прочтении.</p>}
    {people?.map(p=><div key={p.id} className="reader-row"><b>{p.nickname||'Участник'}</b>
      <small>{new Date(p.viewed).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'})}</small></div>)}
  </Modal>
}

export function ForwardMessage({rooms,source,close,done}){
  const [target,select]=useState(null),[busy,wait]=useState(false),[error,fail]=useState(''),[query,search]=useState(''),[people,set]=useState([])
  useEffect(()=>{request('people').then(r=>set(r.people)).catch(e=>fail(message(e)))},[])
  const options=[...rooms,...people.filter(p=>!rooms.some(r=>r.peer===p.id)).map(p=>({peer:p.id,kind:'direct',name:p.nickname}))]
  async function send(){
    wait(true);fail('')
    try{
      const room=target.id||(await request('create-chat',{kind:'direct',people:[target.peer]})).room
      await request('send',{room,forward:source.id})
      done(room)
    }catch(e){fail(message(e));wait(false)}
  }
  return <Modal title="Переслать сообщение" close={()=>!busy&&close()}>
    <p className="forward-preview">{source.body}</p>
    <div className="input"><Search/><input aria-label="Кому переслать" placeholder="Чат или участник" value={query} onChange={e=>{search(e.target.value);select(null)}}/></div>
    <div className="pick-people">
      {options.filter(r=>r.name.toLowerCase().includes(query.trim().toLowerCase())).map(r=>
        <button key={r.id||'user-'+r.peer} className="pick-person" disabled={busy} aria-pressed={!!target&&(r.id?r.id===target.id:r.peer===target.peer)}
          onClick={()=>select(r)}>{r.kind==='group'?<Users/>:r.kind==='general'?<Globe2/>:<MessageCircle/>}{r.name}</button>)}
    </div>
    {error&&<p role="alert">{error}</p>}
    {target&&<p>Получатель — {target.kind==='general'?'все участники общего чата':(target.kind==='group'?'группа ':'')+'«'+target.name+'»'}</p>}
    <button disabled={busy||!target} className="primary start-group" onClick={send}><Forward/>Переслать</button>
  </Modal>
}
