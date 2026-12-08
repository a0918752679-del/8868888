'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
function createStore(){
  const dir=path.resolve(process.env.BUSINESS_DATA_DIR||process.env.SECURITY_DATA_DIR||path.join(__dirname,'../var/business'));
  const file=path.join(dir,'business-state.json'), lock=file+'.lock';
  const old=path.join(process.env.SECURITY_DATA_DIR||path.join(__dirname,'../var/security'),'security-state.json');
  fs.mkdirSync(dir,{recursive:true});
  function read(){
    if(fs.existsSync(file))return JSON.parse(fs.readFileSync(file,'utf8'));
    if(!fs.existsSync(old))return {internalData:null,appliedDataUpdates:[]};
    const legacy=JSON.parse(fs.readFileSync(old,'utf8'));
    if(!legacy.internalData?.data||!Array.isArray(legacy.internalData.data.points))throw Error('舊版業務資料格式異常，請核對原資料磁碟。');
    return {internalData:legacy.internalData,appliedDataUpdates:legacy.appliedDataUpdates||[],lastMunicipalUpdate:legacy.lastMunicipalUpdate};
  }
  function mutate(change){
    const fd=fs.openSync(lock,'wx',0o600),tmp=file+'.'+randomUUID()+'.tmp';
    try{
      const state=read();change(state);fs.writeFileSync(tmp,JSON.stringify(state),{mode:0o600,flush:true});fs.renameSync(tmp,file);
    }finally{fs.closeSync(fd);fs.rmSync(tmp,{force:true});fs.rmSync(lock,{force:true});}
  }
  if(!fs.existsSync(file)&&fs.existsSync(old))mutate(()=>{});
  return {read,mutate,now:()=>new Date()};
}
module.exports={createStore};
