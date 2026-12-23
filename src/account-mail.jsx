import React,{useState} from 'react'
import {Mail,LockKeyhole,ShieldCheck,Check} from 'lucide-react'
import {request,message} from './ui.jsx'

export function AccountMail({action,code,initialEmail='',onLogin}){
  const [email,setEmail]=useState(initialEmail),[password,setPassword]=useState(''),[repeat,confirm]=useState('')
  const [error,fail]=useState(''),[busy,wait]=useState(false),[done,finish]=useState(false)
  const verify=action==='verify',reset=action==='reset'
  const title=verify?'Подтвердите почту':reset?'Новый пароль':'Восстановление пароля'
  const help=verify?'Введите пароль, который вы указали при регистрации в ADAM.':reset?'Придумайте пароль от 8 символов. После смены пароля потребуется войти заново на всех устройствах.':'Укажите почту, с которой вы зарегистрировались в ADAM.'
  const result=verify?'Почта подтверждена. Теперь можно войти в ADAM.':reset?'Пароль изменён. Войдите с новым паролем.':'Если аккаунт существует, на почту придёт ссылка. Она действует 30 минут. Проверьте также папку «Спам».'
  async function submit(e){
    e.preventDefault()
    if(busy)return
    if(reset&&password!==repeat)return fail('Пароли не совпадают.')
    wait(true);fail('')
    try{
      await request(action,code?{token:code,password}:{email})
      setPassword('');confirm('');finish(true)
    }catch(e){fail(message(e))}finally{wait(false)}
  }
  return <main className="card mail-card">
    <div className="mail-symbol">{done?<Check/>:verify?<ShieldCheck/>:reset?<LockKeyhole/>:<Mail/>}</div>
    <h1>{done?(verify?'Почта подтверждена':reset?'Пароль изменён':'Проверьте почту'):title}</h1>
    <p role="status">{done?result:help}</p>
    {!done&&<form onSubmit={submit}>
      {code?<><label htmlFor="password">{verify?'Пароль от ADAM':'Новый пароль'}</label>
        <div className="input"><LockKeyhole/><input id="password" autoFocus required minLength={8} maxLength={256} type="password" autoComplete={reset?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)}/></div>
        {reset&&<><label htmlFor="repeat">Повторите пароль</label><div className="input"><LockKeyhole/><input id="repeat" required minLength={8} maxLength={256} type="password" autoComplete="new-password" value={repeat} onChange={e=>confirm(e.target.value)}/></div></>}
      </>:<><label htmlFor="email">Электронная почта</label><div className="input"><Mail/><input id="email" placeholder="name@example.com" autoFocus required type="email" autoComplete="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></div></>}
      {error&&<p role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy?'Подождите…':verify?'Подтвердить почту':reset?'Сохранить пароль':'Получить ссылку'}</button>
    </form>}
    <button className="mail-action" disabled={busy} onClick={onLogin}>{done?'Перейти ко входу':'Вернуться ко входу'}</button>
  </main>
}
