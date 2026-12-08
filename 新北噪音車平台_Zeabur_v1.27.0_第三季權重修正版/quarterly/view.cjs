'use strict';
const fs=require('node:fs'),zlib=require('node:zlib');
const model=require('./model.cjs'),q3=require('./q3.cjs');
const history=require('./reference-history.json'),initial=require('./q3-seed.json'),originalComparison=require('./q2-original-diff.json');
const centralMonths=new Map();
for(const p of require('../data/q3-central.json').points) {
  if(p.歸戶狀態!=='納入')continue;
  const key=model.key(p),months=centralMonths.get(key)||[0,0,0];
  months[p.month-8]++;centralMonths.set(key,months);
}
const baseVersions=[...history.versions,initial];
const period={1:'115/01/01–04/01',2:'115/04/02–07/31',3:'115/08/01–10/31'};
const numeric=(v)=>v==null||v===''?null:Number(v);
function listing(r){
  return {key:model.key(r),rank:r.rank,d:r.district,road:r.road,score:numeric(r.score),lat:numeric(r.lat),lng:numeric(r.lng)};
}
function details(v,r,listed,baseline){
  if(!r)return null;
  const groups=[];
  const add=(title,items)=>groups.push({title,items});
  const field=(label,value)=>[label,value==null||value===''?'未提供':value];
  const percent=v=>v==null||v===''?null:(Number(v)*100).toFixed(1)+'%';
  if(v.method==='q3'){
    const cap=v.normalization||{},w=q3.weightsFor(v.scoringVersion),weights=[w.central,w.local,w.fixed,w.mobile,w.night,w.gap],names=['中央檢舉','市政信箱','固定式成效','移動式成效','夜間比例','布點缺口'];
    const facts=[r.central===''||r.central==null?'本期缺逐案資料':r.central+' 件，候選最高 '+(cap.central?.max??'—')+' 件',r.local+' 件，候選最高 '+(cap.local?.max??'—')+' 件',r.fixedTotal===''||r.fixedTotal==null?'未取得可歸戶固定成果':r.fixedEn+' 件符合告發 ＋ '+r.fixedNotice+' 件通知到檢；最高 '+(cap.fixedTotal?.max??'—')+' 件',r.rateK+' 件成果／'+r.rateV+' 個已審系統事件；效率採計 '+r.timeK+' 件／'+Number(r.timeH||0).toFixed(2)+' 小時',r.nightEvents===''||r.nightEvents==null?'缺逐事件夜間資料':r.nightEvents+'／'+r.allEvents+' 件',r.coverage||'待查核'];
    groups.push({title:'六項加權得分',scores:names.map((n,i)=>[n,weights[i],r.components?.[i]??null,facts[i]])});
    if(v.id===initial.id) {
      const monthly=centralMonths.get(model.key(r))||[0,0,0];
      add('中央檢舉網收件',[field('115年8月',monthly[0]+' 件'),field('115年9月',monthly[1]+' 件'),field('115年10月',monthly[2]+' 件'),field('中央加權算式',r.central+' ÷ '+cap.central.max+' × '+w.central+' ＝ '+r.components[0].toFixed(4)+' 分'),field('歸戶口徑','採檢舉日期。相同影像重複檢舉及位置待核案件另列，每件歸入一處。')]);
    }
    const rateScore=cap.rate?.max&&r.rate!=null?w.rate*r.rate/cap.rate.max:0,effScore=cap.eff?.max&&r.eff!=null?w.eff*r.eff/cap.eff.max:0;
    add('移動式勤務與分母',[field('聯韻成果',r.ly),field('衛宇成果',r.wy),field('監測場次',r.sessions),field('成案率採計場次',r.rateN),field('已審事件成案率',percent(r.rate)),field('成案率部分（最多'+w.rate+'分）',rateScore.toFixed(4)),field('效率採計場次',r.timeN),field('每4小時採計成果',r.eff==null?null:r.eff.toFixed(4)),field('候選最高每4小時成果',cap.eff?.max?.toFixed(4)),field('效率部分（最多'+w.eff+'分）',effScore.toFixed(4))]);
    if(baseline)add('同季納入執行成效前後',[field('未納入成效（試算）','第'+baseline.rank+'名，'+baseline.score.toFixed(2)+'分'),field('納入成效','第'+r.rank+'名，'+r.score.toFixed(2)+'分'),field('固定及移動合計加分',(r.components[2]+r.components[3]).toFixed(4)),field('比較口徑','同一批候選與陳情，僅將固定、移動兩項設為零，再排序。')]);
    add('計算與原始列',[field('未四捨五入總分',r.rawScore?.toFixed(6)),field('定位依據',r.geo_source),field('代表位置',r.address),field('來源列',v.bundled?r.source:undefined)]);
  }else if(v.kind==='reference'&&v.quarter===1){
    add('原表計算數據',[field('檢舉量（40%）',r.檢舉量),field('市政信箱月次數（20%）',r.市政信箱月次數),field('超標車輛數（25%）',r.超標車輛),field('夜間比例（10%）',percent(r.夜間比例)),field('歷年執行次數（缺口占5%）',r.歷年執行次數),field('原表綜合分數',r.score)]);
    add('原表說明',[field('評分重點',r.reason),field('代表位置',r.address),field('計算方式','檢舉、市政月次數、超標數及歷年執行次數先取 log(1＋x)，再按完整候選池做最小最大值標準化；布點缺口為1減去執行次數的標準化值。'),field('限制','原檔只有前100名，缺完整候選池及各項加權得分。')]);
  }else if(v.kind==='reference'&&v.quarter===2){
    const x=r.detailRow||{},b=r.coverageRow||{},value=(k)=>numeric(x[k]);
    const before=value('固定式更新後分數'),final=value('最終分數');
    add('原表計分明細',[field('非固定式小計',value('非固定式小計')),field('115年固定站數',value('115固定站數')),field('113–115年固定式通檢數',value('113～115通檢數')),field('固定式成分',value('固定式成分')),field('固定式更新後分數',before),field('最終調整（依兩欄差額）',before!=null&&final!=null?(final-before).toFixed(2):null),field('原表最終分數',final)]);
    add('涵蓋與依據',[field('最近移動式距離（公尺）',b['最近移動式距離(m)']),field('移動式廠商',b['移動式廠商']),field('移動式涵蓋（原表）',b['移動式涵蓋']),field('固定式涵蓋（原表）',b['固定式涵蓋']),field('對應固定站',b['對應固定站']),field('名目配分','檢舉40、市政20、固定式通檢25、夜間10、布點缺口5。'),field('限制','原檔僅列非固定式小計，個別檢舉量、市政件數、夜間分子及分項分數未提供。')]);
  }else{
    add('季度計算資料',Object.entries({'檢舉量':r.檢舉量,'市政信箱量':r.市政信箱量,'市政信箱月次數':r.市政信箱月次數,'固定式通檢數':r.固定式通檢數,'超標車輛':r.超標車輛,'歷年執行次數':r.歷年執行次數,'夜間比例':percent(r.夜間比例),'綜合分數':r.score}).map(([k,v])=>field(k,v)));
  }
  return {...listing(r),listed,groups,geo:r.geo_source||'',source:v.sourceName||'',method:v.method};
}
function install(app,store){
  let signature='',catalog,pages,encoded,gz;
  function refresh(){
    const stat=fs.statSync(store.file,{bigint:true}),sig=stat.ino+'-'+stat.mtimeNs+'-'+stat.size;
    if(sig===signature)return;
    const state=store.read(),chosen=new Map(baseVersions.map(v=>[v.year+'-'+v.quarter,v]));
    const ids=new Set(Object.values(state.publishedSeasons||{}));if(state.publishedId)ids.add(state.publishedId);
    for(const v of state.versions)if(ids.has(v.id)&&v.id!==state.publishedId)chosen.set(v.year+'-'+v.quarter,v);
    const current=state.versions.find(v=>v.id===state.publishedId);
    if(current)chosen.set(current.year+'-'+current.quarter,current);
    pages=new Map();const seasons=[];
    for(const [id,v] of [...chosen].sort((a,b)=>a[1].year-b[1].year||a[1].quarter-b[1].quarter)){
      const rows=v.rows.map(listing),pool=v.method==='q3'&&v.inputSnapshot?q3.score(v.inputSnapshot.rows,q3.weightsFor(v.scoringVersion)).ranked:v.rows;
      const baseline=v.scoringVersion===q3.currentVersion&&v.inputSnapshot?new Map(q3.withoutMonitoring(v.inputSnapshot.rows).map(r=>[model.key(r),r])):null;
      pages.set(id,{v,baseline,byKey:new Map(pool.map(r=>[model.key(r),r]))});
      seasons.push({id,year:v.year,quarter:v.quarter,period:v.settings?v.settings.start+'～'+v.settings.end:period[v.quarter],label:v.label,monitorComparison:v.id===initial.id,bundled:!!v.bundled,rows,method:v.method,original:v.id===history.versions[1].id});
    }
    catalog={seasons};encoded=Buffer.from(JSON.stringify(catalog));gz=zlib.gzipSync(encoded);signature=sig;
  }
  app.get('/api/top100',(req,res)=>{refresh();res.set('Cache-Control','no-cache').vary('Accept-Encoding').type('application/json');if(req.acceptsEncodings('gzip'))res.set('Content-Encoding','gzip').send(gz);else res.send(encoded);});
  app.get('/api/top100/original-comparison',(req,res)=>res.json(originalComparison));
  app.get('/api/top100/point',(req,res)=>{refresh();const item=pages.get(String(req.query.season));if(!item)return res.sendStatus(404);const r=item.byKey.get(String(req.query.key));res.set('Cache-Control','no-cache').json(details(item.v,r,!!r&&r.rank<=100,item.baseline?.get(String(req.query.key))));});
}
module.exports={install};
