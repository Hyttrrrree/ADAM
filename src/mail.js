// Pin the public URL so that a request header cannot change the destination.
const origin='https://sloy-board.linenradish256.chatgpt.site'
export const hasMail=env=>Boolean(env.RESEND_API_KEY?.trim()&&env.ADAM_MAIL_FROM?.trim())
export const validEmail=value=>value.length<=254&&/^[^\s@,;<>:"\\()[\]\u0000-\u001f]+@(?:[a-z0-9-]+\.)+[a-z0-9-]+$/iu.test(value)

export async function sendLink(env,email,purpose,token){
  const signup=purpose==='verify'
  const subject=signup?'Подтвердите почту для ADAM':'Восстановление пароля ADAM'
  const action=signup?'Подтвердить почту':'Задать новый пароль'
  const url=origin+'/#'+purpose+'/'+token
  const note=signup?'Ссылка действует 24 часа.':'Ссылка действует 30 минут. После смены пароля все сеансы завершатся.'
  const ignore='Если вы не отправляли этот запрос, просто проигнорируйте письмо.'
  const response=await fetch('https://api.resend.com/emails',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
    headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},
    body:JSON.stringify({from:env.ADAM_MAIL_FROM,to:[email],subject,
      text:[subject,action+' — '+url,note,ignore].join('\n\n'),
      html:'<div lang="ru" style="max-width:520px;margin:32px auto;font:16px/1.6 Arial;color:#15213c"><b style="color:#315efb">ADAM</b><h2>'+subject+'</h2><p>'+note+'</p><p><a style="display:inline-block;background:#315efb;color:white;padding:12px 20px;border-radius:10px;text-decoration:none" href="'+url+'">'+action+'</a></p><p>'+ignore+'</p><p style="word-break:break-all">'+url+'</p></div>'})
  })
  if(!response.ok)throw new Error('Mail service unavailable')
}
