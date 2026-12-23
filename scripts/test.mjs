import {test} from 'node:test'
import assert from 'node:assert/strict'
import {localDb} from './local-db.mjs'
import worker from '../dist/server/index.js'
const env={DB:localDb()}
async function folderId(sender,parent=1){
  const {categories}=await sender('records?catalog=1')
  const folder=categories.find(c=>c.parent===parent&&c.name==='ADAM'&&!c.topicsOnly)
  assert.ok(folder,'Expected an ADAM folder under '+parent)
  return folder.id
}
const client=()=>{
 let session=''
 return async(path,data,status=200)=>{
   const response=await worker.fetch(new Request('https://example.test/api/'+path,{method:data?'POST':'GET',headers:{'X-Adam-Session':session,'content-type':'application/json','x-adam':'1'},body:JSON.stringify(data)}),env)
   const result=await response.json()
   assert.equal(response.status,status,path+' '+JSON.stringify(result))
   assert.equal(response.headers.has('set-cookie'),false)
   if(path==='login' && response.ok)session=result.session
   return result
 }
}
test('Registration, login, member approval, publishing, revocation and logout',async()=>{
 const owner=client(), member=client()
 const password='пароль12'
 const a={nickname:'Первый',email:'one@example.test',password},b={nickname:'Второй',email:'two@example.test',password}
 await owner('register',{...a,password:'1234567'},400)
 await owner('register',{...a,email:'bad'},400)
 await owner('register',a,201)
 assert.equal((await owner('me')).user,null)
 await owner('register',a,409)
 await owner('login',{...a,password:'notright'},401)
 await owner('login',a)
 assert.equal((await owner('me')).user.role,'admin')
 await member('register',b,201)
 await member('records',undefined,401)
 await member('login',b)
 const {user}=await member('me')
  assert.equal(user.role,'reader')
  assert.equal((await member('records?catalog=1')).user.role,'reader')
 const data={category:await folderId(owner),title:'Планы',body:'Новый текст\nСтрока 2'}
 await member('publish',data,403)
 await member('members',undefined,403)
 await owner('access',{id:user.id,allow:true})
 await member('publish',{...data,title:' '},400)
 await member('publish',data,201)
 const {records}=await owner('records')
 assert.equal(records.length,1)
 assert.equal(records[0].body,data.body)
 assert.equal(records[0].title,data.title)
 assert.equal(records[0].author,user.id)
 await owner('access',{id:user.id,allow:false})
 await member('publish',data,403)
 await owner('remove',{id:records[0].id})
 await member('records',undefined,403)
 assert.equal((await owner('records')).records.length,0)
 await member('logout',{})
 assert.equal((await member('me')).user,null)
})
test('All application assets served',async()=>{
 for(const route of ['/','/app.js','/style.css','/art.svg','/logo.svg','/latin.woff2','/cyrillic.woff2']){
   const response=await worker.fetch(new Request('https://example.test'+route),env)
   assert.equal(response.status,200)
   assert.ok((await response.arrayBuffer()).byteLength>100)
 }
})

import { createClient } from '../src/client.js'
for (const blocked of [true,false]) {
 test('Cookie-free client, browser storage '+(blocked?'blocked':'available'),async()=>{
  const db={DB:localDb()}
  const saved=new Map()
  const browser={get sessionStorage(){
    if(blocked)throw new DOMException('Storage disabled','SecurityError')
    return {getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)}
  }}
  const send=async(path,options)=>{
    const req=new Request('https://example.test'+path,{...options,credentials:'omit'})
    assert.equal(req.headers.has('cookie'),false)
    const response=await worker.fetch(req,db)
    assert.equal(response.headers.has('set-cookie'),false)
    return response
  }
  const account={nickname:'Админ',email:'admin@example.test',password:'тест1234'}
  const request=createClient(browser,send)
  await request('register',account)
  await request('login',account)
  assert.equal((await request('me')).user.role,'admin')
  await request('publish',{category:await folderId(request),title:'ADAM',body:'Без cookie'})
  assert.equal((await request('records')).records[0].body,'Без cookie')
  const reload=createClient(browser,send)
  assert.equal(Boolean((await reload('me')).user),!blocked)
  await request('logout',{})
  assert.equal((await reload('me')).user,null)
  assert.equal(saved.size,0)
 })
}
test('Branding',async()=>{
 const text=async route=>(await worker.fetch(new Request('https://example.test'+route),env)).text()
 assert.match(await text('/'),/<title>ADAM/)
 const js=await text('/app.js')
 assert.match(js,/ADAM/)
 assert.doesNotMatch(js,/sloy_sid|X-Sloy|Слой/i)
})

test('Categories, captions, access control, record assignment and filtering',async()=>{
  const db={DB:localDb()}
  const send=async(path,options)=>worker.fetch(new Request('https://example.test'+path,options),db)
  const account=async email=>{
    const client=createClient({},send)
    const credentials={email,nickname:email.split('@')[0],password:'пример123'}
    await client('register',credentials)
    await client('login',credentials)
    return client
  }
  const admin=await account('admin@board.test'),writer=await account('writer@board.test')
  const note={category:await folderId(admin),title:'План',body:'Текст'}
  await admin('publish',note)
  const old=(await admin('records')).records[0]
  assert.equal(old.category,note.category)
  const fields={parent:-1,name:'Допматем',caption:'Лекции и упражнения'}
  await assert.rejects(writer('category',fields),/Нет прав/)
  await assert.rejects(admin('category',{name:'  '}),/название/)
  const {category}=await admin('category',fields)
  const destination=await folderId(admin,category.id)
  assert.equal(category.caption,fields.caption)
  await assert.rejects(admin('category',{name:'  допматем ',parent:-1}),/занято/)
  const id=(await writer('me')).user.id
  await admin('access',{id,allow:true})
  await assert.rejects(writer('category',{...fields,id:category.id,name:'Физика'}),/Нет прав/)
  await assert.rejects(writer('categorize',{id:old.id,category:destination}),/Нет прав/)
  await assert.rejects(writer('publish',{...note,category:999}),/существующую/)
  await writer('publish',{...note,category:destination})
  const filtered=await writer('records?category='+destination)
  assert.equal(filtered.records.length,1)
  assert.equal(filtered.records[0].author,id)
  await assert.rejects(admin('records?category=none'),/Выберите предмет/)
  await admin('categorize',{id:old.id,category:destination})
  await admin('category',{id:category.id,name:'Алгебра',caption:'Задания к уроку'})
  const result=await writer('records?category='+destination)
  assert.equal(result.records.length,2)
  assert.equal(result.categories.find(c=>c.id===category.id).name,'Алгебра')
  assert.equal(result.categories.find(c=>c.id===category.id).caption,'Задания к уроку')
  await assert.rejects(writer('categorize',{id:filtered.records[0].id,category:null}),/существующую/)
  await writer('categorize',{id:filtered.records[0].id,category:note.category})
  assert.equal((await writer('records?category='+note.category)).records.length,1)
  await admin('access',{id,allow:false})
  await assert.rejects(writer('categorize',{id:filtered.records[0].id,category:destination}),/Нет прав/)
  await assert.rejects(writer('records?category='+destination),/Нет прав/)
  assert.equal((await admin('records?category='+destination)).records[0].title,note.title)
})
test('Cap favicon and header share the same updated asset',async()=>{
 const fetchText=async path=>(await worker.fetch(new Request('https://example.test'+path),env)).text()
 assert.match(await fetchText('/'),/href="\/logo.svg\?v=cap"/)
 assert.match(await fetchText('/app.js'),/logo.svg\?v=cap/)
 assert.match(await fetchText('/logo.svg?v=cap'),/Академическая шапочка ADAM/)
})

import {flattenCategories,ancestors} from '../src/tree.js'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'

