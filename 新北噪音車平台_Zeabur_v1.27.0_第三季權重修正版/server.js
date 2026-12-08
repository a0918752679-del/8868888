const express = require('express');
const path = require('path');
const fs = require('fs');
const vm = require('vm');
const XLSX = require('xlsx');
const crypto = require('crypto');

const RELEASE = {version:require('./package.json').version,build:'quarterly-lite',layout:'quarterly',districtCount:29};
const municipalData=require('./data/municipal.cjs');
const rankingModel=require('./ranking/model.cjs'),rankingService=require('./ranking/service.cjs');

const app = express();
const businessStore=require('./data/store.cjs').createStore();
const workspace=require('./data/operations.cjs').workspace;
const requireAdmin=workspace,requireRead=workspace;
app.disable('x-powered-by');
app.use(express.json({limit:'20mb',verify:(req,res,buf)=>{if(req.originalUrl==='/api/line/webhook')req.rawBody=Buffer.from(buf);}}));
app.use((req,res,next)=>{
  if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.path!=='/api/line/webhook'){
    const origin=req.headers.origin;
    if(origin){try{if(new URL(origin).host!==req.get('host'))return res.sendStatus(403);}catch{return res.sendStatus(403);}}
    if(!req.is('application/json'))return res.sendStatus(415);
  }
  next();
});
app.get(['/','/index.html'],(req,res)=>res.sendFile(path.join(__dirname,'portal/index.html')));
app.use('/ui',express.static(path.join(__dirname,'portal'),{index:false}));
app.get(['/dashboard','/dashboard/*'],(req,res)=>res.redirect(302,'/operations'));
app.get('/operations',workspace,(req,res)=>res.sendFile(path.join(__dirname,'src/index.template.html')));
app.get('/api/health',(req,res)=>res.json({ok:true,version:RELEASE.version}));
app.use('/vendor',express.static(path.dirname(require.resolve('ntpc-browser-assets')),{index:false}));
const publicAsset=/^\/(?:assets\/ntpc-emblem\.webp|geo\/(?:ntpc-boundaries\.js|towns-10t\.json)|(?:app|coordinates|summary-model|analysis-model|planning-model|interface|dashboard|analysis|summary|quarterly|boot-status)\.(?:js|css))$/;
app.get(publicAsset,(req,res)=>res.sendFile(req.path.slice(1),{root:path.join(__dirname,'public')}));
app.get('/api/version',(req,res)=>{res.setHeader('Cache-Control','no-store');res.json({version:RELEASE.version,build:RELEASE.build,layout:RELEASE.layout,districtCount:RELEASE.districtCount});});
// Do not expose raw code, data, source maps, release manifests or source directories.
// templates downloads are protected below through /api/template and /templates/:name

