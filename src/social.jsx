import React,{useEffect,useRef,useState} from 'react'
import {Plus,Users,UserRound,MessageCircle,MessagesSquare,Send,Search,Trash2,ChevronLeft,UserPlus,Globe2,Check,Pencil,SmilePlus,Reply} from 'lucide-react'
import {reactions} from './emoji.js'
import {request,message,Avatar,Modal} from './ui.jsx'
import {Friends} from './friends.jsx'
import {Bubble,MessageMenu,Readers,ForwardMessage,useViews} from './message-tools.jsx'
import {X,Megaphone} from 'lucide-react'

const date=(value,full=false)=>new Date(value).toLocaleString('ru-RU',{...(full?{dateStyle:'short'}:{}),timeStyle:'short'})
function Composer({send,placeholder,limit=4000,initial='',autoFocus=false,action='Отправить',context,cancel,hidden=false}){
  const [text,write]=useState(initial),[busy,wait]=useState(false),[error,fail]=useState('')
  const field=useRef()
  useEffect(()=>{if(context&&!hidden)field.current?.focus()},[context,hidden])
  async function submit(e){
    e.preventDefault()
    if(!text.trim()||busy)return
    wait(true);fail('')
    try{await send(text.trim());write('');field.current?.focus()}
    catch(e){fail(message(e))}finally{wait(false)}
  }
  return <form className="composer" hidden={hidden} onSubmit={submit}>
    {context&&<div className="compose-context">
      <span><b>{context.type==='edit'?'Редактирование':'Ответ · '+(context.m.nickname||'Участник')}</b><span>{context.m.body}</span></span>
      <button type="button" aria-label="Отменить" disabled={busy} onClick={cancel}><X/></button>
    </div>}
    <div><textarea ref={field} autoFocus={autoFocus} rows={initial?3:1} placeholder={placeholder} aria-label={placeholder} maxLength={limit} value={text}
      readOnly={busy} onChange={e=>write(e.target.value)}
      onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing)submit(e)}}/>
      <button disabled={busy||!text.trim()} aria-label={action} title={action}>{initial?<Check/>:<Send/>}</button>
    </div>
    {error&&<p role="alert">{error}</p>}
  </form>
}

function ReactionBar({stats=[],busy,react,compact=false}){
  const [expanded,show]=useState(false)
  const buttons=Object.entries(reactions).map(([emoji,label])=>{
    const stat=stats.find(r=>r.emoji===emoji)
    if(compact&&!expanded&&!stat)return null
    return <button key={emoji} title={label} disabled={busy} aria-label={label+' · '+(stat?.n||0)} aria-pressed={!!stat?.mine}
      onClick={()=>{react(stat?.mine?null:emoji);show(false)}}>
      <span>{emoji}</span>{stat?.n||''}
    </button>
  })
  return <div className="reactions" role="group" aria-label={compact?'Реакции на комментарий':'Реакции'}>
    {compact&&<button className="show-emoji" title="Добавить реакцию" aria-label="Добавить реакцию" aria-expanded={expanded} onClick={()=>show(!expanded)}><SmilePlus/></button>}
    {buttons}
  </div>
}

