(() => {
  'use strict';
  const A=ntpcAnalysisModel,official=Object.keys(districtCenters),number=v=>Number(v).toLocaleString('zh-TW'),esc=escapeHtml;
  const labels={complaint:'陳情紀錄',monitor:'架設紀錄',police:'稽查紀錄',other:'其他資料'},sourceLabels={central:'中央檢舉',local:'市政信箱1999',unknown:'來源待補',police:'稽查紀錄',other:'其他資料'};
  const priority=['板橋區','三重區','新莊區','五股區','淡水區','蘆洲區','泰山區','八里區','林口區','金山區','石門區','三芝區','萬里區'];
  const ordered=[...priority,...official.filter(d=>!priority.includes(d))],palette=['#6475bd','#2489ab','#c28a35','#b26489','#3f937a','#8b6bb0'];
  const state={years:null,districts:null,mode:'count',from:'',to:'',period:'common',category:'complaint',subtype:'',expandedDistricts:false};
  let result=null,scopeRows=[],yearScopeRows=[],globalContext='',filterKey='',allYears=[],fitKey='',summaryMap=null,boundaries=null,markers=null,districtLabels=null,activeDistrict='';
  const sign=v=>v>0?'+'+number(v):number(v),sourceLabel=k=>sourceLabels[k]||k.replace('fixed','固定式').replace('mobile','移動式');
  function yearColor(y){return palette[Math.max(0,allYears.indexOf(String(y)))%palette.length];}
  function getScope(){
    const districts=state.districts===null?'全新北市':!state.districts.length?'未勾選行政區':state.districts.length<=3?state.districts.join('、'):`已選 ${state.districts.length} 區`;
    const years=state.mode==='compare'?`${state.from} → ${state.to} 年`:state.years===null?'全部年份':!state.years.length?'未勾選年份':state.years.map(y=>y+'年').join('、');
    return [districts,years,currentKeyword()?'搜尋：'+$('searchInput').value.trim():'',$('coordinateScope').value==='sourced'?'來源座標／已校正':''].filter(Boolean).join(' · ');
  }
  function prepare(category,subtype){
    const external=JSON.stringify([selectedYear(),selectedDistrict()]);
    if(external!==globalContext){state.years=selectedYear()?[selectedYear()]:null;state.districts=selectedDistrict()?[selectedDistrict()]:null;if(globalContext)state.mode='count';globalContext=external;}
    if(state.category!==category){state.period=category==='complaint'?'common':'all';state.category=category;}
    state.subtype=subtype;
    const all=pts();allYears=[...new Set(all.map(A.year).filter(Boolean))].sort((a,b)=>+b-+a||b.localeCompare(a));
    const profiles=A.profile(all,category,subtype);
    if(!state.from&&!state.to){state.to=profiles[0]?.year||allYears[0]||'';state.from=profiles[1]?.year||allYears.find(y=>y!==state.to)||'';}
    const years=state.mode==='compare'?[state.from,state.to]:state.years;
    yearScopeRows=all.filter(row=>(state.districts===null||state.districts.includes(canonicalDistrict(row.district)))&&matchKeyword(row)&&matchCoordinateScope(row));
    scopeRows=yearScopeRows.filter(row=>years===null||years.includes(A.year(row)));
    result=A.analyze(all,scopeRows,state,canonicalDistrict,official);
    return {rows:scopeRows,selected:result.selected,compare:state.mode==='compare',key:JSON.stringify([state.years,state.districts,state.mode,state.from,state.to,state.period,category,subtype,dataRevision,currentKeyword(),$('coordinateScope').value])};
  }
  function refresh(fit=false){if(fit)fitKey='';window.ntpcDataSummary?.refresh();}
  function check(label,key,checked,extra=''){return `<label class="analysis-check ${checked?'checked':''}"><input type="checkbox" ${key} ${checked?'checked':''} ${extra}><span>${label}</span></label>`;}
  function renderFilters(){
    const key=JSON.stringify([allYears,state.years,state.districts,state.mode,state.from,state.to,state.period,state.subtype,currentKeyword(),$('coordinateScope').value,dataRevision,state.expandedDistricts,result.totals,result.profiles.map(p=>[p.year,p.count])]);
    if(key!==filterKey){filterKey=key;
      const profiles=new Map(result.profiles.map(p=>[p.year,p]));
      const years=state.mode==='compare'?[state.from,state.to]:state.years;
      $('analysisYearLabel').textContent=state.mode==='compare'?'比對年份':'年份';
      $('analysisYears').innerHTML=check('全部年份','data-analysis-all-years',state.mode==='count'&&(years===null||years.length===allYears.length),state.mode==='compare'?'disabled':'')+allYears.map(y=>{
        const count=state.mode==='compare'?result.selected.filter(row=>A.year(row)===y).length:yearScopeRows.filter(row=>A.year(row)===y&&ntpcSummaryModel.classify(row).category===state.category&&(!state.subtype||ntpcSummaryModel.classify(row).kind===state.subtype)).length;
        const available=state.mode==='compare'?profiles.has(y):true;
        return check(`${esc(y)}年 <small>${available?number(count):'無來源'}</small>`,`data-analysis-year="${esc(y)}"`,years===null||years.includes(y),state.mode==='compare'?'disabled':'');
      }).join('');
      $('analysisYears').querySelector('[data-analysis-all-years]').onchange=e=>{state.years=e.target.checked?null:[];refresh(true);};
      $('analysisYears').querySelectorAll('[data-analysis-year]').forEach(input=>input.onchange=()=>{const chosen=new Set(state.years===null?allYears:state.years);input.checked?chosen.add(input.dataset.analysisYear):chosen.delete(input.dataset.analysisYear);state.years=allYears.filter(y=>chosen.has(y));refresh(true);});
      $('analysisDistricts').innerHTML=check('全新北市','data-analysis-all-districts',state.districts===null||state.districts.length===official.length)+ordered.map(d=>check(esc(d),`data-analysis-district="${esc(d)}"`,state.districts===null||state.districts.includes(d))).join('');
      $('analysisDistricts').classList.toggle('expanded',state.expandedDistricts);
      $('analysisDistricts').querySelector('[data-analysis-all-districts]').onchange=e=>{state.districts=e.target.checked?null:[];activeDistrict='';refresh(true);};
      $('analysisDistricts').querySelectorAll('[data-analysis-district]').forEach(input=>input.onchange=()=>{const chosen=new Set(state.districts===null?official:state.districts);input.checked?chosen.add(input.dataset.analysisDistrict):chosen.delete(input.dataset.analysisDistrict);state.districts=official.filter(d=>chosen.has(d));activeDistrict='';refresh(true);});
      $('analysisDistrictMore').textContent=state.expandedDistricts?'收合行政區':'展開29區';$('analysisDistrictMore').setAttribute('aria-expanded',String(state.expandedDistricts));
      for(const id of ['analysisFrom','analysisTo']){
        const selected=id==='analysisFrom'?state.from:state.to;
        const values=[...new Set([...allYears,state.from,state.to].filter(Boolean))];
        $(id).innerHTML=values.map(y=>`<option value="${esc(y)}">${esc(y)}年${profiles.has(y)?'':' · 無此類資料'}</option>`).join('');$(id).value=selected;
      }
    }
    $('analysisCompareControls').hidden=state.mode!=='compare';$('analysisPeriod').value=state.period;
    document.querySelectorAll('[data-analysis-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.analysisMode===state.mode)));
  }
  function periodText(){
    if(state.mode!=='compare')return '依來源紀錄統計；顏色越深，所選年份合計越多。';
    if(state.from===state.to)return '請選擇兩個不同年份。';
    if(!result.comparable)return state.period==='common'?'所選年度缺少共同來源／可判讀月份，無法比較；可改選年度或年度全部紀錄。':'其中一個年度缺少此類來源資料，無法計算差異。';
    if(state.period==='common')return '比較範圍：'+result.common.map(x=>sourceLabel(x.source)+' '+x.months.join('、')+'月').join('；')+'。';
    return '比較範圍：各年度已收錄的全部紀錄；資料期間或來源可能不同，增減不等於全年趨勢。';
  }
  function popupHtml(row){
    const compare=state.mode==='compare';
    const data=compare?`<div class="analysis-popup-values"><span>${esc(state.from)}年<b>${result.available.base?number(row.base):'無來源'}</b></span><span>${esc(state.to)}年<b>${result.available.target?number(row.target):'無來源'}</b></span><span class="${row.tone}">增減<b>${row.delta===null?'資料不足':sign(row.delta)}</b></span></div><p>變化：${esc(row.label)}（來源紀錄）</p>`:`<div class="analysis-popup-values"><span>合計<b>${number(row.count)} 筆</b></span></div><table>${result.years.map(y=>`<tr><td><i style="background:${yearColor(y)}"></i>${esc(y)}年</td><td>${number(row.byYear[y]||0)} 筆</td></tr>`).join('')}</table>`;
    return `<article class="analysis-popup"><h3>${esc(row.name)}</h3>${data}<p>${esc(periodText())}</p><small>0 為所選來源內無紀錄；點位精度依來源清冊。</small></article>`;
  }
  function ensureMap(){
    if(summaryMap)return;
    summaryMap=L.map('summaryMap',{preferCanvas:true,zoomControl:true,scrollWheelZoom:false,zoomSnap:.25,zoomDelta:.5}).setView([25.04,121.57],10);
    summaryMap.createPane('analysisShapes');summaryMap.getPane('analysisShapes').style.zIndex=350;
    summaryMap.createPane('analysisLabels');summaryMap.getPane('analysisLabels').style.zIndex=450;summaryMap.getPane('analysisLabels').style.pointerEvents='none';
    addOfflineBasemap(summaryMap);observeMapSize(summaryMap);
    markers=L.layerGroup().addTo(summaryMap);districtLabels=L.layerGroup().addTo(summaryMap);
    boundaries=L.geoJSON(window.NTPC_BOUNDARIES,{pane:'analysisShapes',style:{weight:1,color:'#fff',fillOpacity:.8},onEachFeature:(feature,layer)=>{
      const name=districtNameOf(feature);layer.on({mouseover:()=>layer.setStyle({weight:2,color:'#3d6979'}),mouseout:()=>styleMap(),click:()=>focusDistrict(name,false)});
    }}).addTo(summaryMap);
    L.control.scale({position:'bottomleft',imperial:false,maxWidth:100}).addTo(summaryMap);
    summaryMap.on('zoomend',drawLabels);
    summaryMap.on('resize',()=>{summaryMap.closePopup();requestAnimationFrame(fitMap);});
    summaryMap.on('popupclose',()=>{activeDistrict='';highlightTable();styleMap();});
  }
  function styleMap(){
    if(!boundaries||!result)return;
    const rows=new Map(result.districts.map(d=>[d.name,d]));
    boundaries.eachLayer(layer=>{const row=rows.get(districtNameOf(layer.feature)),active=row&&row.name===activeDistrict;
      layer.setStyle({fillColor:row?(state.mode==='compare'?A.changeColor(row.delta,result.maxDelta,result.comparable):A.countColor(row.count,result.maxCount)):'#f6f8fa',fillOpacity:row?.85:.35,color:active?'#294f66':row?'#fff':'#c9d4db',weight:active?2.5:1,dashArray:row?null:'3 3'});
    });
  }
  function drawLabels(){
    if(!districtLabels||!result)return;districtLabels.clearLayers();const stats=new Map(result.districts.map(d=>[d.name,d])),used=[];
    boundaries.eachLayer(layer=>{const row=stats.get(districtNameOf(layer.feature));if(!row)return;const center=layer.getBounds().getCenter(),p=summaryMap.latLngToContainerPoint(center);
      if(used.some(q=>Math.abs(p.x-q.x)<68&&Math.abs(p.y-q.y)<30))return;used.push(p);
      const value=state.mode==='compare'?(row.delta===null?'資料不足':sign(row.delta)):number(row.count);
      L.marker(center,{pane:'analysisLabels',interactive:false,keyboard:false,icon:L.divIcon({className:'analysis-district-label',html:`<span>${esc(row.name)}</span><b>${value}</b>`,iconSize:[74,33],iconAnchor:[37,16]})}).addTo(districtLabels);
    });
  }
  function fitMap(){
    if(!summaryMap||!boundaries)return;
    summaryMap.closePopup();
    summaryMap.invalidateSize({pan:false});const selected=state.districts===null?official:state.districts;
    const bounds=L.latLngBounds([]);boundaries.eachLayer(layer=>{if(selected.includes(districtNameOf(layer.feature)))bounds.extend(layer.getBounds());});
    if(bounds.isValid())summaryMap.fitBounds(bounds,{paddingTopLeft:[30,35],paddingBottomRight:[30,75],maxZoom:13,animate:false});else summaryMap.fitBounds(boundaries.getBounds(),{padding:[35,60],animate:false});drawLabels();
  }
  function highlightTable(){document.querySelectorAll('[data-analysis-row]').forEach(tr=>{tr.classList.toggle('active',tr.dataset.analysisRow===activeDistrict);});}
  function focusDistrict(name,fit=true){
    const row=result.districts.find(d=>d.name===name);if(!row)return;activeDistrict=name;
    boundaries.eachLayer(layer=>{if(districtNameOf(layer.feature)!==name)return;layer.bindPopup(popupHtml(row),{maxWidth:320,maxHeight:300});
      if(fit)summaryMap.fitBounds(layer.getBounds(),{padding:[65,65],maxZoom:13,animate:false});layer.openPopup(layer.getBounds().getCenter());
    });highlightTable();styleMap();
  }
  function hasLocalScope(){return state.mode==='compare'||JSON.stringify(state.years)!==JSON.stringify(selectedYear()?[selectedYear()]:null)||JSON.stringify(state.districts)!==JSON.stringify(selectedDistrict()?[selectedDistrict()]:null);}
  function focusRoad(row){
    const rows=result.selected.filter(p=>canonicalDistrict(p.district)===row.district&&ntpcPlanningModel.roadName(p)===row.road),valid=rows.filter(p=>validCoordinate(p.lat,p.lng));
    if(!valid.length){focusDistrict(row.district);return;}
    const exact=valid.filter(p=>coordinateQuality(p).sourced),locations=exact.length?exact:valid,bounds=L.latLngBounds(locations.map(p=>[+p.lat,+p.lng]));
    summaryMap.closePopup();summaryMap.fitBounds(bounds,{padding:[50,50],maxZoom:exact.length?17:14,animate:false});
    const years=[...new Set(rows.map(A.year))];
    L.popup({maxWidth:Math.max(160,Math.min(320,summaryMap.getSize().x-65)),maxHeight:280}).setLatLng(bounds.getCenter()).setContent(`<article class="analysis-popup"><h3>${esc(row.district)}｜${esc(row.road)}</h3><p>所選範圍共 <b>${number(rows.length)}</b> 筆來源紀錄。</p><table>${years.map(y=>`<tr><td>${esc(y)}年</td><td>${number(rows.filter(p=>A.year(p)===y).length)} 筆</td></tr>`).join('')}</table><p>${esc(periodText())}</p><small>${exact.length?'依來源座標／已校正位置聚焦。':'位置為近似座標，請依原始清冊或現勘校正。'}</small></article>`).openOn(summaryMap);
  }
  function legend(){
    const compare=state.mode==='compare',heading=compare?`增減筆數 · ${esc(state.to)} − ${esc(state.from)} 年`:'合計筆數 · 各區同一色階';
    const max=compare?result.maxDelta:result.maxCount;
    const colors=compare?(result.maxDelta?['#338e7d','#84c4b8','#f1f3f5','#e9a182','#c96842']:['#f1f3f5']):['#edf2f5','#d9edf1','#aad6df','#73b8cb','#398fac','#166583'];
    const ends=compare?`<span>−${number(max)} 減少</span><span>0</span><span>+${number(max)} 增加</span>`:`<span>0</span><span>${number(max)} 筆</span>`;
    $('analysisLegend').innerHTML=`<strong>${heading}</strong>${compare&&!result.comparable?'<p>灰色：資料不足，未計算差異</p>':`<div class="analysis-colorbar">${colors.map(c=>`<i style="background:${c}"></i>`).join('')}</div><div class="analysis-legend-ends">${ends}</div>`}${$('analysisPoints').checked?'<div class="analysis-year-legend">'+result.years.filter(Boolean).map(y=>`<span><i style="background:${yearColor(y)}"></i>${esc(y)}年</span>`).join('')+'</div>':''}`;
  }
  function renderMap(){
    ensureMap();styleMap();markers.clearLayers();const showPoints=$('analysisPoints').checked;
    if(showPoints)result.selected.filter(row=>validCoordinate(row.lat,row.lng)).forEach(row=>{
      const sourced=coordinateQuality(row).sourced,color=yearColor(A.year(row));L.circleMarker([+row.lat,+row.lng],{radius:4,color,fillColor:color,fillOpacity:sourced?.8:.28,weight:1,dashArray:sourced?null:'3 3'}).bindPopup(popup(row),{maxWidth:320,maxHeight:300}).addTo(markers);
    });
    const key=JSON.stringify([state.districts,state.years,state.mode,state.from,state.to]);if(key!==fitKey){fitKey=key;fitMap();}else drawLabels();
    const empty=!result.selected.length,invalid=state.mode==='compare'&&!result.comparable;
    $('analysisMapEmpty').hidden=!empty&&!invalid;$('analysisMapEmpty').textContent=invalid?'資料不足，請調整比較年度或口徑':empty?'此範圍沒有符合資料，請調整年份或行政區':'';
    const valid=result.selected.filter(row=>validCoordinate(row.lat,row.lng)),approx=valid.filter(row=>!coordinateQuality(row).sourced).length;
    $('analysisCoordinateNote').textContent=`行政區色塊依原始行政區欄位統計；${showPoints?'顯示 '+number(valid.length)+' 個資料點，其中 '+number(approx)+' 個為近似／待確認座標。':'勾選「資料點」可查看原始紀錄；近似座標不代表實際案件位置。'}${result.selected.length-valid.length?'另有 '+number(result.selected.length-valid.length)+' 筆缺有效座標，仍納入行政區統計。':''}`;
    legend();
  }
  function renderResults(){
    const compare=state.mode==='compare';$('analysisMapTitle').textContent=compare?'行政區年度增減':'行政區數量分布';$('analysisResultTitle').textContent=compare?`${state.from} → ${state.to} 年`:'所選年份合計';
    $('analysisScope').textContent=getScope();$('analysisCount').textContent=number(result.selected.length)+' 筆來源紀錄';
    const value=(v,available)=>available?number(v):'無來源';
    $('analysisTotals').innerHTML=compare?`<div><span>基準 ${esc(state.from)}年</span><strong>${value(result.totals.base,result.available.base)}</strong></div><div><span>比較 ${esc(state.to)}年</span><strong>${value(result.totals.target,result.available.target)}</strong></div><div class="${result.totals.tone}"><span>增減 · ${esc(result.totals.label)}</span><strong>${result.totals.delta===null?'資料不足':sign(result.totals.delta)}</strong></div>`:`<div><span>合計來源紀錄</span><strong>${number(result.selected.length)}<small> 筆</small></strong></div><div><span>有紀錄行政區</span><strong>${result.districts.filter(d=>d.count).length}<small> 區</small></strong></div>`;
    $('analysisPeriodNote').textContent=periodText();
    $('analysisTableHead').innerHTML=compare?`<tr><th>行政區</th><th>${esc(state.from)}年</th><th>${esc(state.to)}年</th><th>增減</th><th>變化</th></tr>`:`<tr><th>行政區</th>${result.years.map(y=>`<th>${esc(y)}年</th>`).join('')}<th>合計</th></tr>`;
    $('analysisTableBody').innerHTML=result.districts.map(d=>`<tr data-analysis-row="${esc(d.name)}"><td><button type="button" data-analysis-focus="${esc(d.name)}">${esc(d.name)}</button></td>${compare?`<td>${value(d.base,result.available.base)}</td><td>${value(d.target,result.available.target)}</td><td class="${d.tone}">${d.delta===null?'—':sign(d.delta)}</td><td class="${d.tone}">${esc(d.label)}</td>`:result.years.map(y=>`<td>${number(d.byYear[y]||0)}</td>`).join('')+`<td><b>${number(d.count)}</b></td>`}</tr>`).join('')||`<tr><td colspan="${compare?5:result.years.length+2}">請至少勾選一個行政區。</td></tr>`;
    $('analysisTableBody').querySelectorAll('[data-analysis-focus]').forEach(b=>b.onclick=()=>focusDistrict(b.dataset.analysisFocus));
    $('analysisExport').disabled=!result.selected.length||compare&&!result.comparable;
    const sources=result.profiles.filter(p=>result.years.includes(p.year)).map(p=>`${p.year}年：${p.months.size?[...p.months].sort((a,b)=>a-b).join('、')+'月有紀錄':'月份未提供'}${p.unknownMonths?'；'+number(p.unknownMonths)+'筆月份待確認':''}`);
    const notes=[`資料涵蓋：${sources.join('／')||'所選年份無此類來源資料'}。`];
    if(compare&&result.excludedSources.length)notes.push(state.period==='common'?'共同口徑排除：'+result.excludedSources.map(sourceLabel).join('、')+'（缺另一年來源或共同月份）。':'來源差異：'+result.excludedSources.map(sourceLabel).join('、')+'僅一年度有紀錄。');
    if(compare)notes.push('月份由紀錄日期或單月來源檔辨識；有紀錄月份不代表完整月份，差異僅描述收錄資料。');
    if(result.unmapped){const a=result.totals.base-result.districts.reduce((s,d)=>s+d.base,0),b=result.totals.target-result.districts.reduce((s,d)=>s+d.target,0);notes.push(number(result.unmapped)+' 筆缺有效行政區'+(compare&&result.comparable?`（基準${number(a)}、比較${number(b)}、增減${sign(b-a)}）`:'')+'，已計入合計，未著色於地圖。');}
    if(result.missingYearCount)notes.push(number(result.missingYearCount)+' 筆缺年份，已計入全部年份合計，未列於逐年欄位。');
    if(state.category==='complaint')notes.push('中央與市政分來源統計，跨來源尚未去重。');
    if(result.selected.some(row=>/\d+\s*[~～至-]\s*\d+\s*年/.test(String(row.source||''))))notes.push('含跨年度來源檔；年份沿用原始紀錄欄位，解讀前請核對是否已逐年拆分。');
    $('analysisDataNote').textContent=notes.join(' ');highlightTable();
  }
  function render(){if(!result)return;renderFilters();renderResults();renderMap();}
  function reset(){state.years=null;state.districts=null;state.mode='count';state.period=state.category==='complaint'?'common':'all';state.from='';state.to='';activeDistrict='';$('analysisPoints').checked=false;refresh(true);}
  document.querySelectorAll('[data-analysis-mode]').forEach(b=>b.onclick=()=>{state.mode=b.dataset.analysisMode;
    if(state.mode==='compare'){const candidates=state.years?.filter(y=>result.profiles.some(p=>p.year===y))||result.profiles.map(p=>p.year);const sorted=[...candidates].sort((a,b)=>+b-+a);if(sorted.length>=2){state.to=sorted[0];state.from=sorted[1];}}
    activeDistrict='';refresh(true);
  });
  $('analysisFrom').onchange=e=>{state.from=e.target.value;refresh(true);};$('analysisTo').onchange=e=>{state.to=e.target.value;refresh(true);};
  $('analysisSwap').onclick=()=>{[state.from,state.to]=[state.to,state.from];refresh();};$('analysisPeriod').onchange=e=>{state.period=e.target.value;refresh();};
  $('analysisReset').onclick=reset;$('analysisDistrictMore').onclick=()=>{state.expandedDistricts=!state.expandedDistricts;filterKey='';refresh();};
  $('analysisPoints').onchange=()=>renderMap();$('analysisFit').onclick=fitMap;
  const roadTiles=L.tileLayer('https://wmts.nlsc.gov.tw/wmts/EMAP01/default/GoogleMapsCompatible/{z}/{y}/{x}',{maxNativeZoom:19,maxZoom:20,attribution:mapSourceAttribution});
  $('analysisBasemap').onchange=e=>{ensureMap();e.target.checked?roadTiles.addTo(summaryMap):summaryMap.removeLayer(roadTiles);};
  roadTiles.on('tileerror',()=>{$('analysisCoordinateNote').textContent='道路底圖未能載入；內建行政區圖與資料統計仍可使用。';});
  $('analysisExpand').onclick=()=>{const expanded=$('analysisWorkspace').classList.toggle('analysis-expanded');$('analysisExpand').setAttribute('aria-pressed',String(expanded));$('analysisExpand').textContent=expanded?'返回資料彙整':'放大地圖';document.body.classList.toggle('analysis-map-open',expanded);requestAnimationFrame(fitMap);};
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('analysisWorkspace').classList.contains('analysis-expanded'))$('analysisExpand').click();});
  $('analysisExport').onclick=()=>{
    const compare=state.mode==='compare',rows=result.districts.map(d=>compare?{'行政區':d.name,'基準年':state.from,'比較年':state.to,'基準筆數':d.base,'比較筆數':d.target,'增減筆數':d.delta,'變化':d.label,'比較口徑':periodText()}:{'行政區':d.name,...Object.fromEntries(result.years.map(y=>[y+'年筆數',d.byYear[y]||0])),'合計筆數':d.count,'統計口徑':'來源紀錄筆數'});
    if(result.unmapped){const a=result.totals.base-result.districts.reduce((s,d)=>s+d.base,0),b=result.totals.target-result.districts.reduce((s,d)=>s+d.target,0),change=A.delta(a,b,result.comparable);rows.push(compare?{'行政區':'行政區待確認','基準年':state.from,'比較年':state.to,'基準筆數':a,'比較筆數':b,'增減筆數':change.delta,'變化':change.label+'；未上圖','比較口徑':periodText()}:{'行政區':'行政區待確認',...Object.fromEntries(result.years.map(y=>[y+'年筆數',result.selected.filter(r=>A.year(r)===y&&!official.includes(canonicalDistrict(r.district))).length])),'合計筆數':result.unmapped,'統計口徑':'未上圖'});}
    downloadCSV('新北市_'+labels[state.category]+'_'+(compare?state.from+'_'+state.to+'_年度比較':'年份行政區彙整')+'.csv',rows);
  };
  window.ntpcSummaryAnalysis={prepare,render,scope:getScope,getResult:()=>result,getState:()=>({...state}),getMap:()=>summaryMap,hasLocalScope,focusDistrict,focusRoad,reset};
})();