function isolatedBoard(){
  const files=new Map()
  const db={DB:localDb(),BUCKET:{
    async put(key,value){files.set(key,value)},
    async get(key){return files.has(key)?{body:files.get(key)}:null},
    async delete(key){files.delete(key)}
  }}
  const client=()=>createClient({},async(path,options)=>worker.fetch(new Request('https://example.test'+path,options),db))
  return {client,files,db}
}
test('Required unique nicknames, profile privacy and photo lifecycle',async()=>{
  const {client,files}=isolatedBoard()
  const first=client(),second=client(),password='подсолнух'
  const a={email:'a@example.test',nickname:'Саша',password}
  const b={email:'b@example.test',nickname:'Кот-2',password}
  await assert.rejects(first('register',{...a,nickname:undefined}),/ник/)
  await assert.rejects(first('register',{...a,nickname:'   '}),/ник/)
  await first('register',a)
  await first('login',a)
  await assert.rejects(second('register',{...b,nickname:'САША'}),/зарегистрированы/)
  await second('register',b)
  await second('login',b)
  await assert.rejects(second('profile',{nickname:a.nickname}),/занят/)
  await assert.rejects(second('profile',{nickname:b.nickname,photo:'not-an-image'}),/фото/)
  const photo='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAAIAAgDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAVAQEBAAAAAAAAAAAAAAAAAAAGCf/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AD3VTB3/2Q=='
  const {user}=await second('profile',{id:1,nickname:'Котик',bio:'Люблю книги',photo})
  const secondId=(await second('me')).user.id
  assert.equal(user.id,secondId)
  assert.equal((await first('me')).user.nickname,a.nickname)
  const {profile}=await first('profile?id='+secondId)
  assert.equal(profile.nickname,'Котик')
  assert.equal(profile.bio,'Люблю книги')
  assert.equal('email' in profile,false)
  assert.equal('password' in profile,false)
  const path='avatar?id='+secondId+'&v='+profile.avatar
  const blob=await first(path)
  assert.equal(blob.type,'image/jpeg')
  assert.equal(Buffer.from(await blob.arrayBuffer()).toString('base64'),photo.split(',')[1])
  await second('profile',{nickname:'Котик',bio:'Люблю книги',photo})
  assert.equal(files.size,1)
  await second('profile',{nickname:'Котик',bio:'Люблю книги',photo:null})
  assert.equal(files.size,0)
  assert.equal((await first('profile?id='+secondId)).profile.avatar,null)
})
test('Nested categories and records, including empty branches and 1100 levels',async()=>{
  const {client}=isolatedBoard(),admin=client()
  const login={email:'admin@example.test',password:'тест1234',nickname:'Учитель'}
  await admin('register',login)
  await admin('login',login)
  const add=async(name,parent=-1)=>(await admin('category',{name,parent})).category.id
  const root=await add('Раздел')
  const other=await add('Пустой раздел')
  await add('Лекции',other)
  let parent=await add('Лекции',root)
  await assert.rejects(add('лекции',root),/занято/)
  await assert.rejects(add('Ошибка',999),/не найдена/)
  await assert.rejects(admin('category',{id:root,name:'Раздел',parent}),/менять нельзя/)
  for(let i=2;i<1100;i++)parent=await add('Уровень '+(i+1),parent)
  const folder=await folderId(admin,parent)
  await admin('publish',{title:'Первое занятие',body:'Текст',category:folder})
  const all=await admin('records')
  const tree=flattenCategories(all.categories,-1).filter(c=>c.id>=root&&c.topicsOnly)
  assert.equal(tree.length,1102)
  assert.equal(tree[1099].depth,1099)
  assert.equal(ancestors(all.categories,tree[1099]).length,1100)
  assert.equal((await admin('records?category='+root)).records.length,0)
  assert.equal((await admin('records?category='+folder)).records[0].name,login.nickname)
  assert.equal((await admin('records?category='+other)).records.length,0)
  assert.equal((await admin('records?category='+parent)).records.length,0)
})
test('Migration retains existing accounts, posts and categories',()=>{
  const database=new DatabaseSync(':memory:')
  const migrations=JSON.parse(readFileSync('drizzle/meta/_journal.json','utf8')).entries
  const apply=m=>database.exec(readFileSync('drizzle/'+m.tag+'.sql','utf8'))
  migrations.slice(0,2).forEach(apply)
  database.exec("INSERT INTO users VALUES (1,'a@example.test','test','placeholder','admin',1); INSERT INTO categories VALUES (1,'Мир','мир','Тема'); INSERT INTO records VALUES (1,1,'До обновления','Пример',10,1)")
  migrations.slice(2).forEach(apply)
  const row=database.prepare('SELECT r.title,c.parent,u.nickname,u.role FROM records r JOIN users u ON u.id=r.author JOIN categories c ON c.id=r.category').get()
  assert.equal(row.title,'До обновления')
  assert.equal(row.role,'admin')
  assert.equal(row.nickname,null)
  assert.equal(row.parent,null)
  assert.equal(database.prepare('pragma foreign_key_check').all().length,0)
  database.close()
})

async function enroll(board,name){
  const sender=board.client()
  const details={email:name+'@example.test',nickname:name,password:'проверка123'}
  await sender('register',details)
  await sender('login',details)
  const {user}=await sender('me')
  return {sender,...user}
}
test('Delegated administrators can manage categories and roles, including admin delegation',async()=>{
  const board=isolatedBoard()
  const owner=await enroll(board,'owner'),alex=await enroll(board,'alex'),kim=await enroll(board,'kim')
  const promote={id:alex.id,role:'admin'}
  await assert.rejects(alex.sender('access',promote),/Нет прав/)
  await owner.sender('access',promote)
  assert.equal((await alex.sender('me')).user.role,'admin')
  assert.equal((await alex.sender('members')).members.length,3)
  await alex.sender('category',{parent:-1,name:'География'})
  await alex.sender('access',{id:kim.id,role:'member'})
  await kim.sender('publish',{category:await folderId(kim.sender),title:'Атлас',body:'Карта'})
  await alex.sender('access',{id:kim.id,role:'admin'})
  await kim.sender('category',{parent:-1,name:'Биология'})
  await assert.rejects(kim.sender('access',{id:owner.id,role:'pending'}),/Нет прав/)
  await assert.rejects(kim.sender('access',{id:kim.id,role:'member'}),/Нет прав/)
  await kim.sender('access',{id:alex.id,role:'member'})
  await assert.rejects(alex.sender('members'),/Нет прав/)
  await assert.rejects(alex.sender('category',{parent:-1,name:'Химия'}),/Нет прав/)
})
function parts(record,uploads){
  const form=new FormData()
  form.append('record',JSON.stringify(record))
  for(const [name,bytes] of uploads)form.append('files',new Blob([bytes]),name)
  return form
}
test('Multiple arbitrary file types, authenticated downloads, editing, concurrent changes and cleanup',async()=>{
  const board=isolatedBoard()
  const owner=await enroll(board,'owner'),author=await enroll(board,'writer'),reader=await enroll(board,'reader')
  const files=[['Пример.pptx',new Uint8Array([0x50,0x4b,3,4,0,254,232])],['Конспект.docx','Задание'],['Материалы.txt','Текст'],['data.xyz','xyz']]
  const values={category:await folderId(owner.sender),title:'Презентация',body:''}
  await assert.rejects(author.sender('publish',parts(values,files)),/Нет прав/)
  await owner.sender('access',{role:'member',id:author.id})
  await author.sender('publish',parts(values,files))
  const item=(await reader.sender('records')).records[0]
  assert.deepEqual(item.attachments.map(f=>f.name),files.map(f=>f[0]))
  const [first,second]=item.attachments
  const path='download?id='+item.id+'&key='+first.key
  const guest=await worker.fetch(new Request('https://example.test/api/'+path),board.db)
  assert.equal(guest.status,401)
  const blob=await reader.sender(path)
  assert.equal(blob.type,'application/octet-stream')
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()),files[0][1])
  const edit={id:item.id,category:item.category,revision:item.revision,title:'Новая тема',body:'Подробности',keep:[second.key]}
  await assert.rejects(reader.sender('edit',edit),/Нет прав/)
  await owner.sender('access',{role:'member',id:reader.id})
  await assert.rejects(reader.sender('edit',edit),/Нет прав/)
  await author.sender('edit',parts(edit,[['Разбор.pdf','Обновлено']]))
  assert.equal(board.files.size,2)
  await assert.rejects(owner.sender('edit',edit),/уже изменена/)
  await assert.rejects(reader.sender(path),/не найдено/)
  const after=(await owner.sender('records')).records[0]
  assert.equal(after.title,edit.title)
  assert.equal(after.body,edit.body)
  assert.equal(after.author,author.id)
  assert.equal(after.revision,1)
  assert.deepEqual(after.attachments.map(f=>f.name),['Конспект.docx','Разбор.pdf'])
  await owner.sender('edit',{...edit,revision:1,body:'Правка от администратора',keep:after.attachments.map(f=>f.key)})
  assert.equal((await author.sender('records')).records[0].body,'Правка от администратора')
  await owner.sender('remove',{id:item.id})
  assert.equal(board.files.size,0)
})
test('Attachment limits and upload failure leave existing content untouched',async()=>{
  const board=isolatedBoard(),owner=await enroll(board,'owner')
  const data={category:await folderId(owner.sender),title:'Конспект',body:'Глава 1'}
  await owner.sender('publish',data)
  const [record]=(await owner.sender('records')).records
  const edit={...record,title:'Изменение'}
  await assert.rejects(owner.sender('edit',parts(edit,Array(11).fill(['a.txt','A']))),/10 файлов/)
  const save=board.db.BUCKET.put
  board.db.BUCKET.put=async(...args)=>{if(board.files.size)throw new Error('test');return save(...args)}
  await assert.rejects(owner.sender('edit',parts(edit,[['1.txt','1'],['2.txt','2']])),/Не удалось/)
  assert.equal(board.files.size,0)
  assert.equal((await owner.sender('records')).records[0].title,data.title)
})