function Comment({c,user,record,busy,remove,onChange,onReply}){
  const [mode,setMode]=useState(''),[pending,wait]=useState(false),[error,fail]=useState('')
  const mine=c.author===user.id
  const toggle=action=>{setMode(mode===action?'':action);fail('')}
  async function react(emoji){
    wait(true);fail('')
    try{onChange(await request('comment-reaction',{record,id:c.id,emoji}))}
    catch(e){fail(message(e))}finally{wait(false)}
  }
  async function submit(body){
    if(mode==='edit')onChange(await request('edit-comment',{record,id:c.id,body}))
    else onReply(await request('comment',{record,parent:c.id,body}))
    setMode('')
  }
  return <div className="comment">
    <Avatar user={{id:c.author,nickname:c.nickname,avatar:c.avatar}}/>
    <div>
      <div className="comment-head"><strong>{c.nickname||'Участник'}</strong>
        <time>{date(c.created,true)}{c.edited?' · изменено':''}</time>
        {(mine||user.role==='admin')&&<button className="icon" title="Удалить комментарий" aria-label="Удалить комментарий" disabled={busy} onClick={()=>{if(window.confirm('Удалить комментарий?'))remove()}}><Trash2/></button>}
      </div>
      {c.parent&&<blockquote><b>{c.replyTo||'Участник'}</b><span>{c.quote}</span></blockquote>}
      {mode!=='edit'&&<div className="comment-text">{c.body}</div>}
      <div className="comment-tools">
        <ReactionBar compact stats={c.reactions} busy={pending||busy} react={react}/>
        {!mode&&<button onClick={()=>toggle('reply')}><Reply/>Ответить</button>}
        {!mode&&mine&&<button onClick={()=>toggle('edit')}><Pencil/>Изменить</button>}
        {mode&&<button onClick={()=>toggle(mode)}>Отмена</button>}
      </div>
      {error&&<p role="alert">{error}</p>}
      {mode&&<Composer key={mode} initial={mode==='edit'?c.body:''} autoFocus
        placeholder={mode==='edit'?'Редактировать комментарий':'Ответ для '+(c.nickname||'участника')}
        action={mode==='edit'?'Сохранить изменения':'Отправить ответ'} limit={2000} send={submit}/>}
    </div>
  </div>
}

export function Discussion({item,user}){
  const [summary,setSummary]=useState(item),[open,expand]=useState(false),[comments,setComments]=useState([])
  const [busy,wait]=useState(false),[error,fail]=useState(''),[more,setMore]=useState(false)
  const record=item.id, end=useRef()
  useEffect(()=>{setSummary(item)},[item])
  function update(data,prepend=false){
    setSummary(data)
    if(data.comments){
      setComments(old=>prepend?[...data.comments,...old]:data.comments)
      setMore(data.more)
    }
  }
  function patch(id,change){
    setComments(old=>old.map(c=>{
      if(c.id===id)return {...c,...change}
      if(c.parent===id&&change.body)return {...c,quote:change.body.slice(0,160)}
      return c
    }))
  }
  function posted(data){
    update(data)
    requestAnimationFrame(()=>end.current?.scrollIntoView({block:'nearest'}))
  }
  async function act(path,body,prepend=false){
    wait(true);fail('')
    try{
      const data=await request(path,body)
      if(path==='remove-comment'&&comments.length>1){
        setSummary(data)
        setComments(old=>old.filter(c=>c.id!==body.id).map(c=>c.parent===body.id?{...c,parent:null,quote:null}:c))
      }else update(data,prepend)
    }catch(e){fail(message(e))}finally{wait(false)}
  }
  function toggle(){
    if(!open)act('comments?record='+record)
    expand(!open)
  }
  return <div className="discussion">
    <div className="social-bar">
      <ReactionBar stats={summary.reactions} busy={busy} react={emoji=>act('reaction',{record,emoji})}/>
      <button className="comment-count" aria-expanded={open} onClick={toggle} disabled={busy}>
        <MessageCircle/>Комментарии{summary.commentCount?' · '+summary.commentCount:''}
      </button>
    </div>
    {error&&<p role="alert">{error}</p>}
    {open&&<div className="comments">
      {more&&comments.length>0&&<button className="older" disabled={busy} onClick={()=>act('comments?record='+record+'&before='+comments[0].id,undefined,true)}>Предыдущие комментарии</button>}
      {!comments.length&&!busy&&!error&&<small>Оставьте первый комментарий</small>}
      {comments.map(c=><Comment key={c.id} c={c} user={user} record={record} busy={busy}
        remove={()=>act('remove-comment',{record,id:c.id})} onChange={change=>patch(c.id,change)} onReply={posted}/>)}
      <div ref={end}><Composer placeholder="Написать комментарий" limit={2000} send={async body=>posted(await request('comment',{record,body}))}/></div>
    </div>}
  </div>
}

