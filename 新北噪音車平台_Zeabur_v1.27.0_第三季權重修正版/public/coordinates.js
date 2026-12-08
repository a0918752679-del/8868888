/* Coordinate provenance, direct WGS84 lookup and reversible local corrections.
   Numeric display precision never upgrades an approximate source location. */
function strictCoordinateNumber(value){
  if(typeof value!=='number'&&typeof value!=='string')return NaN;
  const text=String(value).trim();
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)?Number(text):NaN;
}
function formatCoordinate(value){const n=strictCoordinateNumber(value);return Number.isFinite(n)?n.toFixed(7):'—';}
function looksLikeCoordinateQuery(value){return /^[\s\d+\-.,，;；()（）]+$/.test(String(value))&&/\d/.test(value)&&/[,，;；\s]/.test(String(value).trim());}
function parseCoordinateQuery(value){
  const match=String(value).trim().match(/^[（(]?\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*[,，;；\s]\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*[）)]?$/);
  if(!match)return null;
  let lat=Number(match[1]),lng=Number(match[2]);
  // Only reverse when the WGS84 ranges make the intended order unambiguous.
  if(lat>=118&&lat<=123.5&&lng>=21&&lng<=26.5)[lat,lng]=[lng,lat];
  return validCoordinate(lat,lng)?{lat,lng}:null;
}
function coordinateKey(row,type='point'){
  return JSON.stringify([type,String(row.id||''),type==='candidate'?String(row.rank||''):'',String(row.layer||''),String(row.district||''),String(row.address||''),String(row.year||''),String(row.date||''),String(row.lat),String(row.lng)]);
}
function normalizeCoordinateCorrections(value){
  if(!Array.isArray(value))return [];
  const unique=new Map();
  for(const item of value){
    if(!item||!['point','candidate'].includes(item.type)||typeof item.key!=='string'||item.key.length>16000||!validCoordinate(item.lat,item.lng)||!['現勘GPS','原始清冊','地圖人工核對'].includes(item.evidence)||!String(item.memo||'').trim())continue;
    unique.set(item.key,{key:item.key,type:item.type,lat:Number(item.lat),lng:Number(item.lng),evidence:item.evidence,memo:String(item.memo).slice(0,240),updatedAt:String(item.updatedAt||'')});
  }
  return [...unique.values()];
}
var coordinateCacheRef,coordinateOverrideMap=new Map();
function coordinateOverrides(){
  const rows=extra.coordinateCorrections||[];
  if(rows!==coordinateCacheRef){coordinateCacheRef=rows;coordinateOverrideMap=new Map(normalizeCoordinateCorrections(rows).map(c=>[c.key,c]));}
  return coordinateOverrideMap;
}
function applyCoordinateCorrections(rows,type){
  const edits=coordinateOverrides();if(!edits.size)return rows;
  return rows.map(row=>{const key=coordinateKey(row,type),edit=edits.get(key);return edit&&edit.type===type?{...row,lat:edit.lat,lng:edit.lng,geo_source:'人工校正：'+edit.evidence,_coordinateKey:key,_coordinateCorrection:edit}:row;});
}
var coordinateSourceRows,coordinateSourceLookup=new Map();
function candidateCoordinateSource(row){
  if(coordinateSourceRows!==base.points){
    coordinateSourceRows=base.points;coordinateSourceLookup=new Map();
    for(const p of base.points||[]){const key=JSON.stringify([p.address,Number(p.lat),Number(p.lng)]);const prev=coordinateSourceLookup.get(key);coordinateSourceLookup.set(key,prev&&prev!==p.geo_source?'座標來源待確認':p.geo_source);}
  }
  return coordinateSourceLookup.get(JSON.stringify([row.address,Number(row.lat),Number(row.lng)]))||'';
}
function coordinateQuality(row,type='point'){
  if(!validCoordinate(row.lat,row.lng))return {level:'missing',sourced:false,label:'缺少座標・待校正'};
  if(row._coordinateCorrection)return {level:'corrected',sourced:true,label:'已人工校正（本機）'};
  const src=String(row.geo_source||(type==='candidate'?candidateCoordinateSource(row):'')||'');
  if(/^(國土測繪中心|公車站位|期後勤務)・/.test(src)){
    const label=src.startsWith('期後勤務')?'期後同路勤務・現勘參考':src.split('・')[1]+'・現勘參考';
    return {level:'approximate',sourced:false,label};
  }
  if(/approx|近似|行政區/i.test(src))return {level:'approximate',sourced:false,label:'近似位置・待校正'};
  if(/^(exact|檔案內座標|來源附座標|現勘GPS|原始清冊附座標|原始清冊|地圖人工核對)$/.test(src.replace(/^人工校正[:：]/,'').replace(/^原始清冊・.+$/,'原始清冊')))return {level:'source',sourced:true,label:'來源附座標'};
  return {level:'unknown',sourced:false,label:'座標來源待確認'};
}
function matchCoordinateScope(row,type='point'){return document.getElementById('coordinateScope')?.value!=='sourced'||coordinateQuality(row,type).sourced;}
function coordinateDetailsHtml(row,type='point'){
  const q=coordinateQuality(row,type),key=row._coordinateKey||coordinateKey(row,type);
  const note=row._coordinateCorrection?'已校正位置；保存到平台後，百大與涵蓋會自動重算。':q.sourced?'依來源座標顯示，請配合現場確認。':'此為近似或未查核位置，僅供區域判讀；原涵蓋與距離估算不可視為精準結果。';
  return `<div class="coordinate-details"><b class="coordinate-quality ${q.level}">${escapeHtml(q.label)}</b><div>WGS84 緯度 ${formatCoordinate(row.lat)}<br>經度 ${formatCoordinate(row.lng)}</div><p>${escapeHtml(note)}</p>${row._coordinateCorrection?'<p>校正依據：'+escapeHtml(row._coordinateCorrection.evidence+'｜'+row._coordinateCorrection.memo)+'</p>':''}<button type="button" class="text-button" data-coordinate-edit="${escapeHtml(key)}" data-coordinate-type="${type}">校正此點座標</button></div>`;
}
var coordinateFocusLayer=null,coordinateFocusContext='';
function coordinateViewContext(){return JSON.stringify([selectedDistrict(),selectedYear(),currentKeyword(),document.getElementById('coordinateScope')?.value||'all',dataRevision]);}
function refreshCoordinateFocusContext(){if(coordinateFocusLayer&&coordinateFocusContext!==coordinateViewContext())clearCoordinateFocus();}
function clearCoordinateFocus(){if(coordinateFocusLayer){map.removeLayer(coordinateFocusLayer);coordinateFocusLayer=null;}}
function showCoordinateFocus(lat,lng,title,row=null,sourced=true,type='point'){
  if(!validCoordinate(lat,lng))return false;
  clearCoordinateFocus();map.invalidateSize({pan:false});map.setView([lat,lng],sourced?18:14,{animate:false});
  const isCandidate=row&&type==='candidate';
  const content=isCandidate?candidateDecisionHtml(row):'<b>'+escapeHtml(title)+'</b>'+(row?coordinateDetailsHtml(row,type):`<div class="coordinate-details">WGS84 緯度 ${formatCoordinate(lat)}<br>經度 ${formatCoordinate(lng)}<p>查詢位置，不會改寫資料點。</p></div>`);
  coordinateFocusContext=coordinateViewContext();
  coordinateFocusLayer=L.circleMarker([lat,lng],{radius:8,color:'#087d87',fillColor:'#fff',fillOpacity:.9,weight:3,dashArray:sourced?null:'3 3'}).addTo(map).bindPopup(content,{maxWidth:300,...(isCandidate?candidatePopupOptions():{}),autoPan:false}).openPopup();
  return true;
}
function parseDataTimestamp(value){
  if(typeof value!=='string')return null;
  const m=value.trim().match(/^(\d{4})[-/](\d{2})[-/](\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(\.\d{1,3})?)?(Z|[+-]\d{2}:?\d{2})?)?$/);
  if(!m)return null;
  const [,year,month,day,hour='00',minute='00',second='00',fraction='',zone='+08:00']=m;
  const days=new Date(Date.UTC(Number(year),Number(month),0)).getUTCDate();
  if(+month<1||+month>12||+day<1||+day>days||+hour>23||+minute>59||+second>59)return null;
  const stamp=Date.parse(`${year}-${month}-${day}T${hour}:${minute}:${second}${fraction}${zone}`);
  return Number.isFinite(stamp)?stamp:null;
}
function dataUpdateInfo(){
  const summary=base.summary||{},options=[['百大底稿截止日',summary.quarter_data_as_of],['資料來源',summary.data_updated_at],['資料來源',summary.updated_at],['內建資料',summary.generated_at],['本機匯入／校正',extra.localUpdatedAt],...(extra.coordinateCorrections||[]).filter(edit=>findCoordinateRecord(edit.key,edit.type)).map(edit=>['本機匯入／校正',edit.updatedAt])].map(([source,value])=>({source,value,stamp:parseDataTimestamp(value)})).filter(x=>x.stamp!==null);
  return options.sort((a,b)=>b.stamp-a.stamp)[0]||null;
}
function refreshDataUpdated(){
  const time=document.getElementById('dataUpdatedAt'),status=document.getElementById('dataUpdatedStatus');if(!time||!status)return;
  const info=dataUpdateInfo();if(!info){time.textContent='未提供';time.removeAttribute('datetime');status.title='來源未提供資料更新時間';return;}
  const date=new Date(info.stamp),format=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}),parts=Object.fromEntries(format.formatToParts(date).map(p=>[p.type,p.value]));
  time.textContent=`${parts.year}/${parts.month}/${parts.day}`+(info.source==='本機匯入／校正'?'（本機）':'');time.dateTime=date.toISOString();status.title=`${info.source}：${parts.year}/${parts.month}/${parts.day} ${parts.hour}:${parts.minute}（臺灣時間）`;
}
function coordinateDistrict(lat,lng){
  function ringContains(ring){let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const [xi,yi]=ring[i],[xj,yj]=ring[j];if((yi>lat)!==(yj>lat)&&lng<(xj-xi)*(lat-yi)/(yj-yi)+xi)inside=!inside;}return inside;}
  for(const feature of window.NTPC_BOUNDARIES?.features||[]){const geometry=feature.geometry,polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.type==='MultiPolygon'?geometry.coordinates:[];if(polygons.some(rings=>ringContains(rings[0])&&!rings.slice(1).some(ringContains)))return districtNameOf(feature);}
  return '';
}
function findCoordinateRecord(key,type){return (type==='candidate'?rawCandidates():rawPoints()).find(row=>coordinateKey(row,type)===key);}
function setCoordinateEditStatus(text,error=false){const el=$('coordinateEditStatus');el.textContent=text;el.classList.toggle('coordinate-error',error);}
var selectedCoordinateRecord=null;
function coordinateRecordOptions(query='',selected=null){
  const select=$('coordinateTarget'),q=query.trim().toLowerCase(),entries=[];
  for(const [type,rows]of [['point',rawPoints()],['candidate',rawCandidates()]]){
    for(const row of rows){if(q&&!['id','district','address','road','rank'].some(k=>String(row[k]??'').toLowerCase().includes(q)))continue;entries.push({type,row,key:coordinateKey(row,type)});if(entries.length>=60)break;}
    if(entries.length>=60)break;
  }
  if(selected&&!entries.some(e=>e.key===selected.key)){const row=findCoordinateRecord(selected.key,selected.type);if(row)entries.unshift({...selected,row});}
  select.replaceChildren(new Option('選擇點位（最多顯示60筆，可輸入ID縮小範圍）',''));
  for(const {type,row,key}of entries){const option=new Option((type==='candidate'?'建議第'+row.rank+'名':row.id||'資料點')+'｜'+String(row.address||row.road||row.district||'未填地址').slice(0,55),key);option.dataset.type=type;select.add(option);}
  if(selected)select.value=selected.key;
}
function selectCoordinateRecord(key,type){
  const row=findCoordinateRecord(key,type);selectedCoordinateRecord=row?{key,type}:null;$('coordinateForm').hidden=!row;if(!row)return;
  const edit=coordinateOverrides().get(key),lat=edit?edit.lat:row.lat,lng=edit?edit.lng:row.lng;
  $('coordinateOriginal').textContent='原座標：'+formatCoordinate(row.lat)+', '+formatCoordinate(row.lng)+'｜'+coordinateQuality(row,type).label;
  $('coordinateLat').value=lat==null?'':String(lat);$('coordinateLng').value=lng==null?'':String(lng);$('coordinateEvidence').value=edit?.evidence||'';$('coordinateMemo').value=edit?.memo||'';$('coordinateUndo').hidden=!edit;setCoordinateEditStatus(edit?'此點已有本機校正，可修改或復原。':'請填入經查核的座標與依據，預覽後儲存。');
}
function openCoordinateEditor(key,type='point'){
  if(!findCoordinateRecord(key,type))return;
  window.ntpcInterface.openPanel('data');$('coordinateEditor').open=true;$('coordinateRecordSearch').value='';coordinateRecordOptions('',{key,type});selectCoordinateRecord(key,type);$('coordinateEditor').scrollIntoView({block:'nearest'});
}
function coordinateFormValue(){
  const lat=strictCoordinateNumber($('coordinateLat').value),lng=strictCoordinateNumber($('coordinateLng').value);
  if(!validCoordinate(lat,lng)||lat<24.6||lat>25.4||lng<121.2||lng>122.1)throw new Error('請輸入新北市範圍的WGS84緯度與經度，並確認欄位沒有顛倒。');
  return {lat,lng};
}
function saveCoordinateCorrection(){
  if(!ensureAdmin()||!selectedCoordinateRecord)return false;
  try{
    const selected=selectedCoordinateRecord,row=findCoordinateRecord(selected.key,selected.type);if(!row)throw new Error('來源資料已更新，請重新選擇點位。');
    const {lat,lng}=coordinateFormValue(),evidence=$('coordinateEvidence').value,memo=$('coordinateMemo').value.trim();
    if(!['現勘GPS','原始清冊','地圖人工核對'].includes(evidence)||!memo)throw new Error('請填寫校正依據與來源備註。');
    const district=coordinateDistrict(lat,lng),expected=canonicalDistrict(row.district);
    if((!district||(expected&&expected!==district))&&!confirm(`此座標${district?'位於'+district:'未落在內建新北市區界內'}，原紀錄行政區為${expected||'未填'}。請確認已核對來源，是否仍儲存？`))return false;
    const updatedAt=new Date().toISOString(),edit={...selected,lat,lng,evidence,memo,updatedAt};
    const next={...extra,localUpdatedAt:updatedAt,coordinateCorrections:[...(extra.coordinateCorrections||[]).filter(e=>e.key!==selected.key),edit]};
    if(!persistImportState(next,importHistory))return false;
    extra=next;dataRevision++;render();selectCoordinateRecord(selected.key,selected.type);const current=applyCoordinateCorrections([row],selected.type)[0];showCoordinateFocus(lat,lng,current.address||'校正點位',current,true,selected.type);setCoordinateEditStatus('已暫存座標校正；保存到平台後會自動重算百大。');return true;
  }catch(error){setCoordinateEditStatus(error.message,true);return false;}
}
function undoCoordinateCorrection(){
  if(!ensureAdmin()||!selectedCoordinateRecord)return false;
  const selected=selectedCoordinateRecord;if(!coordinateOverrides().has(selected.key))return false;
  const next={...extra,localUpdatedAt:new Date().toISOString(),coordinateCorrections:(extra.coordinateCorrections||[]).filter(e=>e.key!==selected.key)};
  if(!persistImportState(next,importHistory))return false;
  extra=next;dataRevision++;render();selectCoordinateRecord(selected.key,selected.type);clearCoordinateFocus();setCoordinateEditStatus('已復原此點原始座標。');return true;
}
function initCoordinateTools(){
  $('coordinateScope').addEventListener('change',()=>{clearCoordinateFocus();render();});
  document.addEventListener('click',event=>{const button=event.target.closest('[data-coordinate-edit]');if(button)openCoordinateEditor(button.dataset.coordinateEdit,button.dataset.coordinateType);});
  $('coordinateRecordSearch').addEventListener('input',()=>{coordinateRecordOptions($('coordinateRecordSearch').value,selectedCoordinateRecord);});
  $('coordinateTarget').addEventListener('change',()=>{const option=$('coordinateTarget').selectedOptions[0];selectCoordinateRecord(option.value,option.dataset.type||'point');});
  $('coordinateForm').addEventListener('submit',event=>{event.preventDefault();saveCoordinateCorrection();});
  $('coordinatePreview').onclick=()=>{try{const {lat,lng}=coordinateFormValue();showCoordinateFocus(lat,lng,'待儲存校正位置');setCoordinateEditStatus('預覽已定位，尚未寫入資料。');}catch(error){setCoordinateEditStatus(error.message,true);}};
  $('coordinateUndo').onclick=undoCoordinateCorrection;
  $('coordinateEditor').addEventListener('toggle',()=>{if($('coordinateEditor').open&&$('coordinateTarget').options.length===1)coordinateRecordOptions();});
}
