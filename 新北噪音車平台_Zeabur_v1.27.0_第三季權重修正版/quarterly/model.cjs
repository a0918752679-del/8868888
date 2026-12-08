'use strict';
const crypto=require('node:crypto');
const DISTRICTS='板橋區 三重區 中和區 永和區 新莊區 新店區 土城區 蘆洲區 樹林區 汐止區 鶯歌區 三峽區 淡水區 瑞芳區 五股區 泰山區 林口區 八里區 深坑區 石碇區 坪林區 三芝區 石門區 金山區 萬里區 平溪區 雙溪區 貢寮區 烏來區'.split(' ');
const Q3=require('./q3.cjs');
const METHODS={q3:{name:'第三季規則（分項試算）',weights:[35,20,15,15,10,5],description:Q3.description},q2:{name:'第二季規則：固定式通檢成效',weights:[40,20,25,10,5],description:'檢舉量、市政信箱及固定式通檢數各除以完整候選池最大值；夜間事件／全日事件；500公尺外缺口加5分。'},q1:{name:'第一季規則：超標車輛',weights:[40,20,25,10,5],description:'檢舉量、市政信箱月次數、超標車輛及歷年執行次數做log(1+x)後min-max；缺口為1−執行次數標準化。'}};
const FIELDS={district:'行政區',road:'路段',address:'代表位置',lat:'緯度',lng:'經度',geo_source:'座標來源',central:'檢舉量',local:'市政信箱量',localMonths:'市政信箱月次數',fixed:'固定式通檢數',hot:'超標車輛數',execution:'歷年執行次數',nightEvents:'夜間事件數',allEvents:'全日事件數',nightRatio:'夜間比例',nearestM:'最近架設點距離m',coverage:'500公尺涵蓋狀態',coverageEvidence:'涵蓋查核依據',periodStart:'資料起日',asOf:'資料截止日',source:'來源檔案或批次',...Q3.fields};
const HEADERS=Object.values(FIELDS);
const text=v=>v==null?'':String(v).normalize('NFKC').trim();
const key=r=>text(r.district).replace(/\s/g,'')+'|'+text(r.road).replace(/\s/g,'');
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const number=v=>v!==null&&v!==undefined&&typeof v!=='boolean'&&String(v).trim()!==''&&/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(String(v).trim())&&Number.isFinite(Number(v))?Number(v):null;
const count=v=>{const n=number(v);return Number.isSafeInteger(n)&&n>=0?n:null;};
const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
function normalizeRows(rows){
  if(!Array.isArray(rows)||rows.length>5000)throw Object.assign(new Error('每次需提供候選資料陣列，上限5,000筆。'),{status:400});
  return rows.map((r,i)=>{
    if(!r||typeof r!=='object'||Array.isArray(r))throw Object.assign(new Error('候選資料第'+(i+1)+'列格式不正確。'),{status:400});
    const out={};for(const [f,h]of Object.entries(FIELDS)){const v=r[f]??r[h]??'';if(!['string','number'].includes(typeof v)&&v!==null)throw Object.assign(new Error(h+'格式不正確。'),{status:400});if(String(v??'').length>1000)throw Object.assign(new Error(h+'文字過長。'),{status:400});out[f]=typeof v==='number'?v:text(v);}
    return out;
  });
}
function defaults(now=new Date()){
  const local=new Date(now.getTime()+8*3600000),y=local.getUTCFullYear(),q=Math.floor(local.getUTCMonth()/3)+1;
  return {targetYear:y-1911+(q===4?1:0),targetQuarter:q===4?1:q+1,method:'q2',start:y+'-01-01',end:local.toISOString().slice(0,10),fixedPeriod:'113～115年',sourceLabel:'',scopeConfirmed:false};
}
function settings(raw={}){
  return {targetYear:Number(raw.targetYear),targetQuarter:Number(raw.targetQuarter),method:text(raw.method),start:text(raw.start),end:text(raw.end),fixedPeriod:text(raw.fixedPeriod).slice(0,150),sourceLabel:text(raw.sourceLabel).slice(0,300),scopeConfirmed:raw.scopeConfirmed===true};
}
function compare(current,previous){
  const old=new Map((previous||[]).map(r=>[key(r),r])),seen=new Set(),out=[];
  for(const r of current){const p=old.get(key(r));seen.add(key(r));const delta=p?Number(p.rank)-Number(r.rank):null;out.push({district:r.district,road:r.road,rank:r.rank,score:r.score,previousRank:p?.rank??null,delta,status:!p?'新增':delta>0?'上升':delta<0?'下降':'持平'});}
  for(const r of previous||[])if(!seen.has(key(r)))out.push({district:r.district,road:r.road,rank:null,score:null,previousRank:r.rank,delta:null,status:'移除'});
  return out;
}
function priorVersion(versions,s){return versions.filter(v=>v.year*4+v.quarter<s.targetYear*4+s.targetQuarter).sort((a,b)=>b.year*4+b.quarter-(a.year*4+a.quarter)||String(b.createdAt).localeCompare(String(a.createdAt)))[0]||null;}
function analyze(draft,versions=[]){
  if(draft.settings?.method==='q3')return Q3.analyze(draft,versions,module.exports);
  const s=settings(draft.settings),rows=normalizeRows(draft.rows||[]),issues=[],warnings=[];
  // Preserve hashes and backup compatibility for previously issued Q1/Q2-method runs.
  for(const row of rows)for(const field of Object.keys(Q3.fields))delete row[field];
  const issue=(row,field,message)=>issues.push({row,field,message});
  if(!Number.isInteger(s.targetYear)||s.targetYear<100||s.targetYear>200)issue(0,'產製年度','請填有效民國年度。');
  if(!Number.isInteger(s.targetQuarter)||s.targetQuarter<1||s.targetQuarter>4)issue(0,'產製季度','季度需為1至4。');
  if(!METHODS[s.method])issue(0,'計分方式','請選擇第一季或第二季規則。');
  if(!validDate(s.start)||!validDate(s.end)||s.start>s.end)issue(0,'資料期間','請填正確起訖日期。');
  const targetStart=Number.isInteger(s.targetYear)&&Number.isInteger(s.targetQuarter)?`${s.targetYear+1911}-${String((s.targetQuarter-1)*3+1).padStart(2,'0')}-01`:'';
  if(validDate(s.end)&&targetStart&&s.end>=targetStart)issue(0,'產製季度','下一季須晚於資料截止日所屬季度。');
  if(!s.sourceLabel)issue(0,'來源說明','請填本次原始清冊或批次說明。');
  if(s.method==='q2'&&!s.fixedPeriod)issue(0,'固定式統計期間','請填固定式通檢數的統計期間。');
  if(!s.scopeConfirmed)issue(0,'候選資料範圍','請確認已更新完整候選路段，並採同一統計口徑。');
  if(!rows.length)issue(0,'候選資料','尚未匯入候選路段計算底稿。歷史百大成品不能代替完整候選池。');
  const keys=new Set(),valid=[];
  rows.forEach((r,i)=>{
    const row=i+1,before=issues.length;
    if(!DISTRICTS.includes(r.district))issue(row,'行政區','須使用新北市29區全名。');
    if(!r.road||r.road===r.district||r.road.length>80)issue(row,'路段','請填明確路段或路口名稱。');
    if(keys.has(key(r)))issue(row,'路段','同一行政區＋路段重複，請先彙整；系統不自動相加。');keys.add(key(r));
    if(r.periodStart!==s.start)issue(row,'資料起日','本列資料起日須與設定一致，請勿沿用不同統計期間的累計量。');
    if(r.asOf!==s.end)issue(row,'資料截止日','本列截止日須與本次資料截止日一致；舊資料不會自動沿用。');
    if(!r.source)issue(row,'來源檔案或批次','請保留數據來源。');
    const required=s.method==='q1'?['central','localMonths','hot','execution']:['central','local','fixed'];
    const nums={};for(const f of required){nums[f]=count(r[f]);if(nums[f]===null)issue(row,FIELDS[f],'請填非負整數；無案件請明填0，空白表示待補。');}
    let night=null;
    if(s.method==='q1'&&r.nightEvents===''&&r.allEvents===''){night=number(r.nightRatio);if(night===null||night>1)issue(row,'夜間比例','請填0至1比例，或提供夜間與全日事件數。');}
    else{const n=count(r.nightEvents),a=count(r.allEvents);if(n===null||a===null||n>a)issue(row,'夜間／全日事件數','請填非負整數，夜間不可大於全日；全日為0時夜間須為0。');else night=a===0?0:n/a;}
    const lat=number(r.lat),lng=number(r.lng),validCoord=lat!==null&&lng!==null&&lat>=21&&lat<=26.5&&lng>=118&&lng<=123.5;
    if(!validCoord)issue(row,'座標','請補齊合理範圍的WGS84緯度、經度。未確認精度仍需明示來源。');
    if(!r.geo_source)issue(row,'座標來源','請填現勘GPS、原始清冊、地圖人工核對或近似座標。');
    let gap=null,near=number(r.nearestM);
    if(s.method==='q2'){
      if(near!==null){gap=near>500?1:0;if(r.coverage&&r.coverage!==(gap?'未涵蓋':'已涵蓋'))issue(row,'涵蓋狀態','與最近架設點距離的500公尺門檻不一致。');}
      else if(r.nearestM!=='')issue(row,'最近架設點距離m','距離須為非負數。');
      else if(['已涵蓋','未涵蓋'].includes(r.coverage))gap=r.coverage==='未涵蓋'?1:0;
      else issue(row,'涵蓋狀態','需填已確認距離或500公尺涵蓋狀態。待確認不可直接算缺口。');
      if(!r.coverageEvidence)issue(row,'涵蓋查核依據','請填涵蓋查核清冊或已核對點位依據。');
    }
    if(issues.length===before)valid.push({...r,...nums,lat,lng,night,nearestM:near,gap});
  });
  const result={ready:issues.length===0,issues,warnings,inputCount:rows.length,validCount:valid.length,settings:s,rows:[],comparison:[],previous:null,inputHash:hash({settings:s,rows}),normalization:{}};
  if(!result.ready)return result;
  if(rows.length<100)warnings.push(`候選路段僅${rows.length}筆，本次產出${rows.length}筆，不補造至100筆。`);
  const approximate=valid.filter(r=>!/^(現勘GPS|原始清冊|原始清冊附座標|檔案內座標|來源附座標|地圖人工核對|exact)$/.test(r.geo_source)).length;
  if(approximate)warnings.push(`${approximate}筆座標未確認精度，地圖會標示待現勘；涵蓋計分依已填查核依據。`);
  const fields=s.method==='q1'?['central','localMonths','hot','execution']:['central','local','fixed'];
  for(const f of fields){const values=valid.map(r=>s.method==='q1'?Math.log1p(r[f]):r[f]);result.normalization[f]={min:Math.min(...values),max:Math.max(...values)};}
  if(s.method==='q1'&&fields.some(f=>result.normalization[f].max===result.normalization[f].min))warnings.push('第一季規則遇全數相同欄位時，min-max正規化值採0；執行次數相同時缺口分為5。');
  if(s.method==='q2'&&fields.some(f=>result.normalization[f].max===0))warnings.push('本次全數為0的指標貢獻0分，保留實際零值。');
  function norm(f,v){const n=result.normalization[f];return s.method==='q1'?(n.max===n.min?0:(Math.log1p(v)-n.min)/(n.max-n.min)):(n.max===0?0:v/n.max);}
  const scored=valid.map(r=>{
    const c=[norm('central',r.central)*40,norm(fields[1],r[fields[1]])*20,norm(fields[2],r[fields[2]])*25,r.night*10,(s.method==='q1'?1-norm('execution',r.execution):r.gap)*5];
    const rawScore=c.reduce((a,b)=>a+b,0),localUnit=s.method==='q1'?'月次數':'件';
    const reason=`中央檢舉${r.central}件；市政信箱${r[fields[1]]}${localUnit}；${s.method==='q1'?'超標車輛'+r.hot+'輛':'固定式通檢'+r.fixed+'件（'+s.fixedPeriod+'）'}；夜間${(r.night*100).toFixed(1)}%；${s.method==='q1'?'歷年執行'+r.execution+'次':r.gap?'500公尺未涵蓋':'500公尺已涵蓋'}。五項加權分數：${c.map(n=>n.toFixed(2)).join('＋')}。`;
    return {district:r.district,road:r.road,address:r.address||r.district+r.road,lat:r.lat,lng:r.lng,geo_source:r.geo_source,檢舉量:r.central,市政信箱量:s.method==='q2'?r.local:null,市政信箱月次數:s.method==='q1'?r.localMonths:null,固定式通檢數:s.method==='q2'?r.fixed:null,超標車輛:s.method==='q1'?r.hot:null,歷年執行次數:s.method==='q1'?r.execution:null,夜間比例:r.night,最近架設點距離m:r.nearestM,gap_level:s.method==='q1'?'依歷年執行次數':r.gap?'布點缺口':'已涵蓋',coverageEvidence:r.coverageEvidence,score:Math.round(rawScore*100)/100,rawScore,components:c,reason,method:s.method,quarter_label:`${s.targetYear}年第${s.targetQuarter}季`,source_period:s.start+'～'+s.end,data_as_of:s.end,source:r.source,year:String(s.targetYear)};
  }).sort((a,b)=>b.rawScore-a.rawScore||(key(a)<key(b)?-1:key(a)>key(b)?1:0));
  result.rows=scored.slice(0,100).map((r,i)=>({...r,rank:i+1,grade:i<10?'S':i<30?'A':i<70?'B':'C'}));
  const prior=priorVersion(versions,s);result.previous=prior?{id:prior.id,year:prior.year,quarter:prior.quarter,method:prior.method}:null;
  result.comparison=prior?compare(result.rows,prior.rows):[];
  if(prior&&prior.method!==s.method)warnings.push('前季與本次計分方式不同，名次差異包含方法調整，不代表單純陳情增減。');
  result.previewHash=hash({inputHash:result.inputHash,previous:result.previous,rows:result.rows});
  return result;
}
module.exports={DISTRICTS,METHODS,FIELDS,HEADERS,text,key,hash,count,number,validDate,normalizeRows,defaults,settings,compare,priorVersion,analyze};