export function WriteButton({id,go}){
  const [busy,wait]=useState(false),[error,fail]=useState('')
  async function write(){
    wait(true)
    try{
      const data=await request('create-chat',{kind:'direct',people:[id]})
      go('chats/'+data.room)
    }catch(e){fail(message(e));wait(false)}
  }
  return <><button className="primary" onClick={write} disabled={busy}><MessageCircle/>Написать</button>{error&&<p role="alert">{error}</p>}</>
}

function People({close,done,invite}){
  const [mode,choose]=useState(invite?'group':'direct'),[name,title]=useState(''),[ids,select]=useState([])
  const [people,setPeople]=useState(null),[query,search]=useState(''),[busy,wait]=useState(false),[error,fail]=useState('')
  useEffect(()=>{request('people').then(r=>setPeople(r.people)).catch(e=>fail(message(e)))},[])
  const filtered=people?.filter(p=>!invite?.members.some(m=>m.id===p.id)&&p.nickname.toLowerCase().includes(query.trim().toLowerCase()))
  async function submit(list){
    if(busy)return
    wait(true);fail('')
    try{
      const data=await request(invite?'invite':'create-chat',{kind:mode,room:invite?.id,name,people:list})
      done(data.room)
    }catch(e){wait(false);fail(message(e))}
  }
  return <Modal title={invite?'Добавить участников':'Новый чат'} close={()=>!busy&&close()}>
    {!invite&&<div className="tabs access-tabs">
      <button aria-pressed={mode==='direct'} onClick={()=>choose('direct')}><UserRound/>Личный</button>
      <button aria-pressed={mode==='group'} onClick={()=>choose('group')}><Users/>Группа</button>
    </div>}
    {mode==='group'&&!invite&&<><label htmlFor="group-title">Название чата</label><div className="input"><input id="group-title" value={name} onChange={e=>title(e.target.value)} placeholder="Например, Учителя 5 класса" maxLength={80}/></div></>}
    {invite&&<p>Новые участники увидят историю переписки группы «{invite.name}».</p>}
    <div className="input"><Search/><input placeholder="Найти по нику" aria-label="Найти по нику" value={query} onChange={e=>search(e.target.value)}/></div>
    <div className="pick-people">
      {filtered?.map(p=><button type="button" className="pick-person" disabled={busy} key={p.id} onClick={()=>mode==='direct'?submit([p.id]):select(ids.includes(p.id)?ids.filter(id=>id!==p.id):[...ids,p.id])}
        aria-pressed={mode==='group'?ids.includes(p.id):undefined}>
        <Avatar user={p}/><span>{p.nickname}</span>{mode==='group'&&<i>{ids.includes(p.id)&&<Check/>}</i>}
      </button>)}
      {filtered?.length===0&&<p>{query?'По этому нику никого не нашли.':invite?'Все доступные участники уже в группе.':'Здесь появятся другие участники с доступом к сайту.'}</p>}
    </div>
    {mode==='group'&&<button className="primary start-group" disabled={busy||(!invite&&!name.trim())||!ids.length} onClick={()=>submit(ids)}>{invite?'Добавить':'Создать чат'}{ids.length?' · '+ids.length:''}</button>}
    {error&&<p role="alert">{error}</p>}
  </Modal>
}