import {flags} from '../src/access.js'
test('School catalogue has 11 grades, grade-specific subjects and preserved legacy topics',async()=>{
  const board=isolatedBoard()
  const db=board.db.DB
  db.prepare("INSERT INTO categories(name,normalized,caption) VALUES ('Математика 5 класс','математика 5 класс','Старые материалы')").run()
  db.prepare("INSERT INTO categories(name,normalized,parent) VALUES ('Допматем','1'||char(10)||'допматем',1)").run()
  const owner=await enroll(board,'owner')
  const {categories}=await owner.sender('records?catalog=1')
  const roots=categories.filter(c=>c.parent===null)
  assert.deepEqual(roots.map(c=>c.name),Array.from({length:11},(_,i)=>(i+1)+' класс'))
  assert.deepEqual(categories.filter(c=>c.parent===-1).map(c=>c.name),['Математика','Русский язык','Литература','Окружающий мир'])
  assert.ok(categories.filter(c=>c.parent===-9).length>12)
  assert.equal(categories.filter(c=>c.parent===-5&&c.name==='Математика').length,1)
  assert.equal(categories.find(c=>c.id===1).caption,'Старые материалы')
  assert.deepEqual(ancestors(categories,categories.find(c=>c.id===2)).map(c=>c.name),['5 класс','Математика'])
  await assert.rejects(owner.sender('category',{name:'12 класс'}),/Родительская/)
  await assert.rejects(owner.sender('publish',{title:'Нет предмета',body:'Текст',category:-5}),/категорию/)
  await assert.rejects(owner.sender('publish',{title:'Нет предмета',body:'Текст'}),/категорию/)
  await assert.rejects(owner.sender('delete-category',{id:-5}),/класс/)
})
test('Deleting categories moves content safely and does not restore deleted defaults',async()=>{
  const board=isolatedBoard(),owner=await enroll(board,'owner')
  const {categories}=await owner.sender('records?catalog=1')
  const [{id:subject},other]=categories.filter(c=>c.parent===-1)
  const target=await folderId(owner.sender,other.id)
  const {category}=await owner.sender('category',{parent:subject,name:'Тема'})
  await owner.sender('publish',parts({title:'Учебник',category:await folderId(owner.sender,category.id)},[['Задания.docx','Задание']]))
  await assert.rejects(owner.sender('delete-category',{id:subject}),/переноса/)
  await assert.rejects(owner.sender('delete-category',{id:subject,target:category.id}),/пределами/)
  assert.equal((await owner.sender('records?category='+subject)).records.length,0)
  await owner.sender('delete-category',{id:subject,target})
  const result=await owner.sender('records?category='+target)
  assert.equal(result.records.length,1)
  assert.equal(result.records[0].category,target)
  assert.equal(result.records[0].attachments[0].name,'Задания.docx')
  assert.equal(result.categories.some(c=>[category.id,subject].includes(c.id)),false)
  const another=result.categories.find(c=>c.parent===-4)
  await owner.sender('delete-category',{id:another.id})
  assert.equal((await owner.sender('records?catalog=1')).categories.some(c=>c.id===another.id),false)
})
test('Reader default, teacher role, independent permissions, immediate revocation',async()=>{
  const board=isolatedBoard(),admin=await enroll(board,'owner'),user=await enroll(board,'teacher')
  const grant=(role,permissions)=>admin.sender('access',{id:user.id,role,permissions})
  const note={title:'План',body:'Урок',category:await folderId(admin.sender)}
  await admin.sender('publish',parts(note,[['Конспект.txt','Идеи']]))
  const [record]=(await admin.sender('records')).records
  const path='download?id='+record.id+'&key='+record.attachments[0].key
  for(const endpoint of ['records','records?catalog=1','profile?id='+admin.id,path])await user.sender(endpoint)
  await assert.rejects(user.sender('members'),/Нет прав/)
  await assert.rejects(user.sender('publish',note),/Нет прав/)
  await grant('teacher')
  assert.equal((await user.sender('records')).records.length,1)
  assert.equal(await (await user.sender(path)).text(),'Идеи')
  const mine=await user.sender('publish',note)
  await assert.rejects(user.sender('delete-category',{id:1}),/Нет прав/)
  await assert.rejects(user.sender('remove',{id:record.id}),/Нет прав/)
  await grant('custom',flags.publish)
  assert.deepEqual((await user.sender('records')).records.map(r=>r.id),[mine.id])
  await assert.rejects(user.sender('remove',{id:mine.id}),/Нет прав/)
  await grant('custom',flags.read|flags.editOthers)
  assert.equal((await user.sender('records')).records.length,2)
  await assert.rejects(user.sender(path),/Нет прав/)
  await assert.rejects(user.sender('publish',note),/Нет прав/)
  await user.sender('edit',{...record,title:'Новое название'})
  await grant('custom',flags.categories)
  const {category}=await user.sender('category',{name:'Музыка',parent:-1})
  await assert.rejects(user.sender('delete-category',{id:category.id}),/Нет прав/)
  await grant('custom',flags.removeCategory)
  await user.sender('delete-category',{id:category.id})
  await assert.rejects(user.sender('members'),/Нет прав/)
  await grant('pending')
  await assert.rejects(user.sender('records'),/Нет прав/)
  await assert.rejects(user.sender('remove',{id:mine.id}),/Нет прав/)
})

