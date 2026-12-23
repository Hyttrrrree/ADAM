import {math10Statements} from './math10.js'
const primary=['Математика','Русский язык','Литература','Окружающий мир']
const arts=['Изобразительное искусство','Музыка','Труд (технология)','Физическая культура']
const common=['Русский язык','Литература','Иностранный язык','История','География','Биология']
const math=['Алгебра','Геометрия','Вероятность и статистика','Информатика','Физика']
const subjects=[
  primary,
  ...[2,3,4].map(g=>[...primary,'Иностранный язык',...arts,...(g===4?['Основы религиозных культур и светской этики']:[])]),
  ['Математика',...common,...arts],
  ['Математика',...common,'Обществознание',...arts],
  [...common,...math,'Обществознание',...arts],
  ...[8,9].map(g=>[...common,...math,'Обществознание','Химия','Основы безопасности и защиты Родины','Труд (технология)','Физическая культура',...(g===8?['Музыка']:[])]),
  ...[10,11].map(()=>[...common,'Алгебра и начала анализа',...math.slice(1),'Обществознание','Химия','Основы безопасности и защиты Родины','Физическая культура','Индивидуальный проект'])
]
// Negative keys reserve the eleven fixed roots. Existing records keep positive category ids.
export const grades=subjects.map((_,i)=>({id:-i-1,name:(i+1)+' класс'}))
const defaults=subjects.flatMap((list,i)=>list.map(name=>({name,parent:-i-1,key:(-i-1)+'\n'+name.toLowerCase()})))
export async function initializeSchool(db){
  if(await db.prepare('SELECT id FROM categories WHERE id=-1').first())return
  const roots=(await db.prepare('SELECT id,name FROM categories WHERE parent IS NULL AND id>0').all()).results
  const moved=[]
  for(const root of roots){
    const match=root.name.match(/^(.+?)\s+(1[01]|[1-9])\s*класс$/iu)
    if(!match)continue
    const name=match[1].trim(),parent=-Number(match[2])
    moved.push({id:root.id,name,parent,key:parent+'\n'+name.toLowerCase()})
  }
  // All changes commit together. The sentinel also prevents restoring deleted subjects.
  const statements=[
    db.prepare(`INSERT OR IGNORE INTO categories(id,name,normalized)
      SELECT json_extract(value,'$.id'),json_extract(value,'$.name'),'grade:'||json_extract(value,'$.id') FROM json_each(?)`).bind(JSON.stringify(grades)),
    ...moved.map(m=>db.prepare('UPDATE OR IGNORE categories SET name=?,normalized=?,parent=? WHERE id=? AND parent IS NULL').bind(m.name,m.key,m.parent,m.id)),
    db.prepare(`INSERT OR IGNORE INTO categories(name,normalized,parent)
      SELECT json_extract(value,'$.name'),json_extract(value,'$.key'),json_extract(value,'$.parent') FROM json_each(?)`).bind(JSON.stringify(defaults)),
    ...math10Statements(db),
    db.prepare(`UPDATE categories SET topics_only=1 WHERE id<0 OR parent<0
      OR EXISTS (SELECT 1 FROM categories child WHERE child.parent=categories.id)`),
    db.prepare(`INSERT OR IGNORE INTO categories(name,normalized,parent)
      SELECT 'ADAM',c.id||char(10)||'adam',c.id FROM categories c
      WHERE c.id>0 AND c.topics_only=1 AND NOT EXISTS (SELECT 1 FROM categories child WHERE child.parent=c.id)`)
  ]
  await db.batch(statements)
}
