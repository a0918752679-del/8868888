'use strict';
(()=>{
 const $=id=>document.getElementById(id),E=v=>String(v??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
 const cn=['','一','二','三','四'],fmt=v=>v==null?'—':Number(v).toFixed(2);
 const title=s=>'第'+(cn[s.quarter]||s.quarter)+'季',byId=new Map(),pointCache=new Map();
 let season,prior=null,filter='all',page=0,items=[],pageRows=[],filtered=[],mode='list',orig=null,listSeq=0,detailSeq=0,mapSeq=0;
 let map,markers,boundary,libs;
 const labels={all:'本季名單',added:'新增入榜',kept:'續留',removed:'移出百大'};
 async function get(url){const r=await fetch(url);if(!r.ok)throw Error('無法讀取資料（'+r.status+'）');return r.json();}
 function prevOptions(){
   const earlier=[...byId.values()].filter(x=>x.year*4+x.quarter<season.year*4+season.quarter);
   $('compare').innerHTML=earlier.length?earlier.map(s=>'<option value="'+E(s.id)+'">'+s.year+'年'+title(s)+'</option>').join(''):'<option>首季基準</option>';
   $('compare').disabled=!earlier.length;prior=earlier.at(-1)||null;if(prior)$('compare').value=prior.id;
 }
 function choose(id){
   season=byId.get(id);filter='all';page=0;$('rule').value='exact';$('search').value='';$('district').value='';prevOptions();
   document.querySelectorAll('[data-season]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.season===id)));
   const url=new URL(location.href);url.searchParams.set('season',id);history.replaceState(null,'',url);rebuild();
 }
 function exact(){
   const old=prior?.index||new Map();
   const now=season.rows.map(r=>({row:r,old:old.get(r.key),cur:r,status:prior?(old.has(r.key)?'kept':'added'):'base'}));
   if(prior)for(const o of prior.rows)if(!season.index.has(o.key))now.push({row:o,old:o,cur:null,status:'removed'});
   return now;
 }
 function sourceDiff(){
   return orig.map(r=>{
     const key=(r.district+'|'+r.road).normalize('NFKC').replace(/\s/g,'');
     const old=prior.index.get(key),cur=r.rank==null?null:season.index.get(key);
     const historical=r.previous!=null&&old?.rank===r.previous?old:null;
     return {row:cur||historical||{key,d:r.district,road:r.road,lat:null,lng:null},old:historical,cur,status:r.status==='新增'?'added':r.status==='移除'?'removed':'kept',refRank:r.previous,original:true};
   });
 }
 async function rebuild(){
   const seq=++listSeq;detailSeq++;if($('detail').open)$('detail').close();
   const allowOriginal=season.original&&prior?.id==='115-1';$('ruleBox').hidden=!allowOriginal;
   const useOriginal=allowOriginal&&$('rule').value==='original';
   if(useOriginal&&!orig){try{orig=await get('/api/top100/original-comparison');}catch(e){if(seq===listSeq){$('msg').textContent=e.message;$('rule').value='exact';rebuild();}return;}}
   if(seq!==listSeq)return;
   items=useOriginal?sourceDiff():exact();$('title').textContent=title(season)+'百大建議點位';$('period').textContent=season.year+'年度　／　'+season.period;
   $('method').textContent=useOriginal?'依第二季原檔「與0401版本差異」逐列列示。原表列新增64、續留36、移除61，部分舊名次與現存第一季清冊不同。':prior?'以行政區及完整路名比對，保留段別。不同季的計分方式與期間不同，名次異動可點開逐點查核。':'第一季為比較起點。點選路段可查看原表分數、檢舉量、夜間比例與布點依據。';
   if(season.monitorComparison)$('method').textContent+=' 本季中央35、市政20、固定15、移動15、夜間10、缺口5。同季納入執行成效後，18處新進百大、18處移出。點「明細」可核對兩種序位。';
   $('district').innerHTML='<option value="">全部行政區</option>'+[...new Set(items.map(x=>x.row.d))].sort((a,b)=>a.localeCompare(b,'zh-TW')).map(d=>'<option>'+E(d)+'</option>').join('');
   $('msg').textContent='';render();
 }
 function badge(i){
   const old=i.original?i.refRank:i.old?.rank;
   if(i.status==='base')return '首季基準';
   if(i.status==='kept'){const delta=old-i.cur.rank;return delta>0?'上升 '+delta:delta<0?'下降 '+(-delta):'持平';}
   return i.status==='added'?'新增':'移出';
 }
 function render(){
   const counts={all:season.rows.length,added:0,kept:0,removed:0};
   for(const i of items)if(i.status in counts)counts[i.status]++;
   $('counts').innerHTML=Object.keys(labels).map(k=>'<button data-filter="'+k+'" aria-pressed="'+(filter===k)+'" '+(!prior&&k!=='all'?'disabled':'')+'><small>'+labels[k]+'</small><b>'+(!prior&&k!=='all'?'—':counts[k])+'</b></button>').join('');
   const q=$('search').value.normalize('NFKC').trim().toLowerCase(),d=$('district').value;
   filtered=items.filter(i=>(filter==='all'?!!i.cur:i.status===filter)&&(!d||i.row.d===d)&&(!q||(i.row.d+i.row.road).normalize('NFKC').toLowerCase().includes(q)));
   const pages=Math.max(1,Math.ceil(filtered.length/20));page=Math.max(0,Math.min(page,pages-1));pageRows=filtered.slice(page*20,page*20+20);
   $('tableTitle').textContent=labels[filter];$('resultCount').textContent=filtered.length+' 處';
   $('rows').innerHTML=pageRows.length?pageRows.map((i,n)=>'<tr><td>'+(i.cur?.rank??'—')+'</td><td><span class="district">'+E(i.row.d)+'</span><button class="road" data-index="'+n+'">'+E(i.row.road)+'</button></td><td>'+fmt(i.cur?.score)+'</td><td>'+((i.original?i.refRank:i.old?.rank)??'—')+'</td><td>'+fmt(i.old?.score)+'</td><td><span class="badge '+i.status+'">'+badge(i)+'</span></td><td><button class="calc" data-index="'+n+'" aria-label="'+E(i.row.road)+'計分明細">明細</button></td></tr>').join(''):'<tr><td class="empty" colspan="7">沒有符合條件的路段</td></tr>';
   $('prev').disabled=page===0;$('next').disabled=page>=pages-1;$('page').textContent=filtered.length?'第 '+(page+1)+'／'+pages+' 頁':'0 處';
   if(mode==='map')drawMap();
 }
 function detailData(s,key){
   if(!s)return Promise.resolve(null);
   const id=s.id+'/'+key;
   if(!pointCache.has(id))pointCache.set(id,get('/api/top100/point?'+new URLSearchParams({season:s.id,key})).catch(e=>{pointCache.delete(id);throw e;}));
   return pointCache.get(id);
 }
 function dataBlock(s,point){
   if(!point)return '<h3>'+E(title(s))+'</h3><p>本季清冊無此完整路段的計分資料。</p>';
   const group=g=>g.scores?'<div class="tablewrap"><table><thead><tr><th>指標</th><th>配分</th><th>實得</th><th>分子與分母</th></tr></thead><tbody>'+g.scores.map(([name,max,value,why])=>'<tr><td>'+E(name)+'</td><td>'+max+'</td><td>'+fmt(value)+'</td><td>'+E(why)+'</td></tr>').join('')+'</tbody></table></div>':'<dl class="facts">'+g.items.map(([k,v])=>'<dt>'+E(k)+'</dt><dd>'+E(typeof v==='number'&&!Number.isInteger(v)?Number(v.toFixed(4)):v)+'</dd>').join('')+'</dl>';
   return '<h3>'+E(title(s))+'　'+(point.listed?'第 '+point.rank+' 名':'候選第 '+point.rank+' 名・未入百大')+'　／　'+fmt(point.score)+' 分</h3>'+point.groups.map(g=>'<h4>'+E(g.title)+'</h4>'+group(g)).join('')+(point.source?'<p class="hint">來源　'+E(point.source)+'</p>':'');
 }
 async function openPoint(i){
   const seq=++detailSeq,current=season,base=prior,dlg=$('detail');$('pointTitle').textContent=i.row.d+'・'+i.row.road;$('pointScope').textContent=title(current)+'　／　'+badge(i);$('pointData').textContent='讀取計分明細…';
   if(!dlg.open)dlg.showModal();$('pointTitle').focus();
   try{
     const [c,o]=await Promise.all([detailData(current,i.row.key),base?detailData(base,i.row.key):null]);
     if(seq!==detailSeq||!dlg.open)return;
     let explanation=i.status==='removed'?'此路段在比較季入榜，本季未列入百大。':i.status==='added'?'此路段本季入榜，比較季未列入百大。':i.status==='kept'?'兩季清冊均列入此路段。':'首季名單。';
     if(i.original)explanation='第二季原表列「'+badge(i)+'」，原表0401名次 '+(i.refRank??'未列')+'。下方各季數據依完整路名對應。';
     const related=base&&[...base.rows,...current.rows].filter(r=>r.d===i.row.d&&r.road!==i.row.road&&r.road.replace(/[一二三四五六七八九十]+段$/,'')===i.row.road.replace(/[一二三四五六七八九十]+段$/,'')).map(r=>r.road);
     if(current.method==='q3'&&current.bundled)explanation+=' 本季固定站資料截至9月，逐事件夜間資料待補。';
     if(related?.length)explanation+=' 同區另有 '+[...new Set(related)].join('、')+'，各段分開比較。';
     $('pointData').innerHTML='<p class="note">'+E(explanation)+'</p>'+dataBlock(current,c)+(base?dataBlock(base,o):'');
    }catch(e){if(seq===detailSeq)$('pointData').textContent=e.message;}
 }
 function script(src){return new Promise((yes,no)=>{const t=document.createElement('script');t.src=src;t.onload=yes;t.onerror=()=>{t.remove();no(Error('地圖檔載入失敗，切回清單後可重試。'));};document.head.append(t);});}
 async function drawMap(){
   const seq=++mapSeq;
   try{
     if(!libs){const css=document.createElement('link');css.rel='stylesheet';css.href='/vendor/leaflet.css';document.head.append(css);libs=Promise.all([window.L||script('/vendor/leaflet.js'),window.NTPC_BOUNDARIES||script('/geo/ntpc-boundaries.js')]).catch(e=>{libs=null;throw e;});}
     await libs;if(seq!==mapSeq||mode!=='map')return;
     if(!map){map=L.map('map',{preferCanvas:true,attributionControl:false});boundary=L.geoJSON(window.NTPC_BOUNDARIES,{interactive:false,style:{color:'#709a8e',weight:1,fillColor:'#deebe0',fillOpacity:.6}}).addTo(map);markers=L.featureGroup().addTo(map);}
     map.invalidateSize();markers.clearLayers();let located=0;
     for(const i of filtered){const r=i.row;if(!Number.isFinite(r.lat)||!Number.isFinite(r.lng))continue;
       const color=({added:'#188455',removed:'#b95541',kept:'#356879',base:'#20555e'})[i.status];
       const marker=L.circleMarker([r.lat,r.lng],{radius:6.5,color:'#ffffff',weight:1.5,fillColor:color,fillOpacity:1}).addTo(markers);
       const label=document.createElement('span');label.textContent=r.d+' '+r.road+'・'+badge(i);marker.bindTooltip(label);marker.on('click',()=>openPoint(i));located++;
     }
     const bounds=located?markers.getBounds():boundary.getBounds();map.fitBounds(bounds,{padding:[20,20],maxZoom:15});
     $('mapStatus').textContent='地圖顯示 '+located+'／'+filtered.length+' 處，'+(filtered.length-located)+' 處缺座標。點選標記可查看數據。行政區界底圖；點位精度依各季來源。';
   }catch(e){if(seq===mapSeq)$('mapStatus').textContent=e.message;}
 }
 function setMode(value){
   mode=value;$('tablePane').hidden=value!=='list';$('mapPane').hidden=value!=='map';$('mapBtn').setAttribute('aria-pressed',String(value==='map'));$('listBtn').setAttribute('aria-pressed',String(value==='list'));if(value==='map')drawMap();else mapSeq++;
 }
 $('listBtn').onclick=()=>setMode('list');$('mapBtn').onclick=()=>setMode('map');
 $('seasons').onclick=e=>{const b=e.target.closest('[data-season]');if(b)choose(b.dataset.season);};
 $('counts').onclick=e=>{const b=e.target.closest('[data-filter]');if(b&&!b.disabled){filter=b.dataset.filter;page=0;render();}};
 $('compare').onchange=()=>{prior=byId.get($('compare').value);filter='all';page=0;$('rule').value='exact';rebuild();};
 $('rule').onchange=()=>{filter='all';page=0;rebuild();};$('district').onchange=$('search').oninput=()=>{page=0;render();};
 $('prev').onclick=()=>{page--;render();};$('next').onclick=()=>{page++;render();};
 $('rows').onclick=e=>{const b=e.target.closest('[data-index]');if(b)openPoint(pageRows[Number(b.dataset.index)]);};
 $('close').onclick=()=>$('detail').close();$('detail').addEventListener('close',()=>{detailSeq++;});
 get('/api/top100').then(({seasons})=>{
   for(const s of seasons){s.index=new Map(s.rows.map(r=>[r.key,r]));byId.set(s.id,s);}
   $('seasons').innerHTML=seasons.map(s=>'<button type="button" data-season="'+E(s.id)+'">'+s.year+'年　'+title(s)+'</button>').join('');
   const intended=new URLSearchParams(location.search).get('season');choose(byId.has(intended)?intended:seasons.at(-1).id);
 }).catch(e=>{$('msg').textContent=e.message+'，請重新整理頁面。';});
})();
