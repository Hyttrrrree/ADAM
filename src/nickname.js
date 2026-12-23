export const cleanNick = value => typeof value==='string'?value.trim().normalize('NFKC'):''
export const validNick = nick => /^[\p{L}\p{N}][\p{L}\p{M}\p{N}_.-]{0,29}$/u.test(nick)
export const nickHint = 'Начните ник с буквы или цифры. Можно использовать до 30 символов, включая точку, дефис и подчёркивание.'
