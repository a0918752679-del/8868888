'use strict';
const batch=require('../data/q3-update.json');
const snapshot=require('./q3-seed.json');
const initialSnapshot=require('./q3-initial-seed.json');
const {hash}=require('./model.cjs');
const municipal=require('../data/municipal.cjs');
function mergeSources(store,current,setData){
 const previous=store.read();
 if(previous.appliedDataUpdates?.includes(batch.id))return;
 if(!current.data.points.length)return;
 const points=[...current.data.points],byId=new Map(points.map((p,i)=>[p.id,i])),mail=new Map(points.flatMap((p,i)=>municipal.municipal(p)&&municipal.caseId(p)?[[municipal.caseId(p),i]]:[]));
 let added=0,matched=0;
 for(const p of batch.points){
  const i=municipal.municipal(p)?mail.get(municipal.caseId(p)):byId.get(p.id);
  if(i!==undefined){
   // Keep locally corrected locations and source text on existing records.
   const old=points[i];points[i]={...p,...old,本期歸戶路段:p.road,本期來源列:p.來源列};matched++;
  }else{points.push(p);added++;}
 }
 const summary={...municipal.summarize(points,current.data.summary),q3_batch:batch.id,q3_sources_as_of:'2026-11-21',municipal_source_as_of:'115/10/31',updated_at:'2026-11-25',q3_added:added,q3_existing:matched};
 const value={...current,data:{...current.data,points,summary},updatedAt:'2026-11-25T00:00:00+08:00'};
 store.mutate(s=>{s.internalData=value;s.appliedDataUpdates=[...(s.appliedDataUpdates||[]),batch.id];});setData(value);
}
const centralBatch=require('../data/q3-central.json');
const olderSnapshots=[initialSnapshot,require('./q3-geo-seed.json'),require('./q3-nov27-seed.json'),require('./q3-dec07-v126-seed.json')];
function mergeCentral(store,current,setData){
 if(!current.data.points.length||store.read().appliedDataUpdates?.includes(centralBatch.id))return;
 let value;
 store.mutate(state=>{
  if(state.appliedDataUpdates?.includes(centralBatch.id)){value=state.internalData;return;}
  const base=state.internalData||current,points=[...base.data.points],byId=new Map(),byCase=new Map();
  points.forEach((p,i)=>{
   if(!String(p.layer).includes('中央陳情'))return;
   byId.set(p.id,i);
   if(p.案號)byCase.set(String(p.案號).trim(),i);
  });
  for(const p of centralBatch.points){
   const i=byId.get(p.id)??byCase.get(p.案號);
   if(i===undefined){points.push(p);continue;}
   const old=points[i];
   points[i]={...p,...old,中央檢舉量:p.中央檢舉量,歸戶狀態:p.歸戶狀態,本期歸戶路段:p.road,本期來源列:p.來源列};
  }
  const summary={...municipal.summarize(points,base.data.summary),central_source_as_of:'115/10/31',central_q3_received:centralBatch.points.length,central_q3_scored:centralBatch.points.filter(p=>p.歸戶狀態==='納入').length,updated_at:'2026-11-27'};
  value={...base,updatedAt:'2026-11-27T08:00:00+08:00',data:{...base.data,points,summary}};
  state.internalData=value;state.appliedDataUpdates=[...(state.appliedDataUpdates||[]),centralBatch.id];
 });setData(value);
}
function installSnapshot(store,current){
 if(!current.data.points.length)return;
 const state=store.read();if(state.versions.some(v=>v.id===snapshot.id))return;
 const ranking=current.data.summary.ranking;
 store.mutate(state.revision,s=>{
  const oldIds=new Set(olderSnapshots.map(v=>v.id));
  const v={...snapshot,sourceDataHash:ranking.inputHash};
  s.versions.push(v);
  const season='115-3';
  const remembered=s.publishedSeasons?.[season];
  if(remembered&&oldIds.has(remembered))s.publishedSeasons[season]=v.id;
  if(oldIds.has(s.publishedId)||(!s.publishedId&&(!remembered||oldIds.has(remembered)))){
   s.publishedId=v.id;s.publishedAt=v.createdAt;
   s.publishedSeasons={...s.publishedSeasons,[season]:v.id};
  }
  const fresh=!s.draft.rows.length&&!s.draft.settings?.sourceLabel;
  if(fresh||olderSnapshots.some(old=>hash(s.draft)===hash(old.inputSnapshot)))s.draft=structuredClone(v.inputSnapshot);
 });
}
const monitorBatch=require('../data/monitor-11510.json');
function mergeMonitoring(store,current,setData) {
 if(!current.data.points.length || store.read().appliedDataUpdates?.includes(monitorBatch.id)) return;
 let value;
 store.mutate(state=>{
  const base=state.internalData||current;
  if(state.appliedDataUpdates?.includes(monitorBatch.id)){value=base;return;}
  const updates=new Map(monitorBatch.points.map(p=>[p.id,p]));
  const previous=new Map(batch.points.map(p=>[p.id,p]));
  const legacy=new Set(monitorBatch.legacyIds);
  const archived=[],points=[];
  for(const local of base.data.points){
   if(legacy.has(local.id)){archived.push(local);continue;}
   const fresh=updates.get(local.id);
   if(!fresh){points.push(local);continue;}
   updates.delete(local.id);
   const updated={...local,...fresh},original=previous.get(local.id);
   if(original){
    // Retain a locally corrected location and its provenance when replacing source fields.
    if(['lat','lng','geo_source','district','road','address'].some(k=>local[k]!==original[k])){
     for(const key of ['lat','lng','geo_source','district','road','address'])updated[key]=local[key];
    }
   }
   points.push(updated);
  }
  points.push(...updates.values());
  const summary={...municipal.summarize(points,base.data.summary),monitor_source_batch:monitorBatch.id,monitor_mobile_as_of:'115/10/31',monitor_fixed_as_of:'115/09/30',updated_at:'2026-12-07'};
  value={...base,updatedAt:'2026-12-07T09:00:00+08:00',data:{...base.data,points,summary}};
  state.monitorReferenceArchive={...(state.monitorReferenceArchive||{}),[monitorBatch.id]:archived};
  state.internalData=value;
  state.appliedDataUpdates=[...(state.appliedDataUpdates||[]),monitorBatch.id];
 });
 setData(value);
}
module.exports={mergeSources,mergeCentral,mergeMonitoring,installSnapshot};