test('General chat, direct room reuse, private group membership, unread counters and pagination',async()=>{
  const board=isolatedBoard(),owner=await enroll(board,'owner'),anna=await enroll(board,'Anna'),ivan=await enroll(board,'Ivan'),olga=await enroll(board,'Olga')
  const allow=(p,role='teacher')=>owner.sender('access',{id:p.id,role})
  assert.equal((await anna.sender('chats')).rooms[0].id,'general')
  assert.equal((await anna.sender('messages?room=general')).messages.length,0)
  await allow(anna);await allow(ivan,'reader');await allow(olga)
  const {people}=await anna.sender('people')
  assert.equal(people.length,3)
  assert.ok(people.every(p=>!('email' in p)))
  await anna.sender('send',{room:'general',body:'Всем привет!'})
  const general=(await ivan.sender('chats')).rooms[0]
  assert.equal(general.unread,1)
  await ivan.sender('seen',{room:'general',id:general.lastId})
  assert.equal((await ivan.sender('chats')).rooms[0].unread,0)
  const direct=async(a,b)=>(await a.sender('create-chat',{kind:'direct',people:[b.id]})).room
  const room=await direct(anna,ivan)
  assert.equal(await direct(ivan,anna),room)
  await anna.sender('send',{room,body:'Только Ивану'})
  assert.equal((await ivan.sender('messages?room='+room)).messages[0].body,'Только Ивану')
  assert.equal((await ivan.sender('chats')).rooms.find(r=>r.id===room).name,'Anna')
  assert.equal((await owner.sender('chats')).rooms.length,1)
  await assert.rejects(owner.sender('messages?room='+room),/Нет прав/)
  await assert.rejects(olga.sender('send',{room,body:'test'}),/Нет прав/)
  await assert.rejects(anna.sender('invite',{room,people:[owner.id]}),/Нет прав/)
  const group=(await anna.sender('create-chat',{kind:'group',name:'Методисты',people:[ivan.id]})).room
  await assert.rejects(olga.sender('messages?room='+group),/Нет прав/)
  await assert.rejects(ivan.sender('invite',{room:group,people:[olga.id]}),/Нет прав/)
  await anna.sender('invite',{room:group,people:[olga.id]})
  for(let i=1;i<=53;i++)await ivan.sender('send',{room:group,body:'Сообщение '+i})
  const latest=await olga.sender('messages?room='+group)
  assert.equal(latest.members.length,3)
  assert.equal(latest.messages.length,50)
  assert.equal(latest.messages.at(-1).body,'Сообщение 53')
  const older=await olga.sender('messages?room='+group+'&before='+latest.messages[0].id)
  assert.equal(older.messages.length,3)
  await allow(ivan,'pending')
  await assert.rejects(ivan.sender('messages?room='+group),/Нет прав/)
  await assert.rejects(anna.sender('send',{room,body:'Текст'}),/недоступен/)
})

test('General chat removes messages, censors violations and mutes after three strikes',async()=>{
  const board=isolatedBoard(),owner=await enroll(board,'owner'),writer=await enroll(board,'writer')
  const sent=await writer.sender('send',{room:'general',body:'Обычное сообщение'})
  await writer.sender('remove-message',{room:'general',id:sent.message.id})
  assert.equal((await owner.sender('messages?room=general')).messages.length,0)
  for(let i=1;i<=2;i++)await assert.rejects(writer.sender('send',{room:'general',body:'блядь'}),new RegExp('Нарушение '+i+' из 3'))
  await assert.rejects(writer.sender('send',{room:'general',body:'хуй'}),/на 1 час/)
  await assert.rejects(writer.sender('send',{room:'general',body:'Ещё обычное'}),/временно запрещена/)
  await owner.sender('chat-mute',{id:writer.id,minutes:0})
  const allowed=await writer.sender('send',{room:'general',body:'После снятия ограничения'})
  await owner.sender('remove-message',{room:'general',id:allowed.message.id})
  assert.equal((await owner.sender('messages?room=general')).messages.length,0)
})

test('Deleting chat messages checks authorship, membership and admin access, and syncs across users',async()=>{
  const board=isolatedBoard(),admin=await enroll(board,'owner'),a=await enroll(board,'writer'),b=await enroll(board,'reader')
  const direct=(await a.sender('create-chat',{kind:'direct',people:[b.id]})).room
  const group=(await a.sender('create-chat',{kind:'group',people:[b.id,admin.id],name:'Учителя'})).room
  for(const room of ['general',group,direct]){
    const {message:m}=await a.sender('send',{room,body:'Первая версия'})
    const {message:r}=await b.sender('send',{room,replyTo:m.id,body:'Ответ'})
    const remove=(u,id,chat=room)=>u.sender('remove-message',{id,room:chat})
    await assert.rejects(remove(b,m.id),/Нет прав/)
    await assert.rejects(remove(a,m.id,room===direct?'general':direct),/Нет прав/)
    if(room===direct)await assert.rejects(remove(admin,m.id),/Нет прав/)
    const before=await b.sender('messages?room='+room)
    await b.sender('viewed',{room,ids:[m.id]})
    await remove(a,m.id)
    const delta=await b.sender('messages?room='+room+'&after='+r.id+'&since='+before.sync)
    assert.deepEqual(delta.removed,[m.id])
    const history=await b.sender('messages?room='+room)
    assert.equal(history.messages.length,1)
    assert.equal(history.messages[0].quote,null)
    assert.equal(history.messages[0].reply_to,null)
    await assert.rejects(remove(a,m.id),/Нет прав/)
    await remove(room===direct?b:admin,r.id)
    assert.equal((await a.sender('messages?room='+room)).messages.length,0)
    assert.equal((await a.sender('chats')).rooms.find(c=>c.id===room).unread,0)
  }
})

test('Email confirmation and password recovery use once-only links and revoke all sessions',async t=>{
  const env={DB:localDb(),RESEND_API_KEY:'test-only',ADAM_MAIL_FROM:'ADAM <noreply@example.test>'}
  const out=[]
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,'https://api.resend.com/emails')
    assert.equal(options.headers.Authorization,'Bearer test-only')
    out.push(JSON.parse(options.body))
    return Response.json({id:'simulated'})
  })
  const client=()=>createClient({location:{reload(){}}},(path,options)=>worker.fetch(new Request('https://example.test'+path,options),env))
  const a=client(),b=client(),guest=client(),email='alice@example.test'
  const details={email,nickname:'Alice',password:'Example1234'}
  const code=(purpose)=>out.at(-1).text.split('https://sloy-board.linenradish256.chatgpt.site/#'+purpose+'/')[1].slice(0,64)
  const signup=await a('register',details)
  assert.equal(signup.sent,true)
  assert.deepEqual(out[0].to,[email])
  assert.ok(!JSON.stringify(out).includes(details.password))
  await assert.rejects(a('login',details),/Подтвердите/)
  const token=code('verify')
  assert.ok(!JSON.stringify(signup).includes(token))
  assert.notEqual(env.DB.prepare('SELECT token FROM email_links').first().token,token)
  await assert.rejects(a('reset',{token,password:'Example4321'}),/недействительна/)
  await assert.rejects(a('verify',{token,password:'Не тот пароль'}),/при регистрации/)
  await guest('resend',{email})
  const retry=code('verify')
  assert.notEqual(retry,token)
  await a('verify',{token:retry,password:details.password})
  await assert.rejects(a('verify',{token,password:details.password}),/недействительна/)
  await a('login',details)
  await b('login',details)
  const unknown=await guest('forgot',{email:'unregistered@example.test'})
  assert.equal(out.length,2)
  assert.deepEqual(await guest('forgot',{email}),unknown)
  await guest('forgot',{email})
  assert.equal(out.length,3)
  const reset={token:code('reset'),password:'NewPassword99'}
  await assert.rejects(guest('reset',{...reset,password:'short'}),/8/)
  await guest('reset',reset)
  await assert.rejects(guest('reset',reset),/недействительна/)
  assert.equal((await a('me')).user,null)
  assert.equal((await b('me')).user,null)
  await assert.rejects(a('login',details),/Неверная/)
  await a('login',{email,password:reset.password})
  assert.equal((await a('me')).user.nickname,details.nickname)
  env.DB.prepare('UPDATE limits SET until=0').run()
  await guest('forgot',{email})
  env.DB.prepare('UPDATE email_links SET expires=0').run()
  await assert.rejects(guest('reset',{...reset,token:code('reset')}),/устарела/)
})

test('No provider and failed delivery are not reported as successful signups by email',async t=>{
  const board=isolatedBoard(),email='user@example.test'
  await assert.rejects(board.client()('forgot',{email}),/не настроена/)
  Object.assign(board.db,{RESEND_API_KEY:'test-only',ADAM_MAIL_FROM:'from@example.test'})
  t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:503}))
  const details={email,password:'password123',nickname:'User'}
  const result=await board.client()('register',details)
  assert.equal(result.sent,false)
  assert.equal(board.db.DB.prepare('SELECT COUNT(*) n FROM email_links').first().n,0)
  await assert.rejects(board.client()('login',details),/Подтвердите/)
})

