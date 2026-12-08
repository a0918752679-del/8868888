'use strict';
const M=require('./model.cjs');
const copy=v=>JSON.parse(JSON.stringify(v));
function prepare(value,{previous=null,settings,now=new Date().toISOString(),trigger='data_saved'}={}){
 const opts=M.options(settings),result=M.calculate(value.data.points,opts),prior=previous?.data?.summary?.ranking;
 const unchanged=prior?.inputHash===result.metadata.inputHash;
 const ranking={...result.metadata,revision:unchanged?prior.revision:(prior?.revision||0)+1,calculatedAt:unchanged?prior.calculatedAt:now,trigger:unchanged?prior.trigger:trigger};
 const cleanSummary={...value.data.summary};for(const k of ['quarter_label','quarter_source_period','quarter_data_as_of','quarter_generated_at','quarter_published_at','quarter_method','quarter_stale'])delete cleanSummary[k];
 const w=opts.weights;
 return {...copy(value),rankingSettings:opts,data:{...copy(value.data),candidates:result.rows,summary:{...cleanSummary,candidate_count:result.rows.length,coverage_distance_m:opts.radius,formula:`中央${w.central}／市政${w.local}／熱點${w.hot}／夜間${w.night}／缺口${w.gap}；完整路段候選池正規化；涵蓋半徑${opts.radius}公尺`,ranking,note:'市政信箱依案號去重；百大依目前平台資料自動重算，待補資料明示。歷史季度成品另存供查閱。'}}};
}
module.exports={prepare};
