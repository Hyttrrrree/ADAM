import {mkdir,readFile,writeFile,unlink} from 'node:fs/promises'
const dir='.sites-runtime/photos/'
export const BUCKET={
  async put(key,bytes){await mkdir(dir,{recursive:true});await writeFile(dir+key,bytes)},
  async get(key){
    try{return {body:await readFile(dir+key)}}catch(e){if(e.code==='ENOENT')return null;throw e}
  },
  async delete(key){await unlink(dir+key)}
}
