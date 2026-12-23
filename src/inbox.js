// The initial snapshot establishes a baseline. Older unread messages belong on the badge only.
export function updateInbox(previous,rooms,openRoom){
  const unread=rooms.reduce((sum,r)=>sum+r.unread,0)
  const cursor=rooms.reduce((max,r)=>Math.max(max,r.lastId||0),previous.cursor??0)
  const alerts=rooms.filter(r=>
    previous.cursor!=null&&r.id!==openRoom&&['direct','group'].includes(r.kind)&&r.unread>0&&
    (r.incomingId>previous.cursor||previous.alerts.some(a=>a.incomingId===r.incomingId))
  ).sort((a,b)=>b.incomingId-a.incomingId).slice(0,3)
  return {rooms,unread,cursor,alerts,error:''}
}
