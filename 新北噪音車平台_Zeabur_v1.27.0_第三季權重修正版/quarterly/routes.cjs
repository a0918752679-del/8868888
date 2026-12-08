'use strict';
const path=require('node:path'),crypto=require('node:crypto'),XLSX=require('xlsx');
const M=require('./model.cjs'),{createStore}=require('./store.cjs'),seed=require('./reference-history.json');
const q3=require('./q3.cjs');
const bundledVersions=new Map([
  [require('./q3-initial-seed.json'), 'q3-1151031-initial.xlsx'],
  [require('./q3-geo-seed.json'), 'q3-1151031-geo.xlsx'],
  [require('./q3-nov27-seed.json'), 'q3-1151031-nov27.xlsx'],
  [require('./q3-dec07-v126-seed.json'), 'q3-1151031-v126.xlsx'],
  [require('./q3-seed.json'), 'q3-1151031.xlsx']
].map(([snapshot,file])=>[snapshot.id,{snapshot,file}]));
const failure=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
function installQuarterly(app,{requireAdmin,requireRead=requireAdmin,getData}){
  const configured=Boolean(process.env.QUARTER_DATA_DIR),store=createStore({dir:path.resolve(process.env.QUARTER_DATA_DIR||path.join(__dirname,'../var/quarterly')),seed});
  store.initialize();
  const route=fn=>(req,res,next)=>{try{fn(req,res);}catch(e){next(e);}};
  const summary=v=>({id:v.id,year:v.year,quarter:v.quarter,method:v.method,kind:v.kind,label:v.label||`${v.year}年第${v.quarter}季`,createdAt:v.createdAt,count:v.rows.length,sourceName:v.sourceName||'',warnings:v.warnings||[]});
  function publishedCurrent(s){const v=s.versions.find(x=>x.id===s.publishedId);return !!v&&v.sourceDataHash===getData().data.summary?.ranking?.inputHash&&(v.bundled||v.inputHash===M.analyze(s.draft,s.versions).inputHash);}
  function view(s){return {publishedStale:!!s.publishedId&&!publishedCurrent(s),revision:s.revision,savedAt:s.savedAt||null,draft:s.draft,versions:s.versions.map(summary),publishedId:s.publishedId,persistenceConfigured:configured,methods:M.METHODS,referenceAudit:{comparisonMismatches:seed.audit.comparisonMismatches.length,adjustedCount:seed.audit.adjustedCount,note:seed.audit.note}};}
  function version(s,id){return s.versions.find(v=>v.id===id)||failure('找不到這個季度版本。',404);}
  function sendWorkbook(res,wb,name){res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');res.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(name));res.send(XLSX.write(wb,{type:'buffer',bookType:'xlsx'}));}
  function sheet(wb,name,rows,headers){const ws=XLSX.utils.json_to_sheet(rows,{header:headers});ws['!cols']=(headers||Object.keys(rows[0]||{})).map(h=>({wch:/原因|依據|說明|來源|位置/.test(h)?40:/路段|日期|期間/.test(h)?23:17}));if(ws['!ref'])ws['!autofilter']={ref:ws['!ref']};XLSX.utils.book_append_sheet(wb,ws,name);return ws;}
  const exportRows=rows=>rows.map(r=>({排名:r.rank,行政區:r.district,路段:r.road,綜合分數:r.score,分級:r.grade||'',檢舉量:r.檢舉量??null,市政信箱量:r.市政信箱量??null,市政信箱月次數:r.市政信箱月次數??null,固定式通檢數:r.固定式通檢數??r.fixed??null,超標車輛數:r.超標車輛??null,夜間比例:r.夜間比例??null,緯度:r.lat??null,經度:r.lng??null,座標來源:r.geo_source||'',建議原因:r.reason||'原始成品未提供拆項依據',資料截止日:r.data_as_of||'',涵蓋查核依據:r.coverageEvidence||''}));
  app.use('/api/quarters',(req,res,next)=>{if(['GET','HEAD'].includes(req.method)&&req.path!=='/backup')return requireRead(req,res,next);return requireAdmin(req,res,next);},(req,res,next)=>{res.setHeader('Cache-Control','no-store');next();});
  app.get('/api/quarters',route((req,res)=>res.json(view(store.read()))));
  app.get('/api/quarters/template.xlsx',route((req,res)=>{
    const wb=XLSX.utils.book_new(),rows=seed.versions[1].rows.map(r=>Object.fromEntries(Object.entries(M.FIELDS).map(([f,h])=>[h,({district:r.district,road:r.road,lat:r.lat,lng:r.lng,geo_source:'第二季原表座標，精度待確認'})[f]??''])));
    sheet(wb,'候選路段資料',rows,M.HEADERS);
    sheet(wb,'填寫說明',[
      {欄位:'資料範圍',說明:'預填第二季100條路段及原表座標；請增列其他候選路段。完整候選池決定標準化最大值，不能只維護既有百大。'},
      {欄位:'資料起日、資料截止日',說明:'每列YYYY-MM-DD，起訖日須與管理頁本次統計期間一致。舊列不會自動更新日期。'},
      {欄位:'第二季規則',說明:'填檢舉量、市政信箱量、固定式通檢數、夜間事件數、全日事件數、涵蓋狀態/距離及查核依據。'},
      {欄位:'第一季規則',說明:'填檢舉量、市政信箱月次數、超標車輛數、歷年執行次數、夜間比例（0～1）或事件數。月次數不是案件數。'},
      {欄位:'空白與0',說明:'已確認無案件填0；未取得資料留白，平台會列待補且不產製排名。'},
      {欄位:'固定式通檢數',說明:'以已對應固定站彙整通檢件數。統計期間在管理頁填寫；勿將告發、超標或重複年度總計混入。'},
      {欄位:'500公尺涵蓋狀態',說明:'填已涵蓋／未涵蓋，或提供最近架設點距離m。必填涵蓋查核依據；近似座標不可逕認精準距離。'},
      {欄位:'座標來源',說明:'現勘GPS、原始清冊或地圖人工核對代表已查核來源；其他文字保留但顯示精度待確認。'},
      {欄位:'來源檔案或批次',說明:'填可追溯的清冊、批次或統計底稿名稱。行政區＋路段為更新鍵，不合併相似但不同的路段。'},
      {欄位:'匯入與統計期間',說明:'本表每列是所選統計期間完整彙整值。更新模式會取代相同鍵值，不把累計數再次相加。'},
      {欄位:'原始資料',說明:'本功能匯入路段統計底稿，未自動判讀任意格式原始陳情或架設清冊。請先依來源分類、期間及案件ID去重後彙整。'}]);
    sendWorkbook(res,wb,'季度百大候選路段範本.xlsx');
  }));
  app.post('/api/quarters/draft',route((req,res)=>{
    const {revision,rows,mode,settings}=req.body||{};if(!['replace','upsert','settings'].includes(mode))failure('請選擇整批替換或依路段更新。');
    const incoming=mode==='settings'?[]:M.normalizeRows(rows);
    const incomingKeys=new Set();for(const r of incoming){if(!M.DISTRICTS.includes(r.district)||!r.road)failure('匯入列缺少有效行政區或路段。');if(incomingKeys.has(M.key(r)))failure('檔案有重複行政區＋路段，請先彙整再匯入。');incomingKeys.add(M.key(r));}
    const {state}=store.mutate(revision,s=>{
      if(settings)s.draft.settings=M.settings(settings);
      if(mode==='replace')s.draft.rows=incoming;
      if(mode==='upsert'){const merged=new Map(s.draft.rows.map(r=>[M.key(r),r]));for(const r of incoming)merged.set(M.key(r),r);s.draft.rows=[...merged.values()];}
      if(s.draft.rows.length>5000)failure('候選路段上限為5,000筆。');
    });res.json(view(state));
  }));
  app.post('/api/quarters/preview',route((req,res)=>{
    const s=store.read();if(req.body?.revision!==s.revision)failure('資料版本已變動，請重新載入。',409);res.json(M.analyze(s.draft,s.versions));
  }));
  app.post('/api/quarters/generate',route((req,res)=>{
    const {state,result}=store.mutate(req.body?.revision,s=>{
      const p=M.analyze(s.draft,s.versions);if(!p.ready)failure('資料仍有待補欄位，請先完成檢核。');if(p.previewHash!==req.body?.previewHash)failure('預覽已過期，請重新檢核後產製。',409);
      const existing=s.versions.find(v=>v.scoringVersion===p.scoringVersion&&v.previewHash===p.previewHash&&v.sourceDataHash===getData().data.summary?.ranking?.inputHash);if(existing)return existing;
      const v={sourceDataHash:getData().data.summary?.ranking?.inputHash,id:crypto.randomUUID(),kind:'generated',year:p.settings.targetYear,quarter:p.settings.targetQuarter,method:p.settings.method,createdAt:new Date().toISOString(),...p,inputSnapshot:JSON.parse(JSON.stringify(s.draft))};s.versions.push(v);return v;
    });res.json({state:view(state),version:result});
  }));
  app.get('/api/quarters/version/:id',route((req,res)=>{const s=store.read(),v=version(s,req.params.id),prior=M.priorVersion(s.versions,{targetYear:v.year,targetQuarter:v.quarter});res.json({...v,comparison:v.comparison||(prior?M.compare(v.rows,prior.rows):[]),previous:v.previous|| (prior?summary(prior):null)});}));
  app.post('/api/quarters/publish/:id',route((req,res)=>{
    const {state}=store.mutate(req.body?.revision,s=>{const v=version(s,req.params.id);if(v.kind!=='generated')failure('歷史成品僅供比對，請先用完整底稿產製新的季度版本。');if(!req.body?.reviewed)failure('請確認已檢視名單及資料警示。');if(v.sourceDataHash!==getData().data.summary?.ranking?.inputHash)failure('來源資料已更新，請核對底稿並重新產製；平台已改用自動重算名單。',409);if(!v.bundled&&v.inputHash!==M.analyze(s.draft,s.versions).inputHash)failure('底稿已更新，請重新產製後再發布。',409);s.publishedSeasons={...s.publishedSeasons,[v.year+'-'+v.quarter]:v.id};s.publishedId=v.id;s.publishedAt=new Date().toISOString();});res.json({state:view(state),data:publicData()});
  }));
  app.get('/api/quarters/export/:id.xlsx',route((req,res)=>{
    const s=store.read(),v=s.versions.find(item=>item.id===req.params.id)||bundledVersions.get(req.params.id)?.snapshot||version(s,req.params.id),prior=M.priorVersion(s.versions,{targetYear:v.year,targetQuarter:v.quarter}),wb=XLSX.utils.book_new();
    if(v.bundled){
      const entry=bundledVersions.get(v.id);
      if(!entry)failure('查無對應的第三季封存檔案。',404);
      return res.download(path.join(__dirname,'references',entry.file),entry.file==='q3-1151031.xlsx'?'115年第三季百大建議點位_成效影響與權重修正版.xlsx':entry.file.endsWith('-v126.xlsx')?'115年第三季百大建議點位_20261207.xlsx':entry.file.endsWith('-nov27.xlsx')?'115年第三季百大建議點位_20261127.xlsx':(entry.file.includes('-geo')?'115年第三季百大建議點位_20261125.xlsx':'115年第三季百大建議點位_初版_20261125.xlsx'));
    }
    sheet(wb,'百大建議點位',exportRows(v.rows));
    sheet(wb,'前季差異',(v.comparison||(prior?M.compare(v.rows,prior.rows):[])).map(r=>({目前排名:r.rank,行政區:r.district,路段:r.road,目前分數:r.score,前季排名:r.previousRank,名次差:r.delta,差異類型:r.status})),['目前排名','行政區','路段','目前分數','前季排名','名次差','差異類型']);
    if(v.inputSnapshot)sheet(wb,'計算底稿',v.inputSnapshot.rows.map(r=>Object.fromEntries(Object.entries(M.FIELDS).map(([f,h])=>[h,r[f]??'']))),M.HEADERS);
    if(v.kind==='reference'){sheet(wb,'原始排行欄位',v.rows.map(r=>r.sourceRow));if(v.rows[0]?.detailRow)sheet(wb,'原始計分明細',v.rows.map(r=>r.detailRow));}
    else if(v.method==='q3')sheet(wb,'加權計算明細',v.rows.map(r=>({排名:r.rank,行政區:r.district,路段:r.road,['中央' + q3.weightsFor(v.scoringVersion).central + '分']:r.components[0],市政20分:r.components[1],['固定' + q3.weightsFor(v.scoringVersion).fixed + '分']:r.components[2],['移動' + q3.weightsFor(v.scoringVersion).mobile + '分']:r.components[3],夜間10分:r.components[4],缺口5分:r.components[5],總分:r.score})));
    else sheet(wb,'加權計算明細',v.rows.map(r=>({排名:r.rank,行政區:r.district,路段:r.road,檢舉40分:r.components[0],市政20分:r.components[1],成效25分:r.components[2],夜間10分:r.components[3],缺口5分:r.components[4],未四捨五入總分:r.rawScore,顯示分數:r.score})));
    const info=[{項目:'版本',說明:`${v.year}年第${v.quarter}季`},{項目:'產製時間或來源日期',說明:v.createdAt},{項目:'計分規則',說明:M.METHODS[v.method].description},{項目:'比較方式',說明:'行政區＋路段（保留段別）精確對應；名次差＝前季排名−本季排名。分數按原值保存，方法不同不能直接解讀成成效增減。'},{項目:'同分排序',說明:'以未四捨五入總分遞減，再以行政區＋路段鍵值遞增決定名次。分級S1～10、A11～30、B31～70、C71～100。'},{項目:'數據版本雜湊',說明:v.inputHash||v.sourceHash},{項目:'來源',說明:v.sourceName||v.settings?.sourceLabel||''},{項目:'匯出性質',說明:'本工作簿是產製時的數值快照；更新資料請在平台重新檢核及產製，不會因修改此檔自動重排。'}];
    if(v.settings)info.push(...Object.entries(v.settings).map(([k,value])=>({項目:k,說明:String(value)})));
    if(v.normalization)info.push(...Object.entries(v.normalization).map(([k,n])=>({項目:'標準化 '+k,說明:`min=${n.min}, max=${n.max}`})));
    info.push(...(v.warnings||[]).map(x=>({項目:'資料說明',說明:x})));sheet(wb,'計算與來源說明',info);sendWorkbook(res,wb,`${v.year}年第${v.quarter}季_百大建議點位.xlsx`);
  }));
  app.get('/api/quarters/backup',route((req,res)=>{res.setHeader('Content-Disposition','attachment; filename="quarterly-backup.json"');res.json({format:'ntpc-quarterly-backup',state:store.read()});}));
  app.post('/api/quarters/restore',route((req,res)=>{
    const backup=req.body?.backup;if(backup?.format!=='ntpc-quarterly-backup'||backup.state?.schema!==1||!Array.isArray(backup.state.versions))failure('不是有效的季度資料備份。');
    const b=backup.state;M.normalizeRows(b.draft?.rows);if(b.versions.length>1000||!b.versions.every(v=>typeof v.id==='string'&&['reference','generated'].includes(v.kind)&&Array.isArray(v.rows)&&v.rows.length<=100))failure('備份季度版本格式不符。');
    // Validate generated records against their saved inputs instead of trusting injected scores.
    const ids=new Set();for(const v of b.versions){if(ids.has(v.id))failure('備份有重複版本ID。');ids.add(v.id);if(v.bundled&&(!bundledVersions.has(v.id)||M.hash(v.rows)!==M.hash(bundledVersions.get(v.id).snapshot.rows)))failure('第三季封存版本內容不一致。');if(v.kind==='reference'){const known=seed.versions.find(x=>x.id===v.id);if(!known||M.hash(v)!==M.hash(known))failure('歷史參考資料與原始檔不一致。');}else{const p=M.analyze(v.inputSnapshot||{},b.versions.filter(x=>x.id!==v.id));if(!p.ready||p.settings.targetYear!==v.year||p.settings.targetQuarter!==v.quarter||p.settings.method!==v.method||p.inputHash!==v.inputHash||M.hash(p.rows)!==M.hash(v.rows))failure('備份計分與底稿不一致，未還原。');const prior=v.previous?b.versions.find(x=>x.id===v.previous.id):null;if(v.previous&&!prior)failure('備份缺少前季比對版本。');if(M.hash(prior?M.compare(v.rows,prior.rows):[])!==M.hash(v.comparison))failure('備份前季差異與原始版本不一致。');}}
    if(b.publishedId&&!b.versions.some(v=>v.id===b.publishedId&&v.kind==='generated'))failure('備份發布版本不存在。');
    const {state}=store.mutate(req.body?.revision,s=>{s.draft={settings:M.settings(b.draft.settings),rows:M.normalizeRows(b.draft.rows)};s.versions=b.versions;s.publishedId=b.publishedId||null;s.publishedAt=b.publishedAt||null;s.publishedSeasons=Object.fromEntries(Object.entries(b.publishedSeasons||{}).filter(([k,id])=>b.versions.some(v=>v.id===id&&v.year+'-'+v.quarter===k)));});res.json(view(state));
  }));
  function publicData(){
    const cache=getData(),s=store.read(),v=s.versions.find(x=>x.id===s.publishedId);
    if(!v)return cache;
    if(!publishedCurrent(s))return {...cache,data:{...cache.data,summary:{...cache.data.summary,quarter_stale:true,quarter_stale_notice:'來源資料或底稿已變動，原季度名單保留於歷史；目前顯示自動重算結果。'}}};
    return {...cache,source:'quarterly_published',updatedAt:cache.updatedAt,data:{...cache.data,candidates:v.rows,summary:{...cache.data.summary,formula:v.method==='q3'?q3.describe(q3.weightsFor(v.scoringVersion)):M.METHODS[v.method].description,quarter_label:`${v.year}年第${v.quarter}季${v.method==='q3'?'（試算）':''}`,quarter_source_period:v.settings.start+'～'+v.settings.end,quarter_data_as_of:v.settings.end,quarter_generated_at:v.createdAt,quarter_published_at:s.publishedAt,quarter_method:M.METHODS[v.method].name}}};
  }

  return {store,publicData};
}
module.exports={installQuarterly};