function buildTemplateWorkbookBuffer() {
  const wb = XLSX.utils.book_new();
  const sheets = [
    ['監測點位匯入', HEADERS.monitor, [
      ['移動式','移動式聲音照相','115','聯韻','淡水區','新市一路一段','新北市淡水區新市一路一段','115.06.12','25.1865425','121.4332440','OE_ZB004','S199','3','0','1','5','2','範例資料']
    ]],
    ['陳情案件匯入', HEADERS.complaint, [
      ['中央噪音檢舉網','115','115.06.12','淡水區','新市一路一段','新北市淡水區新市一路一段','25.1865425','121.4332440','3','2','1','0','5','2','0.4','範例資料']
    ]],
    ['百大排行輸出', HEADERS.ranking, []],
    ['系統設定', HEADERS.settings, [
      ['WEIGHT_CENTRAL','40','中央噪音檢舉網權重'],
      ['WEIGHT_LOCAL','20','市政信箱權重'],
      ['WEIGHT_HOT','25','熱區密度權重'],
      ['WEIGHT_NIGHT','10','夜間比例權重'],
      ['WEIGHT_GAP','5','布點缺口權重'],
      ['COVERAGE_DISTANCE_M','500','涵蓋距離']
    ]]
  ];
  for (const [name, header, rows] of sheets) {
    const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

app.get('/api/template', requireRead, (req, res) => {
  const filename = encodeURIComponent('新北市聲音照相資料匯入範本.xlsx');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${filename}`);
  res.send(buildTemplateWorkbookBuffer());
});

app.get('/templates/:name', requireAdmin, (req, res) => {
  if(path.basename(req.params.name)!==req.params.name)return res.status(400).json({error:'檔名格式錯誤'});
  const filePath = path.join(__dirname, 'templates', req.params.name);
  if (fs.existsSync(filePath)) return res.sendFile(filePath);
  const filename = encodeURIComponent('新北市聲音照相資料匯入範本.xlsx');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${filename}`);
  res.send(buildTemplateWorkbookBuffer());
});

const VERSION = RELEASE.version+'-district-ui';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_JS = path.join(PUBLIC_DIR, 'data.js');




const SHEETS = {
  monitor: process.env.SHEET_MONITOR || '監測點位匯入',
  complaint: process.env.SHEET_COMPLAINT || '陳情案件匯入',
  ranking: process.env.SHEET_RANKING || '百大排行輸出',
  settings: process.env.SHEET_SETTINGS || '系統設定'
};

const HEADERS = {
  monitor: ['資料圖層','資料類型','年份','廠商','行政區','路段','地址','日期','緯度','經度','設備機號','執行場次','監測天數','告發件數','通知到檢件數','超標車輛','夜間案件','備註','來源ID','座標來源'],
  complaint: ['資料來源','年份','日期','行政區','路段','地址','緯度','經度','案件量','中央檢舉量','市政信箱量','警察案件量','超標車輛','夜間案件','夜間比例','備註','來源ID','座標來源','案號'],
  ranking: ['rank','grade','score','ai_score','ai_confidence','ai_recommendation','ai_schedule_window','ai_risk','ai_line_summary','district','road','address','lat','lng','檢舉量','市政信箱量','超標車輛','夜間比例','歷年執行次數','最近架設點距離m','500m內固定點','500m內移動點','gap_level','reason','updated_at'],
  settings: ['設定項目','設定值','說明']
};

// Seed once into the configured persistent directory; never overwrite saved data.
let cache = businessStore.read().internalData;
if(cache==null){
  const data=loadEmbeddedData();
  if(!Array.isArray(data.points)||!data.points.length||!Array.isArray(data.candidates)||!data.candidates.length)throw new Error('封包原始資料無效，首次保存已停止。請使用完整部署封包。');
  businessStore.mutate(s=>{
    if(s.internalData==null){
      const at=new Date().toISOString();
      s.internalData={data,source:'embedded',updatedAt:data.summary?.updated_at||null,seededAt:at};s.dataInitializedAt=at;
    }
    cache=s.internalData;
  });
}
if(!cache?.data||!Array.isArray(cache.data.points)||!Array.isArray(cache.data.candidates))throw new Error('已保存的內部資料格式無效，系統未覆寫原檔。請查核備份。');

let quarterlyService;

function loadEmbeddedData() {
  try {
    const code = fs.readFileSync(DATA_JS, 'utf8');
    const sandbox = { window: {}, console };
    vm.createContext(sandbox);
    vm.runInContext(code, sandbox, { timeout: 3000 });
    return sandbox.window.NOISE_DATA || { summary: {}, points: [], candidates: [] };
  } catch (err) {
    console.error('loadEmbeddedData failed', err);
    return { summary: {}, points: [], candidates: [] };
  }
}

let sheetSettings={};
function getWeights() {
  return {
    central: num(sheetSettings.WEIGHT_CENTRAL ?? process.env.WEIGHT_CENTRAL ?? cache.rankingSettings?.weights?.central, 40),
    local: num(sheetSettings.WEIGHT_LOCAL ?? process.env.WEIGHT_LOCAL ?? cache.rankingSettings?.weights?.local, 20),
    hot: num(sheetSettings.WEIGHT_HOT ?? process.env.WEIGHT_HOT ?? cache.rankingSettings?.weights?.hot, 25),
    night: num(sheetSettings.WEIGHT_NIGHT ?? process.env.WEIGHT_NIGHT ?? cache.rankingSettings?.weights?.night, 10),
    gap: num(sheetSettings.WEIGHT_GAP ?? process.env.WEIGHT_GAP ?? cache.rankingSettings?.weights?.gap, 5),
  };
}
function coverageDistance() { return num(sheetSettings.COVERAGE_DISTANCE_M ?? process.env.COVERAGE_DISTANCE_M ?? cache.rankingSettings?.radius,500); }

function validCoordinate(lat,lng) { return Number.isFinite(num(lat,NaN)) && Number.isFinite(num(lng,NaN)) && +lat>=21 && +lat<=26.5 && +lng>=118 && +lng<=123.5; }
function applySettings(rows) {
  const next={};
  for(const row of rows||[]){const key=clean(row['設定項目']),value=num(row['設定值'],NaN);if(!/^(WEIGHT_(CENTRAL|LOCAL|HOT|NIGHT|GAP)|COVERAGE_DISTANCE_M)$/.test(key))continue;
    if(!Number.isFinite(value)||value<0||(key==='COVERAGE_DISTANCE_M'&&(value<=0||value>10000))||(key.startsWith('WEIGHT_')&&value>100))throw new Error('系統設定值無效：'+key);next[key]=value;}
  sheetSettings=next;
}
function currentFormula(){const w=getWeights();return `中央${w.central} / 市政${w.local} / 熱點${w.hot} / 夜間${w.night} / 缺口${w.gap}；涵蓋半徑${coverageDistance()}公尺`;}
function recordFingerprint(p){return ['layer','district','road','address','year','date','vendor','lat','lng','案件量','中央檢舉量','市政信箱量','超標車輛','夜間案件','device_no','session_no'].map(k=>['lat','lng','案件量','中央檢舉量','市政信箱量','超標車輛','夜間案件'].includes(k)?String(num(p[k],0)):clean(p[k])).join('\u001f');}
function mergeSourcePoints(base, incoming){
  const out=base.map(p=>({...p})),ids=new Map(out.filter(p=>p.id).map((p,i)=>[p.id,i])),buckets=new Map();
  out.forEach((p,i)=>{const key=recordFingerprint(p);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(i);});
  const matched=new Set();
  for(const p of incoming){let i=ids.get(p.id);if(i===undefined){const a=buckets.get(recordFingerprint(p))||[];i=a.find(j=>!matched.has(j));}
    if(i===undefined){out.push({...p});if(p.id)ids.set(p.id,out.length-1);}else{out[i]={...out[i],...p};matched.add(i);}}
  return municipalData.deduplicate(out).points;
}
function summarizePoints(points,previous={}){
 return {...municipalData.summarize(points,previous),coverage_distance_m:coverageDistance()};
}

function nowIso() { return new Date().toISOString(); }
function num(v, fallback = 0) { if(v === null || v === undefined || String(v).trim()==='') return fallback; const n = Number(v); return Number.isFinite(n) ? n : fallback; }
function clean(v) { return v === undefined || v === null ? '' : String(v).trim(); }
function columnLetter(n) {
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s || 'A';
}
function inferDistrict(address='') {
  return NTPC_DISTRICTS.find(d => String(address).includes(d)) || '';
}
function get(row, names) {
  for (const n of names) if (row[n] !== undefined && row[n] !== '') return row[n];
  return '';
}
function distanceM(a, b) {
  const R = 6371000;
  const lat1 = num(a.lat) * Math.PI / 180, lat2 = num(b.lat) * Math.PI / 180;
  const dLat = (num(b.lat) - num(a.lat)) * Math.PI / 180;
  const dLng = (num(b.lng) - num(a.lng)) * Math.PI / 180;
  const s = Math.sin(dLat/2)**2 + Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLng/2)**2;
  return 2 * R * Math.atan2(Math.sqrt(s), Math.sqrt(1-s));
}

function normalizeRows(values) {
  if (!values || values.length < 2) return [];
  const headers = values[0].map(clean);
  return values.slice(1).filter(r => r.some(x => clean(x))).map(r => {
    const obj = {};
    headers.forEach((h, i) => { obj[h] = r[i] ?? ''; });
    return obj;
  });
}

function monitorRowToPoint(r, i) {
  const rawLat=clean(get(r,['緯度','lat','latitude'])),rawLng=clean(get(r,['經度','lng','longitude']));
  const lat=num(rawLat,null),lng=num(rawLng,null);
  const unmapped=!rawLat&&!rawLng&&clean(get(r,['來源ID','id']))&&clean(get(r,['地址','地點']));
  if(!unmapped&&!validCoordinate(lat,lng))return null;
  const layer = clean(get(r, ['資料圖層'])) || '聲音照相監測點位';
  const vendor = clean(get(r, ['廠商','vendor']));
  const address = clean(get(r, ['地址','地點']));
  return {
    id: clean(get(r,['來源ID','id'])) || `GS_MON_${i+1}`,
    layer: layer.includes('聲音照相') ? layer : `${layer}聲音照相監測點位`,
    subtype: clean(get(r, ['資料類型'])) || 'Google Sheet 匯入監測點',
    year: clean(get(r, ['年份','年度'])), vendor,
    district: clean(get(r, ['行政區'])) || inferDistrict(address),
    road: clean(get(r, ['路段'])), address,
    date: clean(get(r, ['日期'])), lat, lng,
    device_no: clean(get(r, ['設備機號'])), session_no: clean(get(r, ['執行場次'])),
    監測天數: num(get(r, ['監測天數']), 0),
    告發件數: num(get(r, ['告發件數']), 0),
    通知到檢件數: num(get(r, ['通知到檢件數']), 0),
    超標車輛: num(get(r, ['超標車輛']), 0),
    夜間案件: num(get(r, ['夜間案件']), 0),
    geo_source: clean(get(r,['座標來源','geo_source'])) || '匯入座標未確認'
  };
}

