import {can,boardAccess} from './access.js'
import {reactions} from './emoji.js'
import {prohibitedWord} from './censor.js'

export const socialPaths=new Set(['received','comments','comment','edit-comment','comment-reaction','remove-comment','reaction','chats','people','create-chat','messages','send','seen','invite','friends','friend','viewed','readers','edit-message','remove-message'])

export async function counters(sql,records,user){
  if(!records.length)return records
  const ids=JSON.stringify(records.map(r=>r.id))
  const {results}=await sql(`SELECT record,emoji,COUNT(*) AS n,MAX(author=?) AS mine
    FROM reactions WHERE record IN (SELECT value FROM json_each(?)) GROUP BY record,emoji`,user.id,ids).all()
  const counts=await sql('SELECT record,COUNT(*) AS n FROM comments WHERE record IN (SELECT value FROM json_each(?)) GROUP BY record',ids).all()
  return records.map(row=>({...row,commentCount:counts.results.find(c=>c.record===row.id)?.n??0,
    reactions:results.filter(r=>r.record===row.id)}))
}

async function commentStats(sql,user,ids){
  if(!ids.length)return []
  const {results}=await sql(`SELECT comment,emoji,COUNT(*) n,MAX(author=?) mine FROM comment_reactions
    WHERE comment IN (SELECT value FROM json_each(?)) GROUP BY comment,emoji`,user.id,JSON.stringify(ids)).all()
  return results
}

