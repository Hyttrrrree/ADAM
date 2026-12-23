import React,{useEffect,useRef,useState} from 'react'
import {X,UserRound} from 'lucide-react'
import {createClient} from './client.js'
const request=createClient(window)
function message(e){return e instanceof TypeError?'Не удалось подключиться. Проверьте соединение.':e.message}
function Modal({title,close,children,className=''}){
  const ref=useRef()
  useEffect(()=>{const el=ref.current;el.showModal();return ()=>el.close()},[])
  return <dialog className={className} ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===ref.current)close()}}>
    <section><div className="row"><h2>{title}</h2><button className="icon" aria-label="Закрыть" onClick={close}><X/></button></div>{children}</section>
  </dialog>
}
function Avatar({user,preview}){
  const [image,setImage]=useState(null)
  const key=user.avatar&&preview===undefined?'avatar?id='+user.id+'&v='+encodeURIComponent(user.avatar):null
  useEffect(()=>{
    if(!key)return
    let current=true,url
    request(key).then(blob=>{
      if(!current)return
      url=URL.createObjectURL(blob)
      setImage({key,url})
    }).catch(()=>{})
    return ()=>{current=false;if(url)URL.revokeObjectURL(url)}
  },[key])
  const src=preview||(key&&key===image?.key?image.url:null)
  return <span className="avatar" aria-hidden="true">{src?<img alt="" src={src}/>:user.nickname?.[0]?.toUpperCase()||<UserRound/>}</span>
}

export {Modal,Avatar,request,message}