function complaintRowToPoint(r, i) {
  let lat = num(get(r, ['緯度','lat','latitude']), NaN);
  let lng = num(get(r, ['經度','lng','longitude']), NaN);
  const caseNo=clean(get(r,['案號','案件編號','case_no','caseNo'])),source=clean(get(r,['資料來源']));
  if (!validCoordinate(lat,lng)) {if(!(/1999|市政/.test(source)&&caseNo&&clean(get(r,['緯度','lat','latitude']))===''&&clean(get(r,['經度','lng','longitude']))===''))return null;lat=null;lng=null;}
  const src = clean(get(r, ['資料來源'])) || 'Google Sheet 陳情案件';
  const address = clean(get(r, ['地址','地點']));
  const central = num(get(r, ['中央檢舉量','檢舉量']), src.includes('中央') ? num(get(r, ['案件量']), 1) : 0);
  const local = num(get(r, ['市政信箱量']), src.includes('1999') || src.includes('市政') ? num(get(r, ['案件量']), 1) : 0);
  const police = num(get(r, ['警察案件量']), src.includes('警察') ? num(get(r, ['案件量']), 1) : 0);
  const hot = num(get(r, ['超標車輛']), police);
  const layer = src.includes('1999') || src.includes('市政') ? '市政信箱1999陳情點' : (src.includes('警察') ? '警察稽查案件' : '噪音檢舉網中央陳情點');
  return {
    id: clean(get(r,['來源ID','id'])) || `GS_CMP_${i+1}`,
    layer, subtype: src, source: 'Google Sheet',
    year: clean(get(r, ['年份','年度'])),
    district: clean(get(r, ['行政區'])) || inferDistrict(address),
    road: clean(get(r, ['路段'])), address,
    date: clean(get(r, ['日期'])), lat, lng,
    案件量: num(get(r, ['案件量']), Math.max(central + local + police, 1)),
    中央檢舉量: central, 市政信箱量: local, 警察案件量: police,
    案號:clean(get(r,['案號','案件編號','case_no','caseNo'])),超標車輛: hot, 夜間案件: num(get(r, ['夜間案件']), null),
    夜間比例: num(get(r, ['夜間比例']), null), geo_source: clean(get(r,['座標來源','geo_source'])) || '匯入座標未確認'
  };
}


const NTPC_BOUNDS = { latMin: 24.65, latMax: 25.35, lngMin: 121.25, lngMax: 122.10 };
const NTPC_DISTRICTS = ['板橋區','三重區','中和區','永和區','新莊區','新店區','土城區','蘆洲區','樹林區','汐止區','淡水區','五股區','泰山區','林口區','八里區','三峽區','鶯歌區','瑞芳區','深坑區','石碇區','坪林區','三芝區','石門區','萬里區','金山區','貢寮區','雙溪區','平溪區','烏來區'];