test('Comment visibility, author removal, changing and clearing reactions, cascading deletion',async()=>{
  const board=isolatedBoard(),a=await enroll(board,'owner'),b=await enroll(board,'writer')
  const {id:record}=await a.sender('publish',{category:await folderId(a.sender),title:'План',body:'Задание'})
  const comments='comments?record='+record
  assert.equal((await b.sender(comments)).comments.length,0)
  await a.sender('access',{id:b.id,role:'teacher'})
  await assert.rejects(b.sender('comment',{record,body:'  '}),/Введите/)
  await b.sender('comment',{record,body:'Хорошая идея!'})
  const one=await a.sender(comments)
  assert.equal(one.commentCount,1)
  assert.equal(one.comments[0].nickname,'writer')
  await a.sender('comment',{record,body:'Спасибо!'})
  const two=await b.sender(comments)
  await assert.rejects(b.sender('remove-comment',{record,id:two.comments[1].id}),/Нет прав/)
  await b.sender('remove-comment',{record,id:one.comments[0].id})
  await assert.rejects(b.sender('reaction',{record,emoji:'test'}),/реакцию/)
  for(const emoji of ['🙂','👍','👎','❤️','😡','😢']){
    const r=await b.sender('reaction',{record,emoji})
    assert.equal(r.reactions.length,1)
    assert.equal(r.reactions[0].emoji,emoji)
    assert.equal(r.reactions[0].mine,1)
  }
  await a.sender('reaction',{record,emoji:'😢'})
  const item=(await b.sender('records')).records[0]
  assert.equal(item.reactions[0].n,2)
  assert.equal(item.commentCount,1)
  assert.equal((await b.sender('reaction',{record,emoji:null})).reactions[0].mine,0)
  await a.sender('access',{id:b.id,role:'custom',permissions:flags.publish})
  await assert.rejects(b.sender(comments),/Нет прав/)
  await assert.rejects(b.sender('reaction',{record,emoji:'👍'}),/Нет прав/)
  await a.sender('remove',{id:record})
  for(const table of ['comments','reactions'])assert.equal(board.db.DB.prepare('SELECT COUNT(*) n FROM '+table).first().n,0)
})

test('Replies, edits, reaction ownership and deletion of a quoted comment',async()=>{
  const board=isolatedBoard(),a=await enroll(board,'owner'),b=await enroll(board,'teacher')
  await a.sender('access',{id:b.id,role:'teacher'})
  const {id:record}=await a.sender('publish',{category:await folderId(a.sender),title:'План',body:'Один'})
  const {id:other}=await a.sender('publish',{category:await folderId(a.sender,2),title:'План',body:'Два'})
  const {id}=(await b.sender('comment',{record,body:'Когда?'})).comments[0]
  await assert.rejects(a.sender('comment',{record:other,body:'Скоро',parent:id}),/не найден/)
  await assert.rejects(a.sender('edit-comment',{record,id,body:'Замена'}),/Нет прав/)
  await assert.rejects(b.sender('edit-comment',{record,id,body:'  '}),/Введите/)
  await assert.rejects(b.sender('edit-comment',{record:other,id,body:'Замена'}),/Нет прав/)
  const answer=(await a.sender('comment',{record,body:'Завтра',parent:id})).comments[1]
  assert.equal(answer.replyTo,b.nickname)
  assert.equal(answer.quote,'Когда?')
  const thread=await b.sender('comment',{record,body:'Спасибо!',parent:answer.id})
  assert.equal(thread.comments[2].quote,'Завтра')
  const edit=await b.sender('edit-comment',{record,id,body:'Когда урок?'})
  assert.ok(edit.edited)
  const react=(sender,emoji)=>sender('comment-reaction',{record,id,emoji})
  await assert.rejects(b.sender('comment-reaction',{record:other,id,emoji:'👍'}),/Нет прав/)
  await assert.rejects(react(a.sender,'*'),/Выберите/)
  for(const emoji of ['🙂','👍','👎','❤️','😡','😢']){
    const result=await react(a.sender,emoji)
    assert.deepEqual(result.reactions,[{comment:id,emoji,n:1,mine:1}])
  }
  assert.equal((await react(b.sender,'😢')).reactions[0].n,2)
  assert.equal((await react(b.sender,null)).reactions[0].mine,0)
  const discussion=await a.sender('comments?record='+record)
  assert.equal(discussion.comments[1].quote,edit.body)
  assert.equal(discussion.comments[0].reactions[0].n,1)
  assert.deepEqual(discussion.reactions,[])
  const removed=await b.sender('remove-comment',{record,id})
  assert.equal(removed.comments.length,2)
  assert.equal(removed.comments[0].parent,null)
  assert.equal(removed.comments[0].quote,null)
  assert.equal(board.db.DB.prepare('SELECT count(*) n FROM comment_reactions').first().n,0)
  await a.sender('access',{id:b.id,role:'custom',permissions:flags.publish})
  await assert.rejects(b.sender('comment-reaction',{record,id:answer.id,emoji:'🙂'}),/Нет прав/)
  await assert.rejects(b.sender('comment',{record,parent:answer.id,body:'Привет'}),/Нет прав/)
  await a.sender('remove',{id:record})
  assert.equal(board.db.DB.prepare('SELECT count(*) n FROM comments').first().n,0)
})

test('Recent feed and hidden branches respect favorite classes, nested topics, access and account boundaries',async()=>{
  const board=isolatedBoard(),owner=await enroll(board,'owner'),reader=await enroll(board,'reader')
  const preference=(category,field,value=true)=>reader.sender('preference',{category,field,value})
  const recent=async(sender=reader.sender)=>(await sender('records?recent=1')).records.map(r=>r.title)
  await assert.rejects(preference(99999,'favorite'),/не найдена/)
  await assert.rejects(preference(-1,'invalid'),/настройки/)
  const {categories}=await owner.sender('records?catalog=1')
  const [a,b]=categories.filter(c=>c.parent===-1)
  const second=categories.find(c=>c.parent===-2)
  const {category:child}=await owner.sender('category',{name:'Дроби',parent:a.id})
  const publish=async(parent,title)=>owner.sender('publish',{category:await folderId(owner.sender,parent),title,body:'Текст'})
  await publish(a.id,'Математика')
  await publish(child.id,'Тема')
  await publish(b.id,'Русский')
  await publish(second.id,'Второй класс')
  assert.deepEqual(await recent(),['Второй класс','Русский','Тема','Математика'])
  await preference(a.id,'favorite')
  assert.deepEqual(await recent(),['Тема','Математика'])
  assert.equal((await reader.sender('records?category='+await folderId(owner.sender,b.id))).records.length,1)
  await preference(child.id,'hidden')
  assert.deepEqual(await recent(),['Математика'])
  assert.equal((await reader.sender('records?category='+await folderId(owner.sender,a.id))).records.length,1)
  await preference(-1,'hidden')
  assert.deepEqual(await recent(),[])
  assert.equal((await reader.sender('records?category='+await folderId(owner.sender,a.id))).records.length,0)
  assert.equal((await recent(owner.sender)).length,4)
  await preference(-1,'hidden',false)
  await preference(child.id,'hidden',false)
  await preference(-2,'favorite')
  assert.deepEqual(await recent(),['Второй класс','Тема','Математика'])
  await preference(a.id,'favorite',false)
  assert.deepEqual(await recent(),['Второй класс'])
  for(let i=1;i<=5;i++)await publish(second.id,'Урок '+i)
  const first=await reader.sender('records?recent=1')
  assert.equal(first.more,true)
  assert.deepEqual(first.records.map(r=>r.title),['Урок 5','Урок 4','Урок 3','Урок 2','Урок 1'])
  assert.equal((await reader.sender('records?recent=1&before='+first.records.at(-1).id)).records.length,1)
  await owner.sender('access',{id:reader.id,role:'custom',permissions:flags.publish})
  assert.deepEqual(await recent(),[])
  await preference(child.id,'favorite')
  await owner.sender('delete-category',{id:child.id,target:await folderId(owner.sender,b.id)})
  assert.equal(board.db.DB.prepare('SELECT COUNT(*) n FROM category_preferences WHERE category=?').bind(child.id).first().n,0)
})

