
let base = window.NOISE_DATA || {summary:{},points:[],candidates:[]};
let sourceBase=base;
let dataRevision=0;
const store = 'ntpc_noise_v11';
const sessionMemory=new Map();
const sensitiveStorage={getItem:k=>sessionMemory.get(k)??null,setItem:(k,v)=>sessionMemory.set(k,String(v)),removeItem:k=>sessionMemory.delete(k)};
try{localStorage.removeItem(store);localStorage.removeItem('ntpc_noise_import_history_v1');}catch(_){}
const startupWarnings=[];
const isRecord=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
function readStoredJson(key,fallback){
  try{const raw=sensitiveStorage.getItem(key);return raw===null?fallback:JSON.parse(raw);}
  catch(e){startupWarnings.push('部分本機資料無法讀取，已使用內建資料；原本儲存內容未刪除。');return fallback;}
}
function safeRows(value){return Array.isArray(value)?value.filter(isRecord):[];}
function normalizeStoredExtra(value){
  const result={points:[],candidates:[],coordinateCorrections:[]};
  if(!isRecord(value)){startupWarnings.push('舊版暫存資料格式異常，已使用內建資料；原本儲存內容未刪除。');return result;}
  for(const key of ['points','candidates']){
    result[key]=safeRows(value[key]);
    if(value[key]!==undefined&&(!Array.isArray(value[key])||result[key].length!==value[key].length))startupWarnings.push('部分本機資料格式異常，已略過無法讀取的項目；原本儲存內容未刪除。');
  }
  if(isRecord(value.baseOverride)&&Array.isArray(value.baseOverride.points)&&Array.isArray(value.baseOverride.candidates)){
    result.baseOverride={...value.baseOverride,summary:isRecord(value.baseOverride.summary)?value.baseOverride.summary:{},points:safeRows(value.baseOverride.points),candidates:safeRows(value.baseOverride.candidates)};
  }else if(value.baseOverride!==undefined)startupWarnings.push('本機備份格式異常，已使用內建資料；原本儲存內容未刪除。');
  result.coordinateCorrections=normalizeCoordinateCorrections(value.coordinateCorrections);
  if(typeof value.localUpdatedAt==='string')result.localUpdatedAt=value.localUpdatedAt;
  return result;
}
let extra=normalizeStoredExtra(readStoredJson(store,{points:[],candidates:[]}));
const $ = id => document.getElementById(id);
if(extra.baseOverride)base=extra.baseOverride;
function dedupeMunicipalRows(rows){const seen=new Set();return rows.filter(p=>{if(!String(p.layer||'').includes('市政信箱'))return true;const id=String(p.案號||p.case_no||p.caseNo||'').normalize('NFKC').trim().toUpperCase();if(!id)return true;if(seen.has(id))return false;seen.add(id);return true;});}
let pointInput,pointExtra,pointRevision,joinedPoints;
function rawPoints(){
  if(pointInput!==base.points||pointExtra!==extra.points||pointRevision!==dataRevision){
    pointInput=base.points;pointExtra=extra.points;pointRevision=dataRevision;
    joinedPoints=dedupeMunicipalRows([...(pointInput||[]),...(pointExtra||[])]);
  }
  return joinedPoints;
}
const pts = () => applyCoordinateCorrections(rawPoints(),'point');
const rawCandidates = () => (extra.candidates && extra.candidates.length) ? extra.candidates : (base.candidates||[]);
const candidates = () => applyCoordinateCorrections(rawCandidates(),'candidate');
const gapRows = () => pts().filter(p => (String(p.layer).includes('陳情') || String(p.layer).includes('市政信箱')) && p['布點缺口']==='是');
function coverageRadius(){const value=Number(base.summary?.coverage_distance_m||500);return Number.isFinite(value)&&value>0?value:500;}
const map = L.map('map',{zoomControl:false,preferCanvas:true,zoomSnap:0.25,zoomDelta:0.5}).setView([25.05,121.52],11);
function addOfflineBasemap(target){
  if(!window.NTPC_BOUNDARIES)return;
  if(!target.getPane('offlineBasePane'))target.createPane('offlineBasePane');
  target.getPane('offlineBasePane').style.zIndex=190;
  target.getPane('offlineBasePane').style.pointerEvents='none';
  return L.geoJSON(window.NTPC_BOUNDARIES,{pane:'offlineBasePane',interactive:false,style:{color:'#a6bcc5',weight:.8,fillColor:'#f1f5f6',fillOpacity:1}}).addTo(target);
}
function observeMapSize(target){
  if(typeof ResizeObserver!=='function')return;
  let frame;
  const observer=new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const el=target.getContainer();if(el.clientWidth&&el.clientHeight)target.invalidateSize({pan:false});});});
  observer.observe(target.getContainer());
  target.on('unload',()=>{observer.disconnect();cancelAnimationFrame(frame);});
}
addOfflineBasemap(map);observeMapSize(map);
// 新北市 29 區行政區描邊圖層：置於底圖上方、資料點下方
map.createPane('ntpcBoundaryPane');
map.getPane('ntpcBoundaryPane').style.zIndex = 360;
map.getPane('ntpcBoundaryPane').style.pointerEvents = 'auto';
let ntpcBoundaryLayer = null;
function districtNameOf(feature){
  const p=feature?.properties||{};
  return String(p.TOWNNAME||p.townname||p.NAME||p.name||'').trim();
}
function ntpcBoundaryStyle(feature){
  const selected=String(document.getElementById('districtFilter')?.value||'').trim();
  const name=districtNameOf(feature);
  const active=selected && name===selected;
  return {
    pane:'ntpcBoundaryPane',
    color:active?'#416776':'#7e969f',
    weight:active?2.2:1,
    opacity:active?1:.72,
    fillColor:active?'#eef5f6':'#f7fafb',
    fillOpacity:active?.05:.025,
    lineCap:'round',
    lineJoin:'round',
    className:'ntpc-district-boundary'
  };
}
function syncBoundaryHighlight(){
  if(!ntpcBoundaryLayer)return;
  ntpcBoundaryLayer.setStyle(ntpcBoundaryStyle);
}
async function loadNtpcBoundaries(){
  try{
    let ntpc=window.NTPC_BOUNDARIES;
    if(!ntpc){
      const res=await fetch('geo/towns-10t.json');
      if(!res.ok)throw new Error('行政區圖資讀取失敗');
      const topology=await res.json();
      const towns=topojson.feature(topology,topology.objects.towns);
      ntpc={type:'FeatureCollection',features:towns.features.filter(f=>String(f.properties?.COUNTYNAME||'').includes('新北'))};
    }
    ntpcBoundaryLayer=L.geoJSON(ntpc,{
      pane:'ntpcBoundaryPane',
      style:ntpcBoundaryStyle,
      onEachFeature:(feature,layer)=>{
        const name=districtNameOf(feature);
        layer.bindTooltip(name,{sticky:true,direction:'top',opacity:.92,className:'ntpc-boundary-tooltip'});
        layer.on({
          mouseover:e=>{const selected=String(document.getElementById('districtFilter')?.value||'');if(!selected||name!==selected)e.target.setStyle({weight:2,color:'#34849b',fillOpacity:.08});},
          mouseout:()=>syncBoundaryHighlight(),
          click:()=>{const filter=document.getElementById('districtFilter');if(filter){filter.value=name;filter.dispatchEvent(new Event('change'));}}
        });
      }
    }).addTo(map);
    ntpcBoundaryLayer.bringToBack();
    if(window.setupBoundaryLabels)window.setupBoundaryLabels();
    if(window.fitCurrentRegion)window.fitCurrentRegion();
  }catch(err){console.warn('新北市行政區描邊載入失敗：',err);}
}
loadNtpcBoundaries();
L.control.scale({position:'bottomleft',imperial:false,maxWidth:130}).addTo(map);
const mapSourceAttribution='<a href="https://maps.nlsc.gov.tw/">內政部國土測繪中心</a>';
const tiles = {
  light:L.tileLayer('https://wmts.nlsc.gov.tw/wmts/EMAP01/default/GoogleMapsCompatible/{z}/{y}/{x}',{maxNativeZoom:19,maxZoom:20,attribution:mapSourceAttribution,className:'nlsc-light-tiles'}),
  dark:L.tileLayer('https://wmts.nlsc.gov.tw/wmts/EMAP01/default/GoogleMapsCompatible/{z}/{y}/{x}',{maxNativeZoom:19,maxZoom:20,attribution:mapSourceAttribution,className:'nlsc-dark-tiles'}),
  osm:L.tileLayer('https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}',{maxNativeZoom:19,maxZoom:20,attribution:mapSourceAttribution}),
  sat:L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Tiles &copy; Esri'})
};
tiles.light.addTo(map);
const groups={heat:L.layerGroup(),complaintBuffer:L.layerGroup(),central:L.layerGroup(),local:L.layerGroup(),complaintGap:L.layerGroup(),police:L.layerGroup(),mobileWeiYu:L.layerGroup(),mobileLienYun:L.layerGroup(),fixedChunghwa:L.layerGroup(),fixedWeiYu:L.layerGroup(),coverage:L.layerGroup(),fixedOther:L.layerGroup(),mobileOther:L.layerGroup(),candidates:L.layerGroup()};
Object.values(groups).forEach(g=>g.addTo(map));
const fieldName={id:'資料ID',source:'資料來源',date:'日期',layer:'資料圖層',subtype:'資料類型',year:'年份',vendor:'廠商',district:'行政區',road:'路段',address:'地址',lat:'緯度',lng:'經度','案件量':'案件量','中央檢舉量':'中央檢舉量','市政信箱量':'市政信箱量','超標車輛':'超標車輛','夜間案件':'夜間案件','最近架設點距離m':'最近架設點距離（公尺）','布點缺口':'布點缺口','500m內固定點':'500公尺內固定點','500公尺內固定點':'500公尺內固定點','500m內移動點':'500公尺內移動點','500公尺內移動點':'500公尺內移動點',geo_source:'座標來源',score:'綜合分數',grade:'分級',rank:'排名',gap_level:'布點狀態',reason:'建議理由'};
function displayValue(k,v){ if(k==='geo_source'){ if(v==='exact')return '精準座標'; if(v==='approx')return '近似座標'; } return v; }
function layerChecked(k){const cb=document.querySelector(`[data-layer="${k}"]`);return !cb || cb.checked;}
function setLayer(k,val){const cb=document.querySelector(`[data-layer="${k}"]`); if(cb) cb.checked=val;}
function camColor(p){return String(p.layer).includes('固定')?'#278ac2':'#df5868';}
function monitorIcon(p){const fixed=String(p.layer).includes('固定');return L.divIcon({className:'monitorPinWrap',html:`<span class="monitor-symbol ${fixed?'fixed':'mobile'} ${coordinateQuality(p).sourced?'':'approximate'}"></span>`,iconSize:[12,12],iconAnchor:[6,6],popupAnchor:[0,-8]});}
function pointColor(p){if(p.layer==='噪音檢舉網中央陳情點')return '#46d8ff'; if(String(p.layer).includes('市政信箱'))return '#2ed3ff'; if(String(p.layer).includes('警察'))return '#ffb24a'; return camColor(p);}
function groupOf(p){if(p.layer==='噪音檢舉網中央陳情點')return groups.central;if(String(p.layer).includes('市政信箱'))return groups.local;if(String(p.layer).includes('警察'))return groups.police;if(String(p.layer).includes('移動')&&p.vendor==='衛宇')return groups.mobileWeiYu;if(String(p.layer).includes('移動')&&p.vendor==='聯韻')return groups.mobileLienYun;if(String(p.layer).includes('固定')&&p.vendor==='中華電信')return groups.fixedChunghwa;if(String(p.layer).includes('固定')&&p.vendor==='衛宇')return groups.fixedWeiYu;if(String(p.layer).includes('聲音照相監測點位'))return String(p.layer).includes('固定')?groups.fixedOther:groups.mobileOther;return groups.central;}
function keyOfGroup(g){return Object.keys(groups).find(k=>groups[k]===g);}
function popup(p){const ks=['來源列','系統事件數','車牌辨識數','審查狀態','統計紀錄筆數','id','案號','layer','subtype','source','year','date','日期說明','原始地點','去重說明','vendor','district','road','address','監測時數','監測天數','場次數','人工檢核超標事件數','到檢事件數','告發件數','通知到檢件數','通知到檢數量','AB管裁罰件數','符合告發','通知到檢','總符合告發','總通知到檢','總監測天數','案件量','中央檢舉量','市政信箱量','超標車輛','夜間案件','最近架設點距離m','布點缺口','500m內固定點','500m內移動點','geo_source'];return `<b>${escapeHtml(p.layer||'資料點')}</b><br>${escapeHtml(p.address||'')}<table class="tbl">`+ks.filter(k=>p[k]!==undefined&&p[k]!==''&&p[k]!=null).map(k=>`<tr><th>${fieldName[k]||k}</th><td>${escapeHtml(displayValue(k,p[k]))}</td></tr>`).join('')+'</table>'+coordinateDetailsHtml(p,'point');}
function candidatePopupOptions(){
  const size=map.getSize(),width=Math.max(180,Math.min(380,size.x-58));
  return {className:'candidate-detail-popup',maxWidth:width,minWidth:Math.min(280,width),maxHeight:Math.max(160,Math.min(410,size.y/2-48))};
}
function candidateDecisionHtml(c){
  const counts=ntpcPlanningModel.complaintCounts(c),road=ntpcPlanningModel.roadName(c),q=coordinateQuality(c,'candidate');
  const value=n=>n===null?'未提供':n.toLocaleString('zh-TW'),score=strictCoordinateNumber(c.score),night=strictCoordinateNumber(c.夜間比例);
  const timing=Number.isFinite(night)&&night>=.5&&night<=1?'優先評估夜間監錄':'依陳情時段安排監錄';
  const action=!road?'先補齊路段與現勘座標，再安排監錄。':!q.sourced?'先現勘校正位置，再'+timing+'。':(String(c.gap_level||'').includes('缺口')?'優先評估補點；':'核對既有監測涵蓋；')+timing+'。';
  const scope=c.ranking_model?`平台全部年份跨年路段彙整；已於 ${base.summary?.ranking?.calculatedAt||'本次保存'} 自動重算。`:c.quarter_label?`${c.quarter_label}；資料期間 ${c.source_period}。`:c.year?'來源年份：'+String(c.year)+'；沿用來源既有彙整。':'原百大排行跨年彙整，未隨年份篩選。';
  const monthly=c.method==='q1',localValue=monthly?strictCoordinateNumber(c.市政信箱月次數):counts.local;
  return `<article class="candidate-decision">
    <div class="candidate-heading"><span>第 ${Number(c.rank)} 名 · ${escapeHtml(c.grade||'未分級')} 級</span><span>${c.ranking_model?'加權分數':'原分數'} ${Number.isFinite(score)?score.toFixed(2):'未提供'}</span></div>
    <h3>${escapeHtml(c.district||'行政區待確認')}｜${escapeHtml(road||'路段待補')}</h3>
    <div class="candidate-counts"><div class="candidate-total"><span>${monthly?'統計口徑':'陳情彙整量'}</span><strong data-complaint-total>${monthly?'分別統計':counts.total===null?'資料未齊':value(counts.total)}</strong>${monthly||counts.total===null?'':'<small>件</small>'}</div><div><span>中央檢舉</span><strong data-complaint-central>${value(counts.central)}</strong>${counts.central===null?'':'<small>件</small>'}</div><div><span>市政信箱</span><strong data-complaint-local>${Number.isFinite(localValue)?value(localValue):'未提供'}</strong>${Number.isFinite(localValue)?'<small>'+(monthly?'月次數':'件')+'</small>':''}</div></div>
    <section class="candidate-reason"><h4>建議原因</h4><p>${escapeHtml(c.reason||'來源未提供建議原因；請補齊依據後再決定架設。')}</p>${Number.isFinite(night)&&night>=0&&night<=1?'<p>原資料夜間比例：<b>'+Math.round(night*100)+'%</b></p>':''}</section>
    <div class="candidate-action"><b>勤務建議</b><p>${escapeHtml(action)}</p></div>
    <p class="candidate-scope">${escapeHtml(scope)}${monthly?'市政信箱為月次數，與中央案件數分別呈現。':c.method==='q3'?'依季度底稿計算，資料缺漏及標準化分母請見季度匯出清冊。':c.ranking_model?'同一行政區＋路段彙整；市政信箱按案號去重，其他來源依原紀錄口徑。':'中央與市政來源加總，未去重；不是單一座標周邊即時計數。'}</p>
    <b class="coordinate-quality ${q.level}">${escapeHtml(q.label)}</b>
    <details class="candidate-source"><summary>座標與原始資料</summary>${coordinateDetailsHtml(c,'candidate')}${c.gap_level?'<p>原資料涵蓋狀態：'+escapeHtml(c.gap_level)+'</p>':''}${c.address?'<p class="candidate-original">'+(c.method==='q3'?'代表位置：':'原始描述：')+escapeHtml(c.address)+'</p>':''}</details>
  </article>`;
}
function heatOptions(){const m=$('heatMode').value;const gradient={.18:'#fff4ad',.42:'#ffdf6b',.68:'#ffa23e',.87:'#f46b43',1:'#db3c3d'};if(m==='soft')return {radius:23,blur:25,minOpacity:.12,maxZoom:16,gradient};if(m==='core')return {radius:24,blur:18,minOpacity:.25,maxZoom:12,gradient};return {radius:29,blur:22,minOpacity:.20,maxZoom:12,gradient};}
function currentKeyword(){return $('searchInput').value.trim().toLowerCase();}
function matchKeyword(obj){const q=currentKeyword(); if(!q||looksLikeCoordinateQuery(q)) return true; return ['district','road','address','layer','vendor','year','rank','grade'].some(k=>String(obj[k]??'').toLowerCase().includes(q));}
function selectedDistrict(){return $('districtFilter').value;}
function selectedYear(){return $('yearFilter').value;}
function matchMapFilters(obj,{requireYearWhenSelected=true}={}){
  const d=selectedDistrict(), y=selectedYear();
  const objDistrict=String(obj.district||'');
  const objYear=String(obj.year||'');
  if(d && !objDistrict.includes(d)) return false;
  if(y){
    if(!objYear) return !requireYearWhenSelected;
    return objYear===String(y);
  }
  return true;
}
function filteredPoints(){return pts().filter(p=>matchMapFilters(p)&&matchKeyword(p)&&matchCoordinateScope(p));}
function filteredCandidates(){const q=currentKeyword(), g=$('gradeFilter').value;return candidates().filter(c=>matchCoordinateScope(c,'candidate')&&matchMapFilters(c,{requireYearWhenSelected:false})&&(!g||c.grade===g)&&(!q||matchKeyword(c))).slice(0,+$('rankLimit').value);}
function render(){
  document.body.classList.toggle('public-view',!!base.summary?.public_view);
  refreshCoordinateFocusContext();
  document.querySelectorAll('[data-layer]').forEach(cb=>{const label=cb.parentElement.lastChild;if(label?.nodeType===3)label.textContent=label.textContent.replace(/\d+公尺/g,coverageRadius()+'公尺');});
  for(const key of ['500m內固定點','500公尺內固定點'])fieldName[key]=coverageRadius()+'公尺內固定式歷史紀錄';
  for(const key of ['500m內移動點','500公尺內移動點'])fieldName[key]=coverageRadius()+'公尺內移動式歷史紀錄';
  Object.values(groups).forEach(g=>g.clearLayers());
  const on=Object.fromEntries(Object.keys(groups).map(k=>[k,layerChecked(k)]));
  const heat=[]; let visible=0;
  filteredPoints().forEach(p=>{
    if(!validCoordinate(p.lat,p.lng)) return;
    if(on.heat && String(p.layer).includes('陳情')) heat.push([+p.lat,+p.lng,.78]);
    if(on.complaintBuffer && coordinateQuality(p).sourced && (String(p.layer).includes('中央陳情')||String(p.layer).includes('市政信箱'))) L.circle([p.lat,p.lng],{radius:coverageRadius(),color:String(p.layer).includes('市政信箱')?'#d8a5ff':'#46d8ff',weight:1,opacity:.16,fillOpacity:.035,interactive:false}).addTo(groups.complaintBuffer);
    if(String(p.layer).includes('聲音照相監測點位')){
      const g=groupOf(p), key=keyOfGroup(g);
      if(on[key]){ L.marker([p.lat,p.lng],{icon:monitorIcon(p),keyboard:false,riseOnHover:false}).bindPopup(()=>popup(p)).addTo(g); visible++; }
      if(on.coverage&&coordinateQuality(p).sourced) L.circle([p.lat,p.lng],{radius:coverageRadius(),color:'#68d9ff',weight:1,opacity:.20,fillOpacity:.025,interactive:false}).addTo(groups.coverage);
    }else{
      const g=groupOf(p), key=keyOfGroup(g);
      if(on[key]){ L.circleMarker([p.lat,p.lng],{radius:String(p.layer).includes('警察')?5:4,color:pointColor(p),fillColor:pointColor(p),fillOpacity:coordinateQuality(p).sourced?.82:.28,weight:1,dashArray:coordinateQuality(p).sourced?null:'3 3'}).bindPopup(()=>popup(p)).addTo(g); visible++; }
    }
    if(on.complaintGap && (String(p.layer).includes('中央陳情')||String(p.layer).includes('市政信箱')) && p['布點缺口']==='是') L.circleMarker([p.lat,p.lng],{radius:8,color:'#ff526f',fillColor:'#ff526f',fillOpacity:.35,weight:2}).bindPopup(()=>popup(p)).addTo(groups.complaintGap);
  });
  if(on.heat && heat.length) L.heatLayer(heat,heatOptions()).addTo(groups.heat);
  if(on.candidates){filteredCandidates().filter(c=>validCoordinate(c.lat,c.lng)).forEach(c=>{const html=`<div class="target" style="width:24px;height:24px;border:1.5px solid #ef5b75;border-radius:50%;background:#fff4f5;display:grid;place-items:center;color:#ba4256;font-weight:900;font-size:9px;box-shadow:0 0 5px #ef5b7566">${Number(c.rank)}</div>`;L.marker([c.lat,c.lng],{icon:L.divIcon({className:'',html,iconSize:[24,24],iconAnchor:[12,12]}),keyboard:false}).bindPopup(()=>candidateDecisionHtml(c),candidatePopupOptions()).addTo(groups.candidates);visible++;});}
  drawKpis(visible); if(window.refreshInterface)window.refreshInterface();
}
function drawKpis(){const rows=pts(),sourced=rows.filter(p=>coordinateQuality(p).sourced).length;$('quality').textContent=`來源附座標／已校正 ${sourced.toLocaleString()} 筆｜近似／待確認 ${(rows.length-sourced).toLocaleString()} 筆；近似點不繪製設備涵蓋圈。`;}

