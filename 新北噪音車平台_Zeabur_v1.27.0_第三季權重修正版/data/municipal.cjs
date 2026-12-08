'use strict';
const crypto=require('node:crypto');
const batch=require('../data/municipal-mailbox.json');
const municipal=p=>String(p.layer||'').includes('市政信箱');
const caseId=p=>String(p.案號||p.case_no||p.caseNo||'').normalize('NFKC').trim().toUpperCase();
const copy=v=>JSON.parse(JSON.stringify(v));
const coordinates=p=>p.lat!==null&&p.lng!==null&&p.lat!==''&&p.lng!==''&&Number.isFinite(Number(p.lat))&&Number.isFinite(Number(p.lng))&&Number(p.lat)>=21&&Number(p.lat)<=26.5&&Number(p.lng)>=118&&Number(p.lng)<=123.5;
const locationFields=['lat','lng','geo_source','coordinate_source','coordinate_history','coordinate_corrections','最近架設點距離m','最近架設點ID','500m內固定點','500m內移動點','500公尺內固定點','500公尺內移動點','涵蓋半徑m','歷年執行次數','布點缺口','布點缺口原始值','gap_level'];
function deduplicate(points){
 const result=[],index=new Map();let removed=0;
 for(const p of points){const id=municipal(p)&&caseId(p);if(!id){result.push(copy(p));continue;}const key=id;
  if(!index.has(key)){index.set(key,result.length);result.push({...copy(p),案號:id,案件量:1,市政信箱量:1});continue;}
  removed++;const i=index.get(key),previous=result[i];
  const selected=coordinates(p)&&(!coordinates(previous)||(/人工|exact|精準/.test(String(p.geo_source))&&!/人工|exact|精準/.test(String(previous.geo_source))))?p:previous;
  const content=[previous.陳情內容,p.陳情內容].filter(Boolean).sort((a,b)=>b.length-a.length)[0];
  result[i]={...copy(previous),...copy(selected),案號:id,案件量:1,市政信箱量:1,...(content?{陳情內容:content}:{})};
 }
 return {points:result,removed};
}
function summarize(points,previous={}){
 const count=test=>points.filter(test).length;
 return {...previous,record_count:points.length,local_1999_count:count(municipal),central_complaint_count:count(p=>String(p.layer).includes('中央陳情')),police_hotspot_count:count(p=>String(p.layer).includes('警察')),monitor_count:count(p=>String(p.layer).includes('聲音照相監測點位')),complaint_gap_count:count(p=>String(p.layer).includes('陳情')&&p.布點缺口==='是'),complaint_covered_count:count(p=>String(p.layer).includes('陳情')&&p.布點缺口==='否'),geo_exact_count:count(p=>coordinates(p)&&/^(exact|精準座標)$/.test(String(p.geo_source))),geo_approx_count:count(p=>coordinates(p)&&/approx|近似|行政區/i.test(String(p.geo_source))),geo_missing_count:count(p=>!coordinates(p))};
}
function mergeBatch(data){
 const exclusions=new Map(batch.legacyExcluded.map(p=>[p.id,p]));let excluded=0,added=0,matched=0;
 const kept=data.points.filter(p=>{const e=exclusions.get(p.id);const reject=municipal(p)&&!caseId(p)&&e&&e.source===p.source&&e.date===p.date&&e.address===p.address;if(reject)excluded++;return !reject;});
 const normalized=deduplicate(kept),points=normalized.points,index=new Map(points.map((p,i)=>[municipal(p)&&caseId(p),i]).filter(([k])=>k));
 for(const row of batch.records){const i=index.get(caseId(row));if(i===undefined){index.set(caseId(row),points.length);points.push(copy(row));added++;continue;}
  matched++;const old=points[i],next={...copy(old),...copy(row),id:old.id||row.id};
  if(coordinates(old)){for(const key of locationFields)if(old[key]!==undefined)next[key]=copy(old[key]);}
  if(old.road)next.road=old.road;
  if(old.夜間案件!=null)next.夜間案件=old.夜間案件;
  points[i]=next;
 }
 const summary={...summarize(points,data.summary),municipal_update_batch:batch.batchId,municipal_source_as_of:batch.sourceAsOf,municipal_update:{batchId:batch.batchId,sourceFiles:batch.files.length,sourceCases:batch.records.length,added,matched,duplicatesRemoved:normalized.removed,summaryRowsRemoved:excluded,missingCoordinates:points.filter(p=>municipal(p)&&!coordinates(p)).length},note:'市政信箱依案號去重，統計表列已排除；未提供座標者保留案件並待校正。候選及已發布季度名單沿用既有版本。'};
 return {data:{...copy(data),points,summary},counts:summary.municipal_update};
}
function applyOnce({store,getData,setData}){
 const s=store.read();if((s.appliedDataUpdates||[]).includes(batch.batchId))return {applied:false};
 const current=getData();if(!current?.data||!current.data.points.length){store.mutate(s=>{s.appliedDataUpdates=[...(s.appliedDataUpdates||[]),batch.batchId];});return {applied:false,skippedEmpty:true};}
 if(current.data.summary?.municipal_update_batch===batch.batchId){store.mutate(s=>{s.appliedDataUpdates=[...(s.appliedDataUpdates||[]),batch.batchId];});return {applied:false,seeded:true};}
 const result=mergeBatch(current.data),value={...copy(current),data:result.data,updatedAt:store.now().toISOString(),municipalUpdatedAt:store.now().toISOString()};
 store.mutate(s=>{s.internalData=copy(value);s.appliedDataUpdates=[...(s.appliedDataUpdates||[]),batch.batchId];s.lastMunicipalUpdate={...result.counts,at:store.now().toISOString(),sourceHash:batch.sourceHash};});
 setData(value);return {applied:true,...result.counts};
}
module.exports={batch,caseId,municipal,coordinates,deduplicate,summarize,mergeBatch,applyOnce};