function inNtpcBounds(lat, lng) {
  return lat >= NTPC_BOUNDS.latMin && lat <= NTPC_BOUNDS.latMax && lng >= NTPC_BOUNDS.lngMin && lng <= NTPC_BOUNDS.lngMax;
}
function pointKey(p) {
  const lat = Math.round(num(p.lat, 0) * 10000) / 10000;
  const lng = Math.round(num(p.lng, 0) * 10000) / 10000;
  return [clean(p.district), clean(p.road || p.address).slice(0, 12), lat, lng].join('|');
}
function duplicateStats(points) {
  const session = new Map();
  const geo = new Map();
  for (const p of points || []) {
    const sn = clean(p.session_no || p['執行場次']);
    if (sn) session.set(sn, (session.get(sn) || 0) + 1);
    if (Number.isFinite(num(p.lat, NaN)) && Number.isFinite(num(p.lng, NaN))) {
      const k = pointKey(p);
      geo.set(k, (geo.get(k) || 0) + 1);
    }
  }
  return {
    duplicateSessions: [...session.entries()].filter(([, v]) => v > 1).map(([key, count]) => ({ key, count })).slice(0, 50),
    duplicateGeo: [...geo.entries()].filter(([, v]) => v > 1).map(([key, count]) => ({ key, count })).slice(0, 50)
  };
}
function geoQuality(p) {
  const lat = num(p.lat, NaN), lng = num(p.lng, NaN);
  const issues = [];
  let confidence = 100;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { confidence: 0, level: '需人工確認', issues: ['缺少經緯度'] };
  }
  if (!inNtpcBounds(lat, lng)) { confidence -= 50; issues.push('座標疑似不在新北市範圍'); }
  const src = clean(p.geo_source || p.source || p.subtype);
  if (!src || /未確認/.test(src)) { confidence -= 25; issues.push('座標來源未確認'); }
  if (/approx|近似|行政區/i.test(src)) { confidence -= 32; issues.push('座標來源為近似定位'); }
  if (!clean(p.address)) { confidence -= 18; issues.push('缺少地址文字'); }
  const district = clean(p.district);
  const addr = clean(p.address);
  const inferred = inferDistrict(addr);
  if (district && inferred && district !== inferred) { confidence -= 22; issues.push(`行政區與地址疑似不一致：${district} / ${inferred}`); }
  if (district && !NTPC_DISTRICTS.includes(district)) { confidence -= 18; issues.push('行政區名稱非新北市29區常用格式'); }
  confidence = Math.max(0, Math.min(100, Math.round(confidence)));
  const level = confidence < 35 ? '需人工確認' : /approx|近似|行政區/i.test(src) ? '近似' : confidence >= 85 ? '精準' : confidence >= 60 ? '可用' : '近似';
  return { confidence, level, issues };
}
function validateNoiseStandard(row) {
  const speed = num(row.speed_limit ?? row['路段限速'] ?? row['限速'], NaN);
  const standard = num(row.noise_standard ?? row['噪音標準'], NaN);
  if (!Number.isFinite(speed) || !Number.isFinite(standard)) return null;
  const expected = speed <= 50 ? 86 : (speed <= 70 ? 90 : null);
  if (expected && standard !== expected) return `限速 ${speed}km/h 對應噪音標準應為 ${expected}dB(A)`;
  return null;
}
function distanceWarning(row) {
  const d = num(row.sign_distance_m ?? row['告示牌距離m'] ?? row['告示牌與稽查點距離'], NaN);
  if (!Number.isFinite(d)) return null;
  if (d < 100 || d > 300) return `告示牌與設備距離 ${Math.round(d)}m，建議維持 100–300m；仍可匯入但需警示`;
  return null;
}
function auditPoint(p) {
  const q = geoQuality(p);
  const issues = [...q.issues];
  const noise = validateNoiseStandard(p); if (noise) issues.push(noise);
  const dist = distanceWarning(p); if (dist) issues.push(dist);
  const device = clean(p.device_no || p['設備機號']);
  if (device && !/^(?:(?:OE_)?ZB00[1-9]|(?:OE_)?ZB010|MA\d{3})$/.test(device)) issues.push(`設備機號格式異常：${device}`);
  return { ...q, issues };
}
function buildDataQualityReport(points) {
  const total = (points || []).length;
  const audits = (points || []).map(p => ({ point: p, audit: auditPoint(p) }));
  const byLevel = audits.reduce((acc, x) => { acc[x.audit.level] = (acc[x.audit.level] || 0) + 1; return acc; }, {});
  const issueRows = audits.filter(x => x.audit.issues.length).slice(0, 80).map(x => ({
    id: x.point.id || '', layer: x.point.layer || '', district: x.point.district || '', address: x.point.address || '',
    confidence: x.audit.confidence, level: x.audit.level, issues: x.audit.issues.join('；')
  }));
  const dup = duplicateStats(points);
  const avgConfidence = total ? Math.round(audits.reduce((sum, x) => sum + x.audit.confidence, 0) / total) : 0;
  return {
    total,
    avgConfidence,
    byLevel,
    exact: byLevel['精準'] || 0,
    usable: byLevel['可用'] || 0,
    approximate: byLevel['近似'] || 0,
    needReview: byLevel['需人工確認'] || 0,
    duplicateSessions: dup.duplicateSessions,
    duplicateGeo: dup.duplicateGeo,
    issueRows,
    generatedAt: nowIso()
  };
}
function safePercent(v) {
  const n = Math.max(0, Math.min(1, num(v, 0)));
  return `${Math.round(n * 100)}%`;
}
function aiScoreCandidate(c) {
  const baseScore = Math.max(0, Math.min(100, num(c.score, 0)));
  const night = Math.max(0, Math.min(1, num(c.夜間比例, 0)));
  const gapBoost = String(c.gap_level || '').includes('缺口') ? 12 : 0;
  const hotBoost = Math.min(15, Math.log10(num(c.超標車輛, 0) + 1) * 5);
  const complaintBoost = Math.min(10, (num(c.檢舉量, 0) + num(c.市政信箱量, 0)) / 2);
  const coveragePenalty = num(c['500m內固定點'], 0) + num(c['500m內移動點'], 0) > 35 && !String(c.gap_level || '').includes('缺口') ? 6 : 0;
  return Math.round(Math.max(0, Math.min(100, baseScore * 0.64 + night * 10 + gapBoost + hotBoost + complaintBoost - coveragePenalty)) * 10) / 10;
}
function candidateRisk(c) {
  const risks = [];
  const q = geoQuality(c);
  if (q.confidence < 70) risks.push(`座標信心 ${q.confidence}，建議現勘確認`);
  if (num(c.夜間比例, 0) >= 0.55) risks.push('夜間比例高，勤務宜避開純白天時段');
  if (num(c['500m內固定點'], 0) + num(c['500m內移動點'], 0) >= 30 && !String(c.gap_level || '').includes('缺口')) risks.push('既有涵蓋點多，應檢視是否為重複陳情或長期未改善熱區');
  if (/淡江大橋|關渡|橋/.test(clean(c.address) + clean(c.road))) risks.push('橋梁與沿海路段需注意風速、電力與告示牌架設限制');
  if (String(c.gap_level || '').includes('缺口')) risks.push(`${coverageDistance()}m 內涵蓋不足，需優先現勘可架設位置`);
  return risks.length ? risks.join('；') : '低：資料完整且無明顯架設風險';
}
function candidateRecommendation(c) {
  const parts = [];
  if (num(c.檢舉量, 0) + num(c.市政信箱量, 0) >= 10) parts.push('陳情集中');
  if (num(c.超標車輛, 0) >= 100) parts.push('歷史熱點強');
  if (num(c.夜間比例, 0) >= 0.55) parts.push('夜間優先');
  if (String(c.gap_level || '').includes('缺口')) parts.push('布點缺口');
  if (!parts.length) parts.push('維持觀察');
  const when = scheduleWindow(c);
  return `${parts.join('、')}。建議安排${when}，並於現勘時確認電力、停車、安全與告示牌 100–300m 條件。`;
}
function scheduleWindow(c) {
  const night = num(c.夜間比例, 0);
  if (night >= 0.7) return '夜間 20:00–02:00 或假日晚間';
  if (night >= 0.45) return '傍晚至夜間 18:00–24:00';
  if (num(c.超標車輛, 0) >= 300) return '平日尖峰與週末車流時段';
  return '平日白天搭配晚間複查';
}
function executiveSummary(c) {
  const ai = c.ai_score ?? aiScoreCandidate(c);
  return `第${c.rank || '-'}名 ${c.district || ''}${c.road || ''}，規劃參考分數${ai}。重點為中央檢舉${num(c.檢舉量, 0)}件、市政信箱${num(c.市政信箱量, 0)}件、熱點/超標${num(c.超標車輛, 0)}件，夜間比例${safePercent(c.夜間比例)}，${c.gap_level || '涵蓋狀態未明'}。`;
}
function lineSummary(c) {
  return `第${c.rank || '-'}名｜${c.district || ''}${c.road || ''}\n規劃參考分數：${c.ai_score ?? aiScoreCandidate(c)}｜${c.gap_level || '-'}\n建議：${candidateRecommendation(c)}`;
}
function annotateCandidate(c, rankIndex) {
  const out = { ...c };
  if (rankIndex !== undefined) {
    out.rank = rankIndex + 1;
    out.grade = rankIndex < 10 ? 'S' : rankIndex < 30 ? 'A' : rankIndex < 60 ? 'B' : 'C';
  }
  out.ai_score = aiScoreCandidate(out);
  if(!out.geo_source){const source=getCurrentPoints().find(p=>num(p.lat,NaN)===num(out.lat,NaN)&&num(p.lng,NaN)===num(out.lng,NaN));out.geo_source=source?.geo_source||'座標來源未確認';}
  out.ai_confidence = geoQuality(out).confidence;
  out.ai_recommendation = candidateRecommendation(out);
  out.ai_schedule_window = scheduleWindow(out);
  out.ai_risk = candidateRisk(out);
  out.ai_line_summary = lineSummary(out);
  out.ai_executive_summary = executiveSummary(out);
  return out;
}
function getCurrentCandidates() {
  const data=quarterlyService?quarterlyService.publicData():cache;
  return (data?.data?.candidates || []).map((c, i) => {
    if(!c.quarter_label&&!c.ranking_model)return annotateCandidate(c,i);
    return {...annotateCandidate(c),ai_score:c.score,ai_line_summary:`第${c.rank}名｜${c.district}${c.road}\n${c.quarter_label||'最新加權結果'}｜分數${c.score}\n${c.reason}`,ai_executive_summary:c.reason};
  });
}
function getCurrentPoints() {
  return cache?.data?.points || [];
}
function buildAiDecisionPayload() {
  const points = getCurrentPoints();
  const rankings = getCurrentCandidates();
  const health = buildDataQualityReport(points);
  const top = rankings.slice().sort((a, b) => num(b.ai_score, 0) - num(a.ai_score, 0)).slice(0, 20);
  const weekly = top.slice(0, 8).map((c, i) => ({
    priority: i + 1,
    district: c.district || '', road: c.road || '', address: c.address || '',
    rank: c.rank, grade: c.grade, score: c.score, ai_score: c.ai_score,
    schedule_window: c.ai_schedule_window,
    action: c.ai_recommendation,
    risk: c.ai_risk
  }));
  const executive = buildExecutiveReport(points, rankings, health);
  return { ok: true, version: VERSION, generatedAt: nowIso(), health, top, weekly, executive };
}
function buildExecutiveReport(points, rankings, health) {
  const topDistricts = rankings.reduce((acc, c) => { const d = c.district || '未分區'; acc[d] = (acc[d] || 0) + 1; return acc; }, {});
  const distLine = Object.entries(topDistricts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([d, n]) => `${d}${n}處`).join('、') || '無';
  const top = rankings[0] ? executiveSummary(rankings[0]) : '目前尚無百大排行資料。';
  return {
    title: '勤務規劃摘要',
    bullets: [
      `目前資料點 ${points.length.toLocaleString()} 筆，百大候選 ${rankings.length.toLocaleString()} 筆。`,
      `資料平均座標信心 ${health.avgConfidence} 分；需人工確認 ${health.needReview.toLocaleString()} 筆，近似定位 ${health.approximate.toLocaleString()} 筆。`,
      `百大點位行政區分布較集中於：${distLine}。`,
      top,
      '建議優先處理資料品質，再將 點位建議作為勤務排程與主管摘要依據；正式執法判斷仍需人工確認。'
    ],
    lineText: [
      '【勤務規劃摘要】',
      `資料點：${points.length.toLocaleString()}｜百大：${rankings.length.toLocaleString()}`,
      `座標信心：${health.avgConfidence}｜需確認：${health.needReview}`,
      rankings[0] ? `首要點位：${rankings[0].district || ''}${rankings[0].road || ''}｜規劃分數 ${rankings[0].ai_score}` : '首要點位：暫無',
      '建議：先清洗低信心座標，再排入本週優先勤務。'
    ].join('\n')
  };
}
function parseLineQuery(text) {
  const q = clean(text);
  const rankings = getCurrentCandidates();
  if (!q) return '請輸入查詢內容，例如：本週建議點位、淡水區前10、長官版摘要、資料健康度。';
  if (/健康|異常|資料品質/.test(q)) {
    const h = buildDataQualityReport(getCurrentPoints());
    return `【資料健康度】\n總筆數：${h.total}\n平均信心：${h.avgConfidence}\n精準：${h.exact}\n可用：${h.usable}\n近似：${h.approximate}\n需人工確認：${h.needReview}`;
  }
  if (/摘要|長官/.test(q)) return buildExecutiveReport(getCurrentPoints(), rankings, buildDataQualityReport(getCurrentPoints())).lineText;
  if (/本週|建議|勤務|前 ?10|前十/.test(q)) {
    let rows = rankings.slice(0, 10);
    const district = NTPC_DISTRICTS.find(d => q.includes(d.replace('區', '')) || q.includes(d));
    if (district) rows = rankings.filter(x => x.district === district).slice(0, 10);
    return rows.map(x => `${x.rank}. ${x.district || ''}${x.road || ''}｜規劃分數 ${x.ai_score}｜${x.ai_schedule_window}`).join('\n') || '查無符合點位。';
  }
  const rankMatch = q.match(/第?(\d{1,3})名?/);
  if (rankMatch) {
    const c = rankings.find(x => Number(x.rank) === Number(rankMatch[1]));
    return c ? c.ai_line_summary : '查無該排名。';
  }
  const district = NTPC_DISTRICTS.find(d => q.includes(d.replace('區', '')) || q.includes(d));
  if (district) {
    const rows = rankings.filter(x => x.district === district).slice(0, 5);
    return rows.map(x => `${x.rank}. ${x.road || x.address || district}｜規劃分數 ${x.ai_score}｜${x.gap_level}`).join('\n') || `${district}目前無百大候選點。`;
  }
  const hit = rankings.find(x => clean(x.address).includes(q) || clean(x.road).includes(q));
  return hit ? hit.ai_line_summary : '查無資料。可輸入「本週建議點位」、「淡水區前10」、「資料健康度」或「長官版摘要」。';
}
async function replyLineMessage(replyToken, text) {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token || !replyToken) return { skipped: true, reason: 'LINE_CHANNEL_ACCESS_TOKEN 或 replyToken 未設定' };
  const res = await (app.locals.lineFetch || fetch)('https://api.line.me/v2/bot/message/reply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ replyToken, messages: [{ type: 'text', text: String(text).slice(0, 4900) }] })
  });
  if (!res.ok) throw new Error(`LINE reply failed: ${res.status} ${await res.text()}`);
  return { ok: true };
}

