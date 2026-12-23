import React,{useCallback,useEffect,useRef,useState} from 'react'
import {BellRing,MessagesSquare,Users,X,MessageCircle,NotebookPen,ChevronLeft,ChevronRight} from 'lucide-react'
import {request,message} from './ui.jsx'
import {updateInbox} from './inbox.js'
import {reactions} from './emoji.js'

const empty={rooms:null,alerts:[],unread:0,cursor:null,error:''}
export function useInbox(id,room){
  const [snapshot,set]=useState(empty)
  const sequence=useRef(0),open=useRef(room)
  const refresh=useCallback(async()=>{
    if(!id||document.hidden)return
    const seq=++sequence.current
    try{
      const data=await request('chats')
      if(sequence.current===seq)set(old=>({...updateInbox(old.id===id?old:empty,data.rooms,open.current),id,requests:data.requests}))
    }catch(e){
      if(sequence.current===seq)set(old=>({...old,id,error:message(e)}))
    }
  },[id])
  useEffect(()=>{
    open.current=room
    if(room)set(old=>({...old,alerts:old.alerts.filter(a=>a.id!==room)}))
  },[room])
  useEffect(()=>{
    set(empty)
    if(!id)return
    refresh()
    const timer=setInterval(refresh,10000)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{sequence.current++;clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}
  },[refresh])
  const dismiss=useCallback(incomingId=>{
    set(old=>({...old,alerts:old.alerts.filter(a=>a.incomingId!==incomingId)}))
  },[])
  return {...(snapshot.id===id?snapshot:empty),refresh,dismiss}
}

export function ChatLink({go,unread=0,requests=0}){
  return <button className="chat-link" title={requests?'Заявки в друзья · '+requests:'Чаты'} aria-label={'Чаты'+(unread?', непрочитанных '+unread:'')+(requests?', заявок в друзья '+requests:'')} onClick={()=>go('chats')}>
    {unread||requests?<BellRing className="inbox-bell"/>:<MessagesSquare/>}<span>Чаты</span>
    {!unread&&requests>0&&<b className="inbox-count">{requests}</b>}
    {unread>0&&<b className="inbox-count">{unread>99?'99+':unread}</b>}
  </button>
}

export function MessageNotice({room,go,dismiss}){
  const [paused,pause]=useState(false)
  const id=room.incomingId,group=room.kind==='group'
  useEffect(()=>{
    if(paused)return
    const timer=setInterval(()=>{
      if(document.hidden||document.querySelector('dialog[open]'))return
      if(++seconds>=8)dismiss(id)
    },1000)
    let seconds=0
    return ()=>clearInterval(timer)
  },[paused,id,dismiss])
  return <div className="message-notice" onMouseEnter={()=>pause(true)} onMouseLeave={()=>pause(false)}
    onFocus={()=>pause(true)} onBlur={()=>pause(false)}>
    <button className="open-notice" onClick={()=>{dismiss(id);go('chats/'+room.id)}}>
      <span className={'room-icon '+room.kind}>{group?<Users/>:<MessageCircle/>}</span>
      <span className="notice-text">
        <small>{group?'Группа · '+room.name:'Личное сообщение'}</small>
        <strong>{room.incomingName||'Участник'}</strong>
        <span>{room.incomingText}</span>
      </span>
    </button>
    <button className="icon" title="Скрыть уведомление" aria-label="Скрыть уведомление" onClick={()=>dismiss(id)}><X/></button>
  </div>
}

function EmojiStats({rows}){
  return <div className="received-emoji">
    {Object.entries(reactions).map(([emoji,label])=>{
      const n=rows.reduce((sum,row)=>sum+(row.emoji===emoji?row.n:0),0)
      return n?<span key={emoji} title={label} aria-label={label+' · '+n}>{emoji} <b>{n}</b></span>:null
    })}
  </div>
}
export function ReceivedList({data}){
  return <>
    <h3>Полученные реакции</h3>
    {!data.totals.length?<p>Здесь появятся реакции других участников на ваши записи и комментарии.</p>:<>
      {['record','comment'].map(kind=>{
        const rows=data.totals.filter(r=>r.kind===kind)
        return <div key={kind} className="received-total">
          <div className="row"><b>{kind==='record'?'На записи':'На комментарии'}</b><strong>{rows.reduce((sum,r)=>sum+r.n,0)}</strong></div>
          <EmojiStats rows={rows}/>
        </div>
      })}
      <h3>По материалам</h3>
      {data.items.map(item=><div className="received-item" key={item.kind+item.target}>
        <small>{item.kind==='record'?<NotebookPen/>:<MessageCircle/>}{item.kind==='record'?'Запись':'Комментарий'} · {new Date(item.created).toLocaleDateString('ru-RU')}</small>
        <b>{item.title}</b>
        {item.quote&&<div>{item.quote}</div>}
        <EmojiStats rows={item.reactions}/>
      </div>)}
    </>}
  </>
}

export function Received(){
  const [data,set]=useState(null),[offset,page]=useState(0),[error,fail]=useState('')
  useEffect(()=>{
    let active=true
    request('received?offset='+offset).then(result=>{if(active)set(result)}).catch(e=>{if(active)fail(message(e))})
    return ()=>{active=false}
  },[offset])
  function move(n){set(null);fail('');page(n)}
  return <section className="received">
    {error?<p role="alert">{error}</p>:data?<ReceivedList data={data}/>:<p>Загрузка…</p>}
    {(offset>0||data?.more)&&<div className="row">
      <button className="secondary" disabled={!offset} onClick={()=>move(offset-12)}><ChevronLeft/>Назад</button>
      <button className="secondary" disabled={!data?.more} onClick={()=>move(offset+12)}>Далее<ChevronRight/></button>
    </div>}
  </section>
}
