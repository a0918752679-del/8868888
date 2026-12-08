/* Mutually exclusive source-record categories. Does not recalculate candidate ranks. */
(function(root){
  'use strict';
  function classify(row){
    const layer=String(row.layer||'');
    if(layer.includes('聲音照相監測點位'))return {category:'monitor',kind:layer.includes('固定')?'fixed':layer.includes('移動')?'mobile':'unknown',label:layer.includes('固定')?'固定式':layer.includes('移動')?'移動式':'型態待補'};
    if(layer.includes('警察')||layer.includes('稽查'))return {category:'police',kind:'police',label:layer||'稽查紀錄'};
    if(layer.includes('陳情')||layer.includes('市政信箱'))return {category:'complaint',kind:layer.includes('市政信箱')?'local':layer.includes('中央')?'central':'unknown',label:layer.includes('市政信箱')?'市政信箱1999':layer.includes('中央')?'中央檢舉':'陳情來源待補'};
    return {category:'other',kind:'other',label:layer||'類型待補'};
  }
  function summarize(rows,category='complaint',subtype='',canonical=()=>'',quality=()=>false){
    const categories={complaint:0,monitor:0,police:0,other:0},selected=[],groups=new Map(),districts=new Set();
    let sourced=0;const kinds={};
    for(const row of rows){
      const type=classify(row);categories[type.category]++;
      if(type.category!==category||(subtype&&subtype!==type.kind))continue;
      selected.push(row);kinds[type.kind]=(kinds[type.kind]||0)+1;
      const district=canonical(row.district);if(district)districts.add(district);
      if(quality(row))sourced++;
      const year=String(row.year||'年份未填'),vendor=category==='monitor'?String(row.vendor||'廠商未填'):'',key=JSON.stringify([year,type.label,vendor]);
      if(!groups.has(key))groups.set(key,{year,type:type.label,vendor,count:0,sourced:0});
      const group=groups.get(key);group.count++;if(quality(row))group.sourced++;
    }
    const grouped=[...groups.values()].sort((a,b)=>b.year.localeCompare(a.year,'zh-Hant',{numeric:true})||a.type.localeCompare(b.type,'zh-Hant')||a.vendor.localeCompare(b.vendor,'zh-Hant'));
    return {categories,selected,groups:grouped,kinds,sourced,pending:selected.length-sourced,districtCount:districts.size};
  }
  const api={classify,summarize};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ntpcSummaryModel=api;
})(typeof window==='undefined'?globalThis:window);
