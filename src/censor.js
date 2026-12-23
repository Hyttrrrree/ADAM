const prohibited=[
  /бля(?:д|ть)/iu,/хуй/iu,/хуесос/iu,/пизд/iu,/еб(?:ать|лан|ло)/iu,/шлюх/iu,
  /fuck/iu,/shit/iu,/bitch/iu,/asshole/iu
]

export function prohibitedWord(value){
  const text=String(value||'').normalize('NFKC').replaceAll('ё','е')
  return prohibited.find(pattern=>pattern.test(text))?.source||null
}