test('Updating an existing discussion keeps its comments and record reactions intact',()=>{
  const db=new DatabaseSync(':memory:')
  const migrations=JSON.parse(readFileSync('drizzle/meta/_journal.json','utf8')).entries
  const apply=m=>db.exec(readFileSync('drizzle/'+m.tag+'.sql','utf8'))
  migrations.slice(0,6).forEach(apply)
  db.exec(`INSERT INTO users (id,email,nickname,salt,password,role,created) VALUES (1,'example@example.test','Автор','test','placeholder','admin',1);
    INSERT INTO records (id,author,title,body,created) VALUES (1,1,'Занятие','Тема',10);
    INSERT INTO comments (id,record,author,body,created) VALUES (1,1,1,'До обновления',20);
    INSERT INTO reactions VALUES (1,1,'❤️');`)
  migrations.slice(6).forEach(apply)
  const comment=db.prepare('SELECT * FROM comments WHERE id=1').get()
  assert.equal(comment.body,'До обновления')
  assert.equal(comment.parent,null)
  assert.equal(comment.edited,null)
  assert.equal(db.prepare('SELECT emoji FROM reactions WHERE record=1').get().emoji,'❤️')
  assert.equal(db.prepare('pragma foreign_key_check').all().length,0)
  db.close()
})

import {updateInbox} from '../src/inbox.js'

test('Unread badge, private and group previews, deduplication and read tracking',async()=>{
  const board=isolatedBoard(),a=await enroll(board,'owner'),b=await enroll(board,'pupil'),c=await enroll(board,'third')
  for(const person of [b,c])await a.sender('access',{id:person.id,role:'teacher'})
  const direct=(await a.sender('create-chat',{kind:'direct',people:[b.id]})).room
  const group=(await b.sender('create-chat',{kind:'group',name:'Учителя',people:[a.id]})).room
  const send=(person,room,body)=>person.sender('send',{room,body})
  const poll=async (old,open=null)=>updateInbox(old,(await b.sender('chats')).rooms,open)
  await send(a,direct,'Ранее')
  let inbox=await poll({cursor:null,alerts:[]})
  assert.equal(inbox.unread,1)
  assert.deepEqual(inbox.alerts,[])
  await send(a,'general','Общее')
  inbox=await poll(inbox)
  assert.equal(inbox.unread,2)
  assert.deepEqual(inbox.alerts,[])
  await send(a,direct,'Здравствуйте!')
  await send(a,group,'Собрание')
  await send(b,group,'Моё сообщение')
  inbox=await poll(inbox)
  assert.equal(inbox.unread,4)
  assert.deepEqual(inbox.alerts.map(r=>r.incomingText),['Собрание','Здравствуйте!'])
  assert.equal(inbox.alerts[0].incomingName,a.nickname)
  assert.equal(inbox.alerts[0].name,'Учителя')
  assert.equal(inbox.alerts[1].kind,'direct')
  const other=(await c.sender('chats')).rooms
  assert.equal(other.length,1)
  assert.equal(other[0].incomingText,null)
  inbox=await poll({...inbox,alerts:[]})
  assert.deepEqual(inbox.alerts,[])
  assert.equal(inbox.unread,4)
  await send(a,group,'Ещё сообщение')
  inbox=await poll(inbox,group)
  assert.deepEqual(inbox.alerts,[])
  await send(a,group,'Следующее')
  inbox=await poll(inbox)
  assert.equal(inbox.alerts.length,1)
  assert.equal(inbox.alerts[0].incomingText,'Следующее')
  for(const r of inbox.rooms)await b.sender('seen',{room:r.id,id:r.lastId})
  inbox=await poll(inbox)
  assert.equal(inbox.unread,0)
  assert.deepEqual(inbox.alerts,[])
  await send(a,direct,'Непрочитанное')
  const first=(await poll({cursor:0,alerts:[]})).alerts
  assert.equal(first[0].incomingText,'Непрочитанное')
  await a.sender('access',{id:b.id,role:'pending'})
  await assert.rejects(b.sender('chats'),/Нет прав/)
})

test('Personal reaction stats cover posts and comments, excluding self, deleted and inaccessible content',async()=>{
  const board=isolatedBoard(),a=await enroll(board,'owner'),b=await enroll(board,'author'),c=await enroll(board,'other')
  assert.deepEqual((await b.sender('received')).items,[])
  for(const person of [b,c])await a.sender('access',{id:person.id,role:'teacher'})
  const publish=async person=>(await person.sender('publish',{category:await folderId(person.sender),title:'Задание',body:'Текст'})).id
  const record=await publish(b),other=await publish(a)
  const {id}=(await b.sender('comment',{record:other,body:'Объяснение'})).comments[0]
  await b.sender('reaction',{record,emoji:'👍'})
  await b.sender('comment-reaction',{record:other,id,emoji:'🙂'})
  assert.deepEqual((await b.sender('received')).totals,[])
  await a.sender('reaction',{record,emoji:'❤️'})
  await c.sender('reaction',{record,emoji:'❤️'})
  await a.sender('comment-reaction',{record:other,id,emoji:'👍'})
  await c.sender('comment-reaction',{record:other,id,emoji:'🙂'})
  const result=await b.sender('received')
  assert.equal(result.items.length,2)
  assert.equal(result.totals.reduce((n,r)=>n+r.n,0),4)
  assert.deepEqual(result.items.find(x=>x.kind==='record').reactions,[{emoji:'❤️',n:2}])
  assert.equal(result.items.find(x=>x.kind==='comment').quote,'Объяснение')
  assert.deepEqual((await c.sender('received?id='+b.id)).items,[])
  await a.sender('reaction',{record,emoji:'👎'})
  await c.sender('reaction',{record,emoji:null})
  assert.equal((await b.sender('received')).totals.find(x=>x.kind==='record').emoji,'👎')
  await a.sender('access',{id:b.id,role:'custom',permissions:flags.publish})
  assert.equal((await b.sender('received')).items.length,1)
  await a.sender('access',{id:b.id,role:'teacher'})
  await b.sender('remove-comment',{record:other,id})
  assert.equal((await b.sender('received')).items.length,1)
  for(let i=0;i<12;i++)await a.sender('reaction',{record:await publish(b),emoji:'👍'})
  const first=await b.sender('received'),second=await b.sender('received?offset=12')
  assert.equal(first.items.length,12)
  assert.equal(first.more,true)
  assert.equal(second.items.length,1)
  assert.equal(second.more,false)
  assert.equal(new Set([...first.items,...second.items].map(x=>x.target)).size,13)
  assert.deepEqual(second.totals,first.totals)
})

test('Friend requests require consent, allow cancellation and removal, and stay private',async()=>{
  const board=isolatedBoard(),a=await enroll(board,'owner'),b=await enroll(board,'Anna'),c=await enroll(board,'Colleague')
  const action=(u,v,action)=>u.sender('friend',{person:v.id,action})
  const state=async(u,v)=>(await u.sender('friends')).people.find(p=>p.id===v.id)?.state
  assert.ok((await b.sender('friends')).people.length>=2)
  await action(a,b,'request')
  await action(b,a,'decline')
  for(const person of [b,c])await a.sender('access',{id:person.id,role:'teacher'})
  await assert.rejects(action(a,a,'request'),/недоступен/)
  await action(b,c,'request')
  assert.equal(await state(b,c),'sent')
  assert.equal(await state(c,b),'incoming')
  assert.equal(await state(a,c),'none')
  assert.equal((await c.sender('chats')).requests,1)
  await assert.rejects(action(c,b,'request'),/изменилась/)
  await assert.rejects(action(b,c,'accept'),/изменилась/)
  await action(b,c,'cancel')
  assert.equal(await state(c,b),'none')
  await action(c,b,'request')
  await action(b,c,'decline')
  assert.equal(await state(c,b),'none')
  await action(b,c,'request')
  await action(c,b,'accept')
  assert.equal((await c.sender('chats')).requests,0)
  assert.equal(await state(c,b),'friend')
  assert.equal(await state(b,c),'friend')
  await action(b,c,'remove')
  assert.equal(await state(c,b),'none')
  await action(c,b,'request')
  await a.sender('access',{id:c.id,role:'pending'})
  assert.equal((await b.sender('chats')).requests,0)
  assert.equal(await state(b,c),undefined)
})