function focusCandidate(rank){const c=candidates().find(x=>+x.rank===+rank);if(!c||!validCoordinate(c.lat,c.lng))return;showCoordinateFocus(+c.lat,+c.lng,'第'+c.rank+'名｜'+(c.address||c.road||'建議點位'),c,coordinateQuality(c,'candidate').sourced,'candidate');document.querySelectorAll('#dashboardRankRows tr').forEach(x=>x.classList.remove('active'));const item=document.querySelector(`#dashboardRankRows [data-rank="${rank}"]`);if(item)item.closest('tr').classList.add('active');}
function initFilters(){
  const district=selectedDistrict(),year=selectedYear();
  const years=[...new Set(pts().map(p=>String(p.year||'')).filter(Boolean))].sort();
  // Keep the selector limited to the 29 official districts; do not rewrite source records.
  $('districtFilter').innerHTML='<option value="">全新北市</option>'+Object.keys(districtCenters).map(name=>`<option>${escapeHtml(name)}</option>`).join('');
  $('yearFilter').innerHTML='<option value="">全部年份</option>'+years.map(value=>`<option>${escapeHtml(value)}</option>`).join('');
  $('districtFilter').value=Object.hasOwn(districtCenters,district)?district:'';
  $('yearFilter').value=years.includes(year)?year:'';
  dataRevision++;
}
function canonicalDistrict(value){
  const matches=Object.keys(districtCenters).filter(name=>String(value||'').includes(name));
  return matches.length===1?matches[0]:'';
}
function safeCsvCell(value){if(typeof value==='number'&&Number.isFinite(value))return String(value);const text=String(value??'');return /^[\s]*[=+@\-]/.test(text)?"'"+text:text;}
function csv(rows){if(!rows.length)return '\ufeff';const keys=Object.keys(rows[0]);return '\ufeff'+keys.map(k=>fieldName[k]||k).join(',')+'\n'+rows.map(r=>keys.map(k=>'"'+safeCsvCell(displayValue(k,r[k])).replaceAll('"','""')+'"').join(',')).join('\n');}
function download(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
function downloadCSV(name,rows){download(name,csv(rows),'text/csv;charset=utf-8');}
function downloadJSON(){const {baseOverride,...portableExtra}=extra;download('新北市噪音車平台備份檔.json',JSON.stringify({version:14,base,extra:portableExtra},null,2),'application/json;charset=utf-8');}
function normalizeHeader(h){return String(h||'').trim().replace(/^\ufeff/,'');}
function getVal(row,names){for(const n of names){if(row[n]!==undefined&&row[n]!==null&&String(row[n]).trim()!=='')return row[n];}return '';}
function parseCSV(text){
  const rows=[]; let cur='', row=[], q=false;
  for(let i=0;i<text.length;i++){const ch=text[i], nx=text[i+1];
    if(ch==='"' && q && nx==='"'){cur+='"';i++;continue;}
    if(ch==='"'){q=!q;continue;}
    if(ch===','&&!q){row.push(cur);cur='';continue;}
    if((ch==='\n'||ch==='\r')&&!q){if(ch==='\r'&&nx==='\n')i++;row.push(cur); if(row.some(x=>String(x).trim()!==''))rows.push(row); row=[]; cur=''; continue;}
    cur+=ch;
  }
  row.push(cur); if(row.some(x=>String(x).trim()!==''))rows.push(row);
  const head=(rows.shift()||[]).map(normalizeHeader);
  return rows.map(r=>Object.fromEntries(head.map((h,i)=>[h,r[i]??''])));
}
function csvRowsToPoints(rows, filename){
  const is1999 = /1999|市政信箱/.test(filename) || rows.some(r=>/1999|市政信箱/.test(String(getVal(r,['資料圖層','圖層','layer','來源','source']))));
  return rows.map((r,i)=>{
    const lat=strictCoordinateNumber(getVal(r,['緯度','lat','latitude','LAT','Y','y']));
    const lng=strictCoordinateNumber(getVal(r,['經度','lng','lon','longitude','LNG','X','x']));
    if(!validCoordinate(lat,lng)) return null;
    const layerRaw=getVal(r,['資料圖層','圖層','layer']);
    const layer = is1999 ? '市政信箱1999陳情點' : (layerRaw || '匯入資料點');
    return {
      id:'IMP'+Date.now()+'_'+i, layer, subtype:is1999?'市政信箱1999':'匯入資料', source:filename,
      year:getVal(r,['年份','年度','year']), vendor:getVal(r,['廠商','vendor']), district:getVal(r,['行政區','區別','district']), road:getVal(r,['路段','地點','road']),
      address:getVal(r,['地址','地點','陳情地點','address']), date:getVal(r,['日期','陳情日期','date']),案號:getVal(r,['案號','案件編號','case_no','caseNo']), lat, lng,
      geo_source:'匯入座標', 案件量:Number(getVal(r,['案件量','件數','數量','count'])||1), 中央檢舉量:is1999?0:Number(getVal(r,['中央檢舉量'])||0), 市政信箱量:is1999?Number(getVal(r,['案件量','件數','數量','count'])||1):Number(getVal(r,['市政信箱量'])||0), 夜間案件:Number(getVal(r,['夜間案件'])||0), 布點缺口:getVal(r,['布點缺口'])||''
    };
  }).filter(Boolean);
}

const importHistoryStore = 'ntpc_noise_import_history_v1';
const storedHistory=readStoredJson(importHistoryStore,[]);
let importHistory=safeRows(storedHistory);
if(!Array.isArray(storedHistory))startupWarnings.push('舊版匯入紀錄格式異常，原本儲存內容未刪除。');
let wiz={step:1,file:null,filename:'',rows:[],headers:[],mapping:{},points:[],invalid:[],selectedFix:0,fixMap:null,fixMarker:null,batchId:''};
const requiredFields=[
  {key:'address',label:'地址 / 陳情地點',aliases:['地址','地點','陳情地點','案發地點','發生地點','road','address']},
  {key:'count',label:'案件量 / 件數',aliases:['案件量','件數','數量','報案數','陳情數','count']},
  {key:'lat',label:'緯度',aliases:['緯度','lat','latitude','LAT','Y','y']},
  {key:'lng',label:'經度',aliases:['經度','lng','lon','longitude','LNG','X','x']},
  {key:'district',label:'行政區',aliases:['行政區','區別','district']},
  {key:'year',label:'年份',aliases:['年份','年度','year']},
  {key:'layer',label:'資料圖層 / 來源',aliases:['資料圖層','圖層','資料來源','來源','source','layer']}
];
const districtCenters={'板橋區':[25.014,121.463],'三重區':[25.061,121.488],'中和區':[24.999,121.499],'永和區':[25.010,121.515],'新莊區':[25.037,121.450],'新店區':[24.967,121.542],'土城區':[24.973,121.443],'蘆洲區':[25.085,121.473],'汐止區':[25.064,121.657],'樹林區':[24.991,121.421],'淡水區':[25.171,121.443],'三峽區':[24.934,121.370],'林口區':[25.078,121.391],'五股區':[25.083,121.438],'泰山區':[25.058,121.432],'鶯歌區':[24.956,121.352],'八里區':[25.145,121.399],'瑞芳區':[25.108,121.805],'深坑區':[25.002,121.616],'石碇區':[24.991,121.658],'坪林區':[24.935,121.711],'三芝區':[25.258,121.501],'石門區':[25.291,121.567],'金山區':[25.221,121.637],'萬里區':[25.181,121.689],'平溪區':[25.025,121.738],'雙溪區':[24.996,121.833],'貢寮區':[25.022,121.908],'烏來區':[24.865,121.551]};
function validCoordinate(lat,lng){const a=strictCoordinateNumber(lat),b=strictCoordinateNumber(lng);return Number.isFinite(a)&&Number.isFinite(b)&&a>=21&&a<=26.5&&b>=118&&b<=123.5;}
function persistImportState(next,history){let previous,oldHistory,read=false;try{previous=sensitiveStorage.getItem(store);oldHistory=sensitiveStorage.getItem(importHistoryStore);read=true;sensitiveStorage.setItem(store,JSON.stringify(next));sensitiveStorage.setItem(importHistoryStore,JSON.stringify(history));return true;}catch(e){if(read)try{if(previous===null)sensitiveStorage.removeItem(store);else sensitiveStorage.setItem(store,previous);if(oldHistory===null)localStorage.removeItem(importHistoryStore);else sensitiveStorage.setItem(importHistoryStore,oldHistory);}catch(_){}alert('本機儲存空間不足或不允許存取，尚未變更資料。請先匯出備份或減少單次匯入筆數。');return false;}}
function saveHistory(){sensitiveStorage.setItem(importHistoryStore,JSON.stringify(importHistory.slice(0,30)));}
function renderHistory(){const box=$('importHistoryList'); if(!box)return; box.innerHTML=importHistory.length?importHistory.map(h=>`<div class="historyItem"><b>${escapeHtml(h.filename)}</b><br>${escapeHtml(h.time)}<br>匯入者：${escapeHtml(h.user||'本機使用者')}｜${h.count} 筆<button onclick="rollbackImport('${escapeHtml(h.batchId)}')">↩️ 撤銷匯入</button></div>`).join(''):'<p class="hint">尚無匯入紀錄。</p>';}
function rollbackImport(batchId){
 if(!ensureAdmin())return;const h=importHistory.find(x=>x.batchId===batchId);if(!h)return;
 if(importHistory[0]!==h){alert('請由最新批次依序撤銷，避免影響後續匯入資料。');return;}
 if(!confirm(`確定撤銷「${escapeHtml(h.filename)}」這批資料？`))return;
 const next=h.kind==='restore'?h.previousExtra:{...extra,localUpdatedAt:h.previousUpdatedAt||'',points:(extra.points||[]).filter(p=>p.batch_id!==batchId),candidates:h.previousCandidates||extra.candidates};
 const history=importHistory.filter(x=>x.batchId!==batchId);if(!persistImportState(next,history))return;
 extra=next;importHistory=history;base=extra.baseOverride||sourceBase;initFilters();render();renderHistory();alert('已撤銷該批資料。');
}

function openWizard(){resetWizard(false); $('importWizard').classList.add('show'); renderHistory(); setWizardStep(1);}
function closeWizard(){ $('importWizard').classList.remove('show'); }
function resetWizard(clearFile=true){wiz={step:1,file:clearFile?null:wiz.file,filename:'',rows:[],headers:[],mapping:{},points:[],invalid:[],selectedFix:0,fixMap:wiz.fixMap||null,fixMarker:wiz.fixMarker||null,batchId:''}; ['scanResult'].forEach(id=>{const el=$(id); if(el)el.style.display='none'}); if($('scanBar'))$('scanBar').style.width='0%';}
function setWizardStep(n){wiz.step=Math.max(1,Math.min(4,n)); document.querySelectorAll('.stepBtn').forEach(b=>b.classList.toggle('active',+b.dataset.step===wiz.step)); document.querySelectorAll('.wizardStep').forEach(p=>p.classList.toggle('active',+p.dataset.panel===wiz.step)); const heads={1:'拖曳式檔案上傳',2:'智慧欄位配對',3:'地址糾錯地圖',4:'確認匯入與復原'}; const hints={1:'先做資料健康度掃描，讓承辦人知道這批資料有多少能直接定位。',2:'系統會自動配對常見欄位名稱；不確定的欄位可用下拉選單修正。',3:'定位失敗或缺少座標的資料，可用點地圖方式快速補座標。',4:'確認後才寫入平台，並建立匯入紀錄供一鍵撤銷。'}; $('wizardHeading').textContent=heads[wiz.step]; $('wizardHint').textContent=hints[wiz.step]; $('btnWizardPrev').style.display=wiz.step===1?'none':'inline-block'; $('btnWizardNext').style.display=wiz.step===4?'none':'inline-block'; $('btnWizardCommit').style.display=wiz.step===4?'inline-block':'none'; if(wiz.step===2)renderMapping(); if(wiz.step===3)renderCorrection(); if(wiz.step===4)renderReview();}
function readFileAsArrayBuffer(file){return new Promise((res,rej)=>{const r=new FileReader(); r.onload=()=>res(r.result); r.onerror=rej; r.readAsArrayBuffer(file);});}
function readFileAsText(file){return new Promise((res,rej)=>{const r=new FileReader(); r.onload=()=>res(r.result); r.onerror=rej; r.readAsText(file,'utf-8');});}
async function handleWizardFile(file){
 resetWizard();wiz.file=file;wiz.filename=file.name;
 try{
  let rows=[];const lower=file.name.toLowerCase();
  if(lower.endsWith('.json')){
   const o=JSON.parse(await readFileAsText(file));
   if(o.base&&Array.isArray(o.base.points)){
    if(!o.base.points.every(p=>validCoordinate(p.lat,p.lng)))throw new Error('備份內含無效座標，請先修正再還原。');
    const e=o.extra||{};if(e.points&&!Array.isArray(e.points))throw new Error('備份 extra.points 格式錯誤');
    wiz.restoreExtra=normalizeStoredExtra({...e,points:e.points||[],candidates:e.candidates||[],baseOverride:o.base});rows=[...o.base.points,...(e.points||[])];
   }else {rows=Array.isArray(o)?o:(o.points||[]);if(Array.isArray(o.candidates))wiz.importCandidates=o.candidates;}
  }else if(lower.endsWith('.csv'))rows=parseCSV(await readFileAsText(file));
  else if(lower.endsWith('.xlsx')||lower.endsWith('.xls')){
   const wb=XLSX.read(await readFileAsArrayBuffer(file),{type:'array'});
   const names=wb.SheetNames.filter(n=>!['百大排行輸出','系統設定'].includes(n));
   rows=names.flatMap(n=>XLSX.utils.sheet_to_json(wb.Sheets[n],{defval:''}));
  }else throw new Error('不支援的檔案格式');
  if(!Array.isArray(rows)||!rows.length||rows.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw new Error('找不到有效資料列。');
  wiz.rows=rows;wiz.headers=[...new Set(rows.flatMap(r=>Object.keys(r)))].map(normalizeHeader);autoMapping();buildPointsFromMapping(false);animateScan();
 }catch(e){resetWizard();alert('檔案讀取失敗：'+e.message);}
}

function autoMapping(){wiz.mapping={}; for(const f of requiredFields){const hit=wiz.headers.find(h=>f.aliases.some(a=>String(h).toLowerCase()===String(a).toLowerCase()))||wiz.headers.find(h=>f.aliases.some(a=>String(h).includes(a))); if(hit)wiz.mapping[f.key]=hit;}}
function mappedVal(r,key){const h=wiz.mapping[key]; return h? r[h] : '';}
function inferDistrict(txt){txt=String(txt||''); return Object.keys(districtCenters).find(d=>txt.includes(d)) || '';}
function buildPointsFromMapping(includeFixed=true){
 wiz.batchId=wiz.batchId||('BATCH_'+Date.now()+'_'+Math.random().toString(36).slice(2,8));wiz.points=[];wiz.invalid=[];
 wiz.rows.forEach((r,i)=>{
  let lat=strictCoordinateNumber(mappedVal(r,'lat')),lng=strictCoordinateNumber(mappedVal(r,'lng'));const wasValid=validCoordinate(lat,lng);
  if(!wasValid&&includeFixed&&validCoordinate(r.__fixedLat,r.__fixedLng)){lat=+r.__fixedLat;lng=+r.__fixedLng;}
  const address=String(mappedVal(r,'address')||r.address||'').trim(),district=String(mappedVal(r,'district')||inferDistrict(address)).trim();
  let layer=String(mappedVal(r,'layer')||r.資料來源||'');
  if(/聲音照相|固定式|移動式/.test(layer)){if(!layer.includes('聲音照相監測點位'))layer+='聲音照相監測點位';}
  else if(/1999|市政/.test(layer)||(!layer&&/1999|市政/.test(wiz.filename)))layer='市政信箱1999陳情點';
  else if(/中央|檢舉/.test(layer))layer='噪音檢舉網中央陳情點';else if(/警察/.test(layer))layer='警察稽查案件';else layer=layer||'匯入資料點';
  const is1999=layer.includes('市政'),rawCount=mappedVal(r,'count'),count=rawCount===''?1:Number(rawCount);
  const pt={...r,id:'IMP_'+wiz.batchId+'_'+i,batch_id:wiz.batchId,layer,subtype:r.subtype||getVal(r,['資料類型'])||'匯入資料',source:wiz.filename,year:mappedVal(r,'year'),vendor:getVal(r,['廠商','vendor']),district,road:getVal(r,['路段','road']),address,date:getVal(r,['日期','陳情日期','date']),案號:getVal(r,['案號','案件編號','case_no','caseNo']),lat,lng,geo_source:wasValid?(r.geo_source||r.座標來源||'匯入座標未確認'):'人工點選座標',案件量:Number.isFinite(count)?Math.max(0,count):0,中央檢舉量:Number(getVal(r,['中央檢舉量','檢舉量'])||0),市政信箱量:is1999?(Number(getVal(r,['市政信箱量']))||count):Number(getVal(r,['市政信箱量'])||0),夜間案件:Number(getVal(r,['夜間案件'])||0),布點缺口:getVal(r,['布點缺口'])||''};
  delete pt.__fixedLat;delete pt.__fixedLng;
  if(validCoordinate(lat,lng))wiz.points.push(pt);else wiz.invalid.push({i,row:r,address:address||JSON.stringify(r).slice(0,80),district});
 });
}

function animateScan(){buildPointsFromMapping(false); $('scanResult').style.display='block'; $('scanBar').style.width='18%'; setTimeout(()=>$('scanBar').style.width='100%',120); const total=wiz.rows.length, exact=wiz.points.length, fuzzy=Math.max(0,total-exact); $('scanTotal').textContent=total.toLocaleString(); $('scanExact').textContent=exact.toLocaleString(); $('scanFuzzy').textContent=fuzzy.toLocaleString(); $('scanText').innerHTML=`已讀取「${escapeHtml(wiz.filename)}」。共偵測到 <b>${total.toLocaleString()}</b> 筆資料。✅ ${exact.toLocaleString()} 筆已有座標｜⚠️ ${fuzzy.toLocaleString()} 筆地址模糊待確認。`;}
function renderMapping(){const opts='<option value="">— 不匯入此欄位 —</option>'+wiz.headers.map(h=>`<option>${escapeHtml(h)}</option>`).join(''); $('sourceFields').innerHTML=wiz.headers.map(h=>`<div class="mapCard">${escapeHtml(h)}</div>`).join('')||'<p class="hint">請先上傳檔案。</p>'; $('fieldConnectors').innerHTML=requiredFields.map(f=>wiz.mapping[f.key]?'<div>━━━</div>':'<div class="warnText">⋯⋯</div>').join(''); $('systemFields').innerHTML=requiredFields.map(f=>`<div class="mapCard ${wiz.mapping[f.key]?'good':'warn'}"><b>${f.label}</b><select class="fieldSelect" data-mapkey="${f.key}">${opts}</select></div>`).join(''); document.querySelectorAll('[data-mapkey]').forEach(sel=>{sel.value=wiz.mapping[sel.dataset.mapkey]||''; sel.onchange=()=>{wiz.mapping[sel.dataset.mapkey]=sel.value; buildPointsFromMapping(false); renderMapping();};});}
function renderCorrection(){buildPointsFromMapping(true); const fixed=wiz.rows.filter(r=>r.__fixedLat&&r.__fixedLng).length; $('fixList').innerHTML=wiz.invalid.length?wiz.invalid.map((x,idx)=>`<div class="fixItem ${idx===wiz.selectedFix?'active':''}" onclick="selectFix(${idx})"><b>${idx+1}. ${escapeHtml(x.district||'未判定行政區')}</b><br>${escapeHtml(x.address)}<br><span class="hint">點選後在右側地圖 Drop a pin</span></div>`).join(''):`<div class="fixItem done"><b>已無待糾錯資料</b><br>目前已有 ${fixed} 筆由人工點選補座標。</div>`; setTimeout(initCorrectionMap,80);}
function selectFix(idx){wiz.selectedFix=idx; renderCorrection(); focusFixMap();}
function initCorrectionMap(){if(!$('correctionMap') || !$('importWizard').classList.contains('show'))return; if(!wiz.fixMap){wiz.fixMap=L.map('correctionMap',{zoomControl:true,preferCanvas:true}).setView([25.05,121.52],11); addOfflineBasemap(wiz.fixMap);observeMapSize(wiz.fixMap);L.tileLayer('https://wmts.nlsc.gov.tw/wmts/EMAP01/default/GoogleMapsCompatible/{z}/{y}/{x}',{maxNativeZoom:19,maxZoom:20,attribution:mapSourceAttribution,className:'nlsc-light-tiles'}).addTo(wiz.fixMap); wiz.fixMap.on('click',e=>applyPinToCurrent(e.latlng));} setTimeout(()=>wiz.fixMap.invalidateSize(),80); focusFixMap();}
function focusFixMap(){if(!wiz.fixMap || !wiz.invalid.length)return; const cur=wiz.invalid[wiz.selectedFix]||wiz.invalid[0]; const center=districtCenters[cur.district]||[25.05,121.52]; wiz.fixMap.setView(center, cur.district?14:11);}
function applyPinToCurrent(latlng){if(!wiz.invalid.length)return; const cur=wiz.invalid[wiz.selectedFix]; cur.row.__fixedLat=latlng.lat; cur.row.__fixedLng=latlng.lng; if(wiz.fixMarker)wiz.fixMap.removeLayer(wiz.fixMarker); wiz.fixMarker=L.marker([latlng.lat,latlng.lng]).addTo(wiz.fixMap).bindPopup('已補上座標').openPopup(); buildPointsFromMapping(true); wiz.selectedFix=Math.min(wiz.selectedFix, Math.max(0,wiz.invalid.length-1)); renderCorrection();}
function renderReview(){buildPointsFromMapping(true); const fuzzy=wiz.invalid.length; const fixed=wiz.rows.filter(r=>r.__fixedLat&&r.__fixedLng).length; $('reviewText').innerHTML=`檔案：<b>${escapeHtml(wiz.filename||'尚未選擇')}</b><br>可寫入 ${wiz.points.length.toLocaleString()} 筆；仍有 ${fuzzy.toLocaleString()} 筆缺少座標，將暫不匯入。`; $('reviewChips').innerHTML=`<span class="pill2 okText">✅ 可匯入 ${wiz.points.length}</span><span class="pill2 warnText">⚠️ 待確認 ${fuzzy}</span><span class="pill2">📍 人工修正 ${fixed}</span>`; $('reviewBatchCount').textContent=wiz.points.length.toLocaleString(); $('reviewTable').innerHTML='<tr><th>地址</th><th>行政區</th><th>座標</th></tr>'+wiz.points.slice(0,8).map(p=>`<tr><td>${escapeHtml(p.address||'-')}</td><td>${escapeHtml(p.district||'-')}</td><td>${formatCoordinate(p.lat)}, ${formatCoordinate(p.lng)}</td></tr>`).join('');}
function commitWizardImport(){
 if(!ensureAdmin())return;buildPointsFromMapping(true);if(!wiz.points.length){alert('沒有可匯入的有效座標資料。');return;}
 if(wiz.invalid.length&&!confirm(`仍有 ${wiz.invalid.length} 筆座標待修正，本次只匯入 ${wiz.points.length} 筆。是否繼續？`))return;
 if(wiz.restoreExtra&&!confirm('此為完整備份，將還原此瀏覽器的資料視圖；可由匯入歷史撤銷。是否繼續？'))return;
 const previousExtra=JSON.parse(JSON.stringify(extra)),next=wiz.restoreExtra||{...extra,localUpdatedAt:new Date().toISOString(),points:[...(extra.points||[]),...wiz.points],candidates:wiz.importCandidates?.length?wiz.importCandidates:(extra.candidates||[])};
 const entry={batchId:wiz.batchId,filename:wiz.filename,time:new Date().toLocaleString('zh-TW'),user:'本機使用者',count:wiz.points.length,kind:wiz.restoreExtra?'restore':'append',previousCandidates:extra.candidates||[],previousUpdatedAt:extra.localUpdatedAt||'',...(wiz.restoreExtra?{previousExtra}:{})};
 const history=[entry,...importHistory].slice(0,30);
 if(!persistImportState(next,history))return;
 extra=next;importHistory=history;base=extra.baseOverride||sourceBase;initFilters();render();renderHistory();setSyncStatus('本機匯入待保存；按「保存資料並重算百大」同步到平台。','syncWarn');alert(`完成：${wiz.restoreExtra?'備份已還原':wiz.points.length.toLocaleString()+' 筆已匯入'}。資料保存在目前瀏覽器。`);closeWizard();
}

function handleImport(){openWizard();}
['districtFilter','yearFilter','rankLimit','gradeFilter','heatMode'].forEach(id=>$(id).addEventListener('change',()=>{clearTimeout(window.__searchTimer);render();syncBoundaryHighlight();}));
document.querySelectorAll('[data-layer]').forEach(cb=>cb.addEventListener('change',render));
$('basemap').addEventListener('change',()=>{Object.values(tiles).forEach(t=>map.removeLayer(t));tiles[$('basemap').value].addTo(map);});
$('btnSearch').onclick=render; $('searchInput').addEventListener('input',()=>{clearTimeout(window.__searchTimer);$('clearSearch').disabled=!currentKeyword();window.__searchTimer=setTimeout(render,250);});
$('btnImportCenter').onclick=()=>{if(!ensureAdmin())return;handleImport();}; $('btnCloseImportWizard').onclick=closeWizard; $('btnPickFile').onclick=()=>$('importFile').click(); $('importFile').addEventListener('change',e=>{if(e.target.files[0])handleWizardFile(e.target.files[0]);});
$('btnWizardPrev').onclick=()=>setWizardStep(wiz.step-1); $('btnWizardNext').onclick=()=>{if(wiz.step===1&&!wiz.rows.length){alert('請先上傳檔案。');return;} if(wiz.step===2){buildPointsFromMapping(false);} setWizardStep(wiz.step+1);}; $('btnWizardCommit').onclick=commitWizardImport;
document.querySelectorAll('.stepBtn').forEach(b=>b.onclick=()=>{const n=+b.dataset.step; if(n>1&&!wiz.rows.length){alert('請先上傳檔案。');return;} setWizardStep(n);});
const dz=$('dropZone'); dz.addEventListener('click',e=>{if(e.target.id!=='btnPickFile')$('importFile').click();}); ['dragenter','dragover'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.add('drag');})); ['dragleave','drop'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.remove('drag');})); dz.addEventListener('drop',e=>{const f=e.dataTransfer.files[0]; if(f)handleWizardFile(f);});
function applyStartupView(){
  // 先載入低負載地圖，再由 dashboard.js 套用綜合疊圖。
  ['heat'].forEach(k=>setLayer(k,true));
  ['complaintBuffer','candidates'].forEach(k=>setLayer(k,false));
  ['central','local','complaintGap','police','mobileWeiYu','mobileLienYun','fixedChunghwa','fixedWeiYu','coverage'].forEach(k=>setLayer(k,false));
  const bm=$('basemap'); if(bm) bm.value='light';
  const hm=$('heatMode'); if(hm) hm.value='soft';
  
}
function prepareMobileStartup(){
  const isMobile=window.matchMedia('(max-width:760px)').matches;
  if(!isMobile)return;
  document.body.classList.add('collapsed');
  document.querySelectorAll('.section').forEach((sec,i)=>{sec.open = i===0;});
}
renderHistory(); initFilters(); applyStartupView(); prepareMobileStartup(); render();

