export const maxBytes=25*1024*1024
export const fileLimit='До 10 файлов, всего до 25 МБ'
export function attachmentError(files){
  if(files.length>10||files.reduce((sum,f)=>sum+f.size,0)>maxBytes)return fileLimit+'.'
  if(files.some(f=>!f.name||f.name.length>255))return 'Длина имени файла должна быть от 1 до 255 символов.'
  return ''
}
export function sizeLabel(size){
  if(size<1024)return size+' Б'
  return (size<1048576?Math.ceil(size/1024)+' КБ':(size/1048576).toLocaleString('ru-RU',{maximumFractionDigits:1})+' МБ')
}