function RoomIcon({room}){
  if(room.kind==='direct')return <Avatar user={{id:room.peer,nickname:room.name,avatar:room.avatar}}/>
  return <span className={'room-icon '+room.kind}>{room.kind==='general'?<Globe2/>:<Users/>}</span>
}
function Thread({room,user,back,refresh,rooms,change}){
  const [items,setItems]=useState([]),[members,setMembers]=useState([]),[more,setMore]=useState(false)
  const [error,fail]=useState(''),[modal,open]=useState(null),[loading,wait]=useState(true),[olderBusy,olderWait]=useState(false)
  const list=useRef(),last=useRef(0),lastRead=useRef(0),reload=useRef(null)
  const id=room.id
  const [context,compose]=useState(null),[notice,notify]=useState('')
  const removedIds=useRef(new Set())
  function visibleMessages(rows){
    const gone=removedIds.current
    return rows.filter(m=>!gone.has(m.id)).map(m=>gone.has(m.reply_to)?{...m,reply_to:null,quote:null,replyName:null}:m)
  }
  function discardMessages(ids){
    for(const n of ids)removedIds.current.add(n)
    setItems(visibleMessages)
    compose(current=>ids.includes(current?.m?.id)?null:current)
    open(current=>ids.includes(current?.m?.id)?null:current)
  }
  useViews(list,id,items.length)
  useEffect(()=>{
    if(!notice)return
    const timer=setTimeout(()=>notify(''),2400)
    return ()=>clearTimeout(timer)
  },[notice])
  function mark(n){
    if(!n||n<=lastRead.current||document.hidden)return
    lastRead.current=n
    request('seen',{room:id,id:n}).then(refresh).catch(()=>{lastRead.current=0})
  }
  function bottom(){const el=list.current;if(el)el.scrollTop=el.scrollHeight}
  useEffect(()=>{
    let active=true,pending=false,since=0
    async function read(){
      if(!active||document.hidden||pending)return
      pending=true
      try{
        const after=last.current
        const data=await request('messages?room='+id+(after?'&after='+after+'&since='+since:''))
        if(!active)return
        since=Math.max(1,data.sync-2000)
        if(data.removed?.length)discardMessages(data.removed)
        if(data.changed.length||data.readIds.length){
          const edits=new Map(data.changed.map(m=>[m.id,m])),read=new Set(data.readIds)
          setItems(old=>visibleMessages(old.map(m=>{
            const edit=edits.get(m.id)
            const current=edit&&(edit.edited||0)>=(m.edited||0)?edit:m
            return (read.has(m.id)||m.isRead)&&!current.isRead?{...current,isRead:1}:current
          })))
        }
        fail('')
        if(data.members)setMembers(data.members)
        if(!after)setMore(data.more)
        const el=list.current
        const follow=!after||!el||el.scrollHeight-el.scrollTop-el.clientHeight<100
        if(data.messages.length){
          last.current=data.messages.at(-1).id
          setItems(old=>visibleMessages([...old,...data.messages]))
          if(follow)requestAnimationFrame(bottom)
        }
        if(follow)mark(last.current)
      }catch(e){if(active)fail(message(e))}
      finally{pending=false;if(active)wait(false)}
    }
    reload.current=read
    read()
    const timer=setInterval(read,4000)
    document.addEventListener('visibilitychange',read)
    return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',read)}
  },[id])
  async function older(){
    if(olderBusy||!items.length)return
    olderWait(true)
    try{
      const data=await request('messages?room='+id+'&before='+items[0].id)
      const el=list.current
      if(!el)return
      const top=el.scrollTop,height=el.scrollHeight
      setItems(prev=>visibleMessages([...data.messages,...prev]));setMore(data.more)
      requestAnimationFrame(()=>{el.scrollTop=top+el.scrollHeight-height})
    }catch(e){fail(message(e))}finally{olderWait(false)}
  }
  async function send(body){
    if(context?.type==='edit'){
      const {message:updated}=await request('edit-message',{room:id,id:context.m.id,body})
      setItems(old=>old.map(m=>m.id===updated.id?{...m,...updated}:m.reply_to===updated.id?{...m,quote:body.slice(0,160)}:m))
      compose(null);refresh();return
    }
    await request('send',{room:id,body,replyTo:context?.m.id})
    compose(null)
    bottom();await reload.current();requestAnimationFrame(bottom);refresh()
  }
  async function act(type){
    const m=modal.m
    open(null)
    if(type==='edit'||type==='reply')compose({m,type})
    if(type==='remove'){
      try{
        await request('remove-message',{room:id,id:m.id})
        discardMessages([m.id])
        notify('Сообщение удалено для всех')
        refresh()
      }catch(e){notify(message(e))}
    }
    if(type==='readers'||type==='forward'||type==='confirm-remove')open({m,type})
    if(type==='copy'){
      try{await navigator.clipboard.writeText(m.body);notify('Сообщение скопировано')}
      catch{open({type:'manual',m})}
    }
  }
  async function showMembers(){
    try{
      const data=await request('messages?room='+id)
      setMembers(data.members);open('members')
    }catch(e){fail(message(e))}
  }
  return <section className="thread">
    <div className="thread-head">
      <button className="icon chat-back" aria-label="К списку чатов" onClick={back}><ChevronLeft/></button>
      <RoomIcon room={room}/>
      <div><h2>{room.name}</h2><small>{room.kind==='general'?'Все участники с доступом':room.kind==='direct'?'Личная переписка':'Закрытая группа'}</small></div>
      {room.kind==='group'&&<button className="icon" onClick={showMembers} aria-label="Участники чата" title="Участники чата"><Users/></button>}
    </div>
    {room.kind==='general'&&<ChatRules compact/>}
    <div className="thread-list" role="log" aria-label="Переписка" ref={list} onScroll={e=>{const el=e.currentTarget;if(el.scrollHeight-el.scrollTop-el.clientHeight<60)mark(last.current)}}>
      {more&&<button className="older" disabled={olderBusy} onClick={older}>Ранние сообщения</button>}
      {!items.length&&!error&&<div className="no-messages"><MessagesSquare/><h2>{loading?'Загрузка…':'Начните разговор'}</h2>
        {!loading&&<p>{room.kind==='general'?'Задайте вопрос коллегам или поделитесь идеей для урока.':'Напишите первое сообщение в этом чате.'}</p>}</div>}
      {items.map((m,i)=>{
        const dateLabel=new Date(m.created).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'})
        return <React.Fragment key={m.id}>
          {(!i||new Date(items[i-1].created).toDateString()!==new Date(m.created).toDateString())&&<div className="day">{dateLabel}</div>}
          <Bubble m={m} mine={m.author===user.id} group={room.kind!=='direct'} open={open} time={date(m.created)}/>
        </React.Fragment>
      })}
    </div>
    {error&&<p role="alert">{error}</p>}
    {notice&&<div className="thread-notice" role="status">{notice}</div>}
    <Composer hidden={context?.type==='edit'} send={send} placeholder="Сообщение"
      context={context?.type==='reply'?context:null} cancel={()=>compose(null)}/>
    {context?.type==='edit'&&<Composer key={context.m.id} send={send} placeholder="Изменить сообщение"
      initial={context.m.body} context={context} cancel={()=>compose(null)} action="Сохранить изменения"/>}
    {modal?.type==='actions'&&<MessageMenu menu={modal} mine={modal.m.author===user.id} canDelete={modal.m.author===user.id||user.role==='admin'} act={act}/>}
    {modal?.type==='confirm-remove'&&<Modal title="Удалить сообщение?" close={()=>open(null)}>
      <p className="forward-preview">{modal.m.body}</p>
      <p>Сообщение исчезнет у всех участников чата. Ответы сохранятся без цитаты.</p>
      <div className="actions"><button className="secondary" onClick={()=>open(null)}>Отмена</button>
        <button className="primary danger" onClick={()=>act('remove')}>Удалить для всех</button></div>
    </Modal>}
    {modal?.type==='readers'&&<Readers room={id} id={modal.m.id} close={()=>open(null)}/>}
    {modal?.type==='manual'&&<Modal title="Копировать сообщение" close={()=>open(null)}>
      <p>Браузер ограничил доступ к буферу обмена. Скопируйте выделенный текст.</p>
      <textarea readOnly autoFocus onFocus={e=>e.target.select()} value={modal.m.body}/>
    </Modal>}
    {modal?.type==='forward'&&<ForwardMessage rooms={rooms} source={modal.m} close={()=>open(null)} done={async target=>{
      open(null);await refresh()
      if(target===id){await reload.current();requestAnimationFrame(bottom)}else change(target)
    }}/>}
    {modal==='members'&&<Modal title="Участники чата" close={()=>open(null)}>
      {members.map(m=><div className="member" key={m.id}>{m.nickname||'Участник'}{m.id===room.creator&&<small>Создатель группы</small>}</div>)}
      {room.creator===user.id&&<button className="primary" onClick={()=>open('invite')}><UserPlus/>Добавить участников</button>}
    </Modal>}
    {modal==='invite'&&<People invite={{...room,members}} close={()=>open(null)} done={()=>{open(null);refresh()}}/>}
  </section>
}