function enrichCoverage(points) {
  const monitors=points.filter(p=>String(p.layer||'').includes('聲音照相監測點位')&&validCoordinate(p.lat,p.lng));
  return points.map(p=>{
    if(String(p.layer||'').includes('聲音照相監測點位')||!validCoordinate(p.lat,p.lng))return {...p};
    let nearest=Infinity,fixed=0,mobile=0;
    for(const m of monitors){const distance=distanceM(p,m);nearest=Math.min(nearest,distance);if(distance<=coverageDistance()){if(String(m.layer).includes('固定'))fixed++;if(String(m.layer).includes('移動'))mobile++;}}
    const gap=nearest>coverageDistance();return {...p,最近架設點距離m:Number.isFinite(nearest)?Math.round(nearest*10)/10:'',
      '500m內固定點':fixed,'500m內移動點':mobile,'500公尺內固定點':fixed,'500公尺內移動點':mobile,
      涵蓋半徑m:coverageDistance(),歷年執行次數:fixed+mobile,布點缺口原始值:gap?1:0,布點缺口:gap?'是':'否',gap_level:gap?'布點缺口':'已涵蓋'};
  });
}
function recalcTop100(points) {
  return rankingModel.calculate(points,{weights:getWeights(),radius:coverageDistance()}).rows.map(c=>annotateCandidate(c));
}
function prepareRankedData(value,trigger='data_saved') {
  return rankingService.prepare(value,{previous:cache,settings:{weights:getWeights(),radius:coverageDistance()},now:businessStore.now().toISOString(),trigger});
}
function saveRankedData(value,actor='system',trigger='data_saved') {
  const next=prepareRankedData(value,trigger);
  businessStore.mutate(s=>{s.internalData=next;});cache=next;return next;
}

