import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
export function localDb(file=':memory:'){
  const db=new DatabaseSync(file)
  let version=db.prepare('PRAGMA user_version').get().user_version
  const files=readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort()
  for(const name of files.slice(version)){
    db.exec('BEGIN;'+readFileSync('drizzle/'+name,'utf8')+'; PRAGMA user_version='+ ++version+'; COMMIT;')
  }
  return {
    prepare(q){
      let params=[]
      const stmt=db.prepare(q)
      return {bind(...args){params=args;return this},first(){return stmt.get(...params)??null},all(){return {results:stmt.all(...params)}},run(){return stmt.run(...params)}}
    },
    batch(rows){db.exec('BEGIN');try{const results=rows.map(s=>s.run());db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}
  }
}