test('Read receipts, editing, replies and forwarding enforce authorship and membership in all chat types',async()=>{
  const board=isolatedBoard(),a=await enroll(board,'owner'),b=await enroll(board,'Anna'),c=await enroll(board,'Ivan')
  for(const person of [b,c])await a.sender('access',{id:person.id,role:'teacher'})
  const dm=(await b.sender('create-chat',{kind:'direct',people:[c.id]})).room
  const group=(await b.sender('create-chat',{kind:'group',name:'Класс',people:[a.id,c.id]})).room
  const send=async(u,room,data)=>(await u.sender('send',{room,...data})).message
  const readers=(u,room,id)=>u.sender('readers?room='+room+'&id='+id)
  const view=(u,room,ids)=>u.sender('viewed',{room,ids})
  const list=(u,room)=>u.sender('messages?room='+room)
  const edit=(u,room,id,body)=>u.sender('edit-message',{room,id,body})
  let first
  for(const room of [dm,group,'general']){
    const {id}=await send(b,room,{body:'Изначально'})
    if(room===dm)first=id
    const reply=await send(c,room,{replyTo:id,body:'Ответ'})
    await view(b,room,[id])
    const initial=await list(b,room)
    assert.equal(initial.messages[0].isRead,0)
    assert.equal(initial.messages[1].quote,'Изначально')
    assert.equal(initial.messages[1].replyName,b.nickname)
    await view(c,room,[id,reply.id])
    await view(c,room,[id])
    assert.equal((await list(b,room)).messages[0].isRead,1)
    assert.equal((await list(c,room)).messages[1].isRead,0)
    const result=await readers(b,room,id)
    assert.equal(result.people.length,1)
    assert.equal(result.people[0].nickname,c.nickname)
    assert.ok(result.people[0].viewed)
    assert.equal(result.people[0].email,undefined)
    await assert.rejects(readers(c,room,id),/Нет прав/)
    await assert.rejects(edit(c,room,id,'Чужая правка'),/Нет прав/)
    await assert.rejects(edit(b,room,id,' '),/Напишите/)
    await edit(b,room,id,'Изменённый текст')
    const changed=await b.sender('messages?room='+room+'&after='+reply.id+'&since='+initial.sync)
    assert.deepEqual(changed.readIds,[id])
    assert.equal(changed.changed[1].quote,'Изменённый текст')
    assert.ok(changed.changed[0].edited)
    if(room!==dm){
      await view(a,room,[id])
      assert.equal((await readers(b,room,id)).people.length,2)
      await assert.rejects(edit(a,room,id,'Чужая правка'),/Нет прав/)
    }
  }
  await assert.rejects(view(a,dm,[first]),/Нет прав/)
  await assert.rejects(readers(a,dm,first),/Нет прав/)
  await assert.rejects(send(a,group,{forward:first}),/Нет прав/)
  await assert.rejects(send(a,dm,{forward:first}),/Нет прав/)
  await assert.rejects(send(b,group,{replyTo:first,body:'Ответ'}),/не найдено/)
  await assert.rejects(edit(b,group,first,'Замена'),/Нет прав/)
  const copy=await send(c,group,{forward:first,body:'Подмена'})
  assert.equal(copy.body,'Изменённый текст')
  assert.equal(copy.forwarded,1)
  assert.equal(copy.author,c.id)
  assert.equal(copy.reply_to,null)
  await edit(b,dm,first,'Ещё правка')
  assert.equal((await list(a,group)).messages.at(-1).body,'Изменённый текст')
  await a.sender('access',{id:b.id,role:'pending'})
  await assert.rejects(readers(b,dm,first),/Нет прав/)
})

test('Grade 10 maths allows publishing in ADAM folders only below the built-in topics',async()=>{
  const board=isolatedBoard(),admin=await enroll(board,'owner'),student=await enroll(board,'student')
  await admin.sender('access',{id:student.id,role:'teacher'})
  const first=await admin.sender('records?catalog=1&program=math10')
  const subject=first.categories.find(c=>c.parent===-10&&c.caption.includes('Единая программа'))
  assert.ok(subject)
  const folder=first.categories.find(c=>c.parent===subject.id&&c.name==='Материалы 10 класса')
  assert.equal(folder,undefined)
  assert.equal(subject.topicsOnly,1)
  const topics=first.categories.filter(c=>c.parent===subject.id&&c.caption==='Конспект и 30 задач по теме.')
  assert.equal(topics.length,10)
  for(const category of topics){
    const uploader=first.categories.find(c=>c.parent===category.id&&c.name==='ADAM')
    assert.ok(uploader)
    assert.equal(category.topicsOnly,1)
    assert.equal(uploader.topicsOnly,0)
    const records=await admin.sender('records?category='+category.id)
    assert.equal(records.records.length,0)
  }
  const post={title:'Пример',body:'Вопрос',category:subject.id}
  for(const person of [admin,student])await assert.rejects(person.sender('publish',post),/Выберите тему/)
  const destination=first.categories.find(c=>c.parent===topics[0].id&&c.name==='ADAM')
  for(const person of [admin,student])await assert.rejects(person.sender('publish',{...post,category:topics[0].id}),/папку/)
  await student.sender('publish',{...post,category:destination.id})
  assert.equal((await admin.sender('records?category='+topics[0].id)).records.length,0)
  const [record]=(await student.sender('records?category='+destination.id)).records
  await assert.rejects(student.sender('edit',{...record,category:topics[0].id}),/папку/)
  await assert.rejects(admin.sender('categorize',{id:record.id,category:topics[0].id}),/папку/)
  await assert.rejects(admin.sender('delete-category',{id:destination.id,target:topics[1].id}),/пределами/)
  assert.equal(record.title,post.title)
  assert.equal((await admin.sender('records?category='+subject.id)).records.length,0)
  assert.equal((await admin.sender('records?recent=1')).records[0].id,record.id)
  await assert.rejects(admin.sender('edit',{...record,category:subject.id}),/Выберите тему/)
  await assert.rejects(admin.sender('categorize',{id:record.id,category:subject.id}),/Выберите тему/)
  await assert.rejects(admin.sender('delete-category',{id:topics[0].id,target:subject.id}),/пределами/)
  const second=await admin.sender('records?catalog=1&program=math10')
  assert.equal(second.categories.filter(c=>c.parent===subject.id).length,10)
  assert.equal(second.categories.filter(c=>c.name==='ADAM'&&topics.some(t=>t.id===c.parent)).length,10)
  const learner=await student.sender('records?catalog=1')
  assert.equal(learner.categories.filter(c=>c.parent===subject.id).length,10)
})

test('Record metadata keeps the role for the ADAM uploader label',async()=>{
  const board=isolatedBoard(),admin=await enroll(board,'owner')
  const {categories}=await admin.sender('records?catalog=1')
  const topic=categories.find(c=>c.name==='Алгебра и начала анализа'&&c.parent!==-10)
  const folder=await folderId(admin.sender,topic.id)
  await admin.sender('publish',{category:folder,title:'Проверка автора',body:'Текст'})
  const record=(await admin.sender('records?category='+folder)).records[0]
  assert.equal(record.name,admin.nickname)
  assert.equal(record.authorRole,'admin')
})