export async function social({db,sql,user,data,url,path,post,now,reply,fail,forbidden,string}){
  const query=url.searchParams
  const before=Number(query.get('before'))||Number.MAX_SAFE_INTEGER
  const after=Number(query.get('after'))||0
  if(!Number.isSafeInteger(before)||!Number.isSafeInteger(after)||before<1||after<0)return fail('Неверный номер страницы.')
  if(!post&&path==='received'){
    const offset=Number(query.get('offset')||0)
    if(!Number.isSafeInteger(offset)||offset<0)return fail('Неверный номер страницы.')
    const sources=`WITH received AS (
      SELECT 'record' kind,r.id target,r.id record,r.created,x.emoji
        FROM records r JOIN reactions x ON x.record=r.id
        WHERE r.author=? AND x.author!=r.author
      UNION ALL
      SELECT 'comment',c.id,c.record,c.created,x.emoji
        FROM comments c JOIN comment_reactions x ON x.comment=c.id JOIN records r ON r.id=c.record
        WHERE c.author=? AND x.author!=c.author AND (r.author=c.author OR ?=1)
    )`
    const args=[user.id,user.id,Number(can(user,'read'))]
    const {results:totals}=await sql(sources+' SELECT kind,emoji,COUNT(*) n FROM received GROUP BY kind,emoji',...args).all()
    const {results}=await sql(sources+`, page AS (
      SELECT kind,target,created,record FROM received GROUP BY kind,target
      ORDER BY created DESC,kind,target DESC LIMIT 13 OFFSET ?
    )
    SELECT p.kind,p.target,p.created,r.title,substr(c.body,1,160) quote,x.emoji,COUNT(*) n
    FROM page p JOIN received x ON x.kind=p.kind AND x.target=p.target
    JOIN records r ON r.id=p.record LEFT JOIN comments c ON p.kind='comment' AND c.id=p.target
    GROUP BY p.kind,p.target,x.emoji ORDER BY p.created DESC,p.kind,p.target DESC`,...args,offset).all()
    const items=[]
    for(const {emoji,n,...target} of results){
      if(items.at(-1)?.kind!==target.kind||items.at(-1)?.target!==target.target)items.push({...target,reactions:[]})
      items.at(-1).reactions.push({emoji,n})
    }
    return reply({totals,items:items.slice(0,12),more:items.length>12})
  }
  if(['comments','comment','edit-comment','comment-reaction','remove-comment','reaction'].includes(path)){
    const record=post?data.record:Number(query.get('record'))
    if(!Number.isSafeInteger(record))return fail('Выберите запись.')
    const row=await sql('SELECT author FROM records WHERE id=?',record).first()
    if(!row||(!can(user,'read')&&row.author!==user.id))return forbidden()
    if(post&&path==='reaction'){
      if(data.emoji===null)await sql('DELETE FROM reactions WHERE record=? AND author=?',record,user.id).run()
      else if(typeof data.emoji==='string'&&Object.hasOwn(reactions,data.emoji)){
        await sql('INSERT INTO reactions(record,author,emoji) VALUES (?,?,?) ON CONFLICT(record,author) DO UPDATE SET emoji=excluded.emoji',record,user.id,data.emoji).run()
      }else return fail('Выберите реакцию.')
      return reply((await counters(sql,[{id:record}],user))[0])
    }
    if(post&&path==='comment-reaction'){
      const id=data.id
      if(!Number.isSafeInteger(id)||!await sql('SELECT 1 FROM comments WHERE id=? AND record=?',id,record).first())return forbidden()
      if(data.emoji===null)await sql('DELETE FROM comment_reactions WHERE comment=? AND author=?',id,user.id).run()
      else if(typeof data.emoji==='string'&&Object.hasOwn(reactions,data.emoji)){
        await sql('INSERT INTO comment_reactions(comment,author,emoji) VALUES (?,?,?) ON CONFLICT(comment,author) DO UPDATE SET emoji=excluded.emoji',id,user.id,data.emoji).run()
      }else return fail('Выберите реакцию.')
      return reply({reactions:await commentStats(sql,user,[id])})
    }
    if(post&&(path==='comment'||path==='edit-comment')){
      const body=string(data.body)
      if(!body||body.length>2000)return fail('Введите комментарий до 2000 символов.')
      if(path==='edit-comment'){
        if(!Number.isSafeInteger(data.id))return forbidden()
        const updated=await sql('UPDATE comments SET body=?,edited=? WHERE id=? AND record=? AND author=? RETURNING id,body,edited',body,now,data.id,record,user.id).first()
        return updated?reply(updated):forbidden()
      }
      const parent=data.parent??null
      if(parent!==null&&!Number.isSafeInteger(parent))return fail('Выберите комментарий.')
      const created=await sql(`INSERT INTO comments(record,author,body,created,parent)
        SELECT ?,?,?,?,? WHERE ? IS NULL OR EXISTS (SELECT 1 FROM comments WHERE id=? AND record=?) RETURNING id`,
        record,user.id,body,now,parent,parent,parent,record).first()
      if(!created)return fail('Комментарий для ответа не найден.',404)
    }else if(post&&path==='remove-comment'&&Number.isSafeInteger(data.id)){
      const deleted=await sql('DELETE FROM comments WHERE id=? AND record=? AND (author=? OR ?=1) RETURNING id',data.id,record,user.id,Number(user.role==='admin')).first()
      if(!deleted)return forbidden()
    }else if(post||path!=='comments')return forbidden()
    const {results}=await sql(`SELECT c.id,c.body,c.created,c.edited,c.author,u.nickname,u.avatar,
        c.parent,substr(p.body,1,160) quote,a.nickname replyTo FROM comments c
      JOIN users u ON u.id=c.author LEFT JOIN comments p ON p.id=c.parent AND p.record=c.record
      LEFT JOIN users a ON a.id=p.author WHERE c.record=? AND c.id<? ORDER BY c.id DESC LIMIT 31`,record,before).all()
    const page=results.slice(0,30).reverse()
    const stats=await commentStats(sql,user,page.map(c=>c.id))
    const comments=page.map(c=>({...c,reactions:stats.filter(r=>r.comment===c.id)}))
    return reply({comments,more:results.length>30,...(await counters(sql,[{id:record}],user))[0]})
  }

  // The general chat is virtual. All other rooms require an explicit membership, even for admins.
  const activePeople=async()=>{
    const {results}=await sql('SELECT id,nickname,avatar,role,permissions FROM users WHERE nickname IS NOT NULL ORDER BY nickname').all()
    return results.filter(boardAccess).map(({id,nickname,avatar})=>({id,nickname,avatar:can(user,'read')?avatar:null}))
  }
  if(!post&&path==='people')return reply({people:(await activePeople()).filter(p=>p.id!==user.id)})
  if(!post&&path==='friends'){
    const {results}=await sql('SELECT * FROM friendships WHERE low=? OR high=?',user.id,user.id).all()
    const relation=new Map(results.map(r=>[r.low===user.id?r.high:r.low,r.accepted?'friend':r.sender===user.id?'sent':'incoming']))
    const people=(await activePeople()).filter(p=>p.id!==user.id).map(p=>({...p,state:relation.get(p.id)||'none'}))
    return reply({people})
  }
  if(post&&path==='friend'){
    const {person,action}=data
    if(!Number.isSafeInteger(person)||person===user.id||!(await activePeople()).some(p=>p.id===person))return fail('Участник недоступен.')
    const pair=[Math.min(person,user.id),Math.max(person,user.id)]
    const operations={
      request:()=>sql('INSERT OR IGNORE INTO friendships(low,high,sender) VALUES (?,?,?) RETURNING sender',...pair,user.id),
      accept:()=>sql('UPDATE friendships SET accepted=1 WHERE low=? AND high=? AND sender=? AND accepted=0 RETURNING sender',...pair,person),
      cancel:()=>sql('DELETE FROM friendships WHERE low=? AND high=? AND sender=? AND accepted=0 RETURNING sender',...pair,user.id),
      decline:()=>sql('DELETE FROM friendships WHERE low=? AND high=? AND sender=? AND accepted=0 RETURNING sender',...pair,person),
      remove:()=>sql('DELETE FROM friendships WHERE low=? AND high=? AND accepted=1 RETURNING sender',...pair)
    }
    if(typeof action!=='string'||!Object.hasOwn(operations,action))return forbidden()
    if(!await operations[action]().first())return fail('Заявка уже изменилась. Обновите список.',409)
    return reply({ok:true})
  }
  if(post&&(path==='create-chat'||path==='invite')){
    if(!Array.isArray(data.people)||!data.people.every(Number.isSafeInteger))return fail('Проверьте участников.')
    const ids=[...new Set(data.people)].filter(id=>id!==user.id)
    if(!ids.length)return fail('Выберите хотя бы одного участника.')
    const allowed=new Set((await activePeople()).map(p=>p.id))
    if(ids.some(id=>!allowed.has(id)))return fail('Один из участников недоступен.')
    const direct=data.kind==='direct'
    let room
    const statements=[]
    if(path==='invite'){
      room=string(data.room)
      if(!await sql("SELECT 1 FROM chats WHERE id=? AND creator=? AND kind='group'",room,user.id).first())return forbidden()
    }else{
      if(!['direct','group'].includes(data.kind)||(direct&&ids.length!==1))return fail('Выберите тип беседы.')
      const name=direct?'':string(data.name).replace(/\s+/gu,' ')
      if(!direct&&(!name||name.length>80))return fail('Укажите название до 80 символов.')
      room=direct?'dm-'+[user.id,ids[0]].sort((a,b)=>a-b).join('-'):crypto.randomUUID()
      statements.push(sql('INSERT OR IGNORE INTO chats(id,kind,name,creator,created) VALUES (?,?,?,?,?)',room,data.kind,name,user.id,now))
    }
    statements.push(sql('INSERT OR IGNORE INTO chat_members(room,person) SELECT ?,value FROM json_each(?)',room,JSON.stringify([user.id,...ids])))
    await db.batch(statements)
    return reply({room})
  }
  if(!post&&path==='chats'){
    const {results}=await sql(`WITH visible AS (
        SELECT 'general' id,'general' kind,'Общий чат' name,0 creator,0 created
        UNION ALL SELECT c.id,c.kind,c.name,c.creator,c.created FROM chats c JOIN chat_members cm ON c.id=cm.room WHERE cm.person=?
      )
      SELECT v.*,p.id peer,p.nickname,p.avatar,substr(m.body,1,100) preview,m.created lastTime,m.id lastId,m.author lastAuthor,
        incoming.id incomingId,substr(incoming.body,1,160) incomingText,sender.nickname incomingName,
        (SELECT COUNT(*) FROM messages z WHERE z.room=v.id AND z.id>COALESCE(me.seen,0) AND z.author!=?) unread
      FROM visible v
      LEFT JOIN chat_members me ON me.room=v.id AND me.person=?
      LEFT JOIN chat_members other ON v.kind='direct' AND other.room=v.id AND other.person!=?
      LEFT JOIN users p ON p.id=other.person
      LEFT JOIN messages m ON m.id=(SELECT MAX(id) FROM messages WHERE room=v.id)
      LEFT JOIN messages incoming ON incoming.id=(
        SELECT MAX(z.id) FROM messages z WHERE v.kind!='general' AND z.room=v.id AND z.id>COALESCE(me.seen,0) AND z.author!=?
      )
      LEFT JOIN users sender ON sender.id=incoming.author
      ORDER BY v.kind='general' DESC, COALESCE(m.created,v.created) DESC`,user.id,user.id,user.id,user.id,user.id).all()
    const pending=await sql('SELECT u.role,u.permissions FROM friendships f JOIN users u ON u.id=f.sender WHERE (f.low=? OR f.high=?) AND f.sender!=? AND f.accepted=0',user.id,user.id,user.id).all()
    return reply({requests:pending.results.filter(boardAccess).length,rooms:results.map(r=>({...r,avatar:can(user,'read')?r.avatar:null,name:r.kind==='direct'?r.nickname||'Участник':r.name}))})
  }
  const room=string(post?data.room:query.get('room'))
  if(!room)return fail('Выберите чат.')
  const chat=room==='general'?{kind:'general'}:await sql('SELECT c.kind,c.creator FROM chats c JOIN chat_members cm ON cm.room=c.id WHERE c.id=? AND cm.person=?',room,user.id).first()
  if(!chat)return forbidden()
  if(post&&path==='viewed'){
    if(!Array.isArray(data.ids)||data.ids.length>100||!data.ids.every(Number.isSafeInteger))return fail('Некорректный список сообщений.')
    await sql(`INSERT OR IGNORE INTO message_views(message,person,viewed)
      SELECT id,?,? FROM messages WHERE room=? AND author!=? AND id IN (SELECT value FROM json_each(?))`,
      user.id,now,room,user.id,JSON.stringify(data.ids)).run()
    return reply({ok:true})
  }
  if(!post&&path==='readers'){
    const id=Number(query.get('id'))
    if(!Number.isSafeInteger(id)||!await sql('SELECT id FROM messages WHERE room=? AND id=? AND author=?',room,id,user.id).first())return forbidden()
    const {results}=await sql(`SELECT u.id,u.nickname,v.viewed FROM message_views v JOIN users u ON u.id=v.person
      WHERE v.message=? ORDER BY v.viewed DESC`,id).all()
    return reply({people:results})
  }
  if(post&&path==='edit-message'){
    const body=string(data.body)
    if(!body||body.length>4000)return fail('Напишите сообщение до 4000 символов.')
    if(!Number.isSafeInteger(data.id))return forbidden()
    const message=await sql('UPDATE messages SET body=?,edited=? WHERE id=? AND room=? AND author=? RETURNING id,body,edited',body,now,data.id,room,user.id).first()
    return message?reply({message}):forbidden()
  }
  if(post&&path==='remove-message'&&Number.isSafeInteger(data.id)){
    // Only keep the ID for other open clients. Never retain the deleted body.
    const [logged]=await db.batch([
      sql(`INSERT INTO removed_messages(message,room,removed)
        SELECT id,room,? FROM messages WHERE room=? AND id=?
        AND (author=? OR EXISTS(SELECT 1 FROM users WHERE id=? AND role='admin'))`,now,room,data.id,user.id,user.id),
      sql(`UPDATE messages SET reply_to=NULL WHERE room=? AND reply_to=?
        AND EXISTS(SELECT 1 FROM removed_messages WHERE message=? AND room=?)`,room,data.id,data.id,room),
      sql(`DELETE FROM messages WHERE id=? AND room=?
        AND EXISTS(SELECT 1 FROM removed_messages WHERE message=? AND room=?)`,data.id,room,data.id,room)
    ])
    if(!(logged.meta?.changes??logged.changes))return forbidden()
    return reply({ok:true,id:data.id})
  }
  if(post&&path==='seen'&&Number.isSafeInteger(data.id)){
    await sql(`INSERT INTO chat_members(room,person,seen) SELECT ?,?,id FROM messages WHERE room=? AND id=?
      ON CONFLICT(room,person) DO UPDATE SET seen=MAX(seen,excluded.seen)`,room,user.id,room,data.id).run()
    return reply({ok:true})
  }
  if(post&&path==='send'){
    let body=string(data.body)
    const replyTo=data.replyTo??null
    if(replyTo!==null&&(!Number.isSafeInteger(replyTo)||!await sql('SELECT id FROM messages WHERE id=? AND room=?',replyTo,room).first()))return fail('Сообщение для ответа не найдено.')
    if(data.forward!=null){
      if(!Number.isSafeInteger(data.forward)||replyTo!==null)return forbidden()
      const source=await sql(`SELECT m.body FROM messages m WHERE m.id=? AND (m.room='general' OR
        EXISTS(SELECT 1 FROM chat_members cm WHERE cm.room=m.room AND cm.person=?))`,data.forward,user.id).first()
      if(!source)return forbidden()
      body=source.body
    }
    if(!body||body.length>4000)return fail('Напишите сообщение до 4000 символов.')
    const muteKey='chat-mute:'+user.id
    const mute=await sql('SELECT until FROM limits WHERE key=?',muteKey).first()
    if(mute?.until>now)return fail('Отправка сообщений временно запрещена до '+new Date(mute.until).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'})+'.',429)
    if(chat.kind==='general'){
      const violation=prohibitedWord(body)
      if(violation){
        const strikeKey='chat-censor:'+user.id
        const strike=await sql('SELECT count,until FROM limits WHERE key=?',strikeKey).first()
        const count=strike?.until>now?strike.count:0
        const next=count+1
        if(next>=3){
          const until=now+3600000
          await db.batch([
            sql('INSERT INTO limits(key,until,count) VALUES (?,?,0) ON CONFLICT(key) DO UPDATE SET until=excluded.until,count=0',muteKey,until),
            sql('INSERT INTO limits(key,until,count) VALUES (?,?,0) ON CONFLICT(key) DO UPDATE SET until=excluded.until,count=0',strikeKey,now+86400000)
          ])
          return fail('Сообщение удалено за нарушение. После трёх нарушений отправка запрещена на 1 час.',429)
        }
        await sql('INSERT INTO limits(key,until,count) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET until=excluded.until,count=excluded.count',strikeKey,now+86400000,next).run()
        return fail('Сообщение удалено: оно нарушает правила общего чата. Нарушение '+next+' из 3.',422)
      }
    }
    if(chat.kind==='direct'){
      const recipient=await sql('SELECT u.role,u.permissions FROM users u JOIN chat_members cm ON cm.person=u.id WHERE cm.room=? AND cm.person!=?',room,user.id).first()
      if(!recipient||!boardAccess(recipient))return fail('Собеседник сейчас недоступен.')
    }
    const message=await sql('INSERT INTO messages(room,author,body,created,reply_to,forwarded) VALUES (?,?,?,?,?,?) RETURNING id,author,body,created,reply_to,forwarded',room,user.id,body,now,replyTo,Number(data.forward!=null)).first()
    return reply({message:{...message,nickname:user.nickname}},201)
  }
  if(!post&&path==='messages'){
    const ascending=after>0
    const select=`SELECT m.id,m.body,m.author,m.created,m.edited,m.reply_to,m.forwarded,u.nickname,
      substr(parent.body,1,160) quote,actor.nickname replyName,
      (m.author=? AND EXISTS(SELECT 1 FROM message_views v WHERE v.message=m.id)) isRead
      FROM messages m JOIN users u ON m.author=u.id
      LEFT JOIN messages parent ON parent.id=m.reply_to AND parent.room=m.room LEFT JOIN users actor ON actor.id=parent.author
      WHERE m.room=?`
    const {results}=await sql(select+` AND m.id<? AND m.id>? ORDER BY m.id ${ascending?'ASC':'DESC'} LIMIT 51`,user.id,room,before,after).all()
    const messages=results.slice(0,50)
    const since=Number(query.get('since'))
    let changed=[],readIds=[],removed=[]
    if(ascending&&Number.isSafeInteger(since)&&since>0){
      removed=(await sql('SELECT message FROM removed_messages WHERE room=? AND removed>=? AND message<=?',room,since,after).all()).results.map(r=>r.message)
      changed=(await sql(select+' AND m.id<=? AND (m.edited>=? OR parent.edited>=?)',user.id,room,after,since,since).all()).results
      readIds=(await sql(`SELECT DISTINCT v.message FROM message_views v JOIN messages m ON m.id=v.message
        WHERE m.room=? AND m.author=? AND m.id<=? AND v.viewed>=?`,room,user.id,after,since).all()).results.map(r=>r.message)
    }
    const members=chat.kind==='group'&&!after
      ?(await sql('SELECT u.id,u.nickname FROM users u JOIN chat_members cm ON cm.person=u.id WHERE cm.room=? ORDER BY u.nickname',room).all()).results:undefined
    return reply({messages:ascending?messages:messages.reverse(),more:results.length>50,members,changed,readIds,removed,sync:now})
  }
  return forbidden()
}
