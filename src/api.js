import {categoryScope} from './tree.js'
import {social,socialPaths,counters} from './social-api.js'
import {can,boardAccess,effectiveMask} from './access.js'
import {initializeSchool} from './curriculum.js'
import {attachmentError,maxBytes,fileLimit} from './files.js'
import {cleanNick,validNick,nickHint} from './nickname.js'
import {hasMail,validEmail,sendLink} from './mail.js'
const bytes = s=>new TextEncoder().encode(s)
const hex = data=>Array.from(new Uint8Array(data),v=>v.toString(16).padStart(2,'0')).join('')
const random = ()=>hex(crypto.getRandomValues(new Uint8Array(32)))
const digest = async s=>hex(await crypto.subtle.digest('SHA-256',bytes(s)))
async function derive(password,salt){
  const key=await crypto.subtle.importKey('raw',bytes(password),'PBKDF2',false,['deriveBits'])
  const data=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:bytes(salt),iterations:100000},key,256)
  return hex(data)
}
function matches(a,b){
  let diff=a.length^b.length
  for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i)
  return diff===0
}
const reply=(body,status=200,headers={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}})
const fail=(msg,status=400)=>reply({error:msg},status)
const forbidden=()=>fail('Нет прав на это действие.',403)
const string=value=>typeof value==='string'?value.trim():''
const week=604800
export async function api(req,db,bucket,env={},ctx){
  const url=new URL(req.url),path=url.pathname.slice(5), now=Date.now()
  const sql=(q,...args)=>args.length?db.prepare(q).bind(...args):db.prepare(q)
  const sid=req.headers.get('X-Adam-Session')
  const token=sid && /^[a-f0-9]{64}$/.test(sid)?await digest(sid):null
  const post=req.method==='POST'
  const multipart=post&&['publish','edit'].includes(path)&&req.headers.get('content-type')?.startsWith('multipart/form-data;')
  if(post && (req.headers.get('X-Adam')!=='1'||(!multipart&&!req.headers.get('content-type')?.startsWith('application/json'))||req.headers.get('Sec-Fetch-Site')==='cross-site'))return forbidden()
  if(!post&&req.method!=='GET')return fail('Метод не поддерживается.',405)
  let data={}
  if(post&&!multipart){
    if(Number(req.headers.get('Content-Length'))>(path==='profile'?212000:100000))return fail('Слишком много данных.')
    data=await req.json().catch(()=>null)
    if(!data||typeof data!=='object')return fail('Проверьте данные.')
  }
  const mailReady=hasMail(env)
  async function allowedMail(key,limit,window){
    const row=await sql(`INSERT INTO limits(key,until,count) VALUES (?,?,1)
      ON CONFLICT(key) DO UPDATE SET count=CASE WHEN until<=? THEN 1 ELSE count+1 END,
      until=CASE WHEN until<=? THEN excluded.until ELSE until END RETURNING count`,
      await digest('mail:'+key),now+window,now,now).first()
    return row.count<=limit
  }
  async function issueLink(person,email,purpose){
    const code=random(),hash=await digest(code)
    await db.batch([sql('DELETE FROM email_links WHERE expires<=?',now),
      sql('INSERT INTO email_links(token,person,purpose,expires) VALUES (?,?,?,?)',
        hash,person,purpose,now+(purpose==='verify'?86400000:1800000))])
    try{await sendLink(env,email,purpose,code);return true}
    catch{
      await sql('DELETE FROM email_links WHERE token=?',hash).run()
      console.error('ADAM mail delivery failed',purpose)
      return false
    }
  }
  if(post&&['forgot','resend'].includes(path)){
    const email=string(data.email).toLowerCase()
    if(!validEmail(email))return fail('Введите корректную электронную почту.')
    if(!mailReady)return fail('Отправка писем ещё не настроена. Обратитесь к администратору ADAM.',503)
    if(!await allowedMail('ip:'+ (req.headers.get('cf-connecting-ip')||'local'),20,600000))return fail('Слишком много запросов. Попробуйте через 10 минут.',429)
    const purpose=path==='forgot'?'reset':'verify'
    if(await allowedMail(purpose+':'+email,1,60000)&&await allowedMail('address:'+email,6,3600000)){
      const deliver=async()=>{
        const account=await sql('SELECT id,verify_pending FROM users WHERE email=?',email).first()
        if(account&&(purpose==='reset'||account.verify_pending))await issueLink(account.id,email,purpose)
      }
      if(ctx?.waitUntil)ctx.waitUntil(deliver())
      else await deliver()
    }
    return reply({ok:true})
  }
  if(post&&['verify','reset'].includes(path)){
    const invalid=()=>fail('Ссылка недействительна или устарела. Запросите новое письмо.')
    if(typeof data.token!=='string'||!/^[a-f0-9]{64}$/.test(data.token))return invalid()
    const hash=await digest(data.token)
    const link=await sql(`SELECT u.id,u.salt,u.password,u.verify_pending FROM email_links l JOIN users u ON u.id=l.person
      WHERE l.token=? AND l.purpose=? AND l.expires>?`,hash,path,now).first()
    if(!link)return invalid()
    const password=data.password
    if(typeof password!=='string'||Array.from(password).length<8||password.length>256)return fail('Пароль должен содержать от 8 до 256 символов.')
    if(path==='verify'){
      if(!link.verify_pending)return invalid()
      if(!await allowedMail('verify-attempt:'+hash,10,600000))return fail('Попробуйте через 10 минут.',429)
      if(!matches(await derive(password,link.salt),link.password))return fail('Введите пароль, который вы указали при регистрации.')
    }
    const salt=path==='reset'?random():link.salt
    const passwordHash=path==='reset'?await derive(password,salt):link.password
    const operations=[sql(`UPDATE users SET salt=?,password=?,verify_pending=0 WHERE id=? AND salt=?
      AND EXISTS(SELECT 1 FROM email_links WHERE token=? AND person=users.id AND purpose=? AND expires>?)`,
      salt,passwordHash,link.id,link.salt,hash,path,Date.now())]
    if(path==='reset')operations.push(sql('DELETE FROM sessions WHERE user=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND salt=?)',link.id,link.id,salt))
    operations.push(sql('DELETE FROM email_links WHERE person=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND salt=?)',link.id,link.id,salt))
    const [changed]=await db.batch(operations)
    return (changed.meta?.changes??changed.changes)?reply({ok:true}):invalid()
  }
  if(post&&['register','login'].includes(path)){
    const email=string(data.email).toLowerCase(),password=data.password
    if(!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)||email.length>254)return fail('Введите корректную электронную почту.')
    if(typeof password!=='string'||Array.from(password).length<8||password.length>256)return fail('Пароль должен содержать от 8 до 256 символов.')
    const key=await digest(path+'|'+(req.headers.get('cf-connecting-ip')||'local')+'|'+email)
    const limit=await sql('INSERT INTO limits (key,until,count) VALUES (?,?,1) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN until<=? THEN 1 ELSE count+1 END, until=CASE WHEN until<=? THEN excluded.until ELSE until END RETURNING count',key,now+600000,now,now).first()
    if(limit.count>12)return fail('Слишком много попыток. Попробуйте через 10 минут.',429)
    if(path==='register'){
      if(!validEmail(email))return fail('Введите корректную электронную почту.')
      const nickname=cleanNick(data.nickname)
      if(!validNick(nickname))return fail(nickHint)
      if(mailReady&&!await allowedMail('ip:'+(req.headers.get('cf-connecting-ip')||'local'),20,600000))return fail('Слишком много запросов. Попробуйте через 10 минут.',429)
      const salt=random(), hash=await derive(password,salt)
      const created=await sql("INSERT INTO users (email,nickname,nick_key,salt,password,role,created,verify_pending) SELECT ?,?,?,?,?,CASE WHEN EXISTS(SELECT 1 FROM users) THEN 'reader' ELSE 'admin' END,?,? WHERE true ON CONFLICT DO NOTHING RETURNING id",email,nickname,nickname.toLowerCase(),salt,hash,now,Number(mailReady)).first()
      if(!created)return fail('Такая почта или ник уже зарегистрированы.',409)
      if(mailReady)return reply({ok:true,verify:true,sent:await issueLink(created.id,email,'verify')},201)
      return reply({ok:true},201)
    }
    const user=await sql('SELECT id,password,salt,verify_pending FROM users WHERE email=?',email).first()
    const candidate=await derive(password,user?.salt||random())
    if(!user||!matches(candidate,user.password))return fail('Неверная почта или пароль.',401)
    if(user.verify_pending)return reply({error:'Подтвердите почту по ссылке из письма.',verify:true},403)
    const value=random()
    const [,,signed]=await db.batch([sql('DELETE FROM sessions WHERE expires<=? OR token=?',now,token),
      sql('DELETE FROM limits WHERE until<=? OR key=?',now,key),
      sql('INSERT INTO sessions (token,user,expires) SELECT ?,id,? FROM users WHERE id=? AND salt=? AND verify_pending=0',await digest(value),now+week*1000,user.id,user.salt)])
    if(!(signed.meta?.changes??signed.changes))return fail('Повторите вход.',401)
    return reply({ok:true,session:value})
  }
  if(post&&path==='logout'){
    if(token)await sql('DELETE FROM sessions WHERE token=?',token).run()
    return reply({ok:true})
  }
  const user=token?await sql('SELECT id,email,role,permissions,nickname,bio,avatar FROM users JOIN sessions ON users.id=sessions.user WHERE token=? AND expires>?',token,now).first():null
  if(!post&&path==='me')return reply({user})
  if(!user)return fail('Войдите в аккаунт.',401)
  if(post&&path==='profile'){
    const nickname=cleanNick(data.nickname),bio=string(data.bio)
    if(!validNick(nickname))return fail(nickHint)
    if(bio.length>1000)return fail('Раздел «О себе» вмещает до 1000 символов.')
    const nickKey=nickname.toLowerCase()
    let avatar=user.avatar
    if(data.photo===null)avatar=null
    else if(data.photo!==undefined){
      if(typeof data.photo!=='string'||data.photo.length>200000||!data.photo.startsWith('data:image/jpeg;base64,'))return fail('Выберите другое фото.')
      let jpg
      try{jpg=Uint8Array.from(atob(data.photo.slice(23)),c=>c.charCodeAt(0))}catch{return fail('Не удалось прочитать фото.')}
      if(jpg.length<100||jpg[0]!==255||jpg[1]!==216||jpg[2]!==255||jpg.at(-2)!==255||jpg.at(-1)!==217)return fail('Выберите другое фото.')
      avatar=crypto.randomUUID()+'.jpg'
      await bucket.put(avatar,jpg,{httpMetadata:{contentType:'image/jpeg'}})
    }
    let updated
    try{
      updated=await sql('UPDATE OR IGNORE users SET nickname=?,nick_key=?,bio=?,avatar=? WHERE id=? AND avatar IS ? RETURNING id,email,role,permissions,nickname,bio,avatar',nickname,nickKey,bio,avatar,user.id,user.avatar).first()
    }finally{
      if(!updated&&avatar&&avatar!==user.avatar)await bucket.delete(avatar).catch(()=>{})
    }
    if(!updated)return fail('Ник занят или профиль изменился. Проверьте данные.',409)
    if(user.avatar&&avatar!==user.avatar)await bucket.delete(user.avatar).catch(()=>{})
    return reply({user:updated})
  }
  if(!post&&['avatar','profile'].includes(path)&&Number(url.searchParams.get('id'))!==user.id&&!can(user,'read'))return forbidden()
  if(!post&&path==='profile'){
    const profile=await sql('SELECT id,nickname,bio,avatar,role FROM users WHERE id=?',Number(url.searchParams.get('id'))||0).first()
    return profile?reply({profile}):fail('Профиль не найден.',404)
  }
  if(!post&&path==='avatar'){
    const owner=await sql('SELECT avatar FROM users WHERE id=?',Number(url.searchParams.get('id'))||0).first()
    if(!owner?.avatar||url.searchParams.get('v')!==owner.avatar)return fail('Фото не найдено.',404)
    const photo=await bucket.get(owner.avatar)
    return photo?new Response(photo.body,{headers:{'Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'}}):fail('Фото не найдено.',404)
  }
  const admin=user.role==='admin'
  if(!post&&path==='members'&&admin){
    const members=await sql("SELECT id,email,role,permissions,nickname,avatar,(SELECT until FROM limits l WHERE l.key='chat-mute:'||users.id) chatMuteUntil,id=(SELECT MIN(id) FROM users) AS founder FROM users ORDER BY role='pending' DESC,id DESC").all()
    return reply({members:members.results})
  }
  if(post&&path==='access'&&admin&&Number.isSafeInteger(data.id)){
    let role=data.role??(typeof data.allow==='boolean'?(data.allow?'teacher':'pending'):null)
    if(role==='member')role='teacher'
    if(!['pending','reader','teacher','admin','custom'].includes(role))return fail('Выберите роль.')
    let permissions=null
    if(role==='custom'){
      if(!Number.isInteger(data.permissions)||data.permissions<0||data.permissions>511)return fail('Проверьте права.')
      permissions=effectiveMask(data.permissions)
      if(!permissions){role='pending';permissions=null}
    }
    const updated=await sql("UPDATE users SET role=?,permissions=? WHERE id=? AND id!=? AND id!=(SELECT MIN(id) FROM users) AND EXISTS (SELECT 1 FROM users WHERE id=? AND role='admin') RETURNING id",role,permissions,data.id,user.id,user.id).first()
    return updated?reply({ok:true}):forbidden()
  }
  if(post&&path==='chat-mute'&&admin&&Number.isSafeInteger(data.id)){
    const minutes=Number(data.minutes)
    if(!Number.isInteger(minutes)||minutes<0||minutes>43200)return fail('Укажите срок ограничения от 0 до 43200 минут.')
    const target=await sql('SELECT id FROM users WHERE id=? AND id!=? AND id!=(SELECT MIN(id) FROM users)',data.id,user.id).first()
    if(!target)return forbidden()
    const key='chat-mute:'+data.id
    if(minutes===0)await sql('DELETE FROM limits WHERE key=?',key).run()
    else await sql('INSERT INTO limits(key,until,count) VALUES (?,?,0) ON CONFLICT(key) DO UPDATE SET until=excluded.until,count=0',key,now+minutes*60000).run()
    return reply({ok:true,until:minutes?now+minutes*60000:null})
  }
  if(!boardAccess(user))return forbidden()
  if(socialPaths.has(path))return social({db,sql,user,data,url,path,post,now,reply,fail,forbidden,string})
  if(['category','delete-category','preference','records','publish','edit','categorize'].includes(path))await initializeSchool(db)
  const branch='WITH RECURSIVE tree(id) AS (SELECT id FROM categories WHERE id=? UNION ALL SELECT c.id FROM categories c JOIN tree t ON c.parent=t.id) SELECT id FROM tree'
  if(post&&path==='delete-category'){
    if(!can(user,'removeCategory'))return forbidden()
    const {id,target}=data
    if(!Number.isSafeInteger(id)||id<=0)return fail('Нельзя удалить класс.')
    const source=await sql('SELECT name FROM categories WHERE id=?',id).first()
    if(!source)return fail('Категория уже удалена.',404)
    const hasPosts=await sql('SELECT 1 FROM records WHERE category IN ('+branch+') LIMIT 1',id).first()
    if(hasPosts&&!target)return fail('Здесь есть записи. Выберите другую папку для переноса или переместите записи вручную.',409)
    const actions=[]
    if(target!=null){
      if(!can(user,'editOthers'))return forbidden()
      if(!Number.isSafeInteger(target)||target<1||!await sql('SELECT 1 FROM categories WHERE id=? AND topics_only=0 AND id NOT IN ('+branch+')',target,id).first())return fail('Для переноса выберите папку за пределами удаляемой ветки.')
      actions.push(sql('UPDATE records SET category=?,revision=revision+1 WHERE category IN ('+branch+')',target,id))
    }
    actions.push(sql('DELETE FROM categories WHERE id IN ('+branch+')',id))
    try{await db.batch(actions)}catch{return fail('Не удалось удалить категорию. Обновите список и проверьте вложенные записи.',409)}
    return reply({ok:true})
  }
  if(post&&path==='category'){
    if(!can(user,'categories'))return forbidden()
    const name=string(data.name).normalize('NFC').replace(/\s+/gu,' ')
    const normalized=name.toLowerCase(), caption=string(data.caption)
    if(!name||name.length>60||caption.length>180)return fail('Укажите название до 60 символов и подпись до 180 символов.')
    if(['без категории','все записи','каталог записей'].includes(normalized))return fail('Это название используется для фильтра. Выберите другое.')
    const creating=data.id==null
    if(!creating&&(!Number.isSafeInteger(data.id)||data.id<=0))return fail('Классы нельзя переименовать.')
    let parent=data.parent??null
    if(!creating){
      const current=await sql('SELECT parent FROM categories WHERE id=?',data.id).first()
      if(!current)return fail('Категория не найдена.',404)
      if(data.parent!==undefined&&data.parent!==current.parent)return fail('Родительскую категорию менять нельзя.')
      parent=current.parent
    }
    const container=Number.isSafeInteger(parent)&&await sql('SELECT topics_only FROM categories WHERE id=?',parent).first()
    if(!container)return fail('Родительская категория не найдена.')
    if(!container.topics_only)return fail('Создайте тему в разделе над папкой для записей.')
    const key=parent+'\n'+normalized
    let category
    if(creating){
      const folder=parent>0&&data.folder===true
      const actions=[sql('INSERT INTO categories(name,normalized,caption,parent,topics_only) VALUES (?,?,?,?,?)',name,key,caption,parent,Number(!folder))]
      if(!folder)actions.push(sql(`INSERT INTO categories(name,normalized,parent)
        SELECT 'ADAM',id||char(10)||'adam',id FROM categories WHERE normalized=?`,key))
      try{await db.batch(actions)}
      catch(e){
        if(!/UNIQUE constraint/i.test(e.message))throw e
        return fail('Такое название уже занято.',409)
      }
      category=await sql('SELECT id,name,caption,parent,topics_only AS topicsOnly FROM categories WHERE normalized=?',key).first()
    }else{
      category=await sql('UPDATE OR IGNORE categories SET name=?,normalized=?,caption=? WHERE id=? RETURNING id,name,caption,parent,topics_only AS topicsOnly',name,key,caption,data.id).first()
    }
    if(!category)return fail('Такое название уже занято или категория недоступна.',409)
    return reply({category},creating?201:200)
  }
  if(post&&path==='preference'){
    const {category,field,value}=data
    if(!Number.isSafeInteger(category)||!['favorite','hidden'].includes(field)||typeof value!=='boolean')return fail('Проверьте настройки категории.')
    const saved=await sql(`INSERT INTO category_preferences(person,category,${field})
      SELECT ?,id,? FROM categories WHERE id=?
      ON CONFLICT(person,category) DO UPDATE SET ${field}=excluded.${field}
      RETURNING category,favorite,hidden`,user.id,Number(value),category).first()
    return saved?reply(saved):fail('Категория не найдена.',404)
  }
  if(!post&&path==='records'){
    const before=Number(url.searchParams.get('before'))||Number.MAX_SAFE_INTEGER
    const filter=url.searchParams.get('category'),recent=url.searchParams.has('recent')
    const limit=recent?5:20
    const params=[before]
    let where='r.id<?'
    if(!can(user,'read')){where+=' AND r.author=?';params.push(user.id)}
    if(filter){
      if(!Number.isSafeInteger(Number(filter))||Number(filter)<1)return fail('Выберите предмет.')
      where+=' AND r.category=?'
      params.push(Number(filter))
    }
    const {results:categories}=await sql(`SELECT c.id,c.name,c.caption,c.parent,c.topics_only AS topicsOnly,COALESCE(p.hidden,0) hidden,COALESCE(p.favorite,0) favorite
      FROM categories c LEFT JOIN category_preferences p ON p.category=c.id AND p.person=?
      ORDER BY CASE WHEN c.id<0 THEN -c.id ELSE 12 END,c.id`,user.id).all()
    const {hidden,favorites}=categoryScope(categories)
    if(hidden.size){
      where+=' AND r.category NOT IN (SELECT value FROM json_each(?))'
      params.push(JSON.stringify([...hidden]))
    }
    if(recent&&favorites.size){
      where+=' AND r.category IN (SELECT value FROM json_each(?))'
      params.push(JSON.stringify([...favorites]))
    }
    const overview=filter&&categories.some(c=>c.id===Number(filter)&&c.topicsOnly)
    const list=overview||url.searchParams.has('catalog')?{results:[]}:await sql("SELECT r.*,u.nickname AS name,u.role AS authorRole,u.avatar FROM records r JOIN users u ON u.id=r.author WHERE "+where+" ORDER BY r.id DESC LIMIT ?",...params,limit+1).all()
    return reply({records:await counters(sql,list.results.slice(0,limit).map(r=>({...r,attachments:JSON.parse(r.attachments)})),user),categories,more:list.results.length>limit,user})
  }
  if(!post&&path==='download'){
    if(!can(user,'download'))return forbidden()
    const id=Number(url.searchParams.get('id'))
    if(!Number.isSafeInteger(id))return fail('Не указана запись.')
    const row=await sql('SELECT attachments FROM records WHERE id=? AND (author=? OR ?=1)',id,user.id,Number(can(user,'read'))).first()
    const file=row&&JSON.parse(row.attachments).find(f=>f.key===url.searchParams.get('key'))
    if(!file)return fail('Вложение не найдено.',404)
    const object=await bucket.get(file.key)
    if(!object)return fail('Файл недоступен.',404)
    const encoded=encodeURIComponent(file.name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16))
    return new Response(object.body,{headers:{
      'Content-Disposition':"attachment; filename*=UTF-8''"+encoded,
      'Content-Type':'application/octet-stream','Cache-Control':'private, no-store',
      'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"
    }})
  }
  async function discard(files){
    await Promise.allSettled(files.map(f=>bucket.delete(f.key)))
  }
  if(post&&['publish','edit','categorize'].includes(path)){
    if(path==='publish'?!can(user,'publish'):!can(user,'editOwn')&&!can(user,'editOthers'))return forbidden()
    const sameRights='EXISTS (SELECT 1 FROM users WHERE id=? AND role=? AND permissions IS ?)'
    const check=[user.id,user.role,user.permissions]
    let uploads=[]
    if(multipart){
      if(Number(req.headers.get('Content-Length'))>maxBytes+150000)return fail(fileLimit+'.',413)
      try{
        const form=await req.formData()
        data=JSON.parse(form.get('record'))
        uploads=form.getAll('files')
        if(!data||typeof data!=='object'||uploads.some(file=>typeof file==='string'))return fail('Некорректные данные записи.')
      }catch{return fail('Не удалось прочитать вложения. Проверьте размер файлов.')}
    }
    const category=data.category??null
    const destination=Number.isSafeInteger(category)&&category>0&&await sql('SELECT topics_only FROM categories WHERE id=? AND parent IS NOT NULL',category).first()
    if(destination?.topics_only)return fail('Выберите тему и откройте папку для публикации.')
    if(!destination)return fail('Выберите существующую категорию в нужном классе.')
    if(path==='categorize'){
      if(!Number.isSafeInteger(data.id)||data.category===undefined)return fail('Выберите запись и категорию.')
      const updated=await sql('UPDATE records SET category=?,revision=revision+1 WHERE id=? AND ((author=? AND ?=1) OR (author!=? AND ?=1)) AND '+sameRights+' RETURNING id',category,data.id,user.id,Number(can(user,'editOwn')),user.id,Number(can(user,'editOthers')),...check).first()
      return updated?reply({ok:true}):forbidden()
    }
    const editing=path==='edit'
    let prior=[]
    if(editing){
      if(!Number.isSafeInteger(data.id)||!Number.isSafeInteger(data.revision))return fail('Откройте запись заново.')
      const record=await sql('SELECT author,revision,attachments FROM records WHERE id=?',data.id).first()
      if(!record||!can(user,record.author===user.id?'editOwn':'editOthers'))return forbidden()
      if(record.revision!==data.revision)return fail('Запись уже изменена. Обновите список и откройте её заново.',409)
      prior=JSON.parse(record.attachments)
    }
    const retain=data.keep??prior.map(f=>f.key)
    if(!Array.isArray(retain)||retain.some(key=>!prior.some(f=>f.key===key)))return fail('Проверьте список вложений.')
    const kept=prior.filter(f=>retain.includes(f.key))
    const invalid=attachmentError([...kept,...uploads])
    if(invalid)return fail(invalid)
    const title=string(data.title),body=string(data.body)
    if(!title||title.length>120||body.length>10000||(!body&&!kept.length&&!uploads.length))return fail('Укажите название и добавьте текст или файл.')
    const added=[]
    let updated
    try{
      for(const file of uploads){
        const entry={key:crypto.randomUUID()+'.bin',name:file.name.replace(/[\u0000-\u001f\u007f/\\\u202a-\u202e\u2066-\u2069]/g,'_'),size:file.size}
        added.push(entry)
        await bucket.put(entry.key,await file.arrayBuffer(),{httpMetadata:{contentType:'application/octet-stream'}})
      }
      const attachments=JSON.stringify([...kept,...added])
      updated=editing
        ?await sql("UPDATE records SET title=?,body=?,category=?,attachments=?,edited=?,revision=revision+1 WHERE id=? AND revision=? AND "+sameRights+" RETURNING id",title,body,category,attachments,Date.now(),data.id,data.revision,...check).first()
        :await sql("INSERT INTO records (author,title,body,created,category,attachments) SELECT id,?,?,?,?,? FROM users WHERE id=? AND role=? AND permissions IS ? RETURNING id",title,body,now,category,attachments,...check).first()
    }finally{
      if(!updated)await discard(added)
    }
    if(!updated)return fail('Права или запись изменились. Обновите список.',409)
    await discard(prior.filter(f=>!retain.includes(f.key)))
    return reply({ok:true,id:updated.id},editing?200:201)
  }
  if(post&&path==='remove'&&Number.isInteger(data.id)){
    const deleted=await sql('DELETE FROM records WHERE id=? AND ((author=? AND ?=1) OR (author!=? AND ?=1)) RETURNING attachments',data.id,user.id,Number(can(user,'deleteOwn')),user.id,Number(can(user,'deleteOthers'))).first()
    if(!deleted)return forbidden()
    await discard(JSON.parse(deleted.attachments))
    return reply({ok:true})
  }
  return forbidden()
}
