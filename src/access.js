export const capabilities={
  read:'Смотреть чужие записи и профили',
  download:'Скачивать вложения',
  publish:'Создавать записи',
  editOwn:'Редактировать свои записи',
  deleteOwn:'Удалять свои записи',
  editOthers:'Редактировать чужие записи',
  deleteOthers:'Удалять чужие записи',
  categories:'Добавлять и переименовывать предметы и темы',
  removeCategory:'Удалять предметы и темы'
}
export const names={pending:'Без доступа',reader:'Читатель',teacher:'Учитель',custom:'Свои права',admin:'Администратор'}
export const roleOf=user=>user?.role==='member'?'teacher':user?.role
export const flags={read:1,download:2,publish:4,editOwn:8,deleteOwn:16,editOthers:32,deleteOthers:64,categories:128,removeCategory:256}
export const presets={pending:0,reader:3,teacher:31,admin:511}
export function rights(user){
  const role=roleOf(user)
  return role==='custom'?(user.permissions??0):(presets[role]??0)
}
export function can(user,key){return Boolean(rights(user)&flags[key])}
export function boardAccess(user){return Boolean(rights(user)&~flags.download)}
export function effectiveMask(mask){
  if(!(mask&flags.read))mask&=~(flags.editOthers|flags.deleteOthers)
  if(!(mask&(flags.read|flags.editOwn|flags.publish|flags.deleteOwn)))mask&=~flags.download
  return mask
}