function parseServiceAccountEnv(raw) {
  if (!raw) return null;
  let text = String(raw).trim();
  if ((text.startsWith('\"') && text.endsWith('\"')) || (text.startsWith("'") && text.endsWith("'"))) {
    text = text.slice(1, -1).trim();
  }

  const candidates = [text];

  // Zeabur 有時候使用者會貼到 base64 內容，例如 ewogICJ0eXBl...；此處自動解碼。
  const compact = text.replace(/\s+/g, '');
  if (/^[A-Za-z0-9+/=_-]+$/.test(compact) && !compact.startsWith('{')) {
    try {
      const normalized = compact.replace(/-/g, '+').replace(/_/g, '/');
      const decoded = Buffer.from(normalized, 'base64').toString('utf8').trim();
      if (decoded) candidates.push(decoded);
    } catch (_) {}
  }

  // 支援被雙重轉義的 JSON 字串。
  try {
    const unescaped = JSON.parse(text);
    if (typeof unescaped === 'string') candidates.push(unescaped.trim());
    if (unescaped && typeof unescaped === 'object') return normalizeCredentials(unescaped);
  } catch (_) {}

  for (const c of candidates) {
    try {
      return normalizeCredentials(JSON.parse(c));
    } catch (_) {}
  }

  throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON 格式錯誤。請貼服務帳戶 JSON 或 base64 JSON；系統不會顯示憑證內容。');
}

function normalizeCredentials(credentials) {
  if (credentials && credentials.private_key) {
    credentials.private_key = String(credentials.private_key).replace(/\\n/g, '\n');
  }
  return credentials;
}

function authClient() {
  let credentials = null;
  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    credentials = parseServiceAccountEnv(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  } else if (process.env.GOOGLE_CLIENT_EMAIL && process.env.GOOGLE_PRIVATE_KEY) {
    credentials = normalizeCredentials({
      type: 'service_account',
      project_id: process.env.GOOGLE_PROJECT_ID || undefined,
      client_email: process.env.GOOGLE_CLIENT_EMAIL,
      private_key: process.env.GOOGLE_PRIVATE_KEY
    });
  }
  if (!credentials) throw new Error('未設定 GOOGLE_SERVICE_ACCOUNT_JSON 或 GOOGLE_CLIENT_EMAIL / GOOGLE_PRIVATE_KEY。');
  if (!credentials.client_email || !credentials.private_key) throw new Error('服務帳戶 JSON 缺少 client_email 或 private_key。');
  return new (require('googleapis').google.auth.GoogleAuth)({ credentials, scopes: ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/drive.file'] });
}
async function sheetsApi() { const auth = await authClient().getClient(); return require('googleapis').google.sheets({ version: 'v4', auth }); }
async function driveApi() { const auth = await authClient().getClient(); return require('googleapis').google.drive({ version: 'v3', auth }); }
async function spreadsheetIdRequired() {
  const id = process.env.GOOGLE_SHEET_ID;
  if (!id) throw new Error('尚未設定 GOOGLE_SHEET_ID。請在 Zeabur 環境變數填入指定 Google Sheet ID。');
  return id;
}
async function ensureSheetTabs(spreadsheetId) {
  const sheets = await sheetsApi();
  const meta = await sheets.spreadsheets.get({ spreadsheetId });
  const existing = new Set((meta.data.sheets || []).map(s => s.properties.title));
  const requests = Object.values(SHEETS).filter(t => !existing.has(t)).map(title => ({ addSheet: { properties: { title } } }));
  if (requests.length) await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
  await sheets.spreadsheets.values.update({ spreadsheetId, range: `${SHEETS.monitor}!A1:${columnLetter(HEADERS.monitor.length)}1`, valueInputOption: 'RAW', requestBody: { values: [HEADERS.monitor] } });
  await sheets.spreadsheets.values.update({ spreadsheetId, range: `${SHEETS.complaint}!A1:${columnLetter(HEADERS.complaint.length)}1`, valueInputOption: 'RAW', requestBody: { values: [HEADERS.complaint] } });
  await sheets.spreadsheets.values.update({ spreadsheetId, range: `${SHEETS.ranking}!A1:${columnLetter(HEADERS.ranking.length)}1`, valueInputOption: 'RAW', requestBody: { values: [HEADERS.ranking] } });

}

async function ensureSheetSize(spreadsheetId, sheetName, minRows, minCols) {
  const sheets = await sheetsApi();
  const meta = await sheets.spreadsheets.get({ spreadsheetId });
  const target = (meta.data.sheets || []).find(s => s.properties && s.properties.title === sheetName);
  if (!target) return;
  const props = target.properties;
  const grid = props.gridProperties || {};
  const rowCount = Math.max(Number(grid.rowCount || 0), Number(minRows || 1));
  const columnCount = Math.max(Number(grid.columnCount || 0), Number(minCols || 1));
  if (rowCount !== grid.rowCount || columnCount !== grid.columnCount) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [{
          updateSheetProperties: {
            properties: { sheetId: props.sheetId, gridProperties: { rowCount, columnCount } },
            fields: 'gridProperties(rowCount,columnCount)'
          }
        }]
      }
    });
  }
}