test('Upgrade removes only the grade 10 wrapper and preserves posts, preferences and links',()=>{
  const db=new DatabaseSync(':memory:')
  const migrations=JSON.parse(readFileSync('drizzle/meta/_journal.json','utf8')).entries
  const apply=m=>db.exec(readFileSync('drizzle/'+m.tag+'.sql','utf8'))
  migrations.slice(0,10).forEach(apply)
  db.exec(`INSERT INTO users (id,email,nickname,salt,password,role,created) VALUES (1,'example@example.test','Автор','test','placeholder','admin',1);
    INSERT INTO categories(id,name,normalized,parent) VALUES
      (-10,'10 класс','grade:-10',NULL),(1,'Математика','10math:program',-10),
      (2,'Материалы 10 класса','10math:folder',1),(3,'Тригонометрия','10math:topic:0',2),
      (4,'ADAM','4adam',3),(5,'Материалы 10 класса','unrelated',-10);
    INSERT INTO records(id,author,title,body,created,category) VALUES
      (1,1,'Урок','Конспект',10,4),(2,1,'Курс','Описание',20,2),(3,1,'Обзор','Текст',30,1);
    INSERT INTO category_preferences(person,category,favorite,hidden) VALUES (1,2,1,0),(1,3,0,1);`)
  migrations.slice(10).forEach(apply)
  const category=id=>db.prepare('SELECT * FROM categories WHERE id=?').get(id)
  assert.equal(category(1).topics_only,1)
  assert.equal(category(2),undefined)
  assert.equal(category(3).parent,1)
  assert.equal(category(4).parent,3)
  assert.equal(category(5).parent,-10)
  const posts=db.prepare('SELECT category FROM records ORDER BY id').all()
  assert.equal(posts.length,3)
  assert.equal(posts[0].category,4)
  for(const post of posts.slice(1))assert.equal(category(post.category).parent,1)
  assert.ok(db.prepare('SELECT 1 FROM category_preferences WHERE category=3 AND favorite=1 AND hidden=1').get())
  assert.equal(db.prepare('pragma foreign_key_check').all().length,0)
  db.close()
})

test('Moving existing topic posts to ADAM preserves their links, files and comments',()=>{
  const db=new DatabaseSync(':memory:')
  const migrations=JSON.parse(readFileSync('drizzle/meta/_journal.json','utf8')).entries
  const apply=m=>db.exec(readFileSync('drizzle/'+m.tag+'.sql','utf8'))
  migrations.slice(0,11).forEach(apply)
  db.exec(`INSERT INTO users (id,email,nickname,salt,password,role,created) VALUES (1,'example@example.test','Автор','test','placeholder','admin',1);
    INSERT INTO categories(id,name,normalized,parent,topics_only) VALUES
      (-10,'10 класс','grade:-10',NULL,0),(1,'Математика','10math:program',-10,1),
      (2,'Тригонометрия','10math:topic:0',1,0),(3,'ADAM','2adam',2,0),
      (4,'Другая тема','custom',1,0),(5,'ADAM','4adam',4,0);
    INSERT INTO records(id,author,title,body,created,category,attachments) VALUES
      (1,1,'Урок','Конспект',10,2,'[{"name":"test.pdf"}]'),(2,1,'Курс','Описание',20,4,'[]');
    INSERT INTO comments (id,record,author,body,created) VALUES (1,1,1,'Вопрос',20);`)
  apply(migrations[11])
  assert.equal(db.prepare('SELECT topics_only FROM categories WHERE id=2').get().topics_only,1)
  assert.equal(db.prepare('SELECT topics_only FROM categories WHERE id=4').get().topics_only,0)
  const moved=db.prepare('SELECT category,attachments FROM records JOIN comments ON comments.record=records.id WHERE comments.id=1').get()
  assert.equal(moved.category,3)
  assert.equal(JSON.parse(moved.attachments)[0].name,'test.pdf')
  assert.equal(db.prepare('SELECT category FROM records WHERE id=2').get().category,4)
  assert.equal(db.prepare('pragma foreign_key_check').all().length,0)
  db.close()
})

test('All eleven grades restrict record listings and writes to publication folders',async()=>{
  const board=isolatedBoard(),owner=await enroll(board,'owner')
  const {categories}=await owner.sender('records?catalog=1')
  const children=id=>categories.filter(c=>c.parent===id)
  const grades=children(null)
  assert.equal(grades.length,11)
  for(const grade of grades){
    const subjects=children(grade.id)
    assert.ok(grade.topicsOnly&&subjects.length)
    for(const subject of subjects){
      assert.equal(subject.topicsOnly,1)
      assert.ok(children(subject.id).length>0)
      await assert.rejects(owner.sender('publish',{category:subject.id,title:'План',body:'Урок'}),/папку/)
    }
    const subject=subjects[0],folder=children(subject.id).find(c=>c.name==='ADAM')
    await owner.sender('publish',{category:folder.id,title:grade.name,body:'Текст'})
    assert.equal((await owner.sender('records?category='+subject.id)).records.length,0)
    assert.equal((await owner.sender('records?category='+folder.id)).records[0].title,grade.name)
  }
  const {category:subject}=await owner.sender('category',{name:'Искусство',parent:-3,folder:true})
  assert.equal(subject.topicsOnly,1)
  await folderId(owner.sender,subject.id)
  const {category:topic}=await owner.sender('category',{name:'Живопись',parent:subject.id})
  const adam=await folderId(owner.sender,topic.id)
  const {category:author}=await owner.sender('category',{name:'Учитель',parent:topic.id,folder:true})
  await owner.sender('publish',{category:author.id,title:'Работа',body:'Пример'})
  assert.equal((await owner.sender('records?category='+topic.id)).records.length,0)
  assert.equal((await owner.sender('records?category='+adam)).records.length,0)
  assert.equal((await owner.sender('records?category='+author.id)).records.length,1)
  await assert.rejects(owner.sender('category',{parent:adam,name:'Дочерняя тема'}),/над папкой/)
})

test('Upgrading subjects keeps existing folders, records, attachments and preferences',()=>{
  const db=new DatabaseSync(':memory:')
  const migrations=JSON.parse(readFileSync('drizzle/meta/_journal.json','utf8')).entries
  const apply=m=>db.exec(readFileSync('drizzle/'+m.tag+'.sql','utf8'))
  migrations.slice(0,12).forEach(apply)
  db.exec(`INSERT INTO users (id,email,nickname,salt,password,role,created) VALUES (1,'example@example.test','Автор','test','placeholder','admin',1);
    INSERT INTO categories(id,name,normalized,parent,topics_only) VALUES
      (-4,'4 класс','grade:-4',NULL,0),(1,'Русский язык','ru',-4,0),(2,'Труд','craft',-4,0),
      (3,'Музыка','music',-4,0),(4,'ADAM','adam',3,0),(5,'Автор','person',3,0);
    INSERT INTO records(id,author,title,body,created,category,attachments) VALUES
      (1,1,'Текст','Конспект',10,1,'[{"name":"lesson.pdf"}]'),(2,1,'Урок','Описание',20,3,'[]'),(3,1,'Тест','Ответ',20,5,'[]');
    INSERT INTO category_preferences(person,category,favorite,hidden) VALUES (1,1,1,0),(1,5,0,1);`)
  apply(migrations[12])
  const folders=db.prepare("SELECT id,parent FROM categories WHERE name='ADAM' AND topics_only=0 ORDER BY parent").all()
  assert.deepEqual(folders.map(f=>f.parent),[1,2,3])
  assert.equal(folders[2].id,4)
  const posts=db.prepare('SELECT category,attachments FROM records ORDER BY id').all()
  assert.deepEqual(posts.map(r=>r.category),[folders[0].id,4,5])
  assert.equal(JSON.parse(posts[0].attachments)[0].name,'lesson.pdf')
  assert.equal(db.prepare('SELECT count(*) n FROM category_preferences').get().n,2)
  assert.equal(db.prepare('pragma foreign_key_check').all().length,0)
  db.close()
})