const currentUser={name:'資料工作區',username:'工作區',permissions:['data.manage','internal.read']};
function ensureAdmin(){return true;}
async function adminDownload(path,filename){
  try{
    const response=await fetch(path,{credentials:'same-origin'});
    if(!response.ok)throw Error('下載失敗，請檢查連線');
    const url=URL.createObjectURL(await response.blob()),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(error){setSyncStatus(error.message,'syncBad');}
}
async function apiCall(path, opts={}){
  const headers={'Content-Type':'application/json', ...(opts.headers||{})};

  if(opts.method&&!['GET','HEAD'].includes(opts.method.toUpperCase())&&!opts.body)opts={...opts,body:'{}'};
  const res = await fetch(path, {credentials:'same-origin',...opts, headers});
  const ct = res.headers.get('content-type') || '';
  const body = ct.includes('application/json') ? await res.json() : await res.text();
  if(!res.ok) throw new Error(typeof body==='string'?body:(body.error||JSON.stringify(body)));
  return body;
}
function setSyncStatus(msg, cls=''){
  const el=$('syncStatus'); if(!el)return;
  el.className='syncStatus '+cls; el.textContent=msg;
}
function applyServerData(payload){
  if(!payload || !payload.data)return;
  sourceBase={...payload.data,summary:{...(payload.data.summary||{}),...(payload.updatedAt?{updated_at:payload.updatedAt}:{})}};base=sourceBase;
  extra = {...extra,candidates:[]};delete extra.baseOverride;try{sensitiveStorage.setItem(store,JSON.stringify(extra));}catch(e){console.warn('目前更新僅保留於此頁面，本機儲存無法寫入。');}
  clearTimeout(window.__searchTimer);initFilters();render();
  setSyncStatus(`同步完成：資料點 ${pts().length.toLocaleString()} 筆，百大排行 ${candidates().length.toLocaleString()} 筆。\n更新時間：${payload.updatedAt||'-'}`,'syncOk');
}
async function loadServerDataOnStart(){
  try{
    const payload = await apiCall('/api/data');
    if(payload?.data)applyServerData(payload);
  }catch(err){setSyncStatus('資料暫時無法載入，請重新整理或聯絡維運人員。','syncBad');}
}
function escapeHtml(s){return String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));}
function setAiOutput(html){const el=$('aiOutput'); if(el)el.innerHTML=html;}
function updateAiCardsFromPayload(payload){
  const health=payload.health || payload?.health || {};
  const top=(payload.top||[])[0] || payload?.report?.top?.[0] || null;
  if($('aiAvgConfidence')) $('aiAvgConfidence').textContent = health.avgConfidence ?? '-';
  if($('aiNeedReview')) $('aiNeedReview').textContent = Number(health.needReview||0).toLocaleString();
  if($('aiTopScore')) $('aiTopScore').textContent = top ? (top.ai_score ?? '-') : '-';
  if($('aiTopDistrict')) $('aiTopDistrict').textContent = top ? (top.district || '-') : '-';
}
function renderHealth(payload){
  const h=payload.health||{}; updateAiCardsFromPayload({health:h, top:[]});
  setAiOutput(`<h3>資料健檢</h3><ul><li>資料總筆數：${Number(h.total||0).toLocaleString()}</li><li>平均座標信心：${h.avgConfidence??'-'}</li><li>精準：${Number(h.exact||0).toLocaleString()}｜可用：${Number(h.usable||0).toLocaleString()}｜近似：${Number(h.approximate||0).toLocaleString()}｜需人工確認：${Number(h.needReview||0).toLocaleString()}</li><li>重複場次警示：${Number((h.duplicateSessions||[]).length).toLocaleString()} 組</li></ul>${(h.issueRows||[]).slice(0,5).map(x=>`\n• ${escapeHtml(x.district)}｜信心${x.confidence}｜${escapeHtml(x.issues)}`).join('')}`);
}
function renderAiReport(payload){
  const r=payload.report||{}; updateAiCardsFromPayload({health:payload.health||{}, top:payload.top||[]});
  const bullets=(r.bullets||[]).map(x=>`<li>${escapeHtml(x)}</li>`).join('');
  setAiOutput(`<h3>${escapeHtml(r.title||'主管摘要')}</h3><ul>${bullets}</ul><div style="margin-top:8px" class="hint">LINE版：</div>${escapeHtml(r.lineText||'')}`);
}
async function runAiHealth(){if(!ensureAdmin())return;try{setAiOutput('資料健檢執行中...'); const r=await apiCall('/api/ai/health'); renderHealth(r);}catch(e){setAiOutput('資料健檢失敗：'+escapeHtml(e.message));}}
async function runAiReport(){if(!ensureAdmin())return;try{setAiOutput('主管摘要產生中...'); const r=await apiCall('/api/ai/report/monthly'); renderAiReport(r);}catch(e){setAiOutput('主管摘要失敗：'+escapeHtml(e.message));}}
async function runAiLinePreview(){if(!ensureAdmin())return;try{const q=($('aiLineQuery')?.value||'本週建議點位').trim(); const r=await apiCall('/api/ai/line-preview?q='+encodeURIComponent(q)); setAiOutput(`<h3>LINE回覆預覽</h3>${escapeHtml(r.text||'')}`);}catch(e){setAiOutput('LINE預覽失敗：'+escapeHtml(e.message));}}
async function copyAiOutput(){const text=($('aiOutput')?.innerText||$('aiOutput')?.textContent||'').trim(); if(!text){alert('目前沒有可複製內容。');return;} try{await navigator.clipboard.writeText(text); alert('已複製摘要。');}catch(e){alert('複製失敗，請手動選取文字。');}}
function bindAiButtons(){
  const bind=(id,fn)=>{const el=$(id); if(el)el.onclick=fn;};
  bind('btnAiHealth', runAiHealth); bind('btnAiReport', runAiReport); bind('btnAiLinePreview', runAiLinePreview); bind('btnAiCopy', copyAiOutput);
  const q=$('aiLineQuery'); if(q)q.addEventListener('keydown',e=>{if(e.key==='Enter')runAiLinePreview();});
}
function bindBackendButtons(){
  const bind=(id,fn)=>{const el=$(id); if(el)el.onclick=fn;};
  bind('btnAdminExport',async()=>{if(!ensureAdmin())return;const type=$('adminExportType').value;
    if(type==='candidate-csv')downloadCSV('百大建議點位_全中文欄位.csv',candidates());
    else if(type==='gap-csv')downloadCSV('陳情點_布點缺口分析.csv',gapRows());
    else if(type==='backup-json')downloadJSON();
    else if(type==='ranking-xlsx')await adminDownload('/api/export/ranking.xlsx','新北市百大排行.xlsx');
  });
  bind('btnSaveInternal',async()=>{if(!ensureAdmin())return;try{const corrected=candidates().filter(c=>c._coordinateCorrection&&c.source_point_id),points=pts().map(p=>{const c=corrected.find(c=>c.source_point_id===p.id);return c?{...p,lat:c.lat,lng:c.lng,geo_source:c.geo_source,_coordinateCorrection:c._coordinateCorrection}:p;}),data={...base,points,candidates:candidates()},saved=await apiCall('/api/internal/data',{method:'POST',body:JSON.stringify({data})});base={...base,candidates:saved.data.candidates,summary:saved.data.summary};sourceBase={...sourceBase,candidates:saved.data.candidates,summary:saved.data.summary};extra={...extra,candidates:[]};render();setSyncStatus('內部資料已保存；百大已自動重算（'+Number(saved.data.summary.ranking.poolCount)+'條候選路段）'+(saved.duplicatesRemoved?'；已合併'+saved.duplicatesRemoved+'筆重複案號':'')+'；公開彙整需另外核准發布。','syncOk');}catch(e){setSyncStatus(e.message,'syncBad');}});
  bind('btnSheetTest', async()=>{if(!ensureAdmin())return;try{await apiCall('/api/health');const r=await apiCall('/api/google/test'); setSyncStatus(`平台及 Google Sheet 連線成功。\nSpreadsheet ID：${r.spreadsheetId||'(尚未設定)'}\n可讀取：${r.canRead?'是':'否'}\n寫入驗證：${r.canWrite===null?'未執行（連線測試不改寫資料）':r.canWrite?'是':'否'}`,'syncOk');}catch(e){setSyncStatus('Google Sheet 連線失敗：'+e.message,'syncBad');}});
  bind('btnSheetPublish', async()=>{if(!ensureAdmin())return;if(!confirm('將以伺服器目前資料覆寫 Google Sheet 的監測、陳情與排行分頁。本機尚未同步的匯入資料不包含在內，是否繼續？'))return;try{setSyncStatus('寫入中：將平台資料寫入 Google Sheet...','syncWarn'); const r=await apiCall('/api/google/publish',{method:'POST'}); setSyncStatus(`寫入完成。\n監測點位：${Number(r.counts?.monitor||0).toLocaleString()} 筆\n陳情/熱點：${Number(r.counts?.complaint||0).toLocaleString()} 筆\n百大排行：${Number(r.counts?.ranking||0).toLocaleString()} 筆\n更新時間：${r.updatedAt||'-'}`,'syncOk');}catch(e){setSyncStatus('寫入失敗：'+e.message,'syncBad');}});
  bind('btnSheetSync', async()=>{if(!ensureAdmin())return;try{setSyncStatus('同步中：讀取 Sheet 來源資料...','syncWarn'); const r=await apiCall('/api/sync',{method:'POST'}); applyServerData(r);}catch(e){setSyncStatus('同步失敗：'+e.message,'syncBad');}});
  bind('btnOpenGoogleSheet', async()=>{if(!ensureAdmin())return;try{const config=await apiCall('/api/config');if(!config.spreadsheetId)throw new Error('尚未設定 GOOGLE_SHEET_ID');const a=document.createElement('a');a.href='https://docs.google.com/spreadsheets/d/'+encodeURIComponent(config.spreadsheetId)+'/edit';a.target='_blank';a.rel='noopener noreferrer';a.click();}catch(e){setSyncStatus(e.message,'syncBad');}});
  bind('btnDownloadTemplate', ()=>adminDownload('/api/template','新北市資料匯入範本.xlsx'));
}
setTimeout(()=>{bindBackendButtons(); bindAiButtons(); loadServerDataOnStart();},0);

initCoordinateTools();
