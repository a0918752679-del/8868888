/* Record-based spatial comparison. Missing source years are not treated as zero. */
(function(root){
  'use strict';
  const classify=typeof module!=='undefined'&&module.exports?require('./summary-model.js').classify:row=>root.ntpcSummaryModel.classify(row);
  const year=row=>String(row.year??'').trim();
  function monthOf(row){
    const date=String(row.date||'').trim(),match=date.match(/^(\d{2,4})\s*[\/.-]\s*(\d{1,2})(?:[\/.-]|$)/)||date.match(/^(\d{2,4})年\s*(\d{1,2})月/);
    if(match){const m=+match[2],y=+match[1];if(m>=1&&m<=12&&String(y>=1912?y-1911:y)===year(row))return m;}
    // A filename describing a multi-year or month range is not a record date.
    const source=String(row.source||''),one=source.match(/(?:^|[^\d])(\d{2,4})年\s*(\d{1,2})月/);
    if(one&&!/\d\s*[~～至\-]\s*\d/.test(source)&&String(+one[1]>=1912?+one[1]-1911:+one[1])===year(row)&&+one[2]>=1&&+one[2]<=12)return +one[2];
    return null;
  }
  function sourceKey(row){const t=classify(row);return t.category==='monitor'?t.kind+'｜'+String(row.vendor||'廠商未填'):t.kind;}
  function profile(rows,category,subtype=''){
    const years=new Map();
    for(const row of rows){const t=classify(row),y=year(row);if(t.category!==category||(subtype&&t.kind!==subtype)||!y)continue;
      if(!years.has(y))years.set(y,{year:y,count:0,months:new Set(),unknownMonths:0,sources:new Map()});
      const p=years.get(y),key=sourceKey(row),m=monthOf(row);p.count++;if(m)p.months.add(m);else p.unknownMonths++;
      if(!p.sources.has(key))p.sources.set(key,{count:0,months:new Set()});const s=p.sources.get(key);s.count++;if(m)s.months.add(m);
    }
    return [...years.values()].sort((a,b)=>+b.year-+a.year||b.year.localeCompare(a.year));
  }
  function delta(base,target,available=true){
    if(!available)return {delta:null,percent:null,label:'資料不足',tone:'missing'};
    const d=target-base;return {delta:d,percent:base?d/base*100:null,label:base?`${d>0?'+':''}${(d/base*100).toFixed(1)}%`:target?'新增紀錄':'—',tone:d>0?'increase':d<0?'decrease':'same'};
  }
  function analyze(allRows,scopeRows,config,canonical,officialDistricts){
    const {category='complaint',subtype='',mode='count',from='',to='',period='common',districts=null}=config;
    const profiles=profile(allRows,category,subtype),byYear=new Map(profiles.map(p=>[p.year,p])),common=new Map(),excludedSources=[];
    const baseProfile=byYear.get(from),targetProfile=byYear.get(to),distinct=!!from&&!!to&&from!==to;
    if(mode==='compare'&&distinct&&baseProfile&&targetProfile){
      for(const key of new Set([...baseProfile.sources.keys(),...targetProfile.sources.keys()])){
        const a=baseProfile.sources.get(key),b=targetProfile.sources.get(key);
        if(period==='common'){
          const months=a&&b?[...a.months].filter(m=>b.months.has(m)).sort((a,b)=>a-b):[];
          if(months.length)common.set(key,months);else excludedSources.push(key);
        }else if(!a||!b)excludedSources.push(key);
      }
    }
    const comparable=mode!=='compare'||!!(distinct&&baseProfile&&targetProfile&&(period!=='common'||common.size));
    const eligible=row=>{
      const t=classify(row);if(t.category!==category||(subtype&&t.kind!==subtype))return false;
      if(mode!=='compare')return true;
      if(!distinct||![from,to].includes(year(row)))return false;
      if(period==='common')return (common.get(sourceKey(row))||[]).includes(monthOf(row));
      return true;
    };
    const selected=scopeRows.filter(eligible),selectedYears=mode==='compare'?[from,to]:config.years===null||config.years===undefined?profiles.map(p=>p.year):config.years;
    const names=districts===null||districts===undefined?officialDistricts:officialDistricts.filter(name=>districts.includes(name));
    const buckets=new Map(names.map(name=>[name,{name,count:0,byYear:Object.fromEntries(selectedYears.map(y=>[y,0])),base:0,target:0}]));
    let unmapped=0;const totals={base:0,target:0};
    for(const row of selected){const y=year(row),d=canonical(row.district),bucket=buckets.get(d);if(y===from)totals.base++;if(y===to)totals.target++;
      if(!bucket){unmapped++;continue;}bucket.count++;bucket.byYear[y]=(bucket.byYear[y]||0)+1;if(y===from)bucket.base++;if(y===to)bucket.target++;
    }
    const districtsStats=[...buckets.values()].map(d=>({...d,...delta(d.base,d.target,comparable)}));
    districtsStats.sort((a,b)=>mode==='compare'?Math.abs(b.delta||0)-Math.abs(a.delta||0)||b.target-a.target:a.count===b.count?a.name.localeCompare(b.name,'zh-Hant'):b.count-a.count);
    return {selected,profiles,years:selectedYears,districts:districtsStats,totals:{...totals,count:selected.length,...delta(totals.base,totals.target,comparable)},comparable,common:[...common].map(([source,months])=>({source,months})),excludedSources,unmapped,missingYearCount:selected.filter(r=>!year(r)).length,available:{base:!!baseProfile,target:!!targetProfile},maxCount:Math.max(0,...districtsStats.map(d=>d.count)),maxDelta:Math.max(0,...districtsStats.map(d=>Math.abs(d.delta||0)))};
  }
  function countColor(value,max){if(!value)return '#edf2f5';return ['#d9edf1','#aad6df','#73b8cb','#398fac','#166583'][Math.min(4,Math.floor(value/Math.max(1,max)*4))];}
  function changeColor(value,max,available=true){if(!available)return '#dfe5ea';if(!value)return '#f1f3f5';const i=Math.min(2,Math.floor(Math.abs(value)/Math.max(1,max)*2));return value>0?['#f6d5c6','#e9a182','#c96842'][i]:['#cce7e2','#84c4b8','#338e7d'][i];}
  const api={year,monthOf,sourceKey,profile,delta,analyze,countColor,changeColor};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ntpcAnalysisModel=api;
})(typeof window==='undefined'?globalThis:window);
