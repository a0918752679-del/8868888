/* Counts represent source records; ranks/scores are never recomputed here. */
(function(root){
  'use strict';
  const classify=typeof module!=='undefined'&&module.exports?require('./summary-model.js').classify:row=>root.ntpcSummaryModel.classify(row);
  function roadName(row){
    let value=String(row.road||'').trim().replace(/\s+/g,'');
    value=value.replace(/^(?:本人)?(?:居住於|住在|位於)/,'').replace(/^(?:新北市|臺北縣|台北縣)/,'');
    const district=String(row.district||'').trim();if(district&&value.startsWith(district))value=value.slice(district.length);
    if(row.quarter_label&&value&&value.length<=80&&!/[<>]/.test(value))return value;
    // Only use an existing structured road field. Never infer a street from approximate GPS or narrative text.
    return /^[\u3400-\u9fffA-Za-z0-9]{1,16}(?:大道|路|街)(?:[一二三四五六七八九十0-9]+段)?(?:[0-9]+巷)?$/.test(value)?value:'';
  }
  function complaintCounts(row){
    function count(value){
      if(typeof value!=='number'&&typeof value!=='string')return null;
      const text=String(value).trim();
      if(!/^\d+$/.test(text))return null;
      const n=Number(text);return Number.isSafeInteger(n)&&n>=0?n:null;
    }
    const central=count(row.檢舉量)??count(row.中央檢舉量),local=count(row.市政信箱量);
    const total=central!==null&&local!==null&&Number.isSafeInteger(central+local)?central+local:null;
    return {central,local,total};
  }
  function summarize(points,candidates,canonical){
    const districtMap=new Map(),roads=new Map();let unknownRoadRecords=0,complaints=0,fixed=0,mobile=0;
    const district=value=>canonical(value)||'行政區待確認';
    function group(d,r){const key=d+'\u001f'+r;if(!roads.has(key))roads.set(key,{key,district:d,road:r,complaints:0,fixed:0,mobile:0,candidates:0});return roads.get(key);}
    for(const p of points){
      const type=classify(p),kind=type.category==='complaint'?'complaints':type.category==='monitor'&&['fixed','mobile'].includes(type.kind)?type.kind:null;
      if(!kind)continue;
      if(kind==='complaints')complaints++;else if(kind==='fixed')fixed++;else mobile++;
      const d=district(p.district),road=roadName(p);
      if(kind==='complaints')districtMap.set(d,(districtMap.get(d)||0)+1);
      if(road)group(d,road)[kind]++;else unknownRoadRecords++;
    }
    const recommendations=[];let unnamedCandidates=0;
    for(const c of candidates){const road=roadName(c),d=district(c.district);if(!road){unnamedCandidates++;continue;}
      group(d,road).candidates++;recommendations.push({record:c,district:d,road});
    }
    recommendations.sort((a,b)=>Number(a.record.rank)-Number(b.record.rank));
    const roadStats=[...roads.values()].sort((a,b)=>b.complaints-a.complaints||b.candidates-a.candidates||a.district.localeCompare(b.district,'zh-Hant')||a.road.localeCompare(b.road,'zh-Hant'));
    const districts=[...districtMap].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'zh-Hant'));
    return {complaints,fixed,mobile,recommendations,unnamedCandidates,unknownRoadRecords,roadStats,districts,
      candidateCount:candidates.length,priorityCount:recommendations.filter(r=>['S','A'].includes(r.record.grade)).length,
      candidateDistricts:new Set(recommendations.map(r=>r.district).filter(d=>d!=='行政區待確認')).size};
  }
  const api={roadName,complaintCounts,summarize};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ntpcPlanningModel=api;
})(typeof window==='undefined'?globalThis:window);
