import React,{useState} from 'react'
import {Star,Eye,EyeOff,Search} from 'lucide-react'
import {Modal} from './ui.jsx'
import {ancestors,flattenCategories,categoryScope} from './tree.js'

export function categoryName(categories,id){
  const node=categories.find(c=>c.id===id)
  if(!node)return ''
  const path=[...ancestors(categories,node),node].map(c=>c.name)
  if(path.length>5)path.splice(2,path.length-3,'…')
  return path.join(' / ')
}

export function Preferences({category,save,busy,compact=false}){
  const c=category
  const fav=c.favorite?'Убрать из избранного':'В избранное'
  const hide=c.hidden?'Показать':'Скрыть'
  return <div className={'pref-actions'+(compact?' compact':'')}>
    <button className="fav" title={fav} aria-label={fav+' — '+c.name} aria-pressed={!!c.favorite}
      disabled={busy} onClick={()=>save(c,'favorite')}><Star/>{!compact&&(c.favorite?'В избранном':fav)}</button>
    <button title={hide} aria-label={hide+' — '+c.name} disabled={busy} onClick={()=>save(c,'hidden')}>
      {c.hidden?<Eye/>:<EyeOff/>}{!compact&&hide}
    </button>
  </div>
}

export function MyCategories({categories,save,busy,error,close}){
  const [query,search]=useState(''),[tab,choose]=useState('all')
  const {hidden}=categoryScope(categories)
  const rows=[],path=[]
  for(const node of flattenCategories(categories)){
    path.length=node.depth
    const title=path.length>4?[path[0],path[1],'…',path.at(-1)]:path
    if((tab==='all'||node[tab])&&node.name.toLowerCase().includes(query.trim().toLowerCase())){
      rows.push({...node,context:title.join(' / ')})
    }
    path.push(node.name)
  }
  return <Modal title="Мои категории" close={close}>
    <p>Звёздочка добавляет раздел в избранное. Если есть избранное, в недавних появятся только его записи. Скрытые разделы и их темы исчезнут из вашего каталога и ленты.</p>
    <div className="tabs pref-tabs">{[['all','Все'],['favorite','Избранное'],['hidden','Скрытые']].map(([key,title])=>
      <button key={key} aria-pressed={tab===key} onClick={()=>choose(key)}>{title}</button>)}</div>
    <div className="input"><Search/><input placeholder="Класс, предмет или тема" aria-label="Поиск категорий" value={query} onChange={e=>search(e.target.value)}/></div>
    {error&&<p role="alert">{error}</p>}
    <div className="pref-list">
      {rows.map(c=><div key={c.id} className={'pref-row'+(c.id<0?' grade':'')}>
        <div><b>{c.name}</b>
          {c.parent&&<small>{c.context}</small>}
          {hidden.has(c.id)&&<small>{c.hidden?'Скрыто':'Скрыто вместе с родительским разделом'}</small>}
        </div>
        <Preferences compact category={c} save={save} busy={busy}/>
      </div>)}
      {!rows.length&&<p>{query?'Ничего не найдено':tab==='favorite'?'В избранном пока нет категорий.':'Скрытых категорий нет.'}</p>}
    </div>
  </Modal>
}