async function readSheetRows(spreadsheetId, sheetName) {
  const sheets = await sheetsApi();
  const res = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${sheetName}!A:Z` });
  return normalizeRows(res.data.values || []);
}
async function writeRanking(spreadsheetId, ranking) {
  const sheets = await sheetsApi();
  const rows = [HEADERS.ranking, ...ranking.map(r => HEADERS.ranking.map(h => h === 'updated_at' ? nowIso() : (r[h] ?? '')))];
  await ensureSheetSize(spreadsheetId, SHEETS.ranking, Math.max(rows.length + 20, 200), HEADERS.ranking.length);
  await sheets.spreadsheets.values.clear({ spreadsheetId, range: `${SHEETS.ranking}!A:${columnLetter(HEADERS.ranking.length)}` });
  await sheets.spreadsheets.values.update({ spreadsheetId, range: `${SHEETS.ranking}!A1:${columnLetter(HEADERS.ranking.length)}${rows.length}`, valueInputOption: 'RAW', requestBody: { values: rows } });
}

function systemPointToMonitorRow(p) {
  return HEADERS.monitor.map(h => {
    switch (h) {
      case '來源ID': return p.id || '';
      case '座標來源': return p.geo_source || '';
      case '資料圖層': return p.layer || '';
      case '資料類型': return p.subtype || '';
      case '年份': return p.year || '';
      case '廠商': return p.vendor || '';
      case '行政區': return p.district || '';
      case '路段': return p.road || '';
      case '地址': return p.address || '';
      case '日期': return p.date || '';
      case '緯度': return p.lat ?? '';
      case '經度': return p.lng ?? '';
      case '設備機號': return p.device_no || p['設備機號'] || '';
      case '執行場次': return p.session_no || p['執行場次'] || '';
      case '監測天數': return p['監測天數'] ?? '';
      case '告發件數': return p['告發件數'] ?? p['符合告發'] ?? (p.vendor==='聯韻'?p['人工檢核超標事件數']:null) ?? '';
      case '通知到檢件數': return p['通知到檢件數'] ?? p['到檢事件數'] ?? p['通知到檢數量'] ?? '';
      case '超標車輛': return p['超標車輛'] ?? p['人工檢核超標事件數'] ?? '';
      case '夜間案件': return p['夜間案件'] ?? '';
      case '備註': return p.source || p.geo_source || '';
      default: return '';
    }
  });
}
function systemPointToComplaintRow(p) {
  return HEADERS.complaint.map(h => {
    switch (h) {
      case '來源ID': return p.id || '';
      case '座標來源': return p.geo_source || '';
      case '資料來源': return p.layer || p.subtype || '';
      case '案號': return p.案號 || '';
      case '年份': return p.year || '';
      case '日期': return p.date || '';
      case '行政區': return p.district || '';
      case '路段': return p.road || '';
      case '地址': return p.address || '';
      case '緯度': return p.lat ?? '';
      case '經度': return p.lng ?? '';
      case '案件量': return p['案件量'] ?? '';
      case '中央檢舉量': return p['中央檢舉量'] ?? '';
      case '市政信箱量': return p['市政信箱量'] ?? '';
      case '警察案件量': return p['警察案件量'] ?? (String(p.layer||'').includes('警察') ? (p['案件量'] ?? p['超標車輛'] ?? '') : '');
      case '超標車輛': return p['超標車輛'] ?? p['人工檢核超標事件數'] ?? '';
      case '夜間案件': return p['夜間案件'] ?? '';
      case '夜間比例': return p['夜間比例'] ?? '';
      case '備註': return [p.subtype, p.source, p.geo_source].filter(Boolean).join('｜');
      default: return '';
    }
  });
}
async function clearAndUpdate(spreadsheetId, sheetName, headers, rows) {
  const sheets = await sheetsApi();
  const colEnd = columnLetter(headers.length);
  const all = [headers, ...rows];
  await ensureSheetSize(spreadsheetId, sheetName, Math.max(all.length + 200, 2000), headers.length);
  await sheets.spreadsheets.values.clear({ spreadsheetId, range: `${sheetName}!A:${colEnd}` });
  const chunkSize = 500;
  for (let start = 0; start < all.length; start += chunkSize) {
    const chunk = all.slice(start, start + chunkSize);
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `${sheetName}!A${start + 1}:${colEnd}${start + chunk.length}`,
      valueInputOption: 'RAW',
      requestBody: { values: chunk }
    });
  }
}
async function writeSystemDataToSheet(spreadsheetId) {
  await ensureSheetTabs(spreadsheetId);
  const embedded = cache.data;
  const points = embedded.points || [];
  const monitorPoints = points.filter(p => String(p.layer || '').includes('聲音照相監測點位'));
  const complaintPoints = points.filter(p => !String(p.layer || '').includes('聲音照相監測點位'));
  const ranking = getCurrentCandidates();
  await clearAndUpdate(spreadsheetId, SHEETS.monitor, HEADERS.monitor, monitorPoints.map(systemPointToMonitorRow));
  await clearAndUpdate(spreadsheetId, SHEETS.complaint, HEADERS.complaint, complaintPoints.map(systemPointToComplaintRow));
  await writeRanking(spreadsheetId, ranking);
  const sheets = await sheetsApi();
  await ensureSheetSize(spreadsheetId, SHEETS.settings, 200, 8);
  await sheets.spreadsheets.values.update({ spreadsheetId, range: `${SHEETS.settings}!A1:C12`, valueInputOption: 'RAW', requestBody: { values: [
    HEADERS.settings,
    ['COVERAGE_DISTANCE_M', String(coverageDistance()), '最近監測點距離大於此值視為布點缺口'],
    ['WEIGHT_CENTRAL', String(getWeights().central), '中央陳情權重'],
    ['WEIGHT_LOCAL', String(getWeights().local), '市政信箱權重'],
    ['WEIGHT_HOT', String(getWeights().hot), '超標/警察熱點權重'],
    ['WEIGHT_NIGHT', String(getWeights().night), '夜間案件權重'],
    ['WEIGHT_GAP', String(getWeights().gap), '布點缺口權重'],
    ['SYSTEM_POINTS', String(points.length), '平台內建資料總筆數'],
    ['MONITOR_POINTS', String(monitorPoints.length), '監測點位筆數'],
    ['COMPLAINT_POINTS', String(complaintPoints.length), '陳情/警察熱點筆數'],
    ['TOP100_POINTS', String(ranking.length), '百大排行輸出筆數'],
    ['UPDATED_AT', nowIso(), '最近寫入時間']
  ] } });
  saveRankedData({...cache,data:{...embedded,summary:{...embedded.summary,exported_to_sheet_at:nowIso()},points,candidates:ranking},spreadsheetId},'system','google_sheet_export');
  return { monitor: monitorPoints.length, complaint: complaintPoints.length, ranking: ranking.length, total: points.length };
}

function rankingWorkbookBuffer(ranking) {
  const wb = XLSX.utils.book_new();
  const rows=ranking.map(r=>{const {['500m內固定點']:fixed,['500m內移動點']:mobile,...rest}=r;return {...rest,涵蓋半徑m:r.涵蓋半徑m||coverageDistance(),涵蓋範圍內固定式歷史紀錄:fixed??'待確認',涵蓋範圍內移動式歷史紀錄:mobile??'待確認'};});
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.map(r=>({...r,source_ids:JSON.stringify(r.source_ids||[]),warnings:(r.warnings||[]).join('；'),components:JSON.stringify(r.components||[])}))), '百大排行輸出');
  const current=cache.data.summary?.ranking;if(current&&ranking.every(r=>r.ranking_model)){XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(ranking.map(r=>({排名:r.rank,行政區:r.district,路段:r.road,中央分:r.components?.[0]??null,市政分:r.components?.[1]??null,熱點分:r.components?.[2]??null,夜間分:r.components?.[3]??null,缺口分:r.components?.[4]??null,總分:r.score,來源紀錄數:r.source_count??null,缺座標來源數:r.missing_coordinates??null}))), '加權明細');XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet([{計算時間:current.calculatedAt,資料版本:current.revision,候選池:current.poolCount,待對應路段紀錄:current.unassignedRecords,權重:JSON.stringify(current.weights),標準化最大值:JSON.stringify(current.normalization),資料雜湊:current.inputHash,範圍:current.scope,備註:current.warnings.join('；')}]), '計算依據');}
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}


app.get('/api/data',workspace,(req,res)=>res.json(quarterlyService.publicData()));
app.post('/api/internal/data',workspace,(req,res)=>{
  const data=req.body?.data;
  if(!Array.isArray(data?.points)||!Array.isArray(data.candidates)||data.points.length>50000||data.candidates.length>1000||[...data.points,...data.candidates].some(x=>!x||typeof x!=='object'||Array.isArray(x)))return res.status(400).json({error:'點位資料格式或筆數不符'});
  const reduced=municipalData.deduplicate(data.points);
  res.json(saveRankedData({data:{...data,points:reduced.points,summary:municipalData.summarize(reduced.points,data.summary)},source:'internal_saved',updatedAt:nowIso(),duplicatesRemoved:reduced.removed},'workspace','internal_saved'));
});
app.get('/api/ai/health', requireRead, (req, res) => {
  res.json({ ok: true, version: VERSION, health: buildDataQualityReport(getCurrentPoints()) });
});
app.get('/api/ai/recommendations', requireRead, (req, res) => {
  res.json(buildAiDecisionPayload());
});
app.get('/api/ai/report/monthly', requireRead, (req, res) => {
  const health = buildDataQualityReport(getCurrentPoints());
  const rankings = getCurrentCandidates();
  res.json({ ok: true, generatedAt: nowIso(), report: buildExecutiveReport(getCurrentPoints(), rankings, health), top: rankings.slice(0, 10), health });
});
app.get('/api/ai/line-preview', requireRead, (req, res) => {
  res.json({ ok: true, query: clean(req.query.q || ''), text: parseLineQuery(req.query.q || '') });
});
app.post('/api/line/webhook', async (req, res) => {
  try {
    const secret=process.env.LINE_CHANNEL_SECRET;
    if(!secret) return res.status(503).json({error:'LINE_CHANNEL_SECRET 尚未設定；可先使用工作區的 LINE 預覽。'});
    const expected=crypto.createHmac('sha256',secret).update(req.rawBody||Buffer.alloc(0)).digest('base64');
    const received=String(req.headers['x-line-signature']||'');
    if(received.length!==expected.length || !crypto.timingSafeEqual(Buffer.from(received),Buffer.from(expected)))return res.status(401).json({error:'LINE 簽章驗證失敗'});
    const allowedUsers=new Set(String(process.env.LINE_ALLOWED_USER_IDS||'').split(',').map(s=>s.trim()).filter(Boolean));
    const events = Array.isArray(req.body?.events) ? req.body.events : [];
    const results = [];
    for (const ev of events) {
      // A valid LINE signature authenticates LINE, not the human sender.
      if (ev.source?.type !== 'user' || !allowedUsers.has(ev.source.userId)) continue;
      if (ev.type === 'message' && ev.message?.type === 'text') {
        const text = parseLineQuery(ev.message.text);
        results.push({ input: ev.message.text, output: text });
        await replyLineMessage(ev.replyToken, text);
      }
    }
    res.json({ ok: true, count: results.length, results });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/google/test', requireAdmin, async (req, res) => {
  try {
    const spreadsheetId=await spreadsheetIdRequired(), sheets=await sheetsApi();
    const meta=await sheets.spreadsheets.get({spreadsheetId});
    res.json({ok:true,spreadsheetId,canRead:true,canWrite:null,readOnly:true,title:meta.data.properties?.title||'',message:'讀取連線正常；本測試不改寫試算表。'});
  } catch(err){res.status(500).json({error:err.message});}
});
app.get('/api/config', requireAdmin, (req,res)=>res.json({spreadsheetId:process.env.GOOGLE_SHEET_ID||'',weights:getWeights(),coverageDistance:coverageDistance(),engine:'rules'}));

app.post('/api/google/publish', requireAdmin, async (req, res) => {
  try {
    const spreadsheetId = await spreadsheetIdRequired();
    const counts = await writeSystemDataToSheet(spreadsheetId);
    res.json({ ok: true, spreadsheetId, counts, updatedAt: cache.updatedAt });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/sync', requireAdmin, async (req, res) => {
  const previousSheetSettings={...sheetSettings};
  try {
    const spreadsheetId = await spreadsheetIdRequired();
    await ensureSheetTabs(spreadsheetId);
    const [monitorRows, complaintRows, settingRows] = await Promise.all([readSheetRows(spreadsheetId, SHEETS.monitor), readSheetRows(spreadsheetId, SHEETS.complaint), readSheetRows(spreadsheetId,SHEETS.settings)]);
    applySettings(settingRows);
    const base = cache.data;
    const sheetPoints = [
      ...monitorRows.map(monitorRowToPoint).filter(Boolean),
      ...complaintRows.map(complaintRowToPoint).filter(Boolean)
    ];
    const points = enrichCoverage(mergeSourcePoints(base.points || [], sheetPoints));
    const next=prepareRankedData({data:{summary:{...summarizePoints(points,base.summary),sheet_points:sheetPoints.length,rejected_sheet_rows:monitorRows.length+complaintRows.length-sheetPoints.length,updated_at:nowIso()},points,candidates:[]},source:'google_sheet',updatedAt:nowIso(),spreadsheetId},'google_sheet_sync');
    await writeRanking(spreadsheetId,next.data.candidates);
    saveRankedData(next,req.user.username,'google_sheet_sync');
    res.json(quarterlyService.publicData());
  } catch (err) { sheetSettings=previousSheetSettings;res.status(500).json({ error: err.message }); }
});

app.get('/api/export/ranking.xlsx', requireRead, (req, res) => {
  const buffer = rankingWorkbookBuffer(getCurrentCandidates());
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''%E6%96%B0%E5%8C%97%E5%B8%82%E8%81%B2%E9%9F%B3%E7%85%A7%E7%9B%B8%E7%99%BE%E5%A4%A7%E6%8E%92%E8%A1%8C_%E7%B3%BB%E7%B5%B1%E5%8C%AF%E5%87%BA.xlsx");
  res.send(buffer);
});

quarterlyService=require('./quarterly/routes.cjs').installQuarterly(app,{requireAdmin,requireRead,getData:()=>cache});
municipalData.applyOnce({store:businessStore,getData:()=>cache,setData:v=>{cache=v;}});
const q3Release=require('./quarterly/release-q3.cjs');
q3Release.mergeSources(businessStore,cache,v=>{cache=v;});
q3Release.mergeCentral(businessStore,cache,v=>{cache=v;});
q3Release.mergeMonitoring(businessStore,cache,v=>{cache=v;});
const startupRanking=prepareRankedData(cache,'deployment');
if(JSON.stringify(startupRanking.data.candidates)!==JSON.stringify(cache.data.candidates)||!cache.rankingSettings||startupRanking.data.summary.ranking.inputHash!==cache.data.summary?.ranking?.inputHash){
  saveRankedData(cache,'system','deployment');
}
q3Release.installSnapshot(quarterlyService.store,cache);
require('./quarterly/view.cjs').install(app,quarterlyService.store);
app.use('/api', (req,res)=>res.status(404).json({error:'API 路徑不存在'}));
app.use((err,req,res,next)=>res.status(err.status||500).json({error:err.type==='entity.parse.failed'?'JSON 格式錯誤':err.status?err.message:'作業暫時無法完成，請檢查設定或聯絡維運人員。'}));
app.use((req,res)=>res.sendStatus(404));
const port = Number(process.env.PORT || 8080);
const host = process.env.HOST || '0.0.0.0';
if(require.main===module)app.listen(port, host, () => console.log(`NTPC noise platform running on ${host}:${port}`));
module.exports={app,helpers:{HEADERS,enrichCoverage,normalizeRows,monitorRowToPoint,complaintRowToPoint,recalcTop100,distanceM,geoQuality,buildDataQualityReport,parseLineQuery,parseServiceAccountEnv,mergeSourcePoints,summarizePoints,applySettings,getWeights,coverageDistance,systemPointToMonitorRow,systemPointToComplaintRow,buildTemplateWorkbookBuffer,rankingWorkbookBuffer,validCoordinate,inferDistrict,},getCache:()=>cache};
