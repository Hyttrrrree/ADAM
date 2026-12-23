const key = 'adam.session'
export function createClient(browser, send = fetch) {
  // Some browser privacy settings disable sessionStorage along with cookies.
  let session = ''
  try { session = browser.sessionStorage.getItem(key) || '' } catch {}
  function update(value) {
    session = value
    try {
      if (value) browser.sessionStorage.setItem(key, value)
      else browser.sessionStorage.removeItem(key)
    } catch { /* The in-memory session still works for the life of this page. */ }
  }

  return async function request(path, data) {
    const multipart=data instanceof FormData
    const headers = data ? {'X-Adam': '1'} : {}
    if(data&&!multipart)headers['Content-Type']='application/json'
    const sent = session
    if (sent) headers['X-Adam-Session'] = sent
    const res = await send('/api/' + path, {
      method: data ? 'POST' : 'GET', headers, body: multipart ? data : JSON.stringify(data),
      mode: 'same-origin', redirect: 'error', cache: 'no-store'
    })
    if (res.ok && (path.startsWith("avatar?")||path.startsWith("download?"))) return res.blob()
    const result = await res.json().catch(() => null)
    if (!result) throw new Error('Сайт временно недоступен. Попробуйте ещё раз.')
    if (!res.ok) {
      if (res.status === 401 && path !== 'login' && sent === session) {
        update('')
        browser.location.reload()
      }
      throw Object.assign(new Error(result.error),{verify:result.verify===true})
    }
    if (path === 'login') {
      if (!result.session) throw new Error('Не удалось войти. Обновите страницу.')
      update(result.session)
      return {ok:true}
    }
    if (sent === session && (path === 'logout' || path==='reset' || (path === 'me' && !result.user))) update('')
    return result
  }
}
