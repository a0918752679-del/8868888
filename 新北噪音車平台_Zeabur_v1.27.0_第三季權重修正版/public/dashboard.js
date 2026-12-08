(() => {
  'use strict';
  const mount=$('dashboardYear');mount.append($('yearFilter'));$('yearFilter').setAttribute('aria-label','選擇資料年份');
  $('dashboardPrint').onclick=()=>window.print();
  let currentModel=null;
  const number=value=>typeof value==='number'&&Number.isFinite(value)?value.toLocaleString():'—';
  const numeric=value=>value===null||value===undefined||String(value).trim()===''?null:Number.isFinite(Number(value))?Number(value):null;
  function locateCandidate(rank){ntpcInterface.closePanel();focusCandidate(rank);$('dashboardMap').scrollIntoView({block:'start',behavior:'smooth'});}
  function planning(model,ranked){
    $('planningScope').textContent=[base.summary?.quarter_label||'',selectedDistrict()||'全新北市',selectedYear()?selectedYear()+'年資料':'全部年份',currentKeyword()?'搜尋：'+$('searchInput').value.trim():''].filter(Boolean).join(' · ');
    const counts=[['本次建議點位',ranked.length,base.summary?.ranking?'依最新加權分數與目前篩選':'依原排名與目前篩選'],['高優先點位',ranked.filter(p=>['S','A'].includes(p.grade)).length,'分級 S／A'],['具名架設路段',model.recommendations.length,'仍須現勘確認位置'],['路段待補點位',model.unnamedCandidates,'待核對來源']];
    $('planningCounts').innerHTML=counts.map(([label,n,desc])=>`<div><span>${label}</span><strong>${number(n)}</strong><small>${desc}</small></div>`).join('');
    $('dashboardRankRows').innerHTML=ranked.map(p=>{
      const road=ntpcPlanningModel.roadName(p),district=canonicalDistrict(p.district)||'行政區待確認',q=coordinateQuality(p,'candidate'),night=numeric(p.夜間比例),cases=ntpcPlanningModel.complaintCounts(p);
      const timing=night!==null&&night>=.5&&night<=1?'優先評估夜間監錄':'依陳情時段安排監錄';
      const action=!road?'先補齊路段與現勘座標':q.sourced?(String(p.gap_level||'').includes('缺口')?'優先評估補點；':'核對既有監測涵蓋；')+timing:'先現勘校正位置；'+timing;
      const basis=`中央檢舉 ${number(cases.central)}／市政信箱 ${p.method==='q1'?number(p.市政信箱月次數)+' 月次數':number(cases.local)}`+(night!==null&&night>=0&&night<=1?' · 夜間 '+Math.round(night*100)+'%':'');
      return `<tr><td><b>${escapeHtml(String(p.rank).padStart(2,'0'))}</b></td><td><strong>${escapeHtml(road||'路段待補')}</strong><small>${escapeHtml(district)} · ${escapeHtml(q.label)}</small></td><td><span class="grade-badge">${escapeHtml(p.grade)}</span></td><td class="planning-action">${escapeHtml(action)}<small>${escapeHtml(basis)}</small></td><td>${numeric(p.score)===null?'—':Number(p.score).toFixed(2)}</td><td><button class="text-button" data-rank="${Number(p.rank)}" ${validCoordinate(p.lat,p.lng)?'':'disabled'}>點位明細</button></td></tr>`;
    }).join('')||'<tr><td colspan="6">目前範圍沒有建議點位，請調整篩選。</td></tr>';
    $('dashboardRankRows').querySelectorAll('button').forEach(b=>b.onclick=()=>locateCandidate(+b.dataset.rank));
    $('rankingScopeNote').textContent=(base.summary?.quarter_label?`${base.summary.quarter_label}；底稿期間 ${base.summary.quarter_source_period}；${base.summary.quarter_method}。`:(base.summary?.ranking?`百大已自動重算：${base.summary.ranking.poolCount}條候選路段；跨年彙整；${base.summary.formula}；更新 ${new Date(base.summary.ranking.calculatedAt).toLocaleString('zh-TW')}。待對應路段 ${base.summary.ranking.unassignedRecords}筆，保留於資料彙整。${base.summary.quarter_stale_notice||''}`:(selectedYear()?'建議排行為跨年綜合結果；資料彙整依選取年份篩選。':'保留原百大排名與分數；行政區、搜尋及分級篩選同步套用。')))+` 路段待補 ${model.unnamedCandidates} 筆，已在同一清單標示。`;
  }
  function refreshDashboard(){
    const rows=filteredPoints(),ranked=filteredCandidates(),model=ntpcPlanningModel.summarize(rows,ranked,canonicalDistrict);currentModel=model;
    let metrics=[['陳情資料點',model.complaints,'中央檢舉＋市政信箱1999','#278ab4'],['固定式歷史紀錄',model.fixed,'聲音照相監測資料','#158f96'],['移動式歷史紀錄',model.mobile,'聲音照相監測資料','#d79a41'],['建議點位清單',ranked.length,base.summary?.quarter_label||'原平台綜合評分排序','#8580c3']];
    const isPublic=!!base.summary?.public_view;
    document.querySelector('.dashboard-heading h1').textContent=isPublic?'公開資料總覽':'綜合決策總覽';
    document.querySelector('.dashboard-heading > div > p').textContent=isPublic?'依局端核准範圍呈現行政區與年度統計':'整合陳情分布、歷史監測點位與路段建議';
    document.querySelector('.view-subtitle').textContent=isPublic?'來源紀錄彙整，非案件位置':'熱區判讀與設備布點';
    $('publicStatsCard').hidden=!isPublic;
    $('publicAccessNotice').hidden=!isPublic;
    if(isPublic)$('publicAccessNotice').textContent=base.summary.public_approved?'目前顯示局端核准的公開統計；原始資料請至工作區查閱。':'尚未核准公開資料，公開畫面暫無資料；原始資料可在工作區查閱。';
    if(isPublic){
      $('viewTitle').textContent=(selectedDistrict()||'全市')+'公開統計分布';
      $('captionTitle').textContent='局端核准的行政區與年度統計';
      $('captionText').textContent='圖上位置僅供行政區彙整示意；不提供個別案件、地址或設備明細。';
      const total=rows.reduce((n,p)=>n+(Number(p.統計紀錄筆數)||0),0),districts=new Set(rows.map(p=>p.district)).size;
      metrics=[['公開來源紀錄',total,'各來源原始紀錄筆數，非去重案件','#278ab4'],['涵蓋行政區',districts,'依目前核准與篩選範圍','#158f96'],['公開統計分組',rows.length,'行政區／年度，每組至少5筆','#d79a41'],['公開核准',base.summary.public_approved?'已核准':'待核准','前往工作區查看原始資料','#8580c3']];
      $('publicStatsNotice').textContent=(base.summary.public_notice||'')+'';
      $('publicStatsTable').innerHTML='<table class="sec-table"><thead><tr><th>行政區</th><th>年度</th><th>來源紀錄筆數</th></tr></thead><tbody>'+rows.map(p=>'<tr><td>'+escapeHtml(p.district)+'</td><td>'+escapeHtml(p.year)+'</td><td>'+escapeHtml(p.統計紀錄筆數)+'</td></tr>').join('')+'</tbody></table>';
    }
    $('dashboardKpis').innerHTML=metrics.map(([label,n,desc,color])=>`<article class="dashboard-kpi" style="--accent:${color}"><span>${label}</span><div><strong>${n.toLocaleString()}</strong><small>${desc}</small></div></article>`).join('');
    $('dashboardScope').textContent=[selectedDistrict()||'全新北市',selectedYear()||'全部年份'].join(' · ');
    const pending=pts().filter(p=>!coordinateQuality(p).sourced).length;$('coordinateNote').textContent=pending?`近似／待確認 ${pending.toLocaleString()} 筆，請依GPS或原始清冊校正`:'';
    planning(model,ranked);
  }
  const prior=window.refreshInterface;window.refreshInterface=()=>{prior();refreshDashboard();};
  window.dashboard={refresh:refreshDashboard,open:ntpcInterface.openPanel,getPlanning:()=>currentModel};
  ntpcInterface.chooseMode('heat');
})();
