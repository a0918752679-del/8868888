/* Light interface; all source records, server endpoints and authentication remain in the original app. */
(() => {
  'use strict';
  const sections=[...document.querySelectorAll('.side .section')];
  const byTitle=text=>sections.find(section=>section.querySelector('summary')?.textContent.includes(text));
  const layerSection=byTitle('圖層與底圖'),dataSection=byTitle('管理作業');
  $('headerSearch').append(document.querySelector('.searchBox'));
  $('searchInput').placeholder='搜尋行政區／路段／座標';
  $('searchInput').setAttribute('aria-label','搜尋行政區、路段、地址或WGS84座標');
  $('btnSearch').innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg>';
  $('btnSearch').setAttribute('aria-label','搜尋並定位');
  $('districtFilter').setAttribute('aria-label','選擇行政區');
  $('districtFilter').options[0].textContent='全新北市';
  $('btnCollapse').textContent='關閉面板';
  const symbols={fixedChunghwa:'固定式｜中華電信',fixedWeiYu:'固定式｜衛宇',mobileWeiYu:'移動式｜衛宇',mobileLienYun:'移動式｜聯韻',fixedOther:'固定式｜其他廠商',mobileOther:'移動式｜其他廠商'};
  Object.entries(symbols).forEach(([key,title])=>{const label=document.querySelector(`[data-layer="${key}"]`)?.parentElement;if(label){label.lastChild.textContent=title;}});
  const panel=$('detailPanel');
  const targets={data:dataSection,layers:layerSection};
  const titles={planning:'勤務規劃',summary:'資料彙整',data:'資料管理',layers:'地圖設定'};
  let panelTrigger=null;
  function resizeMap(){requestAnimationFrame(()=>map.invalidateSize({pan:false}));}
  function closePanel(returnFocus=false){
    panel.hidden=true;document.body.classList.remove('panel-open');document.body.classList.add('collapsed');
    document.querySelectorAll('[data-panel].nav-item').forEach(button=>{button.classList.toggle('active',button.dataset.panel==='map');button.setAttribute('aria-expanded','false');});
    resizeMap();if(returnFocus&&panelTrigger?.isConnected)panelTrigger.focus({preventScroll:true});
  }
  function openPanel(type='layers'){
    if(type==='data'&&!currentUser?.permissions?.includes('data.manage'))return;
    if(type==='planning'||type==='summary'){
      if(document.body.classList.contains('map-focused'))setMapFocus(false);
      closePanel();
      document.querySelectorAll('.nav-item[data-panel]').forEach(b=>b.classList.toggle('active',b.dataset.panel===type));
      const section=type==='planning'?'planningOverview':'dataSummary',heading=type==='planning'?'planningTitle':'summaryTitle';
      $(section).scrollIntoView({block:'start',behavior:'smooth'});$(heading).focus({preventScroll:true});return;
    }
    if(!targets[type])return;
    if(document.body.classList.contains('map-focused'))setMapFocus(false);
    panelTrigger=document.activeElement;panel.hidden=false;document.body.classList.add('panel-open');document.body.classList.remove('collapsed');
    document.querySelectorAll('[data-panel].nav-item').forEach(button=>{const active=button.dataset.panel===type;button.classList.toggle('active',active);button.setAttribute('aria-expanded',String(active));});
    $('panelTitle').textContent=titles[type];
    sections.forEach(section=>{section.hidden=section!==targets[type];section.open=section===targets[type];});
    $('quality').hidden=type!=='layers';
    $('dashboardMap').scrollIntoView({block:'start',behavior:'smooth'});
    resizeMap();requestAnimationFrame(()=>{$('panelTitle').focus({preventScroll:true});if(innerWidth<=1120)panel.scrollIntoView({block:'start',behavior:'smooth'});});
  }
  $('btnCollapse').onclick=()=>closePanel(true);
  document.querySelectorAll('.nav-item[data-panel]').forEach(button=>button.onclick=()=>button.dataset.panel==='map'?(closePanel(),$('dashboardMap').scrollIntoView({block:'start',behavior:'smooth'})):openPanel(button.dataset.panel));
  $('uiZoomIn').onclick=()=>map.zoomIn();$('uiZoomOut').onclick=()=>map.zoomOut();
  let labels=L.layerGroup().addTo(map), labelMarkers=[];
  window.setupBoundaryLabels=function(){
    labels.clearLayers();labelMarkers=[];
    if(!ntpcBoundaryLayer)return;
    ntpcBoundaryLayer.eachLayer(layer=>{const name=districtNameOf(layer.feature);const center=layer.getBounds().getCenter();const marker=L.marker(center,{interactive:false,keyboard:false,zIndexOffset:-500,icon:L.divIcon({className:'district-label',html:escapeHtml(name),iconSize:[68,20],iconAnchor:[34,10]})});labelMarkers.push({name,marker});});
    updateLabels();
  };
  function updateLabels(){
    document.body.classList.toggle('city-scale',map.getZoom()<12);
    labels.clearLayers();if(!$('uiBoundary').checked)return;
    const selected=selectedDistrict();const used=[];
    labelMarkers.forEach(({name,marker})=>{
      if(selected&&name!==selected)return;
      if(map.getZoom()>12&&!selected)return;
      marker.options.icon.options.className='district-label'+(name===selected?' selected':'');marker.setIcon(marker.options.icon);const p=map.latLngToContainerPoint(marker.getLatLng());if(!selected&&used.some(q=>Math.abs(p.x-q.x)<45&&Math.abs(p.y-q.y)<17))return;used.push(p);labels.addLayer(marker);
    });
  }
  function viewportPadding(){const mobile=innerWidth<620;return {paddingTopLeft:mobile?[20,20]:[32,24],paddingBottomRight:mobile?[20,26]:[32,24],maxZoom:14,animate:false};}
  window.fitCurrentRegion=function(){
    if(!ntpcBoundaryLayer)return;
    const selected=selectedDistrict();let target=ntpcBoundaryLayer;
    if(selected)ntpcBoundaryLayer.eachLayer(layer=>{if(districtNameOf(layer.feature)===selected)target=layer;});
    map.invalidateSize({pan:false});map.fitBounds(target.getBounds(),viewportPadding());updateLabels();
  };
  $('uiBoundary').onchange=e=>{if(ntpcBoundaryLayer){if(e.target.checked)ntpcBoundaryLayer.addTo(map);else map.removeLayer(ntpcBoundaryLayer);}updateLabels();};
  window.refreshInterface=function(){
    const selected=selectedDistrict(),year=selectedYear();
    const rows=filteredPoints();
    const deviceKeys=['fixedChunghwa','fixedWeiYu','fixedOther','mobileWeiYu','mobileLienYun','mobileOther'];
    const extraLayers=['complaintBuffer','central','local','complaintGap','police','coverage','candidates'].some(layerChecked);
    const mode=layerChecked('heat')&&!extraLayers?(deviceKeys.every(layerChecked)?'overlay':deviceKeys.every(key=>!layerChecked(key))?'heat':'custom'):'custom';
    const region=selected||'全市';$('viewTitle').textContent=region+({heat:'陳情熱區',overlay:'熱區與設備分布',custom:'圖層分析'}[mode]);
    $('captionTitle').textContent=selected?selected+'｜從熱區走向精準配置。':'一張地圖，掌握全市熱區。';
    $('captionText').textContent=mode==='overlay'?'疊合固定式與移動式設備，檢視勤務涵蓋情形。':'從陳情分布到設備疊圖，聚焦下一步勤務配置。';
    const keyword=currentKeyword(),scope=[selected||'全新北市',year||'全部年份'];
    if(keyword)scope.push((looksLikeCoordinateQuery(keyword)?'定位座標：':'搜尋：')+$('searchInput').value.trim());
    if($('coordinateScope').value==='sourced')scope.push('來源附座標／已校正');
    if($('gradeFilter').value)scope.push('建議 '+$('gradeFilter').value+' 級');
    if($('rankLimit').value!=='100')scope.push('建議前 '+$('rankLimit').value+' 筆');
    $('uiFilterStatus').textContent=scope.join(' · ');
    const status=$('mapQueryStatus'),ranked=filteredCandidates().length;
    status.textContent=scope.join(' · ')+'｜'+rows.length.toLocaleString()+' 筆資料'+(!rows.length?(ranked?'；此範圍無資料，建議清單仍有跨年排行。':'；查無符合資料，請清除搜尋或重設篩選。'):'');
    status.dataset.empty=String(!rows.length);
    $('clearSearch').disabled=!keyword;
    $('resetFilters').disabled=!(selected||year||keyword||$('gradeFilter').value||$('rankLimit').value!=='100'||$('coordinateScope').value!=='all');
    refreshDataUpdated();
    $('uiDataStatus').textContent=pts().length.toLocaleString()+' 筆資料';
    document.querySelectorAll('[data-mode]').forEach(button=>{const active=button.dataset.mode===mode;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
    $('customMode').hidden=mode!=='custom';
    updateLabels();
  };
  function chooseMode(mode){
    if(!['heat','overlay'].includes(mode))return;
    clearTimeout(window.__searchTimer);
    Object.keys(groups).forEach(key=>setLayer(key,false));setLayer('heat',true);
    ['fixedChunghwa','fixedWeiYu','fixedOther','mobileWeiYu','mobileLienYun','mobileOther'].forEach(key=>setLayer(key,mode==='overlay'));
    render();
  }
  function selectDistrict(name){
    if(name&&!Object.hasOwn(districtCenters,name))return;
    $('districtFilter').value=name;$('districtFilter').dispatchEvent(new Event('change'));
  }
  function resetFilters(){
    clearTimeout(window.__searchTimer);
    $('districtFilter').value='';$('yearFilter').value='';$('searchInput').value='';$('rankLimit').value='100';$('gradeFilter').value='';$('coordinateScope').value='all';clearCoordinateFocus();
    render();syncBoundaryHighlight();fitCurrentRegion();
  }
  function clearSearch(){clearTimeout(window.__searchTimer);$('searchInput').value='';clearCoordinateFocus();render();fitCurrentRegion();}
  document.querySelectorAll('[data-mode]').forEach(button=>button.onclick=()=>chooseMode(button.dataset.mode));
  $('clearSearch').onclick=clearSearch;$('resetFilters').onclick=resetFilters;$('fitSelection').onclick=()=>fitCurrentRegion();
  $('brandHome').onclick=e=>{e.preventDefault();setMapFocus(false);closePanel();$('dashboardMap').scrollIntoView({block:'start',behavior:'smooth'});};
  $('districtFilter').addEventListener('change',()=>fitCurrentRegion());
  function toast(text){document.querySelector('.toast')?.remove();const box=document.createElement('div');box.className='toast';box.textContent=text;box.role='status';document.body.append(box);setTimeout(()=>box.remove(),3500);}
  function searchAndLocate(){
    clearTimeout(window.__searchTimer);const query=currentKeyword();if(!query){render();fitCurrentRegion();return;}
    const pair=parseCoordinateQuery(query);
    if(pair){render();showCoordinateFocus(pair.lat,pair.lng,'輸入座標',null,true);return;}
    if(looksLikeCoordinateQuery(query)){toast('請輸入WGS84緯度、經度，例如 25.014, 121.463；不接受投影座標或超出臺灣範圍的數值。');return;}
    const district=Object.keys(districtCenters).find(name=>name===query||name.replace('區','')===query);
    if(district){$('districtFilter').value=district;render();syncBoundaryHighlight();fitCurrentRegion();return;}
    render();const found=filteredPoints().filter(p=>validCoordinate(p.lat,p.lng));
    if(!found.length){toast('目前篩選範圍內查無符合資料，請調整關鍵字或行政區。');return;}
    const sourced=found.filter(p=>coordinateQuality(p).sourced);
    const focused=sourced.length?sourced:found;
    if(focused.length===1)showCoordinateFocus(+focused[0].lat,+focused[0].lng,focused[0].address||'資料點',focused[0],coordinateQuality(focused[0]).sourced);
    else map.fitBounds(L.latLngBounds(focused.map(p=>[+p.lat,+p.lng])),{...viewportPadding(),maxZoom:sourced.length?18:14});
    if(!sourced.length)toast('此搜尋結果為近似或待確認座標，目前顯示區域分布；請依原始清冊或GPS校正。');
  }
  $('btnSearch').onclick=searchAndLocate;
  $('searchInput').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();searchAndLocate();}if(e.key==='Escape')clearSearch();});
  function setMapFocus(expanded){
    if(expanded)closePanel();
    document.body.classList.toggle('map-focused',expanded);
    $('mapExpand').setAttribute('aria-pressed',String(expanded));$('mapExpand').textContent=expanded?'返回總覽':'放大檢視';
    resizeMap();$('dashboardMap').scrollIntoView({block:'start',behavior:'smooth'});
  }
  $('mapExpand').onclick=()=>setMapFocus(!document.body.classList.contains('map-focused'));
  document.addEventListener('keydown',event=>{if(event.key==='Escape'){if(document.body.classList.contains('map-focused'))setMapFocus(false);else closePanel(true);}});
  // Scale and district labels stay linked to the actual map projection.
  map.on('zoomend',updateLabels);
  let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>map.invalidateSize({pan:false}),120);});
  // Report real tile errors without placing decorative text or watermarks behind the map.
  Object.values(tiles).forEach(tile=>{
    tile.on('tileerror',()=>{if(!map.hasLayer(tile)||document.querySelector('.map-tile-error'))return;const note=document.createElement('div');note.className='map-tile-error';note.textContent='線上道路底圖未能載入；目前仍可查看內建行政區圖與資料圖層。';$('mapSourceStatus').append(note);});
    tile.on('tileload',()=>document.querySelector('.map-tile-error')?.remove());
  });
  closePanel();refreshInterface();if(ntpcBoundaryLayer){setupBoundaryLabels();fitCurrentRegion();}
  window.ntpcInterface={chooseMode,selectDistrict,resetFilters,openPanel,closePanel,setMapFocus};
})();
