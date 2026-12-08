(() => {
  'use strict';
  let category='complaint',page=1,model=null,lastContext='',expandDistricts=false;
  const pageSize=20,n=value=>Number(value).toLocaleString('zh-TW');
  const titles={complaint:'陳情紀錄',monitor:'架設紀錄',police:'稽查紀錄',other:'其他資料'};
  const notes={complaint:'中央檢舉與市政信箱分開統計；表內為來源紀錄筆數，未進行跨來源去重。',monitor:'固定式與移動式分開統計，依年份及廠商彙整。歷史紀錄不等於現役設備數或可認列場次。',police:'警察稽查資料獨立彙整，不併入民眾陳情或架設紀錄。',other:'保留尚未辨識類型的來源資料，請由資料管理補齊類別。'};
  const subtypeOptions={complaint:[['','全部來源'],['central','中央檢舉'],['local','市政信箱1999'],['unknown','來源待補']],monitor:[['','全部型態'],['fixed','固定式'],['mobile','移動式'],['unknown','型態待補']],police:[['','全部稽查紀錄']],other:[['','全部其他資料']]};
  function scope(){return window.ntpcSummaryAnalysis?.scope()||[selectedDistrict()||'全新北市',selectedYear()?selectedYear()+'年':'全部年份'].join(' · ');}
  function options(){
    $('summarySubtype').innerHTML=subtypeOptions[category].map(([v,label])=>`<option value="${v}">${label}</option>`).join('');
    $('summarySubtypeControl').hidden=subtypeOptions[category].length===1;
  }
  function locateRoad(row){
    if(window.ntpcSummaryAnalysis?.hasLocalScope()){ntpcSummaryAnalysis.focusRoad(row);$('analysisWorkspace').scrollIntoView({block:'start',behavior:'smooth'});return;}
    ntpcInterface.closePanel();$('districtFilter').value=row.district;$('searchInput').value=row.road;$('btnSearch').click();syncBoundaryHighlight();$('dashboardMap').scrollIntoView({block:'start',behavior:'smooth'});
  }
  function complaintAnalysis(rows){
    const stats=ntpcPlanningModel.summarize(rows,[],canonicalDistrict),sorted=expandDistricts?stats.districts:stats.districts.slice(0,5),max=stats.districts[0]?.count||1;
    $('districtRanking').innerHTML=sorted.map(({name,count},i)=>`<button class="district-rank" data-district="${escapeHtml(name)}" ${Object.hasOwn(districtCenters,name)?'':'disabled'} title="聚焦${escapeHtml(name)}"><i>${i+1}</i><span>${escapeHtml(name)}</span><span class="rank-bar"><b style="width:${100*count/max}%"></b></span><strong>${n(count)}</strong></button>`).join('')||'<p class="dashboard-empty">目前範圍沒有陳情資料。</p>';
    $('districtRanking').querySelectorAll('button').forEach(b=>b.onclick=()=>{if(window.ntpcSummaryAnalysis?.hasLocalScope()){ntpcSummaryAnalysis.focusDistrict(b.dataset.district);$('analysisWorkspace').scrollIntoView({block:'start',behavior:'smooth'});}else{ntpcInterface.selectDistrict(b.dataset.district);ntpcInterface.openPanel('summary');}});
    $('districtRankMore').textContent=expandDistricts?'收合排行':'展開全部';$('districtRankMore').setAttribute('aria-expanded',String(expandDistricts));$('districtRankMore').hidden=stats.districts.length<=5;
    const roads=stats.roadStats.filter(r=>r.complaints>0).slice(0,10);
    $('roadStatsRows').innerHTML=roads.map((r,i)=>`<tr><td>${i+1}</td><td><strong>${escapeHtml(r.road)}</strong><small>${escapeHtml(r.district)}</small></td><td><b>${n(r.complaints)}</b></td><td><button class="text-button" data-road-index="${i}" ${Object.hasOwn(districtCenters,r.district)?'':'disabled'}>地圖定位</button></td></tr>`).join('')||'<tr><td colspan="4">目前範圍沒有具路段名稱的陳情資料。</td></tr>';
    $('roadStatsRows').querySelectorAll('button').forEach(b=>b.onclick=()=>locateRoad(roads[+b.dataset.roadIndex]));
    $('roadStatsNote').textContent=`已辨識 ${n(stats.roadStats.length)} 個行政區／路段組合；${n(stats.unknownRoadRecords)} 筆陳情紀錄缺有效路段，未納入路段排行。`;
  }
  function records(){
    const rows=model.selected,total=rows.length,pages=Math.max(1,Math.ceil(total/pageSize));page=Math.max(1,Math.min(page,pages));
    const start=(page-1)*pageSize,visible=rows.slice(start,start+pageSize);
    $('summaryRecordRows').innerHTML=visible.map((row,i)=>{
      const type=ntpcSummaryModel.classify(row),road=ntpcPlanningModel.roadName(row),label=road||String(row.address||'路段／位置待補'),q=coordinateQuality(row);
      const located=validCoordinate(row.lat,row.lng),canCorrect=!!currentUser?.permissions?.includes('data.manage');
      return `<tr><td>${escapeHtml(row.year||'未填')}</td><td>${escapeHtml(type.label)}${category==='monitor'?'<small>'+escapeHtml(row.vendor||'廠商未填')+'</small>':''}</td><td>${escapeHtml(canonicalDistrict(row.district)||'待確認')}</td><td><span class="summary-location" title="${escapeHtml(row.address||label)}">${escapeHtml(label.length>56?label.slice(0,56)+'…':label)}</span>${row.案號?'<small>案號：'+escapeHtml(row.案號)+'</small>':''}<small>${escapeHtml(q.label)}</small></td><td>${!located&&canCorrect?'<button type="button" class="text-button" data-coordinate-edit="'+escapeHtml(coordinateKey(row,'point'))+'" data-coordinate-type="point">校正座標</button>':'<button type="button" class="text-button" data-summary-record="'+(start+i)+'" '+(located?'':'disabled')+'>'+(located?'地圖明細':'缺少座標')+'</button>'}</td></tr>`;
    }).join('')||'<tr><td colspan="5">目前範圍沒有此類紀錄，請調整行政區、年份、搜尋或細項。</td></tr>';
    $('summaryRecordRows').querySelectorAll('[data-summary-record]').forEach(b=>b.onclick=()=>{
      const row=rows[+b.dataset.summaryRecord];ntpcInterface.closePanel();showCoordinateFocus(+row.lat,+row.lng,row.address||row.road||'資料紀錄',row,coordinateQuality(row).sourced,'point');
      if(coordinateFocusLayer)coordinateFocusLayer.setPopupContent(popup(row));$('dashboardMap').scrollIntoView({block:'start',behavior:'smooth'});
    });
    $('summaryRecordCount').textContent=`共 ${n(total)} 筆`;$('summaryPage').textContent=total?`${n(start+1)}–${n(Math.min(start+pageSize,total))} 筆 · 第 ${page}／${pages} 頁`:'0 筆';
    $('summaryPrev').disabled=page<=1;$('summaryNext').disabled=page>=pages;
  }
  function refresh(){
    const analysis=window.ntpcSummaryAnalysis?.prepare(category,$('summarySubtype').value);
    const context=analysis?.key||JSON.stringify([selectedDistrict(),selectedYear(),currentKeyword(),$('coordinateScope').value,dataRevision]);if(context!==lastContext){page=1;lastContext=context;}
    const rows=analysis?.rows||filteredPoints();model=ntpcSummaryModel.summarize(rows,category,$('summarySubtype').value,canonicalDistrict,row=>coordinateQuality(row).sourced);
    if(analysis?.compare){const categories=model.categories;model=ntpcSummaryModel.summarize(analysis.selected,category,$('summarySubtype').value,canonicalDistrict,row=>coordinateQuality(row).sourced);model.categories={...categories,[category]:model.selected.length};}
    const hasOther=pts().some(row=>ntpcSummaryModel.classify(row).category==='other');
    if(category==='other'&&!hasOther){category='complaint';options();return refresh();}
    document.querySelectorAll('[data-summary-tab]').forEach(tab=>{const key=tab.dataset.summaryTab,selected=key===category;tab.querySelector('span').textContent=n(model.categories[key]);tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;if(key==='other')tab.hidden=!hasOther;});
    $('summaryPanel').dataset.category=category;$('summaryPanel').setAttribute('aria-labelledby','summaryTab-'+category);$('summaryScope').textContent=scope();$('summaryCategoryTitle').textContent=titles[category];$('summaryCategoryNote').textContent=notes[category]+(model.kinds.unknown?' 其中 '+n(model.kinds.unknown)+' 筆來源／型態待補，已包含在合計內。':'');
    const metrics=category==='complaint'?[['陳情紀錄',model.selected.length],['中央檢舉',model.kinds.central||0],['市政信箱',model.kinds.local||0]]:category==='monitor'?[['架設歷史紀錄',model.selected.length],['固定式',model.kinds.fixed||0],['移動式',model.kinds.mobile||0]]:[[titles[category],model.selected.length],['來源座標／已校正',model.sourced],['近似／待確認',model.pending]];
    $('summaryMetrics').innerHTML=metrics.map(([label,count])=>`<div><span>${label}</span><strong>${n(count)}<small>筆</small></strong></div>`).join('');
    $('summaryGroupTitle').textContent=category==='monitor'?'年度、型態及廠商彙整':'年度及來源彙整';
    $('summaryGroupHead').innerHTML='<tr><th>年份</th><th>來源／型態</th>'+(category==='monitor'?'<th>廠商</th>':'')+'<th>紀錄筆數</th><th>來源座標／已校正</th></tr>';
    const columns=category==='monitor'?5:4;
    $('summaryGroupRows').innerHTML=model.groups.map(g=>`<tr><td>${escapeHtml(g.year)}</td><td>${escapeHtml(g.type)}</td>${category==='monitor'?'<td>'+escapeHtml(g.vendor)+'</td>':''}<td><b>${n(g.count)}</b></td><td>${n(g.sourced)}</td></tr>`).join('')||`<tr><td colspan="${columns}">目前範圍沒有此類紀錄。</td></tr>`;
    $('complaintAnalysis').hidden=category!=='complaint';complaintAnalysis(category==='complaint'?model.selected:rows.filter(row=>ntpcSummaryModel.classify(row).category==='complaint'));
    records();
    window.ntpcSummaryAnalysis?.render();
  }
  function selectCategory(next){if(!Object.hasOwn(titles,next))return;category=next;page=1;options();refresh();}
  document.querySelectorAll('[data-summary-tab]').forEach(tab=>{tab.onclick=()=>selectCategory(tab.dataset.summaryTab);tab.onkeydown=event=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const tabs=[...document.querySelectorAll('[data-summary-tab]')].filter(t=>!t.hidden),index=tabs.indexOf(tab);const target=event.key==='Home'?tabs[0]:event.key==='End'?tabs.at(-1):tabs[(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length];target.click();target.focus();
  };});
  $('summarySubtype').onchange=()=>{page=1;refresh();};$('summaryPrev').onclick=()=>{page--;records();};$('summaryNext').onclick=()=>{page++;records();};$('districtRankMore').onclick=()=>{expandDistricts=!expandDistricts;refresh();};
  const prior=window.refreshInterface;window.refreshInterface=()=>{prior();refresh();};
  window.ntpcDataSummary={refresh,selectCategory,getModel:()=>model};options();refresh();
})();
