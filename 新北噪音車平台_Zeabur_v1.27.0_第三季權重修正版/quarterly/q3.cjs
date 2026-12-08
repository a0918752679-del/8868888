'use strict';
// Project cycles are identified by their issued quarter, independent of calendar quarters.
const currentVersion='115-q3-35-20-15-15';
const current={central:35,local:20,fixed:15,mobile:15,rate:9,eff:6,night:10,gap:5};
const legacy={central:25,local:20,fixed:20,mobile:20,rate:12,eff:8,night:10,gap:5};
function weightsFor(version){return version===currentVersion?current:legacy;}
function describe(w){return '中央'+w.central+'、市政'+w.local+'、固定'+w.fixed+'、移動'+w.mobile+'、夜間'+w.night+'、缺口'+w.gap+'。移動分內部暫沿用成案率60%、每4小時效率40%。';}
const description=describe(current);
const fields={fixedEn:'固定符合告發',fixedNotice:'固定通知到檢',rateK:'成案率分子',rateV:'成案率事件分母',timeK:'效率成案件數',timeH:'效率採計時數',rateN:'成案率採計場次',timeN:'效率採計場次',sessions:'移動場次',wy:'衛宇移動成果',ly:'聯韻移動成果',mobEn:'移動告發或人工檢核',mobNt:'移動通知到檢',fixedTotal:'固定合計成果'};
const present=v=>v!==''&&v!==null&&v!==undefined;
const val=v=>present(v)?Number(v):null;
const max=a=>Math.max(0,...a.filter(v=>v!=null));
function score(rows,weights=current) {
 const items=rows.map(row=>{
   const r={...row},v=val(r.rateV),h=val(r.timeH),n=val(r.nightEvents),a=val(r.allEvents);
   const rate=v>0?val(r.rateK)/v:null,eff=h>0?val(r.timeK)*4/h:null,night=a>0&&n!=null?n/a:null;
   return {...r,rate,eff,night};
 });
 const fields=['central','local','fixedTotal','rate','eff'];
 const maxima=Object.fromEntries(fields.map(k=>[k,max(items.map(r=>val(r[k])))]));
 const pts=(v,k,w)=>v==null||!maxima[k]?0:w*v/maxima[k];
 const ranked=items.map(r=>{
   const gap=r.coverage==='未涵蓋'&&val(r.nearestM)>500?weights.gap:0;
   const c=[pts(val(r.central),'central',weights.central),pts(val(r.local),'local',weights.local),pts(val(r.fixedTotal),'fixedTotal',weights.fixed),pts(r.rate,'rate',weights.rate)+pts(r.eff,'eff',weights.eff),weights.night*(r.night??0),gap];
   const rawScore=c.reduce((a,b)=>a+b,0);
   const reason=(present(r.central)?'中央檢舉'+r.central+'件，':'')+'市政信箱'+r.local+'件，固定成果'+(present(r.fixedTotal)?r.fixedTotal+'件':'未取得')+'，移動成果'+r.rateK+'件／已審系統事件'+r.rateV+'件，效率採計'+r.timeK+'件／'+Number(r.timeH||0).toFixed(2)+'小時。六項得分 '+c.map(n=>n.toFixed(2)).join('＋')+'。';
   return {...r,lat:val(r.lat),lng:val(r.lng),檢舉量:val(r.central),市政信箱量:val(r.local),固定式通檢數:present(r.fixedTotal)?val(r.fixedNotice):null,固定式成果:val(r.fixedTotal),移動式成果:val(r.rateK),夜間比例:r.night,最近架設點距離m:val(r.nearestM),gap_level:r.coverage,components:c,rawScore,score:Math.round(rawScore*100)/100,reason,method:'q3'};
 }).sort((a,b)=>b.rawScore-a.rawScore||((a.district+'|'+a.road)<(b.district+'|'+b.road)?-1:1));
 return {normalization:Object.fromEntries(fields.map(k=>[k,{min:0,max:maxima[k]}])),ranked:ranked.map((r,i)=>({...r,rank:i+1,grade:i<10?'S':i<30?'A':i<60?'B':i<100?'C':''}))};
}
function withoutMonitoring(rows,weights=current){
 return score(rows,{...weights,fixed:0,rate:0,eff:0}).ranked;
}
function analyze(draft,versions,M){
 const s=M.settings(draft.settings), rows=M.normalizeRows(draft.rows||[]), issues=[],warnings=[],keys=new Set();
 const issue=(row,field,message)=>issues.push({row,field,message});
 if(!Number.isInteger(s.targetYear)||s.targetYear<100||s.targetYear>200||![1,2,3,4].includes(s.targetQuarter)||!M.validDate(s.start)||!M.validDate(s.end)||s.start>s.end||!s.scopeConfirmed||!s.sourceLabel)issue(0,'日期或來源','請確認季度、起訖日、來源及候選範圍。');
 if(!rows.length)issue(0,'底稿','請提供完整候選池。');
 rows.forEach((r,i)=>{
   const k=M.key(r);
   if(!M.DISTRICTS.includes(r.district)||!r.road||keys.has(k)||r.periodStart!==s.start||r.asOf!==s.end||!r.source)issue(i+1,'路段或期間','請核對唯一行政區路段、資料期間與來源。');
   keys.add(k);
   for(const f of ['local','rateK','rateV','timeK','timeH','sessions','rateN','timeN','wy','ly','mobEn','mobNt','fixedEn','fixedNotice'])if((f==='timeH'?M.number:M.count)(r[f])===null)issue(i+1,f,'請填非負數。');
   for(const f of ['central','fixedTotal','nightEvents','allEvents'])if(present(r[f])&&M.count(r[f])===null)issue(i+1,f,'請填非負整數或留白。');
   if(+r.rateK>+r.rateV||+r.timeK>+r.rateK||(+r.timeK>0&&+r.timeH<=0)||+r.rateN>+r.sessions||+r.timeN>+r.rateN||+r.ly + +r.wy!==+r.rateK||+r.mobEn + +r.mobNt!==+r.rateK||(present(r.fixedTotal)?+r.fixedTotal!==+r.fixedEn + +r.fixedNotice:+r.fixedEn + +r.fixedNotice>0))issue(i+1,'成效','請核對分子、分母與廠商及處置小計。');
   if(present(r.nightEvents)!==present(r.allEvents)||+r.nightEvents>+r.allEvents)issue(i+1,'夜間','夜間及全日應成對提供。');
   if(present(r.lat)!==present(r.lng)||(present(r.lat)&&!(+r.lat>=24&&+r.lat<26&&+r.lng>=120&&+r.lng<123)))issue(i+1,'座標','請提供合理的成對座標或留白待核。');
   if(r.coverage==='未涵蓋'&&!(val(r.nearestM)>500&&r.coverageEvidence))issue(i+1,'缺口','需提供完整查核依據及超過500公尺之距離。');
 });
 const result={scoringVersion:currentVersion,ready:!issues.length,issues,warnings,inputCount:rows.length,validCount:rows.length-new Set(issues.filter(x=>x.row).map(x=>x.row)).size,settings:s,rows:[],comparison:[],previous:null,inputHash:M.hash({settings:s,rows}),normalization:{}};
 if(issues.length)return result;
 const scored=score(rows);result.normalization=scored.normalization;
 if(rows.every(r=>!present(r.central)))warnings.push('本期缺中央逐案明細，保留35分。');
 if(rows.every(r=>!present(r.nightEvents)))warnings.push('缺逐事件夜間判定，保留10分，未將夜間班別當成夜間事件。');
 warnings.push('每4小時效率依可採計起訖時段估算，遇明載雨濕、異常或成果未回檔者排除。未記載停機時數仍待查核。','未證實500公尺缺口者暫不給分。歷季代表座標供路段查詢；部署前須現勘。');
 result.rows=scored.ranked.slice(0,100).map(r=>({...r,quarter_label:s.targetYear+'年第'+s.targetQuarter+'季（試算）',source_period:s.start+'～'+s.end,data_as_of:s.end,year:String(s.targetYear)}));
 const prior=M.priorVersion(versions,s);result.previous=prior?{id:prior.id,year:prior.year,quarter:prior.quarter,method:prior.method}:null;result.comparison=prior?M.compare(result.rows,prior.rows):[];
 result.previewHash=M.hash({inputHash:result.inputHash,previous:result.previous,rows:result.rows});
 return result;
}
module.exports={analyze,score,withoutMonitoring,weightsFor,describe,currentVersion,fields,description};
