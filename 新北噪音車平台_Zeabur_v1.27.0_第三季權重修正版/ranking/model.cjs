'use strict';
const crypto=require('node:crypto');
const municipal=require('../data/municipal.cjs');
const {classify}=require('../public/summary-model.js');
const {roadName}=require('../public/planning-model.js');
const {DISTRICTS}=require('../quarterly/model.cjs');
const MODEL='rolling-road-v1';
const DEFAULTS={central:40,local:20,hot:25,night:10,gap:5};
const text=v=>String(v??'').normalize('NFKC').trim();
const number=v=>v==null||v===''||typeof v==='boolean'?null:Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
const trusted=p=>municipal.coordinates(p)&&/^(exact|精準座標|現勘GPS|原始清冊|原始清冊附座標|檔案內座標|來源附座標|地圖人工核對)$/.test(text(p.geo_source).replace(/^人工校正[:：]/,''));
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const scoringFields=['id','layer','district','road','address','lat','lng','geo_source','案件量','中央檢舉量','檢舉量','市政信箱量','超標車輛','警察案件量','人工檢核超標事件數','夜間案件','夜間比例','date','year','month'];
function options(raw={}){
 const weights={};for(const key of Object.keys(DEFAULTS)){const supplied=raw.weights?.[key],v=number(supplied);if(supplied!=null&&v==null)throw Error('權重需為非負數。');weights[key]=v==null?DEFAULTS[key]:v;if(weights[key]>100)throw Error('權重需介於0～100。');}
 const radius=number(raw.radius)??500;if(radius<=0||radius>10000)throw Error('涵蓋半徑需介於1～10,000公尺。');
 return {weights,radius};
}
function inputHash(points,raw={}){
 const rows=municipal.deduplicate(points).points.map(p=>scoringFields.map(k=>p[k]??null));
 rows.sort((a,b)=>{const x=JSON.stringify(a),y=JSON.stringify(b);return x<y?-1:x>y?1:0;});
 return hash({model:MODEL,...options(raw),rows});
}
function distance(a,b){const rad=Math.PI/180,dlat=(b.lat-a.lat)*rad,dlng=(b.lng-a.lng)*rad,s=Math.sin(dlat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dlng/2)**2;return 6371000*2*Math.atan2(Math.sqrt(s),Math.sqrt(1-s));}
function calculate(points,raw={}){
 const opts=options(raw),dedup=municipal.deduplicate(points),groups=new Map();let unassigned=0;
 const monitors=dedup.points.filter(p=>classify(p).category==='monitor'),verified=monitors.filter(trusted);
 for(const p of dedup.points){
  const type=classify(p);if(!['complaint','police','monitor'].includes(type.category))continue;
  const district=text(p.district),road=roadName({...p,quarter_label:null});
  if(!DISTRICTS.includes(district)||!road||road.includes('區')){unassigned++;continue;}
  const key=district+'|'+road;
  if(!groups.has(key))groups.set(key,{key,district,road,central:0,local:0,hot:0,night:0,events:0,nightUnknown:0,records:[],sourceIds:[]});
  const g=groups.get(key);g.records.push(p);if(p.id)g.sourceIds.push(String(p.id));
  g.central+=number(p.中央檢舉量??p.檢舉量)??0;g.local+=number(p.市政信箱量)??0;
  g.hot+=number(p.超標車輛??p.警察案件量??(type.category==='monitor'?p.人工檢核超標事件數:null))??0;
  if(type.category!=='monitor'){
   const total=number(p.案件量)??Math.max(1,(number(p.中央檢舉量??p.檢舉量)??0)+(number(p.市政信箱量)??0));
   const n=number(p.夜間案件),ratio=number(p.夜間比例);g.events+=total;
   if(n!=null&&n<=total)g.night+=n;else if(ratio!=null&&ratio<=1)g.night+=ratio*total;else g.nightUnknown+=total;
  }
 }
 const pool=[...groups.values()],maxima={central:Math.max(0,...pool.map(g=>g.central)),local:Math.max(0,...pool.map(g=>g.local)),hot:Math.max(0,...pool.map(g=>g.hot))};
 const scored=pool.map(g=>{
  g.records.sort((a,b)=>{const x=text(a.id)||JSON.stringify(a),y=text(b.id)||JSON.stringify(b);return x<y?-1:x>y?1:0;});g.sourceIds.sort();
  const representative=g.records.find(trusted)||g.records.find(municipal.coordinates)||g.records[0],precise=trusted(representative);
  let near=null,fixed=0,mobile=0;
  if(precise)for(const m of verified){const d=distance(representative,m);near=near==null?d:Math.min(near,d);if(d<=opts.radius){const kind=classify(m).kind;if(kind==='fixed')fixed++;if(kind==='mobile')mobile++;}}
  // A gap is positive only when the full monitoring inventory has verified locations.
  const gap=precise&&monitors.length>0&&verified.length===monitors.length&&near>opts.radius?1:0;
  const coverage=precise&&near!=null&&near<=opts.radius?'已涵蓋':gap?'布點缺口':'涵蓋待確認';
  const night=g.events?g.night/g.events:0,values=[g.central,g.local,g.hot];
  const components=values.map((v,i)=>maxima[['central','local','hot'][i]]?v/maxima[['central','local','hot'][i]]*opts.weights[['central','local','hot'][i]]:0);
  components.push(night*opts.weights.night,gap*opts.weights.gap);const rawScore=components.reduce((a,b)=>a+b,0);
  const missingCoordinates=g.records.filter(p=>!municipal.coordinates(p)).length;
  const warnings=[...(missingCoordinates?[`${missingCoordinates}筆來源缺座標`]:[]),...(g.nightUnknown?[`${g.nightUnknown}件夜間屬性待補；夜間計分僅使用已知事件，為下限`]:[]),...(coverage==='涵蓋待確認'?['近似／缺少座標或監測點位未全數校正，缺口分暫不加分']:[])];
  return {district:g.district,road:g.road,address:representative.address||g.district+g.road,lat:municipal.coordinates(representative)?Number(representative.lat):null,lng:municipal.coordinates(representative)?Number(representative.lng):null,geo_source:representative.geo_source||'未提供座標・待校正',source_point_id:representative.id||null,檢舉量:g.central,市政信箱量:g.local,超標車輛:g.hot,夜間比例:g.nightUnknown?null:night,夜間已知案件:g.night,夜間待補案件:g.nightUnknown,計分夜間比例:night,最近架設點距離m:near==null?null:Math.round(near*10)/10,'500m內固定點':coverage==='涵蓋待確認'?null:fixed,'500m內移動點':coverage==='涵蓋待確認'?null:mobile,涵蓋半徑m:opts.radius,gap_level:coverage,score:Math.round(rawScore*100)/100,rawScore,components,ranking_model:MODEL,source_count:g.records.length,source_ids:g.sourceIds,missing_coordinates:missingCoordinates,warnings,reason:`中央檢舉${g.central}件；市政信箱${g.local}件；熱點／超標指標${g.hot}；已知夜間${g.night}／全日${g.events}；${coverage}。加權分項：${components.map(n=>n.toFixed(2)).join('＋')}。${warnings.join('；')}`};
 }).sort((a,b)=>b.rawScore-a.rawScore||((a.district+'|'+a.road)<(b.district+'|'+b.road)?-1:1));
 const rows=scored.slice(0,100).map((r,i)=>({...r,rank:i+1,grade:i<10?'S':i<30?'A':i<60?'B':'C'}));
 return {rows,metadata:{model:MODEL,inputHash:inputHash(dedup.points,opts),weights:opts.weights,radius:opts.radius,poolCount:pool.length,rankedCount:rows.length,unassignedRecords:unassigned,duplicatesRemoved:dedup.removed,missingCoordinates:dedup.points.filter(p=>!municipal.coordinates(p)).length,normalization:maxima,scope:'目前平台全部年份資料；行政區＋結構化路段彙整；段別保留',warnings:['僅使用平台已有資料；與歷史季度成品的來源、統計期間及計分方法不同，不直接比較分數增減。','未提供行政區或有效結構化路段者留在原資料清單，待校正後才納入候選池。']}};
}
module.exports={MODEL,DEFAULTS,options,inputHash,calculate,trusted};