export function Chats({user,selected,go,inbox={}}){
  const [creating,start]=useState(false),[friends,showFriends]=useState(false)
  const {rooms,refresh,error,unread,requests}=inbox
  const [mobile,setMobile]=useState(()=>window.matchMedia('(max-width:760px)').matches)
  useEffect(()=>{
    const media=window.matchMedia('(max-width:760px)')
    const update=()=>setMobile(media.matches)
    media.addEventListener('change',update)
    return ()=>media.removeEventListener('change',update)
  },[])
  const current=rooms?.find(r=>r.id===(selected||(mobile?'':'general')))
  function change(id){go(id?'chats/'+id:'chats')}
  return <main className="chats-page">
    <div className="row chat-toolbar"><h1>Чаты{unread>0&&<b className="inbox-count" aria-label={'Непрочитанных '+unread}>{unread>99?'99+':unread}</b>}</h1>
      <div className="actions">
        <button className="secondary" onClick={()=>showFriends(true)}><Users/>Друзья{requests>0&&<b className="request-count">{requests}</b>}</button>
        <button className="primary" onClick={()=>start(true)}><Plus/>Новый чат</button>
      </div>
    </div>
    {error&&<p role="alert">{error} <button onClick={refresh}>Повторить</button></p>}
    <div className={'messenger'+(selected?' selected':'')}>
      <nav className="room-list" aria-label="Мои чаты">
        {!rooms&&!error&&<div className="missing-room">Загрузка…</div>}
        {rooms?.map(r=><button key={r.id} className="room" aria-current={current?.id===r.id?'page':undefined} onClick={()=>change(r.id)}>
          <RoomIcon room={r}/>
          <span className="room-info"><b>{r.name}</b><span>{r.preview||(r.kind==='general'?'Для всех участников':r.kind==='group'?'Закрытая группа':'Личная переписка')}</span></span>
          <span className="room-meta">{r.lastTime&&<time>{date(r.lastTime)}</time>}{r.unread>0&&<i>{r.unread}</i>}</span>
        </button>)}
      </nav>
      {current?<Thread key={current.id} user={user} room={current} rooms={rooms} change={change} refresh={refresh} back={()=>change('')}/>:
        <div className="missing-room">{rooms?'Чат недоступен':'Загрузка…'}{rooms&&<button className="secondary" onClick={()=>change('')}>К списку чатов</button>}</div>}
    </div>
    {creating&&<People close={()=>start(false)} done={async id=>{start(false);await refresh();change(id)}}/>}
    {friends&&<Friends requests={requests} close={()=>showFriends(false)} refresh={refresh} done={async id=>{showFriends(false);await refresh();change(id)}}/>}
  </main>
}

export function ChatRules({compact=false}){
  const rules='Фильтр автоматически удаляет сообщения с нецензурной лексикой. После третьего нарушения отправка сообщений во всех чатах блокируется на час. Счётчик обнуляется через 24 часа без нарушений.'
  const title=<><Megaphone aria-hidden="true"/>Правила общего чата</>
  if(compact)return <details className="chat-rules">
    <summary>{title}</summary><p>{rules}</p>
  </details>
  return <aside className="chat-rules" aria-label="Объявление">
    <h2>{title}</h2><p>{rules}</p>
  </aside>
}
