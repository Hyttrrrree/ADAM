import React,{useState,useEffect,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {CircleHelp,Eye,EyeOff,Mail,LockKeyhole,ShieldCheck,Plus,X,Users,LogOut,NotebookPen,Check,Trash2,UserRound,Camera,ChevronRight,Compass,GraduationCap,Clock3,RefreshCw,Search,Folder,ChevronDown,Pencil,Paperclip,FileText,Download,LibraryBig,BookOpen,Layers,SlidersHorizontal,Star,Bold,Italic,Underline,Strikethrough,Highlighter,Heading2,List,ListOrdered,CheckSquare,Quote,Code2,Link2,AlignLeft,AlignCenter,AlignRight,Minus,Table2,Shapes,Square,Circle,Triangle,ArrowRight,Undo2,Redo2} from 'lucide-react'

import {names,can,rights,boardAccess,roleOf,flags,capabilities,effectiveMask,presets} from './access.js'
import {attachmentError,fileLimit,sizeLabel} from './files.js'
import {cleanNick,validNick,nickHint} from './nickname.js'
import {Preferences,MyCategories,categoryName} from './preferences.jsx'
import {flattenCategories,ancestors,categoryScope} from './tree.js'
import {Modal,Avatar,request,message} from './ui.jsx'
import {useInbox,ChatLink,MessageNotice,Received} from './notifications.jsx'
import {FriendActions} from './friends.jsx'
import {ChatRules,Discussion,Chats,WriteButton} from './social.jsx'
import {AccountMail} from './account-mail.jsx'
function Help({close}){
  return <Modal title="Как это работает" close={close}><div className="steps">
    <div><Mail/><div><b>Зарегистрируйтесь</b><p>Выберите ник, введите электронную почту и придумайте пароль из 8 или более символов. Затем войдите с этими данными.</p></div></div>
    <div><ShieldCheck/><div><b>После регистрации доступен режим чтения</b><p>Администратор может отдельно выдать права на публикацию и управление материалами.</p></div></div>
    <div><NotebookPen/><div><b>Добавьте запись</b><p>В каталоге выберите класс и предмет. Откройте папку ADAM или папку автора и нажмите «Добавить запись». Укажите название, добавьте текст или файлы и нажмите «Опубликовать».</p></div></div>
  </div></Modal>
}
function NickField({value,change}){
  return <>
    <label htmlFor="nickname">Ник</label>
    <div className="input"><UserRound/><input id="nickname" autoComplete="nickname" maxLength={30} required placeholder="Придумайте ник" value={value} onChange={e=>change(e.target.value)}/></div>
  </>
}
async function resizePhoto(file){
  if(!['image/jpeg','image/webp','image/png'].includes(file.type)||file.size>10*1024*1024)throw new Error('Выберите фото JPG, PNG или WebP размером до 10 МБ.')
  let bitmap
  try{
    bitmap=await createImageBitmap(file)
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
    const side=Math.min(bitmap.width,bitmap.height)
    canvas.width=canvas.height=320
    ctx.fillStyle='white';ctx.fillRect(0,0,320,320)
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,320,320)
    return canvas.toDataURL('image/jpeg',.85)
  }catch{throw new Error('Не удалось открыть фото. Попробуйте другое изображение.')}
  finally{bitmap?.close()}
}
function ProfileForm({user,saved,close}){
  const [stats,showStats]=useState(false)
  const received=stats&&boardAccess(user)
  const [nickname,setNick]=useState(user.nickname||''),[bio,setBio]=useState(user.bio||'')
  const [photo,showPhoto]=useState(undefined),[busy,wait]=useState(false),[error,setError]=useState('')
  const file=useRef()
  async function pick(e){
    const value=e.target.files?.[0]
    if(!value)return
    e.target.value=''
    wait(true);setError('')
    try{showPhoto(await resizePhoto(value))}catch(e){setError(message(e))}finally{wait(false)}
  }
  async function submit(e){
    e.preventDefault()
    if(busy)return
    if(!validNick(cleanNick(nickname)))return setError(nickHint)
    wait(true);setError('')
    try{saved((await request('profile',{nickname,bio,photo})).user)}catch(e){setError(message(e));wait(false)}
  }
  const form=<form hidden={received} className="profile-form" onSubmit={submit}>
    {!user.nickname&&<p>Выберите ник, чтобы продолжить. Участники увидят его рядом с вашими записями.</p>}
    <div className="photo-edit">
      <Avatar user={{...user,nickname}} preview={photo}/>
      <div>
        <input hidden ref={file} type="file" accept="image/jpeg,image/png,image/webp" onChange={pick}/>
        <button type="button" className="secondary" disabled={busy} onClick={()=>file.current.click()}><Camera/>{(photo===undefined?user.avatar:photo)?'Изменить фото':'Добавить фото'}</button>
        {(photo===undefined?user.avatar:photo)&&<button type="button" className="clear-photo" disabled={busy} onClick={()=>showPhoto(null)}>Удалить фото</button>}
      </div>
    </div>
    <NickField value={nickname} change={setNick}/>
    <label htmlFor="bio">О себе</label>
    <textarea id="bio" maxLength={1000} value={bio} onChange={e=>setBio(e.target.value)} placeholder="Расскажите о своих интересах"/>
    <small>Ник, фото и описание видны участникам доски.</small>
    {error&&<p role="alert">{error}</p>}
    <button className="primary" disabled={busy||!nickname.trim()}>{busy?'Подождите…':'Сохранить профиль'}</button>
  </form>
  return user.nickname?<Modal title="Мой профиль" close={()=>!busy&&close()}>
    {boardAccess(user)&&<div className="tabs profile-tabs">
      <button aria-pressed={!received} onClick={()=>showStats(false)}>Профиль</button>
      <button aria-pressed={received} disabled={busy} onClick={()=>showStats(true)}>Реакции</button>
    </div>}
    {form}
    {received&&<Received key={user.role+':'+user.permissions}/>}
  </Modal>:<main className="card setup"><h2>Ваш профиль</h2>{form}</main>
}
function Author({id,close,go}){
  const [profile,setProfile]=useState(null),[error,setError]=useState('')
  useEffect(()=>{request('profile?id='+id).then(({profile})=>setProfile(profile)).catch(e=>setError(message(e)))},[id])
  return <Modal title="Профиль участника" close={close}>
    {error?<p role="alert">{error}</p>:!profile?<p>Загрузка…</p>:<>
      <div className="photo-edit"><Avatar user={profile}/><div><h2>{profile.nickname||'Участник №'+id}</h2><small>{profile.role==='admin'?'Администратор':'Участник'}</small></div></div>
      <b>О себе</b><p className="bio">{profile.bio||'Пока нет описания.'}</p>
      <div className="profile-actions"><WriteButton id={id} go={go}/><FriendActions id={id}/></div>
    </>}
  </Modal>
}
function Auth({signedIn,initialLogin,intent}){
  const [forgot,recover]=useState(false),[verification,setVerification]=useState('')
  const [signup,change]=useState(!initialLogin),[email,setEmail]=useState(''),[password,setPassword]=useState('')
  const [visible,reveal]=useState(false),[error,setError]=useState(''),[busy,wait]=useState(false),[created,success]=useState(false)
  const pass=useRef()
  const [nickname,setNick]=useState('')
  function switchTo(reg){
    if(reg===signup)return
    change(reg);setError('');success(false);reveal(false);setPassword('');setVerification('')
  }
  async function resend(){
    wait(true);setError('')
    try{
      await request('resend',{email})
      setVerification('Проверьте почту и папку «Спам». Повторный запрос доступен через минуту.')
    }catch(e){setError(message(e))}finally{wait(false)}
  }
  async function submit(e){
    e.preventDefault()
    if(busy)return
    if(signup&&!validNick(cleanNick(nickname)))return setError(nickHint)
    if(!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email.trim()))return setError('Введите корректную электронную почту.')
    if(Array.from(password).length<8){pass.current.focus();return setError('Пароль должен содержать не меньше 8 символов.')}
    wait(true);setError('')
    try{
      const result=await request(signup?'register':'login',signup?{email,password,nickname}:{email,password})
      if(signup){
        switchTo(false)
        if(result.verify)setVerification(result.sent?'Письмо отправлено. Подтвердите почту по ссылке в течение суток.':'Аккаунт создан, но письмо отправить не удалось. Запросите его повторно.')
        else success(true)
        setTimeout(()=>pass.current?.focus(),50)
      }
      else await signedIn()
    }catch(err){if(err.verify)setVerification(message(err));else setError(message(err))}finally{wait(false)}
  }
  if(forgot)return <AccountMail action="forgot" initialEmail={email} onLogin={()=>recover(false)}/>
  return <main className="auth">
    <div className="intro">
      <h1><img src="/logo.svg?v=cap" width="148" height="148" alt=""/>ADAM</h1>
      <p>Платформа для учителей. Находите материалы к урокам, делитесь конспектами и обсуждайте идеи с коллегами.</p>
    </div>
    <section className="card">
      <div className="tabs">{[true,false].map(t=><button key={String(t)} disabled={busy} aria-pressed={t===signup} onClick={()=>switchTo(t)}>{t?'Регистрация':'Вход'}</button>)}</div>
      <h2>{signup?'Создать аккаунт':'Войти в аккаунт'}</h2>
      {intent&&!created&&<p className="intent">{intent==='new'?'Чтобы создать запись, войдите с правом публикации.':'Войдите в аккаунт, чтобы открыть материалы.'}</p>}
      {created&&<p role="status" className="good">Аккаунт создан. Введите пароль для входа.</p>}
      {verification&&<div className="mail-status" role="status">{verification}
        <button type="button" className="mail-action" disabled={busy} onClick={resend}>Отправить письмо ещё раз</button></div>}
      <form noValidate onSubmit={submit}>
        {signup&&<NickField value={nickname} change={value=>{setNick(value);setError('')}}/>}
        <label htmlFor="email">Электронная почта</label>
        <div className="input"><Mail/><input id="email" placeholder="name@example.com" value={email} onChange={e=>{setEmail(e.target.value);setError('')}} required type="email" maxLength={254} autoComplete="email" /></div>
        <label htmlFor="password">Пароль</label>
        <div className="input"><LockKeyhole/><input id="password" ref={pass} placeholder={signup?'Придумайте пароль':'Введите пароль'} type={visible?'text':'password'} required minLength={8} maxLength={256} autoComplete={signup?'new-password':'current-password'} value={password} onChange={e=>{setPassword(e.target.value);setError('')}}/>
          <button type="button" className="icon" aria-label={visible?'Скрыть пароль':'Показать пароль'} onClick={()=>reveal(!visible)}>{visible?<EyeOff/>:<Eye/>}</button></div>
        {signup&&<small className={Array.from(password).length>=8?'met':''}>{Array.from(password).length>=8&&<Check size={16}/>}Минимум 8 символов</small>}
        {error&&<p role="alert">{error}</p>}
        {!signup&&<button type="button" className="mail-action" disabled={busy} onClick={()=>{setPassword('');setError('');recover(true)}}>Забыли пароль?</button>}
        <button className="primary" disabled={busy}>{busy?'Подождите…':signup?'Зарегистрироваться':'Войти'}</button>
      </form>
      <div className="note"><ShieldCheck/>После входа доступен режим «Читатель»</div>
    </section>
  </main>
}
function Members({close,user}){
  const [all,setAll]=useState([]),[query,search]=useState(''),[error,setError]=useState(''),[busy,wait]=useState(false)
  const [target,select]=useState(null),[role,setRole]=useState('reader'),[mask,setMask]=useState(0),[muteMinutes,setMuteMinutes]=useState(0)
  const [waiting,onlyWaiting]=useState(false),[notice,notify]=useState('')
  const load=()=>request('members').then(d=>setAll(d.members)).catch(e=>setError(message(e)))
  useEffect(()=>{load()},[])
  function start(m){select(m);setRole(roleOf(m));setMask(rights(m));setMuteMinutes(m.chatMuteUntil>Date.now()?Math.max(1,Math.ceil((m.chatMuteUntil-Date.now())/60000)):0);setError('');notify('')}
  function assign(next){
    setRole(next)
    if(next!=='custom')setMask(presets[next])
  }
  async function apply(){
    wait(true);setError('')
    try{
      await request('access',{id:target.id,role,permissions:mask})
      await request('chat-mute',{id:target.id,minutes:muteMinutes})
      notify('Права для '+(target.nickname||target.email)+' сохранены.')
      select(null);await load()
    }catch(e){setError(message(e))}finally{wait(false)}
  }
  const pending=all.filter(m=>!boardAccess(m))
  const filtered=(waiting?pending:all).filter(m=>(m.email+' '+(m.nickname||'')).toLowerCase().includes(query.toLowerCase().trim()))
  return <Modal title={target?'Права участника':'Панель администратора'} close={()=>!busy&&close()}>
    {target?<div className="permissions">
      <div className="person"><Avatar user={target}/><div><b>{target.nickname}</b><small>{target.email}</small></div></div>
      <label htmlFor="role">Роль</label>
      <div className="input choose"><ShieldCheck/><select id="role" value={role} onChange={e=>assign(e.target.value)}>
        {Object.entries(names).map(([id,name])=><option value={id} key={id}>{name}</option>)}
      </select><ChevronDown/></div>
      {role==='admin'?<p>Полный доступ ко всем записям, категориям и управлению правами, включая назначение администраторов.</p>:<>
        <p>Меняйте разрешения по отдельности или выберите готовую роль.</p>
        {Object.entries(capabilities).map(([key,label])=>{
          const flag=flags[key]
          const disabled=(key.endsWith('Others')&&!(mask&flags.read))||(key==='download'&&!(mask&31&~flags.download))
          return <label key={key} className="permission">
            <input type="checkbox" disabled={disabled} checked={Boolean(mask&flag)} onChange={()=>{setMask(effectiveMask(mask^flag));setRole('custom')}}/>{label}
          </label>
        })}
      </>}
      <label htmlFor="chat-mute">Ограничение общего чата</label>
      <div className="input choose"><Clock3/><select id="chat-mute" value={muteMinutes} onChange={e=>setMuteMinutes(Number(e.target.value))}>
        <option value="0">Нет ограничения</option><option value="60">1 час</option><option value="180">3 часа</option><option value="1440">24 часа</option><option value="10080">7 дней</option>
      </select><ChevronDown/></div>
      <div className="actions"><button className="secondary" disabled={busy} onClick={()=>{select(null);setError('')}}>Назад</button>
        <button className="primary" disabled={busy} onClick={apply}>Сохранить права</button></div>
    </div>:<>
      <div className="tabs access-tabs">
        <button aria-pressed={!waiting} onClick={()=>onlyWaiting(false)}>Участники · {all.length}</button>
        <button aria-pressed={waiting} onClick={()=>onlyWaiting(true)}>Без доступа · {pending.length}</button>
      </div>
      <div className="input"><Search/><input placeholder="Поиск по нику или почте" aria-label="Поиск по нику или почте" value={query} onChange={e=>search(e.target.value)}/></div>
      {notice&&<p role="status" className="good">{notice}</p>}
      {filtered.map(m=><div key={m.id} className="member row access-person">
        <div><b>{m.nickname||'Участник №'+m.id}{m.id===user.id?' (вы)':''}</b><small>{m.email}</small>{m.chatMuteUntil>Date.now()&&<small className="chat-muted">Чат до {new Date(m.chatMuteUntil).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'})}</small>}</div>
        {m.founder||m.id===user.id?<small><ShieldCheck/>{names[roleOf(m)]}</small>:
          <button className="secondary" aria-label={'Изменить права для '+m.email} onClick={()=>start(m)}>{names[roleOf(m)]}<Pencil/></button>}
      </div>)}
      {!filtered.length&&all.length>0&&<p>{waiting&&!query?'Все участники получили доступ.':'Никого не нашли'}</p>}
    </>}
    {error&&<p role="alert">{error}</p>}
  </Modal>
}
function Waiting({update}){
  const [busy,wait]=useState(false),[error,setError]=useState('')
  async function refresh(){
    wait(true)
    try{
      const data=await request('me')
      update(data.user)
      setError('Администратор ещё не выдал доступ.')
    }catch(e){setError(message(e))}finally{wait(false)}
  }
  return <main className="card setup waiting">
    <Clock3/><h1>Ожидаем разрешения</h1>
    <p>Ваш аккаунт создан. Администратор откроет доступ к материалам и назначит вам роль. А пока можно заполнить свой профиль.</p>
    <button className="primary" onClick={refresh} disabled={busy}><RefreshCw/>Проверить доступ</button>
    {error&&<small role="status">{error}</small>}
  </main>
}
function GradeGrid({categories,go}){
  return <div className="grade-grid">
    {[[1,4,'Начальная школа',BookOpen],[5,9,'Средняя школа',Compass],[10,11,'Старшая школа',GraduationCap]].map(([from,to,label,Icon])=>
      <section className="grade-band" key={from}>
        <h2><span><Icon/></span>{label}</h2>
        <div>{categories.filter(c=>-c.id>=from&&-c.id<=to).map(g=><button key={g.id} onClick={()=>go(String(g.id))}>{g.name}{!!g.favorite&&<Star aria-label="В избранном"/>}</button>)}</div>
      </section>)}
  </div>
}
function SubjectSelect({categories,value,onChange}){
  const current=categories.find(c=>String(c.id)===value)
  const lineage=current?[...ancestors(categories,current),current]:[]
  const grade=lineage[0],subject=lineage[1]
  const folders=[],path=[]
  if(subject)for(const node of flattenCategories(categories,subject.id)){
    path.length=node.depth
    path.push(node.name)
    if(!node.topicsOnly){
      const label=path.length>5?[path[0],'…',...path.slice(-3)]:path
      folders.push({...node,name:label.join(' → ')})
    }
  }
  const choose=(id,label,rows,selected,empty,required=true)=><div className="school-field">
    <label htmlFor={id}>{label}</label><div className="input choose"><Folder/>
      <select id={id} required={required} value={selected||''} onChange={e=>onChange(e.target.value)}>
        <option value="" disabled={required}>{empty}</option>
        {rows.map(cat=><option key={cat.id} value={cat.id}>{cat.name}</option>)}
      </select><ChevronDown/></div>
  </div>
  return <div className="school-select">
    {choose('school-grade','Класс',categories.filter(c=>c.id<0),grade?.id,'Выберите класс')}
    {grade&&choose('school-subject','Предмет',categories.filter(c=>c.parent===grade.id),subject?.id,'Выберите предмет')}
    {folders.length>0&&choose('school-topic','Папка для записи',folders,current.topicsOnly?'':current.id,'Выберите папку')}
    {subject&&!folders.length&&<p>Нет доступных папок. Проверьте скрытые категории или выберите другой предмет.</p>}
  </div>
}
function CategoryForm({item,parent,close,done}){
  const [name,setName]=useState(item?.name||''),[caption,setCaption]=useState(item?.caption||'')
  const [busy,wait]=useState(false),[error,setError]=useState('')
  const subject=parent.id<0
  const [folder,setFolder]=useState(!!item&&!item.topicsOnly)
  async function submit(e){
    e.preventDefault();wait(true)
    try{await request('category',{id:item?.id,name,caption,parent:parent.id,folder});done()}catch(e){setError(message(e));wait(false)}
  }
  return <Modal title={item?'Изменить категорию':subject?'Новый предмет':folder?'Новая папка':'Новая тема'} close={()=>!busy&&close()}>
    <p>Раздел «{parent.name}»</p>
    <form onSubmit={submit}>
      {!subject&&!item&&<>
        <label htmlFor="category-kind">Тип раздела</label>
        <div className="input choose"><Folder/><select id="category-kind" value={folder?'folder':'topic'} onChange={e=>setFolder(e.target.value==='folder')}>
          <option value="topic">Тема с папкой ADAM</option>
          <option value="folder">Папка для записей</option>
        </select><ChevronDown/></div>
      </>}
      <label htmlFor="category-name">{subject?'Название предмета':folder?'Название папки':'Название темы'}</label>
      <div className="input"><input id="category-name" maxLength={60} required autoFocus value={name} onChange={e=>setName(e.target.value)}/></div>
      <label htmlFor="caption">Подпись</label>
      <textarea id="caption" maxLength={180} value={caption} onChange={e=>setCaption(e.target.value)} placeholder="Необязательно"/>
      {error&&<p role="alert">{error}</p>}
      <button className="primary" disabled={busy||!name.trim()}>{item?'Сохранить':subject?'Добавить предмет':folder?'Добавить папку':'Добавить тему'}</button>
    </form>
  </Modal>
}
function validDestination(categories,id){
  return Number(id)>0&&categories.some(c=>c.id===Number(id)&&!c.topicsOnly)
}
function DeleteCategory({item,categories,user,close,done}){
  const [target,move]=useState(''),[busy,wait]=useState(false),[error,setError]=useState(''),[transfer,show]=useState(false)
  const branch=new Set([item.id,...flattenCategories(categories,item.id).map(c=>c.id)])
  async function remove(){
    wait(true)
    try{await request('delete-category',{id:item.id,target:target?Number(target):null});done()}
    catch(e){setError(message(e));if(can(user,'editOthers'))show(true);wait(false)}
  }
  return <Modal title="Удалить категорию?" close={()=>!busy&&close()}>
    <p>«{item.name}»{branch.size>1?' и все вложенные темы будут удалены':' будет удалена'}. Восстановить категорию автоматически не получится.</p>
    {transfer&&<><b>Куда перенести записи</b><SubjectSelect categories={categories.filter(c=>!branch.has(c.id))} value={target} onChange={move}/></>}
    {error&&<p role="alert">{error}</p>}
    <div className="actions"><button className="secondary" onClick={close} disabled={busy}>Отмена</button>
      <button className="primary danger" onClick={remove} disabled={busy||(transfer&&!validDestination(categories,target))}>{transfer?'Перенести и удалить':'Удалить'}</button></div>
  </Modal>
}
function SchoolNav({categories,selected,user,open,go}){
  if(!selected)return <GradeGrid categories={categories} go={go}/>
  const rows=categories.filter(c=>c.parent===selected.id)
  const edit=!!selected.topicsOnly&&can(user,'categories'),remove=can(user,'removeCategory')
  return <>
    <nav className="crumbs" aria-label="Путь к категории">
      <button onClick={()=>go('')}>Все классы</button>
      {ancestors(categories,selected).map(c=><React.Fragment key={c.id}><ChevronRight/><button onClick={()=>go(String(c.id))}>{c.name}</button></React.Fragment>)}
      <ChevronRight/><span>{selected.name}</span>
    </nav>
    {selected.caption&&<p className="caption">{selected.caption}</p>}
    {(selected.id<0||rows.length>0||edit)&&<div className="school-row row">
      <h2>{selected.id<0?'Выберите предмет':rows.some(c=>c.topicsOnly)?'Темы':'Папки'}</h2>
      {edit&&<button className="secondary" onClick={()=>open({parent:selected})}><Plus/>{selected.id<0?'Предмет':'Тема или папка'}</button>}
    </div>}
    <div className={selected.id>0&&selected.topicsOnly?'subjects topic-grid':'subjects'}>
      {rows.map(cat=><div className="subject" key={cat.id}>
        <button className="browse" onClick={()=>go(String(cat.id))}>{cat.favorite?<Star className="starred"/>:<Folder/>}{cat.name}</button>
        {edit&&<button className="icon" title="Изменить" aria-label={'Изменить '+cat.name} onClick={()=>open({parent:selected,category:cat})}><Pencil/></button>}
        {remove&&<button className="icon" title="Удалить" aria-label={'Удалить '+cat.name} onClick={()=>open({deleteCategory:cat})}><Trash2/></button>}
      </div>)}
    </div>
    {!rows.length&&selected.id>0&&!!selected.topicsOnly&&<p>Нет доступных папок. Проверьте раздел «Мои категории».</p>}
    {!rows.length&&selected.id<0&&<p>Нет видимых предметов. Проверьте раздел «Мои категории».</p>}
  </>
}
function FileLabel({file}){
  return <><FileText/><span className="file-name">{file.name}<small>{sizeLabel(file.size)}</small></span></>
}
function DownloadFile({id,file}){
  const [busy,wait]=useState(false),[error,setError]=useState('')
  async function download(){
    wait(true);setError('')
    try{
      const blob=await request('download?id='+id+'&key='+encodeURIComponent(file.key))
      const a=document.createElement('a')
      a.href=URL.createObjectURL(blob);a.download=file.name
      document.body.appendChild(a);a.click();a.remove()
      setTimeout(()=>URL.revokeObjectURL(a.href),60000)
    }catch(e){setError(message(e))}finally{wait(false)}
  }
  return <div>
    <button className="file-row" disabled={busy} onClick={download} aria-label={'Скачать '+file.name}>
      <FileLabel file={file}/>{busy?<RefreshCw className="spin"/>:<Download/>}
    </button>
    {error&&<p role="alert">{error}</p>}
  </div>
}
function inlineMarkup(text,key='m'){
  const pattern=/(\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|==[^=]+==|\^\^[^^]+\^\^|,,[^,]+,,|\*[^*]+\*|`[^`]+`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g
  const parts=[];let last=0,index=0,match
  while((match=pattern.exec(text))){
    if(match.index>last)parts.push(text.slice(last,match.index))
    const token=match[0]
    if(token.startsWith('**'))parts.push(<strong key={key+index++}>{token.slice(2,-2)}</strong>)
    else if(token.startsWith('__'))parts.push(<u key={key+index++}>{token.slice(2,-2)}</u>)
    else if(token.startsWith('~~'))parts.push(<del key={key+index++}>{token.slice(2,-2)}</del>)
    else if(token.startsWith('=='))parts.push(<mark key={key+index++}>{token.slice(2,-2)}</mark>)
    else if(token.startsWith('^^'))parts.push(<sup key={key+index++}>{token.slice(2,-2)}</sup>)
    else if(token.startsWith(',,'))parts.push(<sub key={key+index++}>{token.slice(2,-2)}</sub>)
    else if(token.startsWith('*'))parts.push(<em key={key+index++}>{token.slice(1,-1)}</em>)
    else if(token.startsWith('`'))parts.push(<code key={key+index++}>{token.slice(1,-1)}</code>)
    else parts.push(<a key={key+index++} href={match[3]} target="_blank" rel="noreferrer">{match[2]}</a>)
    last=pattern.lastIndex
  }
  if(last<text.length)parts.push(text.slice(last))
  return parts
}
function tableCells(line){return line.trim().replace(/^\||\|$/g,'').split('|').map(cell=>cell.trim())}
function FormattedText({text}){
  const lines=String(text||'').split(/\r?\n/),blocks=[]
  for(let i=0;i<lines.length;){
    const line=lines[i]
    const shape=line.match(/^\[\[shape:(rectangle|circle|triangle|arrow|star)(?:\|([^\]]*))?\]\]$/i)
    if(shape){blocks.push(<div key={'shape'+i} className={'content-shape shape-'+shape[1].toLowerCase()}>{inlineMarkup(shape[2]||'Фигура','shape'+i)}</div>);i++;continue}
    const align=line.match(/^:::(left|center|right|justify)$/i)
    if(align){
      const rows=[];i++
      while(i<lines.length&&lines[i]!==':::')rows.push(lines[i++])
      if(i<lines.length)i++
      blocks.push(<div key={'align'+i} className={'formatted-align align-'+align[1].toLowerCase()}>{rows.map((row,index)=><React.Fragment key={index}>{index>0&&<br/>}{inlineMarkup(row,'align'+i+index)}</React.Fragment>)}</div>);continue
    }
    if(/^\|.*\|$/.test(line)&&i+1<lines.length&&/^\|(?:\s*:?-+:?\s*\|)+$/.test(lines[i+1])){
      const header=tableCells(line),rows=[];i+=2
      while(i<lines.length&&/^\|.*\|$/.test(lines[i]))rows.push(tableCells(lines[i++]))
      blocks.push(<table key={'table'+i}><thead><tr>{header.map((cell,index)=><th key={index}>{inlineMarkup(cell,'th'+i+index)}</th>)}</tr></thead><tbody>{rows.map((row,rowIndex)=><tr key={rowIndex}>{header.map((_,index)=><td key={index}>{inlineMarkup(row[index]||'','td'+i+rowIndex+index)}</td>)}</tr>)}</tbody></table>);continue
    }
    if(/^[-•]\s/.test(line)){
      const rows=[];while(i<lines.length&&/^[-•]\s/.test(lines[i]))rows.push(<li key={'li'+i++}>{inlineMarkup(lines[i-1].replace(/^[-•]\s/,''),'li'+i)}</li>)
      blocks.push(<ul key={'ul'+i}>{rows}</ul>);continue
    }
    if(/^\d+\.\s/.test(line)){
      const rows=[];while(i<lines.length&&/^\d+\.\s/.test(lines[i]))rows.push(<li key={'oi'+i++}>{inlineMarkup(lines[i-1].replace(/^\d+\.\s/,''),'oi'+i)}</li>)
      blocks.push(<ol key={'ol'+i}>{rows}</ol>);continue
    }
    if(/^>\s/.test(line)){
      const rows=[];while(i<lines.length&&/^>\s/.test(lines[i]))rows.push(inlineMarkup(lines[i++].replace(/^>\s/,''),'q'+i))
      blocks.push(<blockquote key={'q'+i}>{rows.map((row,index)=><React.Fragment key={index}>{index>0&&<br/>}{row}</React.Fragment>)}</blockquote>);continue
    }
    if(/^##\s/.test(line))blocks.push(<h3 key={'h'+i}>{inlineMarkup(line.slice(3),'h'+i)}</h3>)
    else if(line)blocks.push(<p key={'p'+i}>{inlineMarkup(line,'p'+i)}</p>)
    else blocks.push(<br key={'br'+i}/>)
    i++
  }
  return <div className="formatted-text">{blocks}</div>
}
function EditorTools({field,body,write}){
  function insert(text,selectStart=0,selectLength=0){
    const start=field.current.selectionStart,end=field.current.selectionEnd
    const value=body.slice(0,start)+text+body.slice(end)
    write(value);requestAnimationFrame(()=>{field.current.focus();field.current.setSelectionRange(start+selectStart,start+selectStart+selectLength)})
  }
  function wrap(before,after=before,placeholder='текст'){
    const start=field.current.selectionStart,end=field.current.selectionEnd,selected=body.slice(start,end)||placeholder
    const value=body.slice(0,start)+before+selected+after+body.slice(end)
    write(value);requestAnimationFrame(()=>{field.current.focus();field.current.setSelectionRange(start+before.length,start+before.length+selected.length)})
  }
  function lines(prefix){
    const start=field.current.selectionStart,end=field.current.selectionEnd,selected=body.slice(start,end)||'текст'
    const value=body.slice(0,start)+selected.split('\n').map((line,i)=>prefix==='1. '?`${i+1}. ${line}`:prefix+line).join('\n')+body.slice(end)
    write(value);requestAnimationFrame(()=>{field.current.focus();field.current.setSelectionRange(start,start+value.slice(start).length-body.slice(end).length)})
  }
  function block(before,after='\n::: ',placeholder='текст'){
    const start=field.current.selectionStart,end=field.current.selectionEnd,selected=body.slice(start,end)||placeholder
    const value=body.slice(0,start)+before+selected+after+body.slice(end)
    write(value);requestAnimationFrame(()=>{field.current.focus();field.current.setSelectionRange(start+before.length,start+before.length+selected.length)})
  }
  function shape(type){
    const text=`\n[[shape:${type}|Текст фигуры]]\n`,start=1+`[[shape:${type}|`.length
    insert(text,start,'Текст фигуры'.length)
  }
  const tools=[
    [Bold,'Жирный',()=>wrap('**')],[Italic,'Курсив',()=>wrap('*')],[Underline,'Подчёркнутый',()=>wrap('__')],[Strikethrough,'Зачёркнутый',()=>wrap('~~')],[Highlighter,'Выделить цветом',()=>wrap('==')],[Heading2,'Заголовок',()=>wrap('## ','','заголовок')],
    [List,'Маркированный список',()=>lines('• ')],[ListOrdered,'Нумерованный список',()=>lines('1. ')],[CheckSquare,'Чек-лист',()=>lines('• [ ] ')],[Quote,'Цитата',()=>lines('> ')],[Code2,'Код',()=>wrap('`')],[Link2,'Ссылка',()=>wrap('[','](https://example.com)','текст ссылки')],
    [AlignLeft,'По левому краю',()=>block(':::left\n','\n:::')],[AlignCenter,'По центру',()=>block(':::center\n','\n:::')],[AlignRight,'По правому краю',()=>block(':::right\n','\n:::')],[Minus,'Разделитель',()=>insert('\n---\n')],[Table2,'Таблица',()=>insert('\n| Заголовок 1 | Заголовок 2 |\n| --- | --- |\n| Текст | Текст |\n')],
    [Undo2,'Отменить',()=>document.execCommand('undo')],[Redo2,'Повторить',()=>document.execCommand('redo')]
  ]
  const shapes=[[Square,'Прямоугольник','rectangle'],[Circle,'Круг','circle'],[Triangle,'Треугольник','triangle'],[ArrowRight,'Стрелка','arrow'],[Star,'Звезда','star']]
  const button=([Icon,title,action])=><button key={title} type="button" title={title} aria-label={title} onMouseDown={e=>e.preventDefault()} onClick={action}><Icon/></button>
  return <div className="editor-tools" aria-label="Инструменты содержания"><div className="tool-group">{tools.slice(0,6).map(button)}</div><div className="tool-group">{tools.slice(6,12).map(button)}</div><div className="tool-group">{tools.slice(12).map(button)}<span className="shape-label"><Shapes/>Фигуры</span>{shapes.map(([Icon,title,value])=><button key={value} className="shape-button" type="button" title={title} aria-label={title} onMouseDown={e=>e.preventDefault()} onClick={()=>shape(value)}><Icon/></button>)}</div></div>
}
function Editor({close,done,categories,filter,item}){
  const [title,name]=useState(item?.title||''),[body,write]=useState(item?.body||''),[busy,wait]=useState(false),[error,setError]=useState('')
  const [category,choose]=useState(item?String(item.category??''):filter||'')
  const [files,setFiles]=useState(item?.attachments||[])
  const picker=useRef(),bodyField=useRef()
  const caption=categories.find(c=>String(c.id)===category)?.caption
  function attach(selected){
    if(busy)return
    const next=[...files,...selected]
    const problem=attachmentError(next)
    setError(problem)
    if(!problem)setFiles(next)
  }
  async function submit(e){
    e.preventDefault()
    if(busy)return
    wait(true);setError('')
    const record={title,body,category:Number(category),id:item?.id,revision:item?.revision,keep:files.filter(f=>f.key).map(f=>f.key)}
    try{
      const added=files.filter(f=>!f.key)
      const form=new FormData()
      form.append('record',JSON.stringify(record))
      for(const file of added)form.append('files',file)
      await request(item?'edit':'publish',added.length?form:record)
      done(category)
    }catch(e){setError(message(e));wait(false)}
  }
  return <Modal className={item?'editor-full':''} title={item?'Редактировать запись':'Добавить запись'} close={()=>!busy&&close()}><form className="editor" onSubmit={submit}>
    <fieldset disabled={busy}>
      <label htmlFor="title">Название</label><div className="input"><input id="title" autoFocus placeholder="Введите название" maxLength={120} required value={title} onChange={e=>name(e.target.value)}/></div>
      <SubjectSelect categories={categories} value={category} onChange={choose}/>
      {caption&&<small className="caption">{caption}</small>}
      <label htmlFor="body">Содержание</label>
      <EditorTools field={bodyField} body={body} write={write}/>
      <textarea id="body" ref={bodyField} placeholder="Напишите текст или прикрепите материалы" maxLength={10000} required={!files.length} value={body} onChange={e=>write(e.target.value)}/>
      {body&&<div className="editor-preview"><div className="editor-preview-title"><Eye/>Предпросмотр содержания</div><FormattedText text={body}/></div>}
      <input hidden ref={picker} type="file" multiple onChange={e=>{attach(e.target.files);e.target.value=''}}/>
      <button type="button" className="attach" onClick={()=>picker.current.click()} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();attach(e.dataTransfer.files)}}>
        <Paperclip/>Прикрепить файлы
      </button>
      <small>{fileLimit}</small>
      {files.map((file,i)=><div className="file-row" key={file.key||i}><FileLabel file={file}/>
        <button type="button" className="icon" aria-label={'Убрать '+file.name} onClick={()=>{setFiles(files.filter((_,index)=>index!==i));setError('')}}><X/></button>
      </div>)}
    </fieldset>
    {error&&<p role="alert">{error}</p>}
    <button className="primary" disabled={busy||!validDestination(categories,category)||!title.trim()||(!body.trim()&&!files.length)}>{busy?'Сохраняем…':item?'Сохранить изменения':'Опубликовать'}</button>
  </form></Modal>
}
function Board({user,setUser,editProfile,create,showBoard,go,recent=false,initial=''}){
  const [items,setItems]=useState(null),[more,setMore]=useState(false),[modal,open]=useState(null)
  const [error,setError]=useState(''),[busy,wait]=useState(false)
  const [categories,setCategories]=useState([]),[filter,setFilter]=useState('')
  const {hidden}=categoryScope(categories)
  const visible=categories.filter(c=>!hidden.has(c.id))
  const favoriteCount=categories.filter(c=>c.favorite).length
  const selected=visible.find(cat=>String(cat.id)===filter)
  const admin=user.role==='admin',canWrite=can(user,'publish'),inFolder=selected?.id>0&&!selected.topicsOnly
  const close=()=>open(null)
  const seq=useRef(0)
  async function load(append=false,next=filter){
    const tag=++seq.current
    wait(true);setError('')
    try{
      const query=new URLSearchParams()
      if(recent)query.set('recent','1')
      else if(Number(next)>0)query.set('category',next)
      else query.set('catalog','1')
      if(append)query.set('before',items.at(-1).id)
      const data=await request('records?'+query)
      if(tag!==seq.current)return
      const excluded=categoryScope(data.categories).hidden
      setCategories(data.categories);setFilter(recent||excluded.has(Number(next))?'':next)
      setItems(append?[...items,...data.records]:data.records);setMore(data.more);setUser(current=>current?.id===data.user.id?data.user:current)
    }catch(e){if(tag===seq.current)setError(message(e))}finally{if(tag===seq.current)wait(false)}
  }
  async function save(category,field){
    if(busy)return
    wait(true);setError('')
    try{
      await request('preference',{category:category.id,field,value:!category[field]})
      const hide=field==='hidden'&&!category.hidden&&selected&&[selected,...ancestors(categories,selected)].some(c=>c.id===category.id)
      await load(false,hide?String(category.parent??''):filter)
    }catch(e){setError(message(e));wait(false)}
  }
  useEffect(()=>{load(false,initial);return ()=>{seq.current++}},[initial])
  useEffect(()=>{
    if(create&&items&&!modal){
      showBoard()
      open(canWrite?'editor':'readonly')
    }
  },[create,items,canWrite])
  function done(next=filter){close();load(false,next)}
  async function remove(){
    wait(true)
    try{await request('remove',{id:modal.id});done()}catch(e){setError(message(e));wait(false);close()}
  }
  const Container=recent?'section':'main'
  const settings=<button className="pref-open" disabled={!items} onClick={()=>open('preferences')}><SlidersHorizontal/>Мои категории</button>
  return <Container className={recent?'board feed':'board'}>
    {recent?<div className="feed-header row">
      <div><h2>Недавние записи</h2>{items&&<small>{favoriteCount?<><Star/>Только из избранного</>:'Из всех доступных категорий'}</small>}</div>
      <div className="actions">{settings}<button className="icon" title="Обновить ленту" aria-label="Обновить ленту" disabled={busy} onClick={()=>load()}><RefreshCw/></button></div>
    </div>:<><div className="toolbar row"><h1>{selected?.name||'Выберите класс'}</h1><div className="actions">
      {admin&&<button className="secondary" onClick={()=>open('members')}><ShieldCheck/>Панель администратора</button>}
      {inFolder&&canWrite&&<button className="primary" disabled={busy} onClick={()=>open('editor')}><Plus/>Добавить запись</button>}</div></div>
      <div className="catalog-prefs">{selected&&<Preferences category={selected} save={save} busy={busy}/>}{settings}</div>
    </>}
    {error&&<p role="alert">{error} <button onClick={()=>load()}>Повторить</button></p>}
    {!items&&!error&&<small>Загрузка…</small>}
    {recent&&items?.length===0&&<div className="empty"><BookOpen/><h3>{favoriteCount?'В избранном пока нет доступных записей':'Пока нет записей'}</h3>
      <p>{favoriteCount||hidden.size?'Проверьте избранные и скрытые разделы в «Моих категориях».':'Здесь появятся новые материалы из каталога.'}</p></div>}
    {!recent&&items&&!visible.length&&<p>Все классы скрыты. Вернуть их можно через «Мои категории».</p>}
    {!recent&&!!visible.length&&<SchoolNav categories={visible} selected={selected} user={user} open={open} go={value=>load(false,value)}/>}
    {inFolder&&<div className="row list"><h2>{can(user,'read')?'Записи':'Мои записи'}</h2><button className="icon" title="Обновить список" aria-label="Обновить список" disabled={busy} onClick={()=>load()}><RefreshCw/></button></div>}
    {inFolder&&items?.length===0&&<section className="empty"><img src="/art.svg" alt="" width="216"/><h2>Здесь пока нет записей</h2>{canWrite&&<p>Нажмите «Добавить запись», чтобы добавить материал.</p>}</section>}
    {(recent||inFolder)&&items?.map(item=><article key={item.id}>
      <div className="row"><button className="by author" onClick={()=>user.id===item.author?editProfile():open({authorId:item.author})}>
        <Avatar user={item.author===user.id?user:{id:item.author,nickname:item.name,avatar:item.avatar}}/>
        <span><b>{item.authorRole==='admin'?'ADAM':item.name||'Участник №'+item.author}</b><small>{new Date(item.created).toLocaleString('ru-RU',{dateStyle:'medium',timeStyle:'short'})}</small></span>
      </button>
        <div className="record-actions">
        {can(user,item.author===user.id?'editOwn':'editOthers')&&<button className="icon" aria-label="Редактировать запись" title="Редактировать запись" onClick={()=>open({record:item})}><Pencil/></button>}
        {can(user,item.author===user.id?'deleteOwn':'deleteOthers')&&<button className="icon" aria-label="Удалить запись" onClick={()=>open(item)}><Trash2 size={18}/></button>}</div></div>
      {item.category&&<button type="button" className="category-tag" onClick={()=>recent?go('records/'+item.category):load(false,String(item.category))}><Folder/>{categoryName(categories,item.category)}</button>}
      <div className="record-folder" title="Папка публикации"><Folder/><b>{item.authorRole==='admin'?'ADAM':item.name||'Участник'}</b><span>·</span><time>{new Date(item.created).toLocaleDateString('ru-RU',{dateStyle:'medium'})}</time></div>
      <h2>{item.title}</h2>{item.body&&<FormattedText text={item.body}/>}
      {can(user,'download')&&item.attachments?.length>0&&<div className="files">{item.attachments.map(file=><DownloadFile key={file.key} id={item.id} file={file}/>)}</div>}
      {item.edited&&<small>Изменено {new Date(item.edited).toLocaleString('ru-RU',{dateStyle:'medium',timeStyle:'short'})}</small>}
      <Discussion item={item} user={user}/>
    </article>)}
    {more&&<button className="secondary load" disabled={busy} onClick={()=>load(true)}>Показать ещё</button>}
    {modal==='preferences'&&<MyCategories categories={categories} save={save} busy={busy} error={error} close={close}/>}
    {modal?.authorId&&<Author go={go} id={modal.authorId} close={close}/>}
    {modal==='members'&&admin&&<Members user={user} close={close}/>}
    {modal==='readonly'&&<Modal title="Доступ к публикации" close={close}><p>Чтобы добавить запись, попросите администратора назначить вам роль учителя.</p><button className="secondary" onClick={close}>Каталог записей</button></Modal>}
    {modal?.parent&&<CategoryForm parent={modal.parent} item={modal.category} close={close} done={done}/>}
    {modal?.deleteCategory&&<DeleteCategory item={modal.deleteCategory} user={user} categories={categories} close={close} done={done}/>}
    {(modal==='editor'||modal?.record)&&<Editor close={close} done={done} categories={visible} filter={filter} item={modal?.record}/>}
    {modal?.id&&<Modal title="Удалить запись?" close={close}><p>«{modal.title}» исчезнет с доски для всех участников.</p><div className="actions"><button className="secondary" onClick={close}>Отмена</button><button className="danger primary" disabled={busy} onClick={remove}>Удалить</button></div></Modal>}
  </Container>
}
function Home({go,user,children}){
  return <main className={user?'home personal':'home'}>
    <section className="hero">
      <div className="hero-copy">
        <h1>Всё для уроков<br/><span>в одном месте</span></h1>
        <p>ADAM помогает учителям готовиться к занятиям. Собирайте конспекты, презентации и задания, делитесь ими с коллегами и находите новые идеи для уроков.</p>
        <div className="actions">
          <button className="primary" onClick={()=>go('records')}><LibraryBig/>Каталог записей</button>
        </div>
      </div>
      <div className="hero-art"><img src="/art.svg" width="520" height="360" alt=""/></div>
    </section>
    {user&&<ChatRules/>}
    {user?children:<section className="features" aria-label="Возможности ADAM">
      <div><span><BookOpen/></span><div><h2>Планы уроков</h2><p>Сохраняйте ход занятия и дополняйте его после урока.</p></div></div>
      <div><span><Layers/></span><div><h2>Порядок в материалах</h2><p>Разложите записи по предметам, классам и темам.</p></div></div>
      <div><span><Users/></span><div><h2>Обмен с коллегами</h2><p>Обсуждайте материалы в комментариях и чатах.</p></div></div>
    </section>}
  </main>
}
const readPage=()=>{
  const hash=window.location.hash.slice(1)
  return ['login','register','records','new','chats'].includes(hash)||/^records\/[1-9][0-9]*$/.test(hash)||/^chats\/[a-z0-9-]+$/.test(hash)?hash:'home'
}
function App(){
  const [mailLink,setMailLink]=useState(()=>window.location.hash.match(/^#(verify|reset)\/([a-f0-9]{64})$/))
  const [page,setPage]=useState(readPage)
  const [editing,edit]=useState(false),[members,manage]=useState(false)
  const [user,setUser]=useState(null),[help,show]=useState(false),[error,setError]=useState('')
  function go(next,replace=false){
    window.history[replace?'replaceState':'pushState'](null,'',next==='home'?'/':'#'+next)
    setPage(next);setError('');window.scrollTo(0,0)
  }
  async function sync(){
    const d=await request('me')
    if(!d.user)throw new Error('Сеанс завершён. Войдите ещё раз.')
    setUser(d.user)
    if(!board&&!chatPage)go('home',true)
  }
  useEffect(()=>{
    let active=true
    if(mailLink)window.history.replaceState(null,'','/')
    else request('me').then(d=>{if(active)setUser(d.user)}).catch(e=>setError(message(e)))
    const navigate=()=>{setPage(readPage());edit(false);show(false);manage(false)}
    window.addEventListener('hashchange',navigate)
    window.addEventListener('popstate',navigate)
    return ()=>{active=false;window.removeEventListener('hashchange',navigate);window.removeEventListener('popstate',navigate)}
  },[])
  useEffect(()=>{
    if(!user)return
    let alive=true
    const refresh=async()=>{
      try{
        const {user:next}=await request('me')
        if(alive&&(next?.role!==user.role||next?.permissions!==user.permissions))setUser(next)
      }catch{}
    }
    const timer=setInterval(refresh,15000)
    window.addEventListener('focus',refresh)
    return ()=>{alive=false;clearInterval(timer);window.removeEventListener('focus',refresh)}
  },[user?.id,user?.role,user?.permissions])
  async function logout(){try{await request('logout',{});edit(false);manage(false);setUser(null);go('home',true)}catch(e){setError(message(e))}}
  const board=page==='records'||page.startsWith('records/')||page==='new'
  const chatPage=page==='chats'||page.startsWith('chats/')
  const activeChat=chatPage?page.split('/')[1]:null
  const inbox=useInbox(user?.nickname&&boardAccess(user)?user.id:null,activeChat)
  const home=page==='home'||(user&&!board&&!chatPage)
  if(mailLink)return <div className="page"><AccountMail action={mailLink[1]} code={mailLink[2]} onLogin={()=>{setMailLink(null);go('login',true)}}/></div>
  return <div className={home?'page landing':'page'}>
    <header className="row">
      <button className="brand" aria-label="ADAM — на главную" onClick={()=>go('home')}><img src="/logo.svg?v=cap" width="44" height="44" alt=""/>ADAM</button>
      {user?<div className="account">
        {user.nickname&&boardAccess(user)&&(chatPage?<button className="chat-link" title="Каталог записей" aria-label="Каталог записей" onClick={()=>go('records')}><LibraryBig/><span>Каталог записей</span></button>:<ChatLink go={go} unread={inbox.unread} requests={inbox.requests}/>)}
        {home&&user.role==='admin'&&<button className="secondary manage-home" title="Панель администратора" aria-label="Панель администратора" onClick={()=>manage(true)}><ShieldCheck/><span>Панель администратора</span></button>}
        <button className="profile-link" title="Мой профиль" aria-label="Мой профиль" onClick={()=>edit(true)}><Avatar user={user}/><span>{user.nickname||'Мой профиль'}<small>{names[roleOf(user)]}</small></span></button>
        <button className="icon" onClick={logout} title="Выйти" aria-label="Выйти"><LogOut/></button></div>:
        <div className="guest-nav">
          <button className="help" aria-label="Как это работает" onClick={()=>show(true)}><CircleHelp/><span>Как это работает</span></button>
          {home&&<><button className="sign-in" onClick={()=>go('login')}>Войти</button><button className="primary" onClick={()=>go('register')}>Регистрация</button></>}
        </div>}
    </header>
    {error&&<div role="alert">{error} <button onClick={()=>setError('')}>Закрыть</button></div>}
    {user&&(!user.nickname||editing)&&<ProfileForm user={user} close={()=>edit(false)} saved={next=>{setUser(next);edit(false)}}/>}
    {user?.nickname&&!boardAccess(user)&&<Waiting update={setUser}/>}
    {home&&(!user||(user.nickname&&boardAccess(user)))&&<Home go={go} user={user}>
      {user&&<Board recent key={user.id+':'+user.role+':'+user.permissions} user={user} setUser={setUser} go={go} editProfile={()=>edit(true)}/>}
    </Home>}
    {user?.nickname&&boardAccess(user)&&chatPage&&<Chats key={user.id} user={user} selected={activeChat} go={go} inbox={inbox}/>}
    {user?.nickname&&boardAccess(user)&&board&&<Board initial={page.split('/')[1]||''} go={go} key={user.role+':'+user.permissions} user={user} setUser={setUser} editProfile={()=>edit(true)} create={page==='new'} showBoard={()=>go('records',true)}/>}
    {!user&&!home&&<Auth key={page} signedIn={sync} initialLogin={page!=='register'} intent={board?page:null}/>}
    {members&&user?.role==='admin'&&<Members user={user} close={()=>manage(false)}/>}
    {help&&<Help close={()=>show(false)}/>}
    <aside className="message-alerts" aria-label="Уведомления о сообщениях" aria-live="polite">
      {inbox.alerts.filter(r=>r.id!==activeChat).map(room=><MessageNotice key={room.incomingId} room={room} go={go} dismiss={inbox.dismiss}/>)}
    </aside>
  </div>
}
createRoot(document.getElementById('root')).render(<App/>)
