'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const M=require('./model.cjs');
function createStore({dir,seed,now=()=>new Date()}={}){
  const file=path.join(dir,'quarterly-state.json'),lock=path.join(dir,'quarterly.lock');
  function initial(){return {schema:1,revision:0,draft:{settings:M.defaults(now()),rows:[]},versions:JSON.parse(JSON.stringify(seed.versions)),publishedId:null};}
  function read(){
    if(!fs.existsSync(file))return initial();
    try{const raw=fs.readFileSync(file,'utf8');if(Buffer.byteLength(raw)>16*1024*1024)throw new Error('too large');const s=JSON.parse(raw);if(s.schema!==1||!Number.isSafeInteger(s.revision)||!Array.isArray(s.versions)||!Array.isArray(s.draft?.rows))throw new Error('invalid');return s;}
    catch(_){throw Object.assign(new Error('季度資料檔無法讀取，請由維運人員檢查儲存檔並還原備份；系統未覆寫原檔。'),{status:503});}
  }
  function mutate(revision,fn){
    fs.mkdirSync(dir,{recursive:true,mode:0o700});let fd;
    try{fd=fs.openSync(lock,'wx',0o600);}catch(e){throw Object.assign(new Error(e.code==='EEXIST'?'另一筆季度更新正在寫入，請稍後重新載入。':'季度儲存路徑無法寫入，請檢查掛載與權限。'),{status:503});}
    let tmp;
    try{const s=read();if(!Number.isInteger(revision)||revision!==s.revision)throw Object.assign(new Error('資料已由其他作業更新，請重新載入後再操作。'),{status:409});const result=fn(s);s.revision++;s.savedAt=now().toISOString();const data=JSON.stringify(s);if(Buffer.byteLength(data)>16*1024*1024)throw Object.assign(new Error('季度資料已達16MB，請先備份並由管理員擴充儲存設定。'),{status:413});tmp=file+'.'+crypto.randomUUID()+'.tmp';const out=fs.openSync(tmp,'wx',0o600);try{fs.writeFileSync(out,data);fs.fsyncSync(out);}finally{fs.closeSync(out);}fs.renameSync(tmp,file);const dfd=fs.openSync(dir,'r');try{fs.fsyncSync(dfd);}finally{fs.closeSync(dfd);}return {state:s,result};}
    finally{if(tmp&&fs.existsSync(tmp))fs.unlinkSync(tmp);fs.closeSync(fd);fs.unlinkSync(lock);}
  }
  function initialize(){if(fs.existsSync(file))return read();return mutate(0,s=>{s.initializedAt=now().toISOString();}).state;}
  return {read,mutate,initialize,file};
}
module.exports={createStore};
