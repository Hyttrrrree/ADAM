import React,{useEffect,useState} from 'react'
import {UserPlus,UserCheck,Search,MessageCircle,Check,X} from 'lucide-react'
import {Avatar,Modal,request,message} from './ui.jsx'

function Actions({person,reload,write}){
  const [busy,wait]=useState(false),[error,fail]=useState('')
  async function act(action){
    if(action==='remove'&&!window.confirm('Удалить из друзей пользователя «'+person.nickname+'»?'))return
    wait(true);fail('')
    try{
      await request('friend',{person:person.id,action})
      await reload()
    }catch(e){fail(message(e))}finally{wait(false)}
  }
  return <div className="friend-actions">
    {person.state==='none'&&<button className="secondary" disabled={busy} onClick={()=>act('request')}><UserPlus/>В друзья</button>}
    {person.state==='sent'&&<button className="secondary" disabled={busy} onClick={()=>act('cancel')}>Отменить заявку</button>}
    {person.state==='incoming'&&<>
      <button className="primary" disabled={busy} onClick={()=>act('accept')}><Check/>Принять</button>
      <button className="icon" title="Отклонить заявку" aria-label="Отклонить заявку" disabled={busy} onClick={()=>act('decline')}><X/></button>
    </>}
    {person.state==='friend'&&<>
      {write&&<button className="secondary" onClick={()=>write(person.id)}><MessageCircle/>Написать</button>}
      <button className="secondary remove-friend" title="Удалить из друзей" aria-label="Удалить из друзей" disabled={busy} onClick={()=>act('remove')}><UserCheck/>{!write&&'Удалить из друзей'}{write&&<X/>}</button>
    </>}
    {error&&<small role="alert">{error}</small>}
  </div>
}

export function FriendActions({id}){
  const [person,set]=useState(null)
  const reload=()=>request('friends').then(r=>set(r.people.find(p=>p.id===id)))
  useEffect(()=>{reload().catch(()=>{})},[id])
  return person?<Actions person={person} reload={reload}/>:null
}

export function Friends({close,done,refresh,requests}){
  const [tab,choose]=useState(requests?'requests':'friend'),[people,set]=useState(null),[query,search]=useState(''),[error,fail]=useState('')
  async function load(){
    const data=await request('friends')
    set(data.people);fail('')
  }
  useEffect(()=>{
    load().catch(e=>fail(message(e)))
  },[requests])
  async function reload(){await load();refresh()}
  async function write(id){
    try{done((await request('create-chat',{kind:'direct',people:[id]})).room)}catch(e){fail(message(e))}
  }
  const matches=people?.filter(p=>p.nickname.toLowerCase().includes(query.trim().toLowerCase()))
  const rows=matches?.filter(p=>tab==='search'||(tab==='requests'?['sent','incoming'].includes(p.state):p.state==='friend'))
  const pending=people?.filter(p=>p.state==='incoming').length
  return <Modal title="Друзья" close={close}>
    <div className="tabs access-tabs">
      <button aria-pressed={tab==='friend'} onClick={()=>choose('friend')}>Друзья</button>
      <button aria-pressed={tab==='requests'} onClick={()=>choose('requests')}>Заявки{pending?' · '+pending:''}</button>
      <button aria-pressed={tab==='search'} onClick={()=>choose('search')}>Найти</button>
    </div>
    <div className="input"><Search/><input placeholder="Найти по нику" aria-label="Найти по нику" value={query} onChange={e=>{search(e.target.value);if(tab==='friend'&&e.target.value)choose('search')}}/></div>
    {error&&<p role="alert">{error}</p>}
    <div className="friends-list">
      {rows?.map(p=><div key={p.id} className="friend-row">
        <Avatar user={p}/><div><b>{p.nickname}</b><small>{{incoming:'Входящая заявка',sent:'Заявка отправлена',friend:'В друзьях',none:''}[p.state]}</small></div>
        <Actions person={p} reload={reload} write={write}/>
      </div>)}
      {!people&&!error&&<p>Загрузка…</p>}
      {rows?.length===0&&(tab==='friend'?<div className="friends-empty"><p>Здесь появятся друзья после принятия заявки.</p><button className="secondary" onClick={()=>choose('search')}><UserPlus/>Найти друзей</button></div>:<p>{tab==='requests'?'Заявок пока нет.':'Никого не нашли.'}</p>)}
    </div>
  </Modal>
}
