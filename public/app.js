import {clearRouteMap, showRouteMap} from './route-map.js';
import {intervalsActivityPanel,mountIntervalsActivityDetails} from './intervals-activity-ui.js';
import {plannedSeconds,sessionTotals} from './kettlebell-core.js';
import {mountStrength} from './strength-ui.js';
import {circuitButton,findCircuit,findCircuitResult,mountKettlebell} from './kettlebell-ui.js';

let state;let pending=false;
// Hosted version only: today's list and unsent sets kept on this device.
const offlineCopy=globalThis.AIAC_CLOUD?.offlineCopy;
let previewActivityId;
const collapsedRouteIds=new Set();
const routeVisibility=new IntersectionObserver(entries=>{
 for(const {target,isIntersecting} of entries){
  if(!isIntersecting||!target.open||!target.isConnected)continue;
  routeVisibility.unobserve(target);
  const activity=state.activities.find(item=>item.id===target.dataset.routeActivity);
  if(activity?.route?.length>=2)showRouteMap(target.querySelector('[data-activity-map]'),activity.route);
 }
});
document.addEventListener('click',e=>{const dialog=document.querySelector('#creator-dialog');if(e.target.closest('[data-creator-open]'))dialog.showModal();if(e.target.closest('[data-creator-close]')||e.target===dialog)dialog.close();});
let mcpTools=[],mcpOutput=null;
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const types=['Zone2','Interval','Tempo','Recovery','Rest','Long Run','Indoor'];
function formatPace(seconds) {
 if (!Number.isFinite(seconds)) return '—';
 const rounded = Math.round(seconds);
 return Math.floor(rounded / 60) + ':' + String(rounded % 60).padStart(2, '0');
}
function suggestedActivity(day, comparison, activities) {
 if(day.minutes<=0||day.type==='Rest'||comparison.activityIds.length)return null;
 const sameDay=activities.filter(activity=>activity.date===day.id&&activity.durationSeconds>0&&!activity.kettlebellSessionId);
 return sameDay.length===1&&!sameDay[0].planId?sameDay[0]:null;
}

function renderPlanActivitySuggestion(day, comparison) {
 const activity=suggestedActivity(day,comparison,state.activities);
 if(!activity)return '';
 return `<span>${esc(activity.name)} · ${(activity.durationSeconds/60).toFixed(1)} 分鐘</span>
  <button type="button" class="secondary" data-plan-link-activity="${esc(activity.id)}" data-plan-link-date="${esc(day.id)}">對應這筆活動</button>`;
}

function renderDailyOverview() {
 const date=planWeekDate('today');
 $('#today-date').textContent=new Intl.DateTimeFormat('zh-TW',{dateStyle:'full',timeZone:state.context.timezone}).format(new Date());
 const plans=[...state.plan,...Object.values(state.planHistory??{}).flat()];
 const day=plans.find(item=>item.id===date);
 const linked=state.activities.filter(activity=>activity.planId===date);
 const todayActivities=state.activities.filter(activity=>activity.date===date);
 const suggestion=day?renderPlanActivitySuggestion(day,{activityIds:linked.map(activity=>activity.id)}):'';
 const recent=state.activities.filter(activity=>activity.sources.some(source=>['garmin-connect','strava'].includes(source.source)))
  .sort((a,b)=>b.startedAt.localeCompare(a.startedAt)).slice(0,3);
 const card=activity=>`<li><button type="button" class="activity-shortcut" data-open-activity="${esc(activity.id)}">
  <strong>${esc(activity.name)}</strong>
  <span>${esc(activity.date.slice(5))} · ${(activity.durationSeconds/60).toFixed(1)} 分鐘</span>
  </button><span class="status-pill ${activity.planId||activity.kettlebellSessionId?'is-linked':''}">${activity.kettlebellSessionId?'已對應壺鈴':activity.planId?'已對應':'待對應'}</span></li>`;
 const remaining=todayActivities.filter(activity=>!activity.planId&&!activity.kettlebellSessionId);
 const circuit=findCircuit(state,date), result=findCircuitResult(state,date), active=state.kettlebell?.active;
 $('#daily-overview').innerHTML=`<h2>今日課表</h2>${circuit?`
  <div class="session-title">全身壺鈴間歇</div>
  <p class="session-detail">預計 ${circuit.rounds} 輪 · ${(plannedSeconds(circuit)/60).toFixed(1)} 分鐘${result?`<br>實際 ${sessionTotals(result).rounds} / ${circuit.rounds} 完整輪`:' · '+(active?.plan.date===date?'訓練中':'待開始')}</p>
  ${circuit.original?`<p class="small">原定 ${esc(circuit.original.type)} · ${circuit.original.minutes} 分鐘</p>`:''}`:`
  <div class="session-title">${day?esc(day.type==='Rest'?'休息':day.type):'尚未安排'}</div>
  <p class="session-detail">${day?`預計 ${day.minutes} 分鐘`:'可從週課表新增今天的訓練。'}
  ${linked.length?` · 實際 ${linked.reduce((sum,activity)=>sum+activity.durationSeconds/60,0).toFixed(1)} 分鐘`:''}</p>
  ${day?renderStructure(day.id,{open:true,summary:'今天怎麼練'}):''}
  ${suggestion?`<div class="session-match">${suggestion}</div>`:remaining.length?`<ul class="daily-activities">${remaining.map(card).join('')}</ul>`:''}`}
  <div class="actions kb-entry">${circuitButton(active?.plan.date??date,active?'繼續壺鈴訓練':result?'查看壺鈴結果':circuit?'開啟壺鈴課':day?.minutes>0?'改做壺鈴間歇':'安排壺鈴間歇',circuit||active?'primary':'secondary')}<button type="button" class="text-button" data-tab="training-research">訓練研究 ↗</button></div>
  <button type="button" class="text-button session-link" data-tab="plan">開啟週課表 →</button>`;
 $('#daily-recent').innerHTML=recent.length?`<ul class="daily-activities">${recent.map(card).join('')}</ul>`
  :'<p class="small">尚無同步活動。<button type="button" class="text-button" data-tab="connections">連接裝置 →</button></p>';
}
function renderStravaFacts(activity) {
 const metrics=activity.stravaMetrics??{};
 const fields=[
  ['elevationGain','累積爬升','m'],['maxHeartRate','最高心率','bpm'],
  ['averageCadence','平均步頻／踏頻','rpm'],['averageWatts','平均功率','W'],
  ['maxWatts','最高功率','W'],['weightedWatts','加權功率','W'],['kilojoules','做功','kJ'],
  ['averageSpeed','平均速度','m/s'],['maxSpeed','最高速度','m/s'],['elapsedSeconds','經過時間','秒'],
 ];
 const facts=fields.filter(([key])=>Number.isFinite(metrics[key]))
  .map(([key,label,unit])=>`${label} ${Number(metrics[key].toFixed(2))} ${unit}`);
 const details=globalThis.AIAC_DEMO?'':`<details class="activity-route strava-detail" data-strava-detail="${esc(activity.id)}">
  <summary>Strava 訓練曲線與分段</summary>
  <div class="actions">
   <button class="secondary" data-strava-charts>載入曲線與分段</button>
   <button class="secondary" data-strava-download>下載詳情與逐點資料（JSON）</button>
  </div>
  <div data-strava-chart-output aria-live="polite"></div>
  <div data-strava-lap-output></div>
 </details>`;
 return `${facts.length?`<p class="small">${facts.join(' · ')}</p>`:''}${details}`;
}

function renderActivityCharts(container, streams) {
 const fields=[
  ['heartrate','心率','bpm'],['velocity_smooth','速度','km/h',3.6],
  ['altitude','海拔','m'],['cadence','步頻／踏頻（裝置原值）','rpm'],
  ['watts','功率','W'],['grade_smooth','坡度','%'],['temp','溫度','°C'],
  ['verticalOscillation','垂直振幅','mm'],['stanceTime','觸地時間','ms'],
  ['verticalRatio','垂直比','%'],['stepLength','步幅','mm'],
 ];
 const time=streams?.time?.data;
 const figures=[];
 for(const [key,label,unit,multiplier=1] of fields){
  const samples=streams?.[key]?.data;
  if(!Array.isArray(samples)||samples.length<2)continue;
  let min=Infinity,max=-Infinity,count=0;
  for(const sample of samples){
   if(!Number.isFinite(sample))continue;
   min=Math.min(min,sample*multiplier);
   max=Math.max(max,sample*multiplier);
   count++;
  }
  if(count<2)continue;
  const duration=time?.at(-1)-time?.[0];
  const useTime=Array.isArray(time)&&time.length===samples.length&&duration>0
   &&time.every((value,index)=>Number.isFinite(value)&&(index===0||value>=time[index-1]));
  const figure=document.createElement('figure');
  figure.className='strava-chart';
  const caption=document.createElement('figcaption');
  caption.textContent=`${label} · ${Number(min.toFixed(1))}–${Number(max.toFixed(1))} ${unit}`;
  const canvas=document.createElement('canvas');
  canvas.width=640;
  canvas.height=144;
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label',caption.textContent);
  const context=canvas.getContext('2d');
  context.strokeStyle='#22785a';
  context.lineWidth=2.5;
  context.beginPath();
  let connected=false;
  for(const [index,sample] of samples.entries()){
   if(!Number.isFinite(sample)){connected=false;continue;}
   const progress=useTime?(time[index]-time[0])/duration:index/(samples.length-1);
   const x=5+630*progress;
   const y=max===min?72:134-124*(sample*multiplier-min)/(max-min);
   if(connected)context.lineTo(x,y);
   else context.moveTo(x,y);
   connected=true;
  }
  context.stroke();
  const axis=document.createElement('p');
  axis.className='small';
  axis.textContent=useTime?`活動經過時間 · ${Math.round(time[0])}–${Math.round(time.at(-1))} 秒`:'依取樣順序';
  figure.append(caption,canvas,axis);
  figures.push(figure);
 }
 container.replaceChildren(...figures);
 if(!figures.length)container.textContent='這筆活動沒有可繪製的逐點數據。';
}

function renderStravaLaps(container, activity) {
 const sections=[
  ['Strava 分圈',activity?.laps],
  ['Strava 公里分段',activity?.splits_metric],
 ];
 const tables=sections.flatMap(([label,rows])=>{
  if(!Array.isArray(rows)||!rows.length)return [];
  const laps=rows.map((row,index)=>{
   const duration=row.moving_time??row.elapsed_time;
   const durationSeconds=Number.isFinite(duration)&&duration>=0?duration:null;
   const distanceMeters=Number.isFinite(row.distance)&&row.distance>=0?row.distance:null;
   return {
    lap:index+1,
    durationSeconds,
    distanceMeters,
    avgHeartRate:Number.isFinite(row.average_heartrate)&&row.average_heartrate>0?Math.round(row.average_heartrate):null,
    paceSecondsPerKm:durationSeconds>0&&distanceMeters>0?durationSeconds*1000/distanceMeters:null,
   };
  });
  return [renderLapFacts(laps,label)];
 });
 container.innerHTML=tables.join('')||'<p class="small">Strava 未提供分圈或公里分段。</p>';
}

function renderLapFacts(laps,label='FIT 分圈') {
 if (!laps.length) return '<p class="small">此活動沒有分圈資料。</p>';
 const rows = laps.map(lap => `<tr>
  <th scope="row">${lap.lap}</th>
  <td>${lap.durationSeconds === null ? '—' : Math.round(lap.durationSeconds) + ' 秒'}</td>
  <td>${lap.distanceMeters === null ? '—' : (lap.distanceMeters / 1000).toFixed(2) + ' km'}</td>
  <td>${formatPace(lap.paceSecondsPerKm)}</td>
  <td>${lap.avgHeartRate ?? '—'}</td>
 </tr>`).join('');
 return `<details><summary>查看 ${label}（${laps.length} 筆）</summary>
  <div class="lap-table"><table aria-label="${label}">
   <thead><tr><th scope="col">序號</th><th scope="col">時間</th><th scope="col">距離</th><th scope="col">配速 / km</th><th scope="col">平均心率 / bpm</th></tr></thead>
   <tbody>${rows}</tbody>
  </table></div></details>`;
}
function notice(text){$('#notice').textContent=text;const inDialog=document.querySelector('#move-dialog[open] .st-notice');if(inDialog)inDialog.textContent=text;}
function showPage(id){
 if(state&&!state.context&&!['today','library','records','more'].includes(id)){notice('這一頁需要網路。連上後會自動載入。');return;}
 const previous=document.querySelector('.page:not([hidden])');
 for(const page of document.querySelectorAll('.page'))page.hidden=page.id!==id;
 for(const button of document.querySelectorAll('nav [data-tab]')){
  const active=button.dataset.tab===(document.querySelector(`nav [data-tab="${id}"]`)?id:'more');
  button.classList.toggle('active',active);
  if(active)button.setAttribute('aria-current','page');
  else button.removeAttribute('aria-current');
 }
 if(previous?.id!==id)window.scrollTo(0,0);
 strength.show(id);
}

$('.section-switcher').addEventListener('click',event=>{
 const selected=event.target.closest('[data-settings-panel]');
 if(!selected)return;
 for(const button of $('.section-switcher').querySelectorAll('button')){
  button.setAttribute('aria-pressed',String(button===selected));
 }
 for(const panel of document.querySelectorAll('[data-settings-content]')){
  panel.hidden=panel.dataset.settingsContent!==selected.dataset.settingsPanel;
 }
});
async function api(path,body){
 if(globalThis.AIAC_DEMO)return globalThis.AIAC_DEMO.request(path,body);
 const quick=offlineCopy&&(path==='state'||path==='strength')?{signal:AbortSignal.timeout(15000)}:{};let res,data;
 try{res=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),...quick}:quick);data=await res.json();}
 catch{throw Object.assign(Error('連不上伺服器，請確認網路後再試。'),{offline:true});}
 if(res.status===401)offlineCopy?.forget();
 if(!res.ok)throw Object.assign(Error(data.error||'無法連接伺服器'),{status:res.status});
 if(data.strengthView)offlineCopy?.remember(data);
 return data;
}
async function action(fn){if(pending)return;pending=true;document.querySelectorAll('button').forEach(b=>b.disabled=true);try{await fn();}catch(e){notice(e.message);}finally{pending=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);globalThis.AIAC_DEMO?.decorate();document.dispatchEvent(new Event('aiac-rendered'));}}
function formValue(id){return Object.fromEntries(new FormData($(id)));}
function planWeekDate(direction){
 if(direction==='today')return new Intl.DateTimeFormat('en-CA',{timeZone:state.context.timezone}).format(new Date());
 const day=new Date(state.plan[0].id+'T12:00:00Z');
 day.setUTCDate(day.getUTCDate()+Number(direction));
 return day.toISOString().slice(0,10);
}
async function uploadSaved(){
 let left=0;
 for(const log of offlineCopy.queued()){
  try{state=await api('strength',{action:'log',...log});offlineCopy.uploaded(log);}
  catch(error){if(error.status!==400)throw error;left++;}
 }
 return left;
}
async function sendStrength(body){
 if(!offlineCopy||body.action!=='log')return api('strength',body);
 try{if(offlineCopy.queued().length)await uploadSaved();return await api('strength',body);}
 catch(error){if(!error.offline)throw error;return {...state,...offlineCopy.record(state,body),notice:'目前離線，已先存在這台裝置，連上網路後會自動上傳。'};}
}
async function reconnect(){
 if(!offlineCopy||pending||state?.context&&!offlineCopy.queued().length)return;
 await action(async()=>{
  try{
   if(!state?.context)state=await api('state');
   const count=offlineCopy.queued().length,left=count?await uploadSaved():0;
   render();notice(left?`有 ${left} 筆離線紀錄無法上傳，仍保留在這台裝置。`:count?`已上傳 ${count} 筆離線紀錄。`:'');
  }catch(error){if(!error.offline)throw error;}
 });
}
addEventListener('online',()=>void reconnect());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void reconnect();});
const strength=mountStrength({getState:()=>state,escape:esc,submit:(body,done,after)=>action(async()=>{
 const result=await sendStrength(body);state=result;after?.();render();notice(result.notice??done??'');
})});
const kettlebell=mountKettlebell({getState:()=>state,today:()=>planWeekDate('today'),showPage,notify:notice,escape:esc,submit:(command,onSaved)=>action(async()=>{
 state=await api('kettlebell',command);
 onSaved?.();render();
 const result=state.kettlebell?.sessions.find(session=>session.id===command.id);
 if(command.action==='match-activity'){notice('已對應壺鈴課。裝置資料保留，週總時間只算一次。');return;}
 if(command.action==='unmatch-activity'){notice('已解除對應。裝置活動重新單獨計入週總時間。');return;}
 if(result)kettlebell.openResult(result.plan.date);
 notice(command.action==='save'?'壺鈴課已加入週課表。':command.action==='remove'?'已移除壺鈴課，原週課表可見。':result?'壺鈴結果已保存，週課表已更新。':command.action==='finish'?'已結束，沒有可保存的訓練時間。':'');
})});
function setWeekEditing(editing){
 $('#plan-rows').hidden=editing;
 $('#plan-form').hidden=!editing;
 $('#week-edit').hidden=editing;
 $('#week-log-activity').hidden=editing;
 $('#manual-activity').hidden=editing;
}

function renderWeekEditor(){
 $('#plan-edit-rows').innerHTML=state.plan.map(day=>`<div class="plan-row">
  <strong>${esc(day.id)}${findCircuit(state,day.id)?' · 壺鈴課下的原課表':''}</strong>
  <label>預計課程<select name="type">${types.map(type=>`<option ${type===day.type?'selected':''}>${type}</option>`).join('')}</select></label>
  <label>預計分鐘<input name="minutes" type="number" min="0" max="180" value="${day.minutes}" required></label>
 </div>`).join('');
}

function linkedMinutes(day){
 const session=findCircuitResult(state,day.planId);
 if(session)return sessionTotals(session).totalSeconds/60;
 return findCircuit(state,day.planId)?0:day.actualMinutes;
}

function renderWeeklyPlan(){
 const date=planWeekDate('today');
 const [first]=state.plan;
 $('#plan-version').textContent=`${first.id} 至 ${state.plan.at(-1).id}`;
 const planned=state.budget.planned;
 const actual=state.comparison.reduce((sum,day)=>sum+linkedMinutes(day),0);
 const weekDates=new Set(state.plan.map(day=>day.id));
 const unlinked=state.activities.filter(activity=>!activity.planId&&!activity.kettlebellSessionId&&weekDates.has(activity.date)).length;
 const sessionsWithDevices=new Set(state.activities.map(activity=>activity.kettlebellSessionId).filter(Boolean));
 $('#weekly-comparison').innerHTML=`<dl class="week-totals">
  <div><dt>整週時間完成度</dt><dd>${planned?(actual/planned*100).toFixed(0)+'%':'—'}</dd></div>
  <div><dt>預計訓練</dt><dd>${Number(planned.toFixed(1))} <small>分</small></dd></div>
  <div><dt>已對應的實際訓練</dt><dd>${actual.toFixed(1)} <small>分</small></dd></div>
 </dl>${unlinked?`<p class="week-unlinked">本週有 ${unlinked} 筆活動待對應。<button type="button" class="text-button" data-tab="activity-log">查看活動 →</button></p>`:''}`;
 $('#plan-rows').innerHTML=state.plan.map((day,index)=>{
  const result=state.comparison[index];
  const recorded=result.activityIds.length>0;
  const today=day.id===date;
  const ratio=recorded&&result.ratio!==null?`${(result.ratio*100).toFixed(0)}%`:null;
  const status=recorded?result.status:day.completed?'舊版已勾選':day.minutes===0?'—':'待記錄';
  const types=result.actualTypes.map(type=>type==='Unknown'?'目的待確認':type);
  const circuit=findCircuit(state,day.id), session=findCircuitResult(state,day.id), stats=session?sessionTotals(session):null;
  const weekday=['週一','週二','週三','週四','週五','週六','週日'][index];
  if(circuit)return `<article class="week-day${today?' is-today':''} kb-week-day">
   <div class="week-day-date"><strong>${weekday}</strong><span>${esc(day.id.slice(5))}${today?' · 今天':''}</span></div>
   <div class="week-day-planned"><span class="week-label">預計</span><strong>全身壺鈴間歇</strong><span>${circuit.rounds} 輪 · ${(plannedSeconds(circuit)/60).toFixed(1)} 分鐘</span>${circuit.original?`<span>原定 ${esc(circuit.original.type)} · ${circuit.original.minutes} 分鐘</span>`:''}</div>
   <div class="week-day-actual"><span class="week-label">實際</span><strong>${stats?`${(stats.totalSeconds/60).toFixed(1)} 分鐘`:'—'}</strong><span>${stats?`動作 ${(stats.workSeconds/60).toFixed(1)} 分鐘`:state.kettlebell.active?.plan.date===day.id?'訓練中':'待記錄'}</span>${session&&sessionsWithDevices.has(session.id)?'<span>已對應裝置資料</span>':''}${recorded?`<span>原課另有 ${result.actualMinutes.toFixed(1)} 分鐘已對應活動</span>`:''}</div>
   <div class="week-day-progress"><span class="week-label">完整輪數</span><strong>${stats?`${stats.rounds} / ${circuit.rounds} 輪`:'—'}</strong>${circuitButton(day.id,stats?'查看結果':'查看壺鈴課')}</div></article>`;
  return `<article class="week-day${today?' is-today':''}">
   <div class="week-day-date"><strong>${weekday}</strong>
    <span>${esc(day.id.slice(5))}${today?' · 今天':''}</span></div>
   <div class="week-day-planned"><span class="week-label">預計</span><strong>${esc(day.type==='Rest'?'休息':day.type)}</strong><span>${day.minutes} 分鐘</span>${renderStructure(day.id)}</div>
   <div class="week-day-actual"><span class="week-label">實際</span><strong>${recorded?`${result.actualMinutes.toFixed(1)} 分鐘`:'—'}</strong>
    ${recorded?`<span>${esc(types.join('、'))}${result.distanceMeters===null?'':` · ${(result.distanceMeters/1000).toFixed(2)} km`}</span>`:''}
    ${renderPlanActivitySuggestion(day,result)}</div>
   <div class="week-day-progress"><span class="week-label">時間完成度</span><strong>${ratio??esc(status)}</strong>
    ${recorded?`<span>${esc(result.stimulus)}</span>`:''}${day.id>=date?circuitButton(day.id,day.minutes>0?'改做壺鈴':'排壺鈴課','text-button'):''}</div>
  </article>`;
 }).join('');
 renderWeekEditor();
 setWeekEditing(false);
}

$('#week-edit').addEventListener('click',()=>{
 setWeekEditing(true);
 $('#plan-edit-rows select')?.focus();
});
$('#week-edit-cancel').addEventListener('click',()=>{
 renderWeekEditor();
 setWeekEditing(false);
 $('#week-edit').focus();
});
$('#week-log-activity').addEventListener('click',()=>{
 const manual=$('#manual-activity');
 manual.open=true;
 manual.scrollIntoView({block:'start'});
 manual.querySelector('select').focus({preventScroll:true});
});
document.querySelector('.week-navigation').addEventListener('click',event=>{
 const button=event.target.closest('[data-plan-week]');
 if(!button||!state)return;
 const edited=Array.from(document.querySelectorAll('.plan-row')).some((row,index)=>{
  const saved=state.plan[index];
  return row.querySelector('select').value!==saved.type||Number(row.querySelector('[name=minutes]').value)!==saved.minutes;
 });
 if(edited&&!window.confirm('切換週次會放棄尚未儲存的課表變更。確定切換？'))return;
 action(async()=>{state=await api('plan-week',{date:planWeekDate(button.dataset.planWeek)});render();notice('已開啟 '+state.plan[0].id+' 這一週的課表。');});
});
function fill(id,value){for(const [k,v]of Object.entries(value)){const input=$(id).elements.namedItem(k);if(input)input.value=v;}}
const typeNames={Zone2:'Zone2',Recovery:'恢復',Tempo:'Tempo',Interval:'Interval','Long Run':'長跑',Indoor:'室內',Rest:'休息',Kettlebell:'壺鈴'};
function effectiveDay(day){
 const circuit=findCircuit(state,day.id);
 return circuit?{...day,type:'Kettlebell',minutes:plannedSeconds(circuit)/60}:day;
}
function dayActivities(date){
 const activities=state.activities.filter(a=>a.date===date&&!a.kettlebellSessionId);
 const session=findCircuitResult(state,date);
 if(session)activities.push({id:session.id,date,name:'全身壺鈴間歇',durationSeconds:sessionTotals(session).totalSeconds,kettlebell:true});
 return activities;
}
function weekChart(week){
 const days=week.plan.map(effectiveDay);
 const actual=days.map(day=>dayActivities(day.id).reduce((sum,a)=>sum+a.durationSeconds/60,0));
 const planned=days.map(day=>day.minutes);
 const top=Math.max(30,Math.ceil(Math.max(...planned,...actual)/30)*30),W=560,H=200,L=30,R=6,T=12,B=28,ph=H-T-B,slot=(W-L-R)/7;
 const y=v=>T+ph-(v/top)*ph;
 const grid=[0,top/2,top].map(v=>`<line class="grid" x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L-6}" y="${y(v)+4}" text-anchor="end">${v}</text>`).join('');
 const bars=days.map((d,i)=>{const x=L+i*slot,pw=slot*.56,px=x+(slot-pw)/2,aw=slot*.34,ax=x+(slot-aw)/2,c=week.comparison[i],t=d.type==='Kettlebell'?d.type:c.actualTypes.find(t=>t!=='Unknown')||d.type;
  const plan=d.minutes?`<rect class="plan" x="${px}" y="${y(d.minutes)}" width="${pw}" height="${(d.minutes/top)*ph}" rx="3"/>`:'';
  const act=actual[i]?`<rect class="bar" data-type="${esc(t)}" x="${ax}" y="${y(actual[i])}" width="${aw}" height="${(actual[i]/top)*ph}" rx="2"><title>${esc(d.id)} 實際 ${actual[i].toFixed(1)} 分鐘</title></rect>`:'';
  return plan+act+`<text class="axis${d.id===week.today?' today':''}" x="${x+slot/2}" y="${H-8}" text-anchor="middle">${'一二三四五六日'[i]}</text>`;}).join('');
 const used=[...new Set(days.map(d=>d.type).filter(t=>t!=='Rest'))];
 return `<svg class="week-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="本週每日預計與實際分鐘">${grid}${bars}</svg><div class="chart-legend"><span><i class="planned"></i>預計</span>${used.map(t=>`<span><i data-type="${esc(t)}"></i>${esc(typeNames[t]||t)}</span>`).join('')}</div>`;
}
function renderKpis(week){
 const b=week.budget;
 const linked=week.comparison.reduce((sum,day)=>sum+linkedMinutes(day),0);
 const pct=b.planned?Math.round(linked/b.planned*100):null;
 const planned=week.plan.map(effectiveDay).filter(day=>day.minutes>0);
 const done=planned.filter(day=>day.type==='Kettlebell'
  ?findCircuitResult(state,day.id)&&sessionTotals(findCircuitResult(state,day.id)).rounds===findCircuit(state,day.id).rounds
  :week.comparison.find(result=>result.planId===day.id)?.ratio>=1).length;
 const days=planned.length;
 const kpiIcon=d=>`<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;$('#kpis').innerHTML=`<div class="kpi lead" data-ic="pulse"><span>${kpiIcon('<path d="M3 12h4l2-6 4 12 2-6h6"/>')}本週實際</span><strong>${b.completed.toFixed(0)}<small>/ ${b.target} 分鐘</small></strong><em>週目標 ${b.target?Math.round(b.completed/b.target*100):0}%</em></div><div class="kpi" data-ic="plan"><span>${kpiIcon('<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/>')}課表規劃</span><strong>${b.planned}<small>分鐘</small></strong><em>${days} 個訓練日</em></div><div class="kpi" data-ic="target"><span>${kpiIcon('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8"/>')}課表完成度</span><strong>${pct===null?'—':pct}<small>%</small></strong><em>已完成 ${done} / ${days} 天</em></div><div class="kpi" data-ic="bolt"><span>${kpiIcon('<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>')}品質課</span><strong>${b.quality}<small>次</small></strong><em>Interval／Tempo</em></div>`;
}
const loadSourceNames={intervals:'intervals.icu',power:'功率 TSS','heart-rate':'心率 HRSS',pace:'配速分數','estimate-heart-rate':'心率估算','estimate-duration':'時間估算',none:'無'};
const confidenceNames={high:'高可信度',medium:'中可信度',low:'低可信度・估算'};
const signed=v=>(v>0?'+':v<0?'−':'')+Math.abs(v).toFixed(1);
function loadSparkline(series){
 const pts=series.slice(-42);if(pts.length<2)return '';
 const W=320,H=70,P=4,vals=pts.flatMap(p=>[p.ctl,p.atl,p.tsb]),hi=Math.max(1,...vals),lo=Math.min(0,...vals),x=i=>P+i*(W-2*P)/(pts.length-1),y=v=>H-P-(v-lo)/(hi-lo||1)*(H-2*P);
 const line=(k,c)=>`<polyline class="${c}" points="${pts.map((p,i)=>`${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(' ')}"/>`;
 return `<svg class="load-spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="近 ${pts.length} 天體能、疲勞、狀態走勢"><line class="zero" x1="${P}" x2="${W-P}" y1="${y(0)}" y2="${y(0)}"/>${line('tsb','tsb')}${line('atl','atl')}${line('ctl','ctl')}</svg>`;
}
function renderLoad(){
 const L=state.load,t=L.today;
 const setup=L.athleteComplete?'':`<p class="load-hint">尚未設定最大／安靜心率，負荷以估算為主。<button class="text-button" type="button" data-tab="profile">設定訓練閾值</button></p>`;
 if(!t){$('#load-card').innerHTML=`<div class="card-title"><h2>訓練負荷與狀態</h2><span>CTL · ATL · TSB</span></div><p class="muted">匯入或登錄第一筆活動後，這裡會顯示體能、疲勞與狀態。</p>${setup}`;return;}
 const c=L.change,metric=(cls,label,sub,val,delta)=>`<div class="load-metric ${cls}"><span>${label}<small>${sub}</small></span><strong>${cls==='tsb'?signed(val):val.toFixed(1)}</strong>${delta===undefined?'':`<em class="${delta>=0?'up':'down'}">${delta>=0?'▲':'▼'} ${Math.abs(delta).toFixed(1)}<small> 7 天</small></em>`}</div>`;
 const est=L.confidence.low,young=L.historyDays<42;
 $('#load-card').innerHTML=`<div class="card-title"><h2>訓練負荷與狀態</h2><span class="form-chip" data-form="${esc(t.status.key)}">${esc(t.status.label)}</span></div><div class="load-metrics">${metric('ctl','體能','CTL',t.ctl,c?.ctl)}${metric('atl','疲勞','ATL',t.atl,c?.atl)}${metric('tsb','狀態','TSB',t.tsb,c?.tsb)}</div><p class="load-advice">${esc(t.status.advice)}</p>${loadSparkline(L.series)}<div class="chart-legend"><span><i class="lg-ctl"></i>體能</span><span><i class="lg-atl"></i>疲勞</span><span><i class="lg-tsb"></i>狀態</span></div><p class="small">${young?`目前只有 ${L.historyDays} 天紀錄，體能需約 6 週資料才穩定。`:''}${est?`${est} 筆活動的負荷為估算。`:''}${t.source==='intervals'?'體能與疲勞採用 intervals.icu 的數值；':''}數值為本地計算，不呼叫 LLM。</p>${setup}`;
}
function parsePace(text){if(!text)return null;const m=/^(\d{1,2}):([0-5]\d)$/.exec(text.trim());if(!m)throw Error('臨界配速請用「分:秒」格式，例如 5:00');return Number(m[1])*60+Number(m[2]);}
let perfPeriod=90;
const shortDate=d=>d.slice(5).replace('-','/');
function addDays(date,n){const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
function pmcChart(points){
 if(points.length<2)return '<p class="muted">至少需要兩天紀錄才能畫出走勢。</p>';
 const W=1000,H=300,L=40,R=12,T=14,B=30,pw=W-L-R,ph=H-T-B;
 const rawHi=Math.max(10,...points.flatMap(p=>[p.ctl,p.atl,p.tsb])),rawLo=Math.min(0,...points.map(p=>p.tsb)),mag=10**Math.floor(Math.log10((rawHi-rawLo)/4)),step=[1,2,5,10].map(m=>m*mag).find(v=>v>=(rawHi-rawLo)/4),lo=Math.floor(rawLo/step)*step,hi=Math.ceil(rawHi/step)*step,span=hi-lo;
 const x=i=>L+i*pw/(points.length-1),y=v=>T+(hi-v)/span*ph,maxLoad=Math.max(1,...points.map(p=>p.load)),bw=Math.max(1,pw/points.length*.7);
 const ticks=Array.from({length:Math.round(span/step)+1},(_,i)=>lo+i*step),labelEvery=Math.ceil(points.length/7);
 const line=k=>points.map((p,i)=>`${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(' ');
 const area=`${x(0).toFixed(1)},${y(0).toFixed(1)} ${line('tsb')} ${x(points.length-1).toFixed(1)},${y(0).toFixed(1)}`;
 return `<svg class="pmc" viewBox="0 0 ${W} ${H}" role="img" aria-label="體能、疲勞、狀態與每日負荷走勢">${ticks.map(v=>`<line class="grid" x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L-8}" y="${y(v)+4}" text-anchor="end">${v}</text>`).join('')}<line class="zero" x1="${L}" x2="${W-R}" y1="${y(0)}" y2="${y(0)}"/>${points.map((p,i)=>p.load?`<rect class="load" x="${(x(i)-bw/2).toFixed(1)}" y="${(T+ph-p.load/maxLoad*ph*.45).toFixed(1)}" width="${bw.toFixed(1)}" height="${(p.load/maxLoad*ph*.45).toFixed(1)}"/>`:'').join('')}<polygon class="tsb-area" points="${area}"/><polyline class="tsb" points="${line('tsb')}"/><polyline class="atl" points="${line('atl')}"/><polyline class="ctl" points="${line('ctl')}"/>${points.map((p,i)=>i%labelEvery===0||i===points.length-1?`<text class="axis" x="${x(i)}" y="${H-8}" text-anchor="${i===0?'start':i===points.length-1?'end':'middle'}">${shortDate(p.date)}</text>`:'').join('')}${points.map((p,i)=>`<rect class="hit" x="${(x(i)-pw/points.length/2).toFixed(1)}" y="${T}" width="${(pw/points.length).toFixed(1)}" height="${ph}"><title>${p.date}　體能 ${p.ctl.toFixed(1)}　疲勞 ${p.atl.toFixed(1)}　狀態 ${p.tsb.toFixed(1)}　負荷 ${p.load}</title></rect>`).join('')}</svg><div class="chart-legend"><span><i class="lg-ctl"></i>體能 CTL</span><span><i class="lg-atl"></i>疲勞 ATL</span><span><i class="lg-tsb"></i>狀態 TSB</span><span><i class="lg-load"></i>每日負荷</span></div>`;
}
function weeklyVolumeChart(acts){
 const weeks=[...new Set(acts.map(a=>a.week))].sort();if(!weeks.length)return '<p class="muted">這段期間沒有活動。</p>';
 const order=['Zone2','Recovery','Tempo','Interval','Long Run','Indoor','Kettlebell','Unknown'];
 const byWeek=weeks.map(w=>{const t={};for(const a of acts.filter(a=>a.week===w))t[a.type]=(t[a.type]||0)+a.minutes;return {w,t,total:Object.values(t).reduce((n,v)=>n+v,0)};});
 const W=560,H=220,L=36,R=6,T=10,B=28,pw=W-L-R,ph=H-T-B,top=Math.max(60,Math.ceil(Math.max(...byWeek.map(w=>w.total))/60)*60),slot=pw/weeks.length,bw=Math.min(36,slot*.65),y=v=>T+ph-v/top*ph,every=Math.ceil(weeks.length/8);
 const bars=byWeek.map((w,i)=>{let acc=0;const x=L+i*slot+(slot-bw)/2;return order.filter(k=>w.t[k]).map(k=>{const h=w.t[k]/top*ph;acc+=w.t[k];return `<rect class="bar" data-type="${esc(k)}" x="${x.toFixed(1)}" y="${y(acc).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}"><title>${w.w} 週 · ${esc(typeNames[k]||'未分類')} ${Math.round(w.t[k])} 分鐘</title></rect>`;}).join('')+(i%every===0||i===weeks.length-1?`<text class="axis" x="${(x+bw/2).toFixed(1)}" y="${H-8}" text-anchor="middle">${shortDate(w.w)}</text>`:'');}).join('');
 const used=order.filter(k=>byWeek.some(w=>w.t[k]));
 return `<svg class="week-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="每週訓練分鐘">${[0,top/2,top].map(v=>`<line class="grid" x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L-6}" y="${y(v)+4}" text-anchor="end">${v}</text>`).join('')}${bars}</svg><div class="chart-legend">${used.map(k=>`<span><i data-type="${esc(k)}"></i>${esc(typeNames[k]||'未分類')}</span>`).join('')}</div>`;
}
function intensityPanel(P,acts){
 if(!P.threshold){$('#zone-basis').textContent='需要心率閾值';return `<p class="muted">設定最大心率或 LTHR 後，才能依心率區間分類。</p><button class="text-button" type="button" data-tab="profile">設定訓練閾值</button>`;}
 $('#zone-basis').textContent=`閾值 ${P.threshold.bpm} bpm${P.threshold.estimated?'（以最大心率 90% 估）':''}`;
 const withZone=acts.filter(a=>a.zone),total=withZone.reduce((n,a)=>n+a.minutes,0),missing=acts.length-withZone.length;
 if(!withZone.length)return '<p class="muted">這段期間的活動都沒有心率資料。</p>';
 return `<div class="zones">${P.zones.map((z,i)=>{const m=withZone.filter(a=>a.zone===z.key).reduce((n,a)=>n+a.minutes,0),pct=total?m/total*100:0,range=i===0?`< ${z.maxBpm}`:i===P.zones.length-1?`≥ ${P.zones[i-1].maxBpm}`:`${P.zones[i-1].maxBpm}–${z.maxBpm-1}`;return `<div class="zone-row" data-zone="${z.key}"><span class="zone-name">${esc(z.label)}<small>${range} bpm</small></span><span class="zone-bar"><svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect x="0" y="0" width="${pct.toFixed(1)}" height="10" rx="2"/></svg></span><span class="zone-val">${Math.round(m)} 分<small>${pct.toFixed(0)}%</small></span></div>`;}).join('')}</div><p class="small">依每筆活動的平均心率歸類，整筆時間計入同一區間，不是逐秒區間時間。${missing?`另有 ${missing} 筆沒有心率，未計入。`:''}</p>`;
}
function bestsPanel(bests){
 if(!bests.length)return '<p class="muted">還沒有跑步紀錄。匯入含分圈的 FIT 檔後，會顯示最快 1 公里等紀錄。</p>';
 const fmt=b=>b.kind==='pace'?`${formatPace(b.value)}<small>/km</small>`:b.kind==='distance'?`${(b.value/1000).toFixed(2)}<small>km</small>`:`${Math.floor(b.value/3600)}:${String(Math.floor(b.value%3600/60)).padStart(2,'0')}<small>時:分</small>`;
 return bests.map(b=>`<div class="best"><span>${esc(b.label)}</span><strong>${fmt(b)}</strong><em>${esc(b.date)} · ${esc(b.name)}${b.note?' · '+esc(b.note):''}</em></div>`).join('');
}
function renderPerformance(){
 const P=state.performance;if(!P)return;
 const from=perfPeriod==='all'?'0000-00-00':addDays(P.today,-(perfPeriod-1));
 const pts=P.pmc.filter(p=>p.date>=from),acts=P.activities.filter(a=>a.date>=from);
 document.querySelectorAll('[data-period]').forEach(b=>b.classList.toggle('active',String(perfPeriod)===b.dataset.period));
 const minutes=acts.reduce((n,a)=>n+a.minutes,0),km=acts.reduce((n,a)=>n+(a.distanceMeters||0),0)/1000,load=acts.reduce((n,a)=>n+a.load,0),est=acts.filter(a=>a.confidence==='low').length;
 const first=pts[0],last=pts.at(-1),weeks=pts.length/7,ramp=first&&last&&weeks>=1?(last.ctl-first.ctl)/weeks:null;
 const icon=d=>`<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
 $('#perf-kpis').innerHTML=`<div class="kpi lead" data-ic="pulse"><span>${icon('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>')}訓練時間</span><strong>${(minutes/60).toFixed(1)}<small>小時</small></strong><em>${acts.length} 筆活動</em></div><div class="kpi" data-ic="plan"><span>${icon('<path d="M4 18c3-8 13-8 16 0"/><circle cx="12" cy="10" r="2"/>')}距離</span><strong>${km.toFixed(1)}<small>km</small></strong><em>有距離的活動合計</em></div><div class="kpi" data-ic="bolt"><span>${icon('<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>')}總負荷</span><strong>${Math.round(load)}</strong><em>${est?`${est} 筆為估算`:'沒有估算值'}</em></div><div class="kpi" data-ic="target"><span>${icon('<path d="M3 17l5-5 4 3 8-8"/><path d="M15 7h5v5"/>')}體能變化</span><strong>${ramp===null?'—':(ramp>=0?'+':'')+ramp.toFixed(1)}<small>/ 週</small></strong><em>${first&&last?`CTL ${first.ctl.toFixed(1)} → ${last.ctl.toFixed(1)}`:'資料不足'}</em></div>`;
 $('#pmc-range').textContent=pts.length?`${pts[0].date} — ${pts.at(-1).date}`:'';
 $('#pmc-chart').innerHTML=P.pmc.length?`<div class="chart-scroll">${pmcChart(pts)}</div>`:'<p class="muted">匯入或登錄活動後，這裡會顯示長期走勢。</p>';
 $('#weekly-volume').innerHTML=weeklyVolumeChart(acts);
 $('#intensity').innerHTML=intensityPanel(P,acts);
 $('#bests').innerHTML=bestsPanel(P.bests);
}
document.querySelector('#performance .period-switch').addEventListener('click',e=>{const b=e.target.closest('[data-period]');if(!b||!state)return;perfPeriod=b.dataset.period==='all'?'all':Number(b.dataset.period);renderPerformance();});
let calMonth=null,calSelected=null,calWorkout=null;
const fmtMin=m=>m>=60?`${Math.floor(m/60)}h${String(Math.round(m%60)).padStart(2,'0')}`:`${Math.round(m)}′`;
function planDayMap(){return new Map([...Object.values(state.planHistory??{}).flat(),...state.plan].map(d=>[d.id,effectiveDay(d)]));}
function monthStart(ym){return ym+'-01';}
function shiftMonth(ym,n){const [y,m]=ym.split('-').map(Number),d=new Date(Date.UTC(y,m-1+n,1));return d.toISOString().slice(0,7);}
function renderCalendar(){
 if(!state)return;calMonth??=state.context.date.slice(0,7);
 const plans=planDayMap(),perf=new Map((state.performance?.activities??[]).map(a=>[a.id,a]));
 const first=monthStart(calMonth),firstDow=(new Date(first+'T12:00:00Z').getUTCDay()+6)%7;let cursor=addDays(first,-firstDow);
 const [y,m]=calMonth.split('-');$('#cal-title').textContent=`${y} 年 ${Number(m)} 月`;
 let html=['一','二','三','四','五','六','日','週合計'].map(d=>`<div class="cal-head" role="columnheader">${d}</div>`).join('');
 let monthMin=0,monthPlan=0,monthCount=0;
 for(let w=0;w<6;w++){
  if(w>0&&cursor.slice(0,7)!==calMonth)break;
  let weekMin=0,weekPlan=0,weekLoad=0;
  for(let d=0;d<7;d++,cursor=addDays(cursor,1)){
   const date=cursor,inMonth=date.slice(0,7)===calMonth,plan=plans.get(date),acts=dayActivities(date);
   const mins=acts.reduce((n,a)=>n+a.durationSeconds/60,0),load=acts.reduce((n,a)=>n+(state.load?.perActivity?.[a.id]?.score??0),0);
   weekMin+=mins;weekLoad+=load;weekPlan+=plan?.minutes??0;if(inMonth){monthMin+=mins;monthPlan+=plan?.minutes??0;monthCount+=acts.length;}
   const planChip=plan&&plan.type!=='Rest'&&plan.minutes?`<span class="cal-plan" data-type="${esc(plan.type)}">${esc(typeNames[plan.type]||plan.type)} ${fmtMin(plan.minutes)}</span>`:plan?.type==='Rest'?'<span class="cal-rest">休息</span>':'';
   const chips=acts.slice(0,2).map(a=>{const t=perf.get(a.id)?.type??'Unknown';return `<span class="cal-act" data-type="${esc(t)}">${fmtMin(a.durationSeconds/60)}${a.distanceMeters?` · ${(a.distanceMeters/1000).toFixed(1)}k`:''}</span>`;}).join('')+(acts.length>2?`<span class="cal-more">+${acts.length-2}</span>`:'');
   html+=`<button type="button" class="cal-cell${inMonth?'':' out'}${date===state.context.date?' today':''}${date===calSelected?' selected':''}" data-cal-date="${date}" aria-label="${date}${acts.length?`，${acts.length} 筆活動`:''}"><span class="cal-num">${Number(date.slice(8))}</span>${planChip}${chips}${load?`<span class="cal-load">${Math.round(load)}</span>`:''}</button>`;
  }
  html+=`<div class="cal-week"><strong>${fmtMin(weekMin)}</strong><span>計畫 ${fmtMin(weekPlan)}</span><span>負荷 ${Math.round(weekLoad)}</span></div>`;
 }
 $('#cal-grid').innerHTML=html;
 $('#cal-summary').textContent=`本月 ${monthCount} 筆活動 · 實際 ${fmtMin(monthMin)} · 計畫 ${fmtMin(monthPlan)}`;
 renderCalDay();renderWorkoutDetail();
}
function renderCalDay(){
 const panel=$('#cal-day');if(!calSelected){panel.hidden=true;return;}
 const plan=planDayMap().get(calSelected),acts=dayActivities(calSelected);
 const circuit=findCircuit(state,calSelected),session=findCircuitResult(state,calSelected);
 const planned=plan?'<p class="cal-plan-line" data-type="'+esc(plan.type)+'"><strong>'+esc(typeNames[plan.type]||plan.type)+'</strong> '+fmtMin(plan.minutes)+'</p>':'<p class="muted">這天不在任何已建立的週課表內。</p>';
 const rows=acts.map(activity=>{
  if(activity.kettlebell)return circuitButton(calSelected,'查看壺鈴結果 · '+fmtMin(activity.durationSeconds/60));
  const load=state.load?.perActivity?.[activity.id];
  const details=[fmtMin(activity.durationSeconds/60),activity.distanceMeters?(activity.distanceMeters/1000).toFixed(2)+' km':'',activity.avgHeartRate?activity.avgHeartRate+' bpm':''].filter(Boolean).join(' · ');
  return '<button type="button" class="cal-act-row" data-workout="'+esc(activity.id)+'"><span><strong>'+esc(activity.name)+'</strong><small>'+details+'</small></span><em>'+(load?'負荷 '+load.score:'')+'</em></button>';
 }).join('');
 panel.hidden=false;
 panel.innerHTML='<div class="card-title"><h2>'+calSelected+'</h2><button type="button" class="secondary" data-cal-close>關閉</button></div><div class="cal-day-grid"><div><h3>計畫</h3>'+planned+(circuit?'':renderStructure(calSelected,{open:true}))+(circuit&&!session?circuitButton(calSelected,'查看壺鈴課'):'')+'</div><div><h3>實際活動</h3>'+(rows||'<p class="muted">沒有活動紀錄。</p>')+'</div></div>';
}
function renderWorkoutDetail(){
 const panel=$('#workout-detail'),a=calWorkout&&state.activities.find(x=>x.id===calWorkout);
 if(!a){panel.hidden=true;return;}
 const sum=state.summaries[a.id],l=state.load?.perActivity?.[a.id],p=state.performance?.activities.find(x=>x.id===a.id),zone=p?.zone&&state.performance.zones.find(z=>z.key===p.zone),plan=a.planId&&planDayMap().get(a.planId);
 const metric=(label,value,sub='')=>`<div class="wd-metric"><span>${label}</span><strong>${value}</strong>${sub?`<em>${sub}</em>`:''}</div>`;
 const ratio=plan&&plan.minutes?Math.round(a.durationSeconds/60/plan.minutes*100):null;
 panel.hidden=false;
 panel.innerHTML=`<div class="card-title"><h2>${esc(a.name)}<small class="wd-sub">${esc(a.date)} · ${esc(a.sources.map(x=>x.source).join(' / '))}</small></h2><button type="button" class="secondary" data-workout-close>關閉</button></div>
<div class="wd-metrics">${metric('時間',fmtMin(a.durationSeconds/60))}${metric('距離',a.distanceMeters?`${(a.distanceMeters/1000).toFixed(2)}<small>km</small>`:'—')}${metric('平均配速',sum.pace?`${formatPace(sum.pace)}<small>/km</small>`:'—')}${metric('平均心率',a.avgHeartRate?`${a.avgHeartRate}<small>bpm</small>`:'—',zone?esc(zone.label):'')}${metric('訓練負荷',l?l.score:'—',l?`${esc(loadSourceNames[l.source]||l.source)} · ${esc(confidenceNames[l.confidence])}`:'')}</div>
${l?`<p class="small">${esc(l.method)}</p>`:''}
${a.planId?renderExecution(a.planId):''}<div class="wd-compare"><h3>計畫與實際</h3>${plan?`<div class="wd-compare-row"><span class="cal-plan" data-type="${esc(plan.type)}">${esc(typeNames[plan.type]||plan.type)} ${plan.minutes}′</span><span>→</span><span class="cal-act" data-type="${esc(p?.type??'Unknown')}">${esc(typeNames[p?.type]||'目的待確認')} ${fmtMin(a.durationSeconds/60)}</span>${ratio===null?'':`<strong>${ratio}%</strong>`}</div><p class="small">${a.trainingType==='Unknown'?'訓練目的尚未確認，請在「資料」分頁標記。':(a.trainingType===plan.type?'訓練目的與計畫相符（使用者標記）。':'訓練目的與計畫不同（使用者標記）。')}時間相同不代表訓練刺激等效。</p>`:'<p class="muted">尚未對應課表。可在「資料」分頁選擇對應日期。</p>'}</div>
${sum.laps?.length?renderLapFacts(sum.laps):'<p class="small">沒有分圈資料。匯入含分圈的 FIT 檔後會顯示每圈配速與心率。</p>'}
<p class="small">${esc(sum.uncertainties.join(' · '))}</p>
<button type="button" class="text-button" data-open-activity="${esc(a.id)}">在資料分頁查看地圖、曲線與對應設定 →</button>`;
}
document.querySelector('#calendar').addEventListener('click',e=>{
 const m=e.target.closest('[data-cal-month]');if(m){calMonth=m.dataset.calMonth==='0'?state.context.date.slice(0,7):shiftMonth(calMonth,Number(m.dataset.calMonth));renderCalendar();return;}
 const c=e.target.closest('[data-cal-date]');if(c){calSelected=c.dataset.calDate===calSelected?null:c.dataset.calDate;calWorkout=null;renderCalendar();if(calSelected)$('#cal-day').scrollIntoView?.({block:'nearest'});return;}
 const w=e.target.closest('[data-workout]');if(w){calWorkout=w.dataset.workout;renderWorkoutDetail();return;}
 if(e.target.closest('[data-cal-close]')){calSelected=null;calWorkout=null;renderCalendar();return;}
 if(e.target.closest('[data-workout-close]')){calWorkout=null;renderWorkoutDetail();return;}
});
function settings(){
 const context={...state.context,...formValue('#context-form')};
 if(context.date!==state.context.date)delete context.trainingIntent;
 return {profile:{...state.profile,...formValue('#profile-form')},context};
}

function renderCheckIn(){
 const date=planWeekDate('today');
 const context=state.context;
 const sameDay=context.date===date;
 const plans=[...state.plan,...Object.values(state.planHistory??{}).flat()];
 const today=plans.find(day=>day.id===date);
 fill('#context-form',sameDay?context:{
  ...context,date,minutes:today?.minutes??45,location:'',sleep:'',feeling:'',weather:'',motivation:'',
 });
 $('#daily-check-in-status').textContent=sameDay&&context.trainingIntent
  ? context.trainingIntent==='follow'?'今天已確認照原計畫。':'今天已記錄想調整課表。'
  : '';
}
function planChanges(before,after){
 const changes=after.flatMap((day,index)=>{
  const previous=before[index];
  if(day.type===previous.type&&day.minutes===previous.minutes)return [];
  return [`<li><time datetime="${esc(day.id)}">${esc(day.id)}</time>
   <span>${esc(previous.type)} · ${previous.minutes} 分</span>
   <strong>${esc(day.type)} · ${day.minutes} 分</strong></li>`];
 });
 return changes.length?`<ul class="plan-changes"><li class="plan-changes-heading"><span>日期</span><span>原課表</span><span>調整後</span></li>${changes.join('')}</ul>`
  :'<p class="small">課程類型與分鐘數相同。</p>';
}

function planDiff(recommendation){
 if(!recommendation.proposedPlan)return '';
 const {status,planBefore,proposedPlan,id}=recommendation;
 const label=status==='accepted'?'已套用':status==='rejected'?'已保留原課表':'待確認';
 const minutes=plan=>plan.reduce((sum,day)=>sum+day.minutes,0);
 const quality=plan=>plan.filter(day=>['Interval','Tempo'].includes(day.type)).length;
 return `<section class="proposal">
  <div class="proposal-heading"><h3>課表調整</h3><span class="status-pill ${status==='accepted'?'is-linked':''}">${label}</span></div>
  ${planChanges(planBefore,proposedPlan)}
  <p class="small">整週 ${minutes(planBefore)} → ${minutes(proposedPlan)} 分鐘 · 品質課 ${quality(planBefore)} → ${quality(proposedPlan)} 次</p>
  ${status==='pending'?`<div class="actions"><button type="button" class="primary" data-decision="accepted" data-id="${esc(id)}">套用新課表</button><button type="button" class="secondary" data-decision="rejected" data-id="${esc(id)}">保留原課表</button></div>`:''}
 </section>`;
}

function recommendationDetails(recommendation){
 const context=recommendation.context;
 return `<details class="coach-details"><summary>理由、備案與限制</summary>
  <p><strong>理由</strong><br>${esc(recommendation.why)}</p>
  <p><strong>備案</strong><br>${esc(recommendation.planB)}</p>
  ${recommendation.uncertainties.length?`<ul>${recommendation.uncertainties.map(item=>`<li>${esc(item)}</li>`).join('')}</ul>`:''}
  ${context?`<p class="small">${esc(context.date)} · 可用 ${esc(context.minutes)} 分鐘${context.equipment?` · ${esc(context.equipment)}`:''}</p>`:''}
 </details>`;
}

function renderJournal(){
 const filter=$('#journal-filter').value;
 const labels={morning:'訓練調整',chat:'教練對話',workout:'活動分析'};
 const format=new Intl.DateTimeFormat('zh-TW',{timeZone:state.context.timezone,dateStyle:'medium',timeStyle:'short'});
 const recommendations=filter==='revisions'?[]:state.recommendations.map(r=>({
  at:r.at,html:`<article class="card journal-entry"><div class="journal-meta"><strong>${labels[r.kind]??'教練建議'}</strong>
   <time datetime="${esc(r.at)}">${esc(format.format(new Date(r.at)))}</time></div>
   <p>${esc(r.text)}</p>${planDiff(r)}${recommendationDetails(r)}</article>`,
 }));
 const revisions=filter==='recommendations'?[]:state.revisions.map(r=>({
  at:r.at,html:`<article class="card journal-entry"><div class="journal-meta"><strong>課表變更</strong>
   <time datetime="${esc(r.at)}">${esc(format.format(new Date(r.at)))}</time></div>
   <p>${esc(r.reason)}</p>${Array.isArray(r.before)&&Array.isArray(r.after)?`<details><summary>查看變更前後</summary>${planChanges(r.before,r.after)}</details>`:''}</article>`,
 }));
 $('#journal-items').innerHTML=[...recommendations,...revisions].sort((a,b)=>b.at.localeCompare(a.at)).map(entry=>entry.html).join('')
  ||'<article class="card empty-state"><p>這個分類還沒有紀錄。</p></article>';
}

function focusRecommendation(){
 showPage('coach');
 const card=$('#recommendation');
 card.scrollIntoView({block:'start'});
 card.focus({preventScroll:true});
}

$('#journal-filter').addEventListener('change',()=>{if(state)renderJournal();});
function renderAthlete(){
 const athlete=state.athlete;
 fill('#athlete-form',{maxHeartRate:athlete.maxHeartRate??'',restingHeartRate:athlete.restingHeartRate??'',lthr:athlete.lthr??'',thresholdPace:athlete.thresholdPaceSecPerKm?formatPace(athlete.thresholdPaceSecPerKm):'',ftp:athlete.ftp??'',weightKg:athlete.weightKg??'',bikeLthr:athlete.bikeLthr??''});
}
const intervalsFields=[['lthr','跑步乳酸閾值心率','bpm'],['maxHeartRate','最大心率','bpm'],['thresholdPaceSecPerKm','臨界配速','/km'],['bikeLthr','騎車閾值心率','bpm'],['ftp','FTP','W'],['restingHeartRate','安靜心率','bpm'],['weightKg','體重','kg']];
const formKey=k=>k==='thresholdPaceSecPerKm'?'thresholdPace':k;
const intervalsValues=t=>({...t,thresholdPaceSecPerKm:t.thresholdPaceSecPerKm??t.criticalPace?.secPerKm??null});
function renderCalibration(){
 const c=state.calibration,box=$('#calibration-card');
 if(!c){box.hidden=true;return;}
 box.hidden=false;
 const head='<div class="card-title"><h2>跑後校正</h2><span>R17</span></div>';
 if(c.missing){box.innerHTML=head+`<p class="muted">${c.missing==='hr'?'需要乳酸閾值心率或最大心率，才能挑出輕鬆跑。':'需要臨界配速，才能預測路線時間。'}</p>`;return;}
 const pct=Math.round((c.factor-1)*1000)/10;
 const summary=c.active?`<p class="calibration-factor"><strong>${pct>0?'慢':pct<0?'快':'持平'} ${Math.abs(pct)}%</strong>根據 ${c.n} 次穩定輕鬆跑，你在這些路線上${pct>0?'比模型慢':pct<0?'比模型快':'和模型一致'}；推薦路線的配速已${pct===0?'不需':''}調整。</p>`
  :`<p class="muted">累積中：${c.n}/${c.minSamples} 次符合條件的輕鬆跑${c.raw!==null?`（目前比值 ${c.raw}）`:''}，滿 ${c.minSamples} 次才開始套用。</p>`;
 const rows=c.samples.map(x=>`<tr><td>${esc(x.date)}</td><td>${esc(x.name)}</td><td>${x.avgHeartRate}</td><td>${Math.round(x.actualSeconds/60)}／${Math.round(x.predictedSeconds/60)} 分</td><td>${x.ratio}</td><td>${x.heatIncluded?`WBGT ${x.wbgt}`:'未含天氣'}</td></tr>`).join('');
 const table=c.samples.length?`<div class="table-wrap"><table class="calibration-table"><thead><tr><th>日期</th><th>路線</th><th>平均心率</th><th>實際／預測</th><th>比值</th><th>熱</th></tr></thead><tbody>${rows}</tbody></table></div>`:'';
 const weather=c.weatherPending&&!state.demo?`<button type="button" class="secondary" data-calibration-weather>讀取當天天氣（還有 ${c.weatherPending} 筆）</button>`:'';
 box.innerHTML=head+summary+table+weather+`<p class="small">條件：路線庫中的跑步、至少 20 分鐘、平均心率 ${c.band[0]}–${c.band[1]} bpm（閾值的 85–90%）、熱身後心率變異 ≤ 8%。比值＝實際時間 ÷ 依坡度與當天熱度預測的時間；每筆新跑步佔 20%，限制在 0.85–1.15。</p>`;
}
document.addEventListener('click',e=>{if(!e.target.closest('[data-calibration-weather]'))return;action(async()=>{const r=await api('calibration-weather',{});state=r;render();const w=r.calibrationWeather;notice(w.error?`已讀取 ${w.added} 筆；${w.error}`:`已讀取 ${w.added} 筆當天天氣${w.remaining?`，還有 ${w.remaining} 筆`:''}。`);});});
function renderIntervalsThresholds(){
 const raw=state.intervalsAthlete,box=$('#intervals-thresholds');
 if(!raw){box.innerHTML='';return;}
 const t=intervalsValues(raw);
 const rows=intervalsFields.filter(([k])=>t[k]!==null&&t[k]!==undefined).map(([k,label,unit])=>{const v=k==='thresholdPaceSecPerKm'?formatPace(t[k]):t[k];const same=state.athlete[k]===t[k];return `<li${same?' data-same':''}><span>${esc(label)}</span><b>${esc(v)} ${unit}</b>${same?'<em>已相同</em>':''}</li>`;}).join('');
 const missing=raw.thresholdPaceSecPerKm?'':raw.criticalPace?`<p class="small">臨界配速取自 intervals.icu 依你近 ${raw.criticalPace.days??365} 天最佳成績擬合的臨界速度（CS）模型${raw.criticalPace.dPrimeMeters?`，D′ ${raw.criticalPace.dPrimeMeters} m`:''}。</p>`:'<p class="small">intervals.icu 沒有跑步臨界配速，請自行填寫（路線推薦需要它）。</p>';
 box.innerHTML=`<div class="intervals-thresholds"><h3>intervals.icu 的設定</h3><ul>${rows}</ul>${missing}<button type="button" class="secondary" data-apply-intervals-thresholds>帶入表單</button><p class="small">帶入後檢查一下，再按「儲存訓練閾值」。</p></div>`;
}
document.addEventListener('click',e=>{if(!e.target.closest('[data-apply-intervals-thresholds]'))return;const t=intervalsValues(state.intervalsAthlete),form=$('#athlete-form');for(const [k] of intervalsFields){if(t[k]===null||t[k]===undefined)continue;const input=form.elements[formKey(k)];if(input)input.value=k==='thresholdPaceSecPerKm'?formatPace(t[k]):t[k];}form.elements.lthr?.focus();notice('已帶入 intervals.icu 的設定，確認後按「儲存訓練閾值」。');});

const goalMetrics={performance:[['ctl','體能 CTL（自動）'],['thresholdPace','臨界配速（自動，分:秒/km）'],['weeklyMinutes','近 4 週平均每週分鐘（自動）'],['custom','自訂指標（手動更新）']],body:[['weightKg','體重 kg（自動，來自訓練閾值）'],['custom','自訂指標（手動更新）']]};
const goalTypeNames={event:'賽事',performance:'表現',body:'體重',consistency:'規律性'};
const priorityNames={high:'高',medium:'中',low:'低'};
const goalMetricNotes={ctl:'目前值由訓練負荷自動計算（42 天體能）。',thresholdPace:'目前值讀取「我」頁的臨界配速；數字越小越快。',weeklyMinutes:'目前值為近 4 個完整週的平均訓練分鐘，含壺鈴課。',weightKg:'目前值讀取「我」頁訓練閾值的體重。',custom:'自訂指標不會自動更新，請在編輯時填目前值。'};
let goalEditing=null;
function parseClock(text){if(!text)return null;const parts=text.trim().split(':');if(parts.length<2||parts.length>3||parts.some(p=>!/^\d+$/.test(p)))throw Error('完賽時間請用「時:分:秒」，例如 3:59:00');const [h,m,sec]=parts.length===3?parts.map(Number):[0,...parts.map(Number)];if(m>59||sec>59)throw Error('完賽時間的分與秒需小於 60');return h*3600+m*60+sec;}
function formatClock(sec){const h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),s=Math.round(sec%60);return `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;}
function goalValue(goal,v){if(v===null||v===undefined)return '—';if(goal.metric==='thresholdPace')return `${formatPace(v)}<small>/km</small>`;return `${Number(v.toFixed?v.toFixed(1):v).toString().replace(/\.0$/,'')}${goal.unit?`<small>${esc(goal.unit)}</small>`:''}`;}
function goalBar(ratio){const pct=Math.round((ratio??0)*100);return `<div class="goal-bar" role="img" aria-label="進度 ${pct}%"><svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><rect class="track" width="100" height="8"/><rect class="fill" width="${pct}" height="8"/></svg></div>`;}
function countdown(p){if(p.daysLeft===null)return '';if(p.daysLeft<0)return `<span class="goal-due past">已過 ${-p.daysLeft} 天</span>`;if(p.daysLeft===0)return '<span class="goal-due soon">就是今天</span>';return `<span class="goal-due${p.daysLeft<=14?' soon':''}">還有 ${p.daysLeft} 天</span>`;}
function goalBody(g){
 const p=g.progress;
 if(p.kind==='event')return `<div class="goal-figure"><strong>${p.daysLeft===null?'—':Math.max(0,p.daysLeft)}<small>天</small></strong><em>${p.daysLeft>=7?`約 ${p.weeksLeft} 週`:'比賽週'}</em></div><p class="goal-line">${g.distanceKm?`${g.distanceKm} km`:'距離未填'}${g.targetTimeSeconds?` · 目標 ${formatClock(g.targetTimeSeconds)}`:''}</p><p class="goal-line">${p.ctl===null?'還沒有活動紀錄，無法顯示目前體能。':`目前體能 ${p.ctl.toFixed(1)} · 狀態 ${(p.tsb>0?'+':'')+p.tsb.toFixed(1)}`}</p>`;
 if(p.kind==='consistency')return `<div class="goal-figure"><strong>${p.thisWeek}<small>/ ${g.sessionsPerWeek} 次</small></strong><em>本週</em></div>${goalBar(p.ratio)}<p class="goal-line">近 ${p.weeksChecked} 週有 ${p.weeksMet} 週達標</p>`;
 return `<div class="goal-figure"><strong>${goalValue(g,p.current)}</strong><em>${p.ratio===null?'尚無目前值':`${Math.round(p.ratio*100)}%`}</em></div>${goalBar(p.ratio)}<p class="goal-line">起始 ${goalValue(g,g.startValue)} → 目標 ${goalValue(g,g.targetValue)}</p>`;
}
function goalCard(g){
 const active=g.status==='active';
 return `<article class="goal-card" data-goal-type="${esc(g.type)}" data-status="${esc(g.status)}"><div class="goal-head"><span class="goal-kind">${esc(goalTypeNames[g.type])}</span><span class="goal-priority" data-priority="${esc(g.priority)}">優先 ${priorityNames[g.priority]}</span>${g.id===state.goalsView.primaryId?'<span class="goal-primary">主要目標</span>':''}</div><h3>${esc(g.title)}</h3><p class="goal-date">${g.targetDate?esc(g.targetDate):'沒有截止日'} ${active?countdown(g.progress):`<span class="goal-due">${g.status==='completed'?'已完成':'已封存'}</span>`}</p>${goalBody(g)}${g.description?`<p class="goal-desc">${esc(g.description)}</p>`:''}<p class="goal-source">資料來源：${esc(g.progress.source)}</p><div class="goal-actions"><button type="button" class="secondary" data-goal-edit="${esc(g.id)}">編輯</button>${active?`<button type="button" class="secondary" data-goal-status="completed" data-goal-id="${esc(g.id)}">標記完成</button><button type="button" class="secondary" data-goal-status="archived" data-goal-id="${esc(g.id)}">封存</button>`:`<button type="button" class="secondary" data-goal-status="active" data-goal-id="${esc(g.id)}">重新啟用</button>`}<button type="button" class="danger" data-goal-delete="${esc(g.id)}">刪除</button></div></article>`;
}
function renderGoals(){
 const view=state.goalsView??{goals:[],primaryId:null},active=view.goals.filter(g=>g.status==='active'),rest=view.goals.filter(g=>g.status!=='active');
 $('#goal-list').innerHTML=active.length?active.map(goalCard).join(''):`<div class="goal-empty"><p>還沒有進行中的目標。</p><p class="small">先設定一個：例如下一場比賽、想達到的臨界配速，或每週訓練幾次。</p></div>`;
 $('#goal-archive').hidden=!rest.length;$('#goal-archive-list').innerHTML=rest.map(goalCard).join('');
 const primary=view.goals.find(g=>g.id===view.primaryId),strip=$('#primary-goal');
 if(!primary){strip.innerHTML=`<button type="button" class="primary-goal-empty" data-tab="goals">設定一個目標，讓教練知道你在準備什麼 →</button>`;return;}
 const p=primary.progress,figure=p.kind==='event'?`${Math.max(0,p.daysLeft)} 天`:p.kind==='consistency'?`本週 ${p.thisWeek}/${primary.sessionsPerWeek} 次`:p.ratio===null?'尚無目前值':`${Math.round(p.ratio*100)}%`;
 strip.innerHTML=`<button type="button" class="primary-goal-card" data-tab="goals" data-goal-type="${esc(primary.type)}"><span class="goal-kind">主要目標 · ${esc(goalTypeNames[primary.type])}</span><strong>${esc(primary.title)}</strong><span class="primary-goal-figure">${figure}</span>${primary.targetDate?`<span class="primary-goal-date">${esc(primary.targetDate)}</span>`:''}${p.kind!=='event'?goalBar(p.ratio):''}</button>`;
}
function goalFormSync(){
 const f=$('#goal-form'),type=f.elements.type.value,metricSel=f.elements.metric;
 if(goalMetrics[type]){const keep=metricSel.value;metricSel.innerHTML=goalMetrics[type].map(([v,l])=>`<option value="${v}">${esc(l)}</option>`).join('');metricSel.value=goalMetrics[type].some(([v])=>v===keep)?keep:goalMetrics[type][0][0];}
 const metric=goalMetrics[type]?metricSel.value:null;
 f.querySelectorAll('[data-show]').forEach(el=>{const tokens=el.dataset.show.split(' ');el.hidden=!(tokens.includes(type)||(tokens.includes('custom')&&metric==='custom'));});
 f.querySelectorAll('.goal-type').forEach(el=>el.classList.toggle('active',el.dataset.goalType===type));
 const pace=metric==='thresholdPace';for(const name of ['startValue','targetValue'])f.elements[name].placeholder=pace?'例如 5:00':'';
 $('#goal-metric-note').textContent=metric?goalMetricNotes[metric]:type==='consistency'?'每筆活動與每堂壺鈴課各算一次；同一堂壺鈴課的裝置紀錄不重複計算。':'賽事目標會顯示倒數，以及當下的體能與狀態。';
}
function goalAutoValue(metric){const a=state.athlete||{};if(metric==='ctl')return state.load?.today?Math.round(state.load.today.ctl*10)/10:null;if(metric==='thresholdPace')return a.thresholdPaceSecPerKm||null;if(metric==='weightKg')return a.weightKg||null;return null;}
function openGoalEditor(goal=null){
 goalEditing=goal?.id??null;const f=$('#goal-form');f.reset();$('#goal-form-title').textContent=goal?'編輯目標':'新增目標';
 f.querySelectorAll('input[name=type]').forEach(r=>{r.checked=r.value===(goal?.type??'event');r.disabled=Boolean(goal);});
 goalFormSync();
 if(goal){const pace=goal.metric==='thresholdPace',val=v=>v===null||v===undefined?'':pace?formatPace(v):v;fill('#goal-form',{title:goal.title,priority:goal.priority,targetDate:goal.targetDate??'',description:goal.description??'',distanceKm:goal.distanceKm??'',targetTime:goal.targetTimeSeconds?formatClock(goal.targetTimeSeconds):'',sessionsPerWeek:goal.sessionsPerWeek??'',unit:goal.unit??'',startValue:val(goal.startValue),targetValue:val(goal.targetValue),currentValue:val(goal.currentValue)});if(goal.metric){f.elements.metric.value=goal.metric;goalFormSync();}}
 if(!goal){const m=goalMetrics[f.elements.type.value]?f.elements.metric.value:null,auto=m?goalAutoValue(m):null;if(auto!==null)f.elements.startValue.value=m==='thresholdPace'?formatPace(auto):auto;}
 $('#goal-editor').hidden=false;f.elements.title.focus();
}
function readGoalForm(){
 const f=$('#goal-form'),v=formValue('#goal-form'),type=goalEditing?state.goals.find(g=>g.id===goalEditing).type:v.type,existing=goalEditing&&state.goals.find(g=>g.id===goalEditing);
 const goal={...(existing??{}),type,title:v.title,priority:v.priority,targetDate:v.targetDate||null,description:v.description};
 delete goal.progress;
 if(type==='event'){goal.distanceKm=v.distanceKm||null;goal.targetTimeSeconds=parseClock(v.targetTime);}
 else if(type==='consistency')goal.sessionsPerWeek=v.sessionsPerWeek;
 else{goal.metric=f.elements.metric.value;const read=x=>goal.metric==='thresholdPace'?parsePace(x):(x===''?null:x);goal.unit=v.unit;goal.startValue=read(v.startValue);goal.targetValue=read(v.targetValue);goal.currentValue=goal.metric==='custom'?read(v.currentValue):null;}
 return goal;
}
$('#goal-new').addEventListener('click',()=>openGoalEditor());
$('#goal-cancel').addEventListener('click',()=>{$('#goal-editor').hidden=true;goalEditing=null;});
$('#goal-form').addEventListener('change',e=>{
 if(e.target.name!=='type'&&e.target.name!=='metric')return;
 goalFormSync();
 if(goalEditing)return;
 // New goals start from the athlete's current value when AIAC can read it.
 const f=$('#goal-form'),metric=goalMetrics[f.elements.type.value]?f.elements.metric.value:null,auto=metric?goalAutoValue(metric):null;
 f.elements.startValue.value=auto===null?'':metric==='thresholdPace'?formatPace(auto):auto;
});
$('#goal-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{const goal=readGoalForm();state=await api('goal',{action:'save',goal});goalEditing=null;$('#goal-editor').hidden=true;render();notice('目標已保存。');});});
document.querySelector('#goals').addEventListener('click',e=>{
 const edit=e.target.closest('[data-goal-edit]');if(edit){openGoalEditor(state.goals.find(g=>g.id===edit.dataset.goalEdit));$('#goal-editor').scrollIntoView?.({block:'start'});return;}
 const st=e.target.closest('[data-goal-status]');if(st){const g={...state.goals.find(x=>x.id===st.dataset.goalId),status:st.dataset.goalStatus};action(async()=>{state=await api('goal',{action:'save',goal:g});render();notice(g.status==='completed'?'恭喜！目標已標記完成。':g.status==='archived'?'目標已封存。':'目標已重新啟用。');});return;}
 const del=e.target.closest('[data-goal-delete]');if(del){const g=state.goals.find(x=>x.id===del.dataset.goalDelete);if(!window.confirm(`確定刪除「${g.title}」？刪除後無法復原。`))return;action(async()=>{state=await api('goal',{action:'delete',id:g.id});render();notice('目標已刪除。');});}
});
const blockNames={base:'基礎期',build:'強化期',taper:'減量期',race:'比賽週'};
let tpPreview=null,tpSettings=null;
function tpWeekEnd(monday){return addDays(monday,6);}
function tpBlocksBar(blocks,total){let x=0;return `<svg class="tp-blocks" viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label="${blocks.map(b=>`${blockNames[b.type]} ${b.weeks} 週`).join('、')}">${blocks.map(b=>{const w=b.weeks/total*100,r=`<rect data-block="${b.type}" x="${x.toFixed(2)}" y="0" width="${Math.max(0,w-.4).toFixed(2)}" height="10"><title>${blockNames[b.type]} ${b.weeks} 週</title></rect>`;x+=w;return r;}).join('')}</svg><div class="chart-legend">${blocks.map(b=>`<span><i data-block="${b.type}"></i>${blockNames[b.type]} ${b.weeks} 週</span>`).join('')}</div>`;}
function tpWeeksChart(weeks,currentMonday){
 const W=720,H=200,L=40,R=8,T=12,B=26,pw=W-L-R,ph=H-T-B,top=Math.max(60,Math.ceil(Math.max(...weeks.map(w=>Math.max(w.targetMinutes,w.plannedMinutes)))/60)*60),slot=pw/weeks.length,bw=Math.min(28,slot*.62),y=v=>T+ph-v/top*ph,every=Math.ceil(weeks.length/12);
 return `<svg class="tp-weeks" viewBox="0 0 ${W} ${H}" role="img" aria-label="每週目標分鐘">${[0,top/2,top].map(v=>`<line class="grid" x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L-6}" y="${y(v)+4}" text-anchor="end">${v}</text>`).join('')}${weeks.map((w,i)=>{const x=L+i*slot+(slot-bw)/2;return `<rect class="target" x="${x.toFixed(1)}" y="${y(w.targetMinutes).toFixed(1)}" width="${bw.toFixed(1)}" height="${(w.targetMinutes/top*ph).toFixed(1)}"/><rect class="planned${w.isRecovery?' recovery':''}" data-block="${w.block}" x="${(x+bw*.18).toFixed(1)}" y="${y(w.plannedMinutes).toFixed(1)}" width="${(bw*.64).toFixed(1)}" height="${(w.plannedMinutes/top*ph).toFixed(1)}"><title>第 ${i+1} 週 ${w.weekStart} · ${blockNames[w.block]}${w.isRecovery?' · 恢復週':''} · 目標 ${w.targetMinutes} 分 · 排入 ${w.plannedMinutes} 分</title></rect>${i%every===0||i===weeks.length-1?`<text class="axis${w.weekStart===currentMonday?' today':''}" x="${(x+bw/2).toFixed(1)}" y="${H-8}" text-anchor="middle">${i+1}</text>`:''}`;}).join('')}</svg><div class="chart-legend"><span><i class="planned-outline"></i>週目標</span><span><i data-block="build"></i>實際排入（顏色＝區塊，淡色＝恢復週）</span></div>`;
}
function tpDays(days){return `<div class="tp-days">${days.map((d,i)=>`<span class="tp-day" data-type="${esc(d.type)}"><b>${'一二三四五六日'[i]}</b>${d.minutes||d.type==='Long Run'?`${esc(typeNames[d.type]||d.type)} ${d.minutes}′`:'休息'}</span>`).join('')}</div>`;}
function renderTrainingPlan(){
 const st=state.planStatus,plans=state.trainingPlans??[];
 $('#tp-status').innerHTML=st?`<div class="tp-active"><span class="goal-kind">執行中</span><strong>${esc(st.name)}</strong>${st.week?`<span>第 ${st.week.number} / ${st.week.of} 週 · <b data-block="${st.week.block}">${esc(st.week.blockName)}</b>${st.week.isRecovery?' · 恢復週':''} · 本週目標 ${st.week.targetMinutes} 分鐘</span>`:st.finished?'<span>計畫已結束，可以建立下一個計畫。</span>':'<span>計畫尚未開始。</span>'}</div>`:'<p class="muted">目前沒有執行中的訓練計畫。建立後會寫入未來幾週的課表，你仍可逐週手動調整。</p>';
 $('#tp-list').innerHTML=plans.length?plans.map(p=>{const first=p.weeks[0].weekStart,last=tpWeekEnd(p.weeks.at(-1).weekStart),goal=p.settings.goalId&&state.goals.find(g=>g.id===p.settings.goalId);return `<div class="tp-item" data-status="${esc(p.status)}"><div><strong>${esc(p.settings.name)}</strong><span class="tp-chip" data-status="${esc(p.status)}">${{active:'執行中',replaced:'已被取代',archived:'已封存'}[p.status]}</span><small>${first} — ${last} · ${p.weeks.length} 週 · 每週 ${p.settings.daysPerWeek} 天 · 目標 ${p.settings.weeklyMinutes} 分${goal?` · 目標：${esc(goal.title)}`:''}</small>${tpBlocksBar(p.blocks,p.weeks.length)}</div><div class="actions"><button type="button" class="secondary" data-tp-reuse="${esc(p.id)}">用此設定重新產生</button>${p.status==='active'?`<button type="button" class="secondary" data-tp-archive="${esc(p.id)}">封存</button>`:''}</div></div>`;}).join(''):'<p class="muted">還沒有建立過訓練計畫。</p>';
}
function tpGoalOptions(selected){const goals=(state.goals??[]).filter(g=>g.status==='active');return `<option value="">不綁定目標</option>`+goals.map(g=>`<option value="${esc(g.id)}" ${g.id===selected?'selected':''}>${esc(g.title)}${g.type==='event'&&g.targetDate?`（${g.targetDate}）`:''}</option>`).join('');}
function tpSyncForm(){const f=$('#tp-form'),goal=(state.goals??[]).find(g=>g.id===f.elements.goalId.value),event=goal?.type==='event'&&goal.targetDate;f.elements.weeks.disabled=Boolean(event);$('#tp-weeks-note').textContent=event?`依比賽日 ${goal.targetDate} 自動計算`:'';}
function openTrainingPlanForm(settings={}){
 const f=$('#tp-form');f.reset();f.elements.goalId.innerHTML=tpGoalOptions(settings.goalId??state.goalsView?.goals.find(g=>g.status==='active'&&g.type==='event')?.id);
 fill('#tp-form',{name:settings.name??'',startDate:state.context.date,weeks:settings.weeks??12,weeklyMinutes:settings.weeklyMinutes??state.profile.weeklyMinutes??240,daysPerWeek:settings.daysPerWeek??4,longRunDay:settings.longRunDay??5,qualityPerWeek:settings.qualityPerWeek??1,recoveryRhythm:settings.recoveryRhythm??4});
 tpSyncForm();f.hidden=false;$('#tp-preview').hidden=true;tpPreview=null;f.elements.name.focus();
}
function readTpForm(){const v=formValue('#tp-form');return {name:v.name,goalId:v.goalId||null,startDate:v.startDate,weeks:v.weeks===undefined?undefined:Number(v.weeks),weeklyMinutes:Number(v.weeklyMinutes),daysPerWeek:Number(v.daysPerWeek),longRunDay:Number(v.longRunDay),qualityPerWeek:Number(v.qualityPerWeek),recoveryRhythm:Number(v.recoveryRhythm)};}
function renderTpPreview(p){
 const reasons={};for(const x of p.apply.skipped)reasons[x.reason]=(reasons[x.reason]||0)+1;
 const goal=p.settings.goalId&&state.goals.find(g=>g.id===p.settings.goalId),capped=goal?.targetTimeSeconds&&goal.targetTimeSeconds/60>180;
 $('#tp-preview').innerHTML=`<h3>預覽：${esc(p.settings.name)}</h3><p class="small">${p.weeks[0].weekStart} — ${tpWeekEnd(p.weeks.at(-1).weekStart)} · ${p.weeks.length} 週。${p.rampBaseMinutes>=p.settings.weeklyMinutes?`近 4 週平均每週 ${p.recentWeeklyAvgMinutes} 分鐘，目標 ${p.settings.weeklyMinutes} 分鐘在安全增幅內，負荷週直接採用。`:`近 4 週平均每週 ${p.recentWeeklyAvgMinutes} 分鐘，為避免訓練量暴增，第一個負荷週最多 ${p.rampBaseMinutes} 分鐘，之後每週最多增加 10%，直到 ${p.settings.weeklyMinutes} 分鐘。`}</p>${tpBlocksBar(p.blocks,p.weeks.length)}<div class="chart-scroll">${tpWeeksChart(p.weeks,p.weeks[0].weekStart)}</div><h4>前兩週</h4>${p.weeks.slice(0,2).map((w,i)=>`<p class="tp-week-label">第 ${i+1} 週 · ${w.weekStart} · ${blockNames[w.block]}${w.isRecovery?' · 恢復週':''} · 目標 ${w.targetMinutes} 分 · 排入 ${w.plannedMinutes} 分</p>${tpDays(w.days)}`).join('')}${p.weeks.at(-1).block==='race'?`<h4>比賽週</h4>${tpDays(p.weeks.at(-1).days)}${capped?'<p class="small">課表每天上限 180 分鐘，比賽日以 180 分鐘表示。</p>':''}`:''}<div class="tp-apply"><p>套用後會寫入 <strong>${p.apply.written}</strong> 天${p.apply.skipped.length?`，保留 ${p.apply.skipped.length} 天不變（${Object.entries(reasons).map(([r,n])=>`${r} ${n} 天`).join('、')}）`:''}。${state.planStatus?`目前的計畫「${esc(state.planStatus.name)}」會標記為已被取代。`:''}排入分鐘少於目標，表示訓練天數不足以排滿，不會硬塞課。</p><div class="actions"><button type="button" class="primary" id="tp-apply">套用到課表</button><button type="button" class="secondary" id="tp-adjust">調整設定</button></div></div>`;
 $('#tp-preview').hidden=false;
}
$('#tp-new').addEventListener('click',()=>openTrainingPlanForm());
$('#tp-cancel').addEventListener('click',()=>{$('#tp-form').hidden=true;$('#tp-preview').hidden=true;tpPreview=null;});
$('#tp-form').addEventListener('change',e=>{if(e.target.name==='goalId')tpSyncForm();});
$('#tp-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{tpSettings=readTpForm();const r=await api('training-plan',{action:'preview',settings:tpSettings});tpPreview=r.preview;$('#tp-form').hidden=true;renderTpPreview(tpPreview);notice('已產生預覽，確認後才會寫入課表。');});});
document.querySelector('#plan').addEventListener('click',e=>{
 if(e.target.closest('#tp-adjust')){$('#tp-form').hidden=false;$('#tp-preview').hidden=true;return;}
 if(e.target.closest('#tp-apply')){action(async()=>{state=await api('training-plan',{action:'apply',settings:tpSettings});tpPreview=null;$('#tp-preview').hidden=true;render();notice(`已套用「${state.planStatus?.name??'訓練計畫'}」，課表已更新，修改紀錄已保存。`);});return;}
 const reuse=e.target.closest('[data-tp-reuse]');if(reuse){const p=state.trainingPlans.find(x=>x.id===reuse.dataset.tpReuse);openTrainingPlanForm(p.settings);$('#tp-form').scrollIntoView?.({block:'start'});return;}
 const arc=e.target.closest('[data-tp-archive]');if(arc){if(!window.confirm('封存後不再顯示為執行中；已寫入課表的內容不會被刪除。確定封存？'))return;action(async()=>{state=await api('training-plan',{action:'archive',id:arc.dataset.tpArchive});render();notice('計畫已封存，課表內容保留。');});}
});
const stepTypeNames={warmup:'暖身',active:'主課',rest:'恢復',cooldown:'緩和'};
function fmtTarget(t){if(!t)return '';if(t.kind==='pace')return `${formatPace(t.low)}–${formatPace(t.high)} /km`;if(t.kind==='hr')return `${t.low}–${t.high} bpm`;return `RPE ${t.low}–${t.high}`;}
function fmtStepMin(sec){const m=sec/60;return Number.isInteger(m)?`${m}′`:`${m.toFixed(1)}′`;}
function flatSteps(steps){return steps.flatMap(s=>s.type==='repeat'?Array.from({length:s.reps},()=>s.steps).flat():[s]);}
function structureTimeline(st){const flat=flatSteps(st.steps);let x=0;return `<svg class="st-timeline" viewBox="0 0 ${st.totalSeconds} 10" preserveAspectRatio="none" aria-hidden="true">${flat.map(s=>{const r=`<rect data-intensity="${s.intensity}" x="${x}" y="${s.intensity==='interval'?0:s.intensity==='tempo'?2:s.intensity==='easy'?4:6}" width="${Math.max(1,s.durationSeconds-st.totalSeconds*.002)}" height="${s.intensity==='interval'?10:s.intensity==='tempo'?8:s.intensity==='easy'?6:4}"/>`;x+=s.durationSeconds;return r;}).join('')}</svg>`;}
function structureSteps(st){return `<ol class="st-steps">${st.steps.map(s=>s.type==='repeat'?`<li class="st-repeat"><strong>${s.reps} 組</strong><ol>${s.steps.map(c=>`<li data-intensity="${c.intensity}"><span>${fmtStepMin(c.durationSeconds)}</span><b>${esc(c.label)}</b><em>${esc(fmtTarget(c.target))}</em></li>`).join('')}</ol></li>`:`<li data-intensity="${s.intensity}"><span>${fmtStepMin(s.durationSeconds)}</span><b>${esc(s.label)}</b><em>${esc(fmtTarget(s.target))}</em>${s.note?`<small>${esc(s.note)}</small>`:''}</li>`).join('')}</ol>`;}
function renderStructure(date,{open=false,summary='課表內容'}={}){const st=state.workouts?.structures?.[date];if(!st)return '';return `<details class="structure"${open?' open':''}><summary>${summary}<span>${st.plannedMinutes} 分鐘 · ${esc(st.basis.note)}</span></summary>${structureTimeline(st)}${structureSteps(st)}</details>`;}
const checkWords={in:'在目標內',above:'高於目標',below:'低於目標',faster:'比目標快',slower:'比目標慢',unknown:'無法比對'};
function renderExecution(date){const c=state.workouts?.checks?.[date];if(!c)return '';return `<div class="st-check"><h3>執行比對</h3><p><strong>${c.actualMinutes}</strong> / ${c.plannedMinutes} 分鐘（${c.timeRatio}%）</p>${c.checks.map(k=>`<p class="st-check-row" data-result="${k.result}"><span>${esc(k.metric)}</span><b>${k.value===null?'—':k.of!==undefined?`${k.value} / ${k.of} 組（共 ${k.laps} 圈）`:k.target?.kind==='pace'?formatPace(k.value)+' /km':k.value+(k.target?.kind==='hr'?' bpm':'')}</b>${k.target?`<em>目標 ${esc(fmtTarget(k.target))}</em>`:''}<i>${checkWords[k.result]}</i>${k.note?`<small>${esc(k.note)}</small>`:''}</p>`).join('')}<p class="small">只比對量測值：平均值含暖身與緩和，不代表每段都達標，也不推論訓練效果。</p></div>`;}
let wPeriod=30,wEditing=false;
const wFields=['sleepHours','restingHr','hrv','weightKg','sleepQuality','fatigue','soreness','stress','mood'];
const readinessIcons={good:'●',watch:'▲',low:'■',insufficient:'○',none:'○'};
function wellnessChart(entries,key,{title,unit,from,to,bars=false,baseline=null,digits=0}){
 const pts=entries.filter(e=>e[key]!==null&&e.date>=from&&e.date<=to);
 const head=`<div class="card-title"><h2>${title}</h2><span>${pts.length?`最新 ${pts.at(-1)[key].toFixed(digits)} ${unit}`:'尚無資料'}</span></div>`;
 if(pts.length<2&&!(bars&&pts.length))return `<article class="card health-chart">${head}<p class="muted">至少需要兩天紀錄才能畫出趨勢。</p></article>`;
 const days=Math.max(1,(Date.parse(to)-Date.parse(from))/864e5),W=520,H=170,L=40,R=8,T=10,B=24,pw=W-L-R,ph=H-T-B;
 const vals=pts.map(p=>p[key]),band=baseline?.mean!=null?[baseline.mean-baseline.sd,baseline.mean+baseline.sd]:null;
 let lo=Math.min(...vals,...(band??[])),hi=Math.max(...vals,...(band??[]));if(bars)lo=0;const pad=(hi-lo)*.15||1;if(!bars)lo-=pad;hi+=pad;
 const x=d=>L+(Date.parse(d)-Date.parse(from))/864e5/days*pw,y=v=>T+(hi-v)/(hi-lo)*ph,fmt=v=>v.toFixed(digits);
 const ticks=[lo,(lo+hi)/2,hi];
 const body=bars?pts.map(p=>{const w=Math.max(2,pw/days*.7);return `<rect class="w-bar${p[key]<6&&key==='sleepHours'?' short':''}" x="${(x(p.date)-w/2).toFixed(1)}" y="${y(p[key]).toFixed(1)}" width="${w.toFixed(1)}" height="${(y(lo)-y(p[key])).toFixed(1)}"><title>${p.date} ${fmt(p[key])} ${unit}</title></rect>`;}).join(''):`<polyline class="w-line" points="${pts.map(p=>`${x(p.date).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ')}"/>${pts.map(p=>`<circle class="w-dot" cx="${x(p.date).toFixed(1)}" cy="${y(p[key]).toFixed(1)}" r="3"><title>${p.date} ${fmt(p[key])} ${unit}</title></circle>`).join('')}`;
 return `<article class="card health-chart" data-metric="${key}">${head}<svg class="w-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}趨勢">${ticks.map(v=>`<line class="grid" x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L-6}" y="${y(v)+4}" text-anchor="end">${v.toFixed(key==='weightKg'||key==='sleepHours'?1:0)}</text>`).join('')}${band?`<rect class="w-band" x="${L}" y="${y(band[1]).toFixed(1)}" width="${pw}" height="${(y(band[0])-y(band[1])).toFixed(1)}"><title>個人基準 ${baseline.mean} ± ${baseline.sd}</title></rect>`:''}${body}<text class="axis" x="${L}" y="${H-6}">${shortDate(from)}</text><text class="axis" x="${W-R}" y="${H-6}" text-anchor="end">${shortDate(to)}</text></svg>${band?'<div class="chart-legend"><span><i class="lg-band"></i>近 28 天個人基準（平均 ± 1 標準差）</span></div>':''}</article>`;
}
function renderHealth(){
 const V=state.wellnessView;if(!V)return;
 const r=V.readiness;
 $('#readiness-card').innerHTML=`<div class="card-title"><h2>今日準備度</h2><span>${esc(V.today)}</span></div><div class="readiness-status" data-status="${r.status}"><b>${readinessIcons[r.status]}</b><strong>${esc(r.label)}</strong></div>${r.signals.length?`<ul class="readiness-signals">${r.signals.map(x=>`<li data-state="${x.state}"><span>${esc(x.label)}</span><b>${x.value}</b><em>${esc(x.text)}</em></li>`).join('')}</ul>`:'<p class="muted">填寫今天的紀錄後，這裡會列出各項指標與你個人基準的比較。</p>'}<p class="small">規則：HRV 低於基準 1 個標準差、安靜心率高於基準 1 個標準差或多 5 bpm、睡眠少於 6 小時、疲勞或痠痛 4 分以上，各算一個警訊。0 個為良好、1 個留意、2 個以上偏低。基準需至少 7 天資料。這是估算，不是醫療判斷；身體不適請休息並尋求專業協助。</p>`;
 const flagged=r.signals.filter(x=>x.state==='flag').map(x=>x.label);
 $('#home-readiness').innerHTML=r.status==='none'?`<button type="button" class="home-readiness" data-tab="health" data-status="none">今天還沒記錄睡眠與身體狀況 → 健康</button>`:`<button type="button" class="home-readiness" data-tab="health" data-status="${r.status}"><b>${readinessIcons[r.status]}</b>今日準備度：${esc(r.label)}${flagged.length?`（${esc(flagged.join('、'))}）`:''}<span>健康 →</span></button>`;
 const sug=Object.entries(V.suggestions);
 $('#wellness-suggest').hidden=!sug.length;
 $('#wellness-suggest').innerHTML=`<div class="card-title"><h2>更新訓練閾值？</h2></div>${sug.map(([field,x])=>`<div class="suggest-row"><span>${esc(x.text)}；目前設定 ${state.athlete?.[field]??'未填'}</span><button type="button" class="secondary" data-apply-threshold="${field}">更新${field==='weightKg'?'體重':'安靜心率'}為 ${x.value}</button></div>`).join('')}<p class="small">更新後會重新計算負荷、心率區間與體重目標。不會自動套用。</p>`;
 const from=addDays(V.today,-(wPeriod-1));
 document.querySelectorAll('[data-wperiod]').forEach(b=>b.classList.toggle('active',Number(b.dataset.wperiod)===wPeriod));
 $('#wellness-charts').innerHTML=[
  wellnessChart(V.entries,'sleepHours',{title:'睡眠',unit:'小時',from,to:V.today,bars:true,digits:1}),
  wellnessChart(V.entries,'restingHr',{title:'安靜心率',unit:'bpm',from,to:V.today,baseline:V.baselines.restingHr}),
  wellnessChart(V.entries,'hrv',{title:'HRV',unit:'ms',from,to:V.today,baseline:V.baselines.hrv}),
  wellnessChart(V.entries,'weightKg',{title:'體重',unit:'kg',from,to:V.today,digits:1}),
 ].join('');
 const recent=[...V.entries].reverse().slice(0,14),cell=v=>v===null?'<td class="muted">—</td>':`<td>${v}</td>`;
 $('#wellness-history').innerHTML=recent.length?`<div class="lap-table"><table><thead><tr><th>日期</th><th>睡眠</th><th>安靜心率</th><th>HRV</th><th>體重</th><th>睡眠品質</th><th>疲勞</th><th>痠痛</th><th>壓力</th><th>心情</th><th></th></tr></thead><tbody>${recent.map(e=>`<tr><td>${e.date}</td>${wFields.map(k=>cell(e[k])).join('')}<td class="w-actions"><button type="button" class="text-button" data-wedit="${e.date}">編輯</button><button type="button" class="text-button danger-text" data-wdelete="${e.date}">刪除</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">還沒有紀錄。</p>';
 if(!wEditing){const f=$('#wellness-form');if(!f.elements.date.value)f.elements.date.value=V.today;}
}
$('#wellness-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{const v=formValue('#wellness-form');state=await api('wellness',{action:'save',entry:v});wEditing=false;$('#wellness-form').reset();render();notice(`已儲存 ${v.date} 的健康紀錄。`);});});
document.querySelector('#health').addEventListener('click',e=>{
 const per=e.target.closest('[data-wperiod]');if(per){wPeriod=Number(per.dataset.wperiod);renderHealth();return;}
 const ed=e.target.closest('[data-wedit]');if(ed){const entry=state.wellnessView.entries.find(x=>x.date===ed.dataset.wedit);wEditing=true;fill('#wellness-form',Object.fromEntries(['date','notes',...wFields].map(k=>[k,entry[k]??''])));$('#wellness-card').scrollIntoView?.({block:'start'});return;}
 const del=e.target.closest('[data-wdelete]');if(del){if(!window.confirm(`確定刪除 ${del.dataset.wdelete} 的健康紀錄？`))return;action(async()=>{state=await api('wellness',{action:'delete',date:del.dataset.wdelete});render();notice('紀錄已刪除。');});return;}
 const ap=e.target.closest('[data-apply-threshold]');if(ap)action(async()=>{state=await api('wellness',{action:'apply-threshold',field:ap.dataset.applyThreshold});render();notice('訓練閾值已更新，負荷與目標已重新計算。');});
});
let substituteMode=null;
const decisionLabels={'as-planned':'照計畫','reduced':'已降強度','rest-or-recovery':'建議休息','rest':'休息日'};
const coverageLabels={full:'可以替代',partial:'部分替代'};
function targetText(t){
 const hr=t.kind==='hr'?`心率 ${t.low}–${t.high} bpm`:`自覺強度 ${t.low}–${t.high}（1–10）`;
 return t.pace?`配速 ${formatPace(t.pace.low)}–${formatPace(t.pace.high)} /km · ${hr}`:hr;
}
function renderPrescription(){
 const p=state.prescription,box=$('#prescription');
 if(!p){box.hidden=true;return;}
 box.hidden=false;
 if(p.kettlebell){box.innerHTML='<div class="card-title"><h2>今日處方</h2><span>壺鈴日</span></div><p class="muted">今天安排了全身壺鈴間歇，從今日課表開始計時。</p>'+renderEnvironment(p.environment);return;}
 const b=p.budget,changed=b.planned.type!==b.session.type||b.planned.minutes!==b.session.minutes;
 const session=b.session.type==='Rest'?'休息':`${esc(b.session.label)} <small>${b.session.minutes} 分鐘</small>`;
 const reasons=b.reasons.map(r=>`<li${r.applied?' data-applied':''}>${esc(r.text)}</li>`).join('');
 const options=p.substitutes.map(s=>`<button type="button" class="chip" data-substitute="${esc(s.mode)}" aria-pressed="${substituteMode===s.mode}">${esc(s.label)}</button>`).join('');
 const s=p.substitutes.find(x=>x.mode===substituteMode);
 const detail=s?`<div class="substitute-detail"><div class="substitute-head"><strong>${esc(s.label)} ${s.minutes} 分鐘</strong><span class="badge" data-coverage="${s.coverage}">${coverageLabels[s.coverage]}</span></div><p>${esc(targetText(s.target))}</p>${s.tips.length?`<ul class="tips">${s.tips.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>`:''}${s.missing.length?`<p class="small">少練到：${esc(s.missing.join('、'))}</p>`:''}<details><summary>怎麼算的</summary><p class="small">${esc(s.howCalculated)}</p></details></div>`:'';
 box.innerHTML=`<div class="card-title"><h2>今日處方</h2><span class="decision" data-decision="${b.decision}">${decisionLabels[b.decision]}</span></div>
 <div class="prescription-main"><p class="prescription-session">${session}</p>${changed?`<p class="small">原計畫：${esc(b.planned.label)} ${b.planned.minutes} 分鐘</p>`:''}</div>
 <ul class="prescription-reasons">${reasons}</ul>
 ${renderEnvironment(p.environment)}
 ${renderRoutes(p.routes)}
 ${p.substitutes.length?`<div class="substitutes"><p class="check-in-question">今天不想跑？換成：</p><div class="chips">${options}</div>${detail}</div>`:''}
 <p class="small">依恢復、負荷與計畫計算，只降不升，不呼叫 AI。規則版本 ${esc(b.rule)}。</p>`;
}
function renderEnvironment(e){
 if(!e)return '';
 const st=e.settings,c=e.conditions,g=e.guide;
 const v=(x,u)=>x===null||x===undefined?'—':`${x}${u}`;
 const form=`<details class="env-settings"><summary>出發時間與地點：${esc(st.departure)} · ${esc(st.place)}</summary><form id="env-form" class="fields"><label>出發時間<input name="departure" type="time" value="${esc(st.departure)}" required></label><label>地點名稱<input name="place" maxlength="40" value="${esc(st.place)}" required></label><label>緯度<input name="latitude" type="number" step="0.0001" min="-90" max="90" value="${st.latitude}" required></label><label>經度<input name="longitude" type="number" step="0.0001" min="-180" max="180" value="${st.longitude}" required></label><button class="secondary">儲存並更新天氣</button></form></details>`;
 const refresh=state.demo?'<p class="small">試用版不連線天氣服務。</p>':`<button type="button" class="secondary" data-weather>${e.status==='none'?'取得出發時段天氣':'更新天氣'}</button>`;
 let body;
 if(e.status!=='ok')body=`<p class="muted">${e.status==='stale'?'天氣預報已過期，請更新。':'還沒有出發時段的天氣預報。'}</p>`;
 else body=`<div class="env-grid"><span><em>${esc(c.hour.slice(11))} 氣溫</em>${v(c.temperature,'°C')}</span><span><em>濕度／露點</em>${v(c.humidity,'%')} · ${v(c.dewPoint,'°C')}</span><span><em>降雨機率</em>${v(c.precipitationProbability,'%')}</span><span data-level="${g.wind.level}"><em>風 ${v(c.wind,' m/s')}</em>${esc(g.wind.label)}</span><span data-level="${g.air.level}"><em>空氣品質 AQI ${v(c.aqi,'')}</em>${esc(g.air.label)}</span>${g.heat?`<span data-level="heat-${g.heat.risk.level}"><em>WBGT ${g.heat.wbgt}°C · 熱風險${esc(g.heat.risk.label)}</em>${g.heat.slowdownPercent>0?`配速慢 ${g.heat.slowdownPercent}%`:'不需放慢'}</span>`:''}</div>${g.hints.map(h=>`<p class="env-hint">${esc(h)}</p>`).join('')}${g.heat?`<details><summary>熱與濕度怎麼算的</summary><p class="small">${esc(g.heat.howCalculated)}</p></details>`:''}<p class="small">資料：Open-Meteo，${esc(new Date(e.fetchedAt).toLocaleString('zh-TW',{timeZone:state.context.timezone,hour12:false}))} 取得。</p>`;
 return `<div class="environment"><p class="check-in-question">出發時的環境</p>${body}<div class="actions">${refresh}</div>${form}</div>`;
}
document.addEventListener('click',e=>{if(!e.target.closest('[data-weather]'))return;action(async()=>{state=await api('weather',{});render();notice('已更新出發時段的天氣與空氣品質。');});});
document.addEventListener('submit',e=>{if(e.target.id!=='env-form')return;e.preventDefault();const f=Object.fromEntries(new FormData(e.target));action(async()=>{state=await api('weather',{settings:f});render();notice('已儲存出發時間與地點，並更新天氣。');});});
function renderRoutes(r){
 if(!r||r.status==='rest')return '';
 const build=r.pending>0&&state.connections?.intervals?.configured&&!state.demo?`<button type="button" class="secondary" data-route-library>${r.status==='empty'?'從 intervals.icu 建立路線庫':'更新路線庫'}（還有 ${r.pending} 筆跑步）</button>`:'';
 let body;
 if(r.status==='empty')body=`<p class="muted">還沒有路線庫。${state.demo?'試用版沒有 intervals.icu 資料。':build?'會讀取你跑過的路線高度（不呼叫 AI）。':'先在「資料」分頁連接 intervals.icu 並同步跑步活動。'}</p>`;
 else if(r.status==='needs-pace')body='<p class="muted">要算每公里等強配速，請先在「我」分頁填臨界配速。</p>';
 else if(r.status==='no-match')body=`<p class="muted">路線庫 ${r.libraryCount} 條，沒有接近今天 ${Math.round(r.targetSeconds/60)} 分鐘的路線。</p>`;
 else body=(r.note?`<p class="small">${esc(r.note)}</p>`:'')+`<ol class="route-list">${r.routes.map(x=>`<li><div class="route-head"><strong>${esc(x.name)}</strong><span>${(x.distanceMeters/1000).toFixed(1)} km · 爬升 ${x.gainMeters} m · 平均海拔 ${x.averageAltitude} m · 約 ${Math.round(x.predictedSeconds/60)} 分</span></div><div class="splits">${x.splits.map(s=>`<span><em>${s.meters<1000?`最後 ${s.meters} m`:`${s.km} km`}</em>${formatPace(s.pace)}</span>`).join('')}</div><p class="small">跑過 ${x.timesRun} 次，最近 ${esc(x.lastRun)}。平路基準 ${formatPace(r.flatPace)} /km${r.heat?`（含熱與濕度放慢 ${r.heat.slowdownPercent}%）`:''}${r.calibration?`（含個人校正 ×${r.calibration.factor}）`:''}。</p></li>`).join('')}</ol><details><summary>怎麼算的</summary><p class="small">${esc(r.routes[0].howCalculated)}</p></details>`;
 return `<div class="routes"><p class="check-in-question">推薦路線（你跑過的）</p>${body}${build}</div>`;
}
document.addEventListener('click',e=>{if(!e.target.closest('[data-route-library]'))return;action(async()=>{const r=await api('route-library',{});state=r;render();notice(`路線庫新增 ${r.routeLibrary.added} 條${r.routeLibrary.skipped?`，略過 ${r.routeLibrary.skipped} 筆無法讀取的活動`:''}${r.routeLibrary.remaining?`，還有 ${r.routeLibrary.remaining} 筆可再更新`:''}。`);});});
document.addEventListener('click',e=>{const b=e.target.closest('[data-substitute]');if(!b)return;substituteMode=substituteMode===b.dataset.substitute?null:b.dataset.substitute;renderPrescription();});

function render(){
 if(!state.context){
  $('#mode').textContent='離線';$('#today-date').textContent=new Date(state.strengthView.today+'T12:00:00Z').toLocaleDateString('zh-TW',{timeZone:'UTC',year:'numeric',month:'long',day:'numeric',weekday:'long'});
  strength.render();document.dispatchEvent(new Event('aiac-rendered'));return;
 }
 $('#mode').textContent=state.mode==='live'?'AI 教練':'示範教練';fill('#profile-form',state.profile);renderCheckIn();
 const week=state.currentWeek,b=week.budget;
 renderKpis(week);renderPrescription();renderLoad();renderPerformance();renderCalendar();renderGoals();renderTrainingPlan();renderHealth();renderIntervalsThresholds();renderCalibration();
 renderAthlete();
 $('#budget').innerHTML=weekChart(week)+`<div class="track"><progress value="${b.completed}" max="${Math.max(b.target,1)}" aria-label="每週實際訓練時間進度"></progress></div><div class="stats"><span>規劃 ${Number(b.planned.toFixed(1))} 分鐘</span><span>預計跑步品質課 ${b.quality} 次</span></div><p class="small">剩餘時間目標 ${Math.max(0,b.target-b.completed).toFixed(1)} 分鐘；不代表應全部補足。<br>跑步與壺鈴可計入活動時間，課程完成度分開比較。</p>`;
 const r=state.recommendations.at(-1);
 $('#recommendation').innerHTML=r?`<h2>教練建議</h2><p class="small">${r.mode==='mock'?'示範教練':'AI 教練'} · ${esc(r.at.slice(0,10))}</p>
  ${planDiff(r)}<p>${esc(r.text)}</p>${recommendationDetails(r)}`
  :'<h2>教練建議</h2><p class="muted">需要改課時，從上方選擇「請教練幫我調整」。</p>';
 $('#messages').innerHTML=state.messages.length?state.messages.map(m=>`<div class="message ${m.role==='user'?'user':''}"><span class="who">${m.role==='user'?'YOU':'AIAC COACH'}</span>${esc(m.text)}</div>`).join(''):'<div class="message"><span class="who">AIAC COACH</span>你好，我們先從今天開始。你有多少時間？想練什麼，又有哪些顧慮？</div>';$('#messages').scrollTop=$('#messages').scrollHeight;
 renderDailyOverview();strength.render();
 $('#budget-week-title').textContent=`${week.plan[0].id.slice(5)} 至 ${week.plan.at(-1).id.slice(5)}`;
 renderWeeklyPlan();
 kettlebell.render();
 $('#kb-activity-link').innerHTML=circuitButton(state.kettlebell?.active?.plan.date??planWeekDate('today'),'壺鈴訓練與紀錄 →','secondary');
 renderConnections();
 $('#memories').innerHTML=state.memories.map(m=>`<div class="memory-item"><label>已確認 · 使用者提供<textarea data-memory="${esc(m.id)}" rows="2">${esc(m.text)}</textarea></label><button data-memory-save="${esc(m.id)}">儲存更正</button><button data-memory-delete="${esc(m.id)}">刪除</button></div>`).join('')||'<p class="small">還沒有長期記憶。由你決定哪些資訊值得留下。</p>';
 renderJournal();
}
document.addEventListener('click',e=>{const tab=e.target.closest('[data-tab]');if(tab)showPage(tab.dataset.tab);const prompt=e.target.closest('[data-prompt]');if(prompt){$('#chat-input').value=prompt.dataset.prompt;$('#chat-input').focus();}const decision=e.target.closest('[data-decision]');if(decision)action(async()=>{state=await api('decision',{id:decision.dataset.id,decision:decision.dataset.decision});render();notice(decision.dataset.decision==='accepted'?'已套用課表並保存修改紀錄。':'已保留原課表，拒絕紀錄已保存。');});const save=e.target.closest('[data-memory-save]'),del=e.target.closest('[data-memory-delete]');if(save||del)action(async()=>{const id=save?.dataset.memorySave||del.dataset.memoryDelete;state=await api('memory',save?{id,text:document.querySelector(`[data-memory="${id}"]`).value}:{id,action:'delete'});render();notice('記憶已更新。');});});
$('#athlete-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{const f=formValue('#athlete-form');state=await api('athlete',{athlete:{maxHeartRate:f.maxHeartRate,restingHeartRate:f.restingHeartRate,lthr:f.lthr,thresholdPaceSecPerKm:parsePace(f.thresholdPace),ftp:f.ftp,weightKg:f.weightKg,bikeLthr:f.bikeLthr}});render();notice('訓練閾值已保存，負荷與狀態已重新計算。');});});
$('#profile-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{state=await api('settings',settings());render();notice('個人設定與目前情境已保存。');});});
$('#context-form').addEventListener('invalid',event=>{
 const details=event.target.closest('details');
 if(details)details.open=true;
},true);
$('#context-form').addEventListener('submit',event=>{
 event.preventDefault();
 const intent=event.submitter?.value==='adjust'?'adjust':'follow';
 action(async()=>{
  const payload=settings();
  payload.context.trainingIntent=intent;
  state=await api('settings',payload);
  if(intent==='follow'){
   render();
   notice('已保存器材與照原計畫的選擇。');
   return;
  }
  try{
   if(!state.plan.some(day=>day.id===payload.context.date)){
    state=await api('plan-week',{date:payload.context.date});
   }
   notice(state.mode==='mock'?'示範教練正在規劃…':'AI 教練規劃中，請稍候…');
   state=await api('coach',{kind:'morning',message:'請依我提供的器材、可用時間、訓練意願與本週實績，提出今天可行的調整。若缺少調整方向，請先問我。'});
   notice('調整建議已保存。');
  }finally{
   render();
  }
  focusRecommendation();
 });
});
$('#chat-form').addEventListener('submit',e=>{e.preventDefault();const message=$('#chat-input').value;action(async()=>{state=await api('settings',settings());notice('AI 教練回覆中，請稍候…');state=await api('coach',{kind:'chat',message});$('#chat-input').value='';render();focusRecommendation();notice('對話已保存。');});});
$('#plan-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{const plan=[...document.querySelectorAll('.plan-row')].map((row,i)=>({...state.plan[i],type:row.querySelector('select').value,minutes:Number(row.querySelector('[name=minutes]').value)}));state=await api('plan',{plan});render();notice('課表已儲存。');});});
$('#memory-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{state=await api('memory',formValue('#memory-form'));$('#memory-form').reset();render();notice('已保存你確認的長期記憶。');});});
$('#reset').addEventListener('click',()=>{const confirm=window.prompt('刪除本地個人設定、對話、記憶及日誌，並還原示範課表。輸入 DELETE 確認：');if(confirm==='DELETE')action(async()=>{state=await api('reset',{confirm});render();notice('個人資料已刪除，已還原初始示範狀態。');});});

let backupToRestore;
function closeBackupReview(){
 backupToRestore=undefined;
 $('#backup-review').hidden=true;
}
$('#backup-export').addEventListener('click',()=>action(async()=>{
 const backup=await api('backup');
 const url=URL.createObjectURL(new Blob([JSON.stringify(backup)],{type:'application/json'}));
 const download=document.createElement('a');
 download.href=url;
 download.download='AIAC-backup-'+backup.exportedAt.slice(0,10)+'.json';
 download.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
 notice('已下載 AIAC 備份。');
}));
$('#backup-select').addEventListener('click',()=>$('#backup-file').click());
$('#backup-file').addEventListener('change',event=>{
 const file=event.target.files[0];
 event.target.value='';
 if(!file)return;
 closeBackupReview();
 action(async()=>{
  if(file.size>10*1024*1024)throw Error('備份檔最大 10 MB。');
  let backup;
  try{backup=JSON.parse(await file.text());}catch{throw Error('無法讀取此備份，請選擇 AIAC 的 JSON 備份檔。');}
  const data=backup?.data;
  if(backup?.format!=='aiac-backup'||backup.version!==1||!Array.isArray(data?.activities)||!Array.isArray(data?.plan)||!data.planHistory)throw Error('這不是支援的 AIAC 備份格式。');
  backupToRestore=backup;
  const kbCount=Array.isArray(data.kettlebell?.sessions)?data.kettlebell.sessions.length:0;
  $('#backup-summary').textContent=`${file.name} 包含 ${1+Object.keys(data.planHistory).length} 週課表、${data.activities.length} 筆活動及 ${kbCount} 筆壺鈴訓練紀錄。確認後會取代目前的訓練資料與教練紀錄。`;
  $('#backup-review').hidden=false;
 });
});
$('#backup-cancel').addEventListener('click',closeBackupReview);
$('#backup-restore').addEventListener('click',()=>action(async()=>{
 if(!backupToRestore)return;
 state=await api('backup-restore',backupToRestore);
 closeBackupReview();
 render();
 notice('已還原課表、活動與教練紀錄。');
}));
function filterActivities(){
 const query=$('#activity-search').value.trim().toLocaleLowerCase();
 const source=$('#activity-source-filter').value;
 const activities=new Map(state.activities.map(activity=>[activity.id,activity]));
 let visible=0;
 for(const card of $('#activities').querySelectorAll('[data-activity-id]')){
  const activity=activities.get(card.dataset.activityId);
  const matchesSource=!source||activity.sources.some(entry=>entry.source===source);
  const matchesQuery=!query||[activity.name,activity.date,activity.sport,activity.trainingType,activity.kettlebellSessionId?'壺鈴':'']
   .some(value=>String(value??'').toLocaleLowerCase().includes(query));
  card.hidden=!(matchesSource&&matchesQuery);
  if(!card.hidden)visible++;
 }
 $('#activity-filter-status').textContent=state.activities.length
  ? visible ? `顯示 ${visible} / ${state.activities.length} 筆活動` : '沒有符合條件的活動。'
  : '';
}

function refreshActivityFilters(){
 const select=$('#activity-source-filter');
 const selected=select.value;
 const sources=[...new Set(state.activities.flatMap(activity=>activity.sources.map(entry=>entry.source)))].sort();
 const labels={strava:'Strava',fit:'FIT','garmin-connect':'Garmin Connect',manual:'手動登錄','garmin-export':'Garmin 匯出','apple-export':'Apple 匯出','strava-mcp':'Strava MCP',mcp:'MCP'};
 select.replaceChildren(new Option('所有來源',''),...sources.map(source=>new Option(Object.hasOwn(labels,source)?labels[source]:source,source)));
 select.value=sources.includes(selected)?selected:'';
 filterActivities();
}

function renderIntervalsStatus(){
 const iv=state.connections.intervals,target=$('#intervals-status');if(!target)return;
 const disabled=Boolean(globalThis.AIAC_DEMO)||!iv?.configured;
 for(const id of ['#intervals-sync','#intervals-backfill','#intervals-backfill-days'])$(id).disabled=disabled;
 if(globalThis.AIAC_DEMO){target.textContent='請使用本機版連接 intervals.icu。';return;}
 if(!iv?.configured){target.innerHTML='尚未設定。請在 AIAC 資料夾的 <code>.env</code> 加入 <code>INTERVALS_API_KEY</code>（intervals.icu → Settings → Developer Settings）與 <code>INTERVALS_ATHLETE_ID</code>（例如 i12345），再重啟 AIAC。';return;}
 const format=value=>new Date(value).toLocaleString('zh-TW',{timeZone:state.context.timezone,hour12:false}),r=iv.lastResult;
 target.textContent=[
  iv.lastSync?`上次成功同步 ${format(iv.lastSync)}`:'尚無成功同步紀錄',
  r?`新增 ${r.activities} 筆活動、合併 ${r.duplicates} 筆、健康紀錄 ${r.wellness} 天${r.invalid?`、略過 ${r.invalid} 筆無時間的活動`:''}`:'',
  iv.nextSync&&!iv.rejected?`下次自動同步 ${format(iv.nextSync)}`:'',
  iv.lastError,
 ].filter(Boolean).join(' · ');
}
async function runIntervalsSync(body,label){
 notice(label);
 try{state=await api('intervals-sync',body);}
 catch(error){const refreshed=await api('state').catch(()=>null);if(refreshed){state=refreshed;render();}throw error;}
 render();const r=state.imported;
 notice(`intervals.icu 同步完成（${r.range.oldest} — ${r.range.newest}）：新增 ${r.added} 筆活動，合併 ${r.duplicates} 筆，健康紀錄 ${r.wellness} 天。`);
}
$('#intervals-sync').addEventListener('click',()=>action(()=>runIntervalsSync({},'正在從 intervals.icu 同步…')));
$('#intervals-backfill').addEventListener('click',()=>action(()=>runIntervalsSync({backfillDays:Number($('#intervals-backfill-days').value)},'正在補抓 intervals.icu 的舊資料…')));
function renderGarminStatus(){
 const garmin=state.connections.garmin;
 const target=$('#garmin-status');
 if(globalThis.AIAC_DEMO){
  target.textContent='請使用本機版同步 Garmin。';
  return;
 }
 if(!garmin?.configured){
  target.textContent='請在本機 .env 設定 GARMIN_PERSONAL_API_KEY，再重啟 AIAC。';
  return;
 }
 const format=value=>new Date(value).toLocaleString('zh-TW',{timeZone:state.context.timezone,hour12:false});
 target.textContent=[
  garmin.lastSync?`上次成功同步 ${format(garmin.lastSync)}`:'尚無成功同步紀錄',
  garmin.nextSync?`下次檢查 ${format(garmin.nextSync)}`:'',
  garmin.lastError,
 ].filter(Boolean).join(' · ');
}

function loadBadge(id){
 const load=state.load?.perActivity?.[id];
 return load?`<p class="activity-load" data-confidence="${esc(load.confidence)}" title="${esc(load.method)}"><strong>${load.score}</strong> 訓練負荷 · ${esc(loadSourceNames[load.source]||load.source)} · ${esc(confidenceNames[load.confidence])}</p>`:'';
}

function renderActivityCard(activity,days){
 const id=esc(activity.id);
 const summary=state.summaries[activity.id];
 const circuit=activity.kettlebellSessionId&&state.kettlebell?.sessions.find(session=>session.id===activity.kettlebellSessionId);
 const hasSource=source=>activity.sources.some(entry=>entry.source===source);
 const source=hasSource('garmin-connect')?'Garmin Connect':hasSource('strava')?'Strava':hasSource('fit')?'FIT':hasSource('intervals')?'intervals.icu':activity.source;
 const route=activity.route?.length>=2?`<details class="activity-route" data-route-activity="${id}" ${collapsedRouteIds.has(activity.id)?'':'open'}>
  <summary>GPS 軌跡地圖</summary><div data-activity-map></div></details>`:'';
 const fit=hasSource('fit')?(globalThis.AIAC_DEMO?renderLapFacts(summary.laps):`<details class="activity-route">
  <summary>FIT 訓練曲線與分圈</summary><button class="secondary" data-fit-charts>載入 FIT 曲線與分圈</button><div data-fit-chart-output aria-live="polite"></div></details>`):'';
 const strava=hasSource('strava')&&!hasSource('garmin-connect')?renderStravaFacts(activity):'';
 return `<article class="card activity-entry" data-activity-id="${id}">
  <header class="activity-header"><div><span class="activity-meta">${esc(activity.date)} · ${esc(source)}</span><h2>${esc(activity.name)}</h2></div>
   <span class="status-pill ${activity.planId||circuit?'is-linked':''}">${circuit?'已對應壺鈴':activity.planId?'已對應':'待對應課表'}</span></header>
  <dl class="activity-metrics">
   <div><dt>訓練時間</dt><dd>${(activity.durationSeconds/60).toFixed(1)} <small>分</small></dd></div>
   <div><dt>距離</dt><dd>${activity.distanceMeters===null?'—':`${(activity.distanceMeters/1000).toFixed(2)} <small>km</small>`}</dd></div>
   <div><dt>平均心率</dt><dd>${activity.avgHeartRate===null?'—':`${Math.round(activity.avgHeartRate)} <small>bpm</small>`}</dd></div>
   <div><dt>平均配速</dt><dd>${summary.pace===null?'—':`${formatPace(summary.pace)} <small>/ km</small>`}</dd></div>
  </dl>
  ${loadBadge(activity.id)}${route}${fit}${strava}${intervalsActivityPanel(activity,globalThis.AIAC_DEMO)}
  ${circuit?`<details class="activity-assignment"><summary>對應課表 · ${esc(circuit.plan.date)} 全身壺鈴間歇</summary><p class="small">這筆裝置活動保留供查閱。這堂課的時間以 AIAC 計時為準。</p>${circuitButton(circuit.plan.date,'查看壺鈴結果')}</details>`:`<details class="activity-assignment">
   <summary>${activity.planId?`課表對應 · ${esc(activity.planId)}`:'對應課表與訓練目的'}</summary>
   <div class="fields">
    <label>對應課表<select data-link-date="${id}"><option value="">尚未對應</option>
     ${days.map(day=>`<option value="${esc(day.id)}" ${activity.planId===day.id?'selected':''}>${esc(day.id)} · ${esc(day.type)} ${day.minutes} 分</option>`).join('')}
    </select></label>
    <label>實際訓練目的<select data-link-type="${id}">
     ${['Unknown',...types].map(type=>`<option value="${type}" ${activity.trainingType===type?'selected':''}>${type==='Unknown'?'待確認':type}</option>`).join('')}
    </select></label>
   </div>
   <button type="button" class="primary" data-link-save="${id}">儲存對應</button>
  </details>`}
  <div class="actions activity-actions">
   <button type="button" class="secondary" data-analyze="${id}">請教練分析</button>
   <button type="button" class="text-button activity-remove" data-delete-activity="${id}">移除活動</button>
  </div>
 </article>`;
}

function renderConnections(){
 renderGarminStatus();renderIntervalsStatus();
 clearIntervalsDetails();
 for(const details of $('#activities').querySelectorAll('[data-route-activity]')){
  routeVisibility.unobserve(details);
  clearRouteMap(details.querySelector('[data-activity-map]'));
 }
 if(previewActivityId&&!state.activities.some(a=>a.id===previewActivityId)){
  const preview=$('#fit-route-preview');clearRouteMap(preview);preview.hidden=true;previewActivityId=undefined;
 }
 const c=state.connections;fill('#llm-form',c.llm);$('#llm-form').elements.apiKey.value='';$('#llm-form').elements.consent.checked=c.llm.mode==='byok';$('#llm-form').elements.disableThinking.checked=c.llm.disableThinking===true;
 $('#key-status').textContent=c.llm.hasKey?'已儲存 Key，不會回傳至瀏覽器；留白保留。':'尚未設定使用者 Key。';
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:state.context.timezone}).format(new Date());const usage=c.usage.filter(u=>u.day===today),tokens=usage.reduce((n,u)=>n+(u.tokens?.total_tokens||0),0);$('#usage').innerHTML=`<p class="tag">今日 ${usage.length} / ${c.llm.dailyLimit} 次 · 已回報 ${tokens} tokens</p><p class="small">${usage.filter(u=>u.status==='failed').length} 次失敗；實際費用以供應商帳單為準。</p>`;
 fill('#mcp-form',c.mcp);$('#mcp-form').elements.bearer.value='';$('#mcp-status').textContent=`狀態：${c.mcp.status} ${c.mcp.hasBearer?'· 已保存 Bearer':''}。移除本機授權不等於撤銷服務商授權，請到服務商帳戶撤銷。`;
 const strava=c.strava;
 const syncTime=value=>new Date(value).toLocaleString('zh-TW',{timeZone:state.context.timezone,hour12:false});
 const stravaLabel=strava.status==='reauthorize'?'授權已失效':strava.connected?'已連接 Strava':strava.configured?'等待你在 Strava 授權':'AIAC 尚未開通 Strava 連線';
 $('#strava-status').innerHTML=`<p class="tag">${stravaLabel}</p><p class="small">${strava.lastSync?'最近成功同步 '+esc(syncTime(strava.lastSync)):'尚未同步。'}${strava.nextSync?' · 下次同步 '+esc(syncTime(strava.nextSync)):''}</p>${strava.connected?'<p class="small">Strava 活動可在本機查看與對照課表。</p>':''}${strava.lastError?`<p role="status">${esc(strava.lastError)}</p>`:''}`;
 const linkableDays=[...state.plan,...Object.values(state.planHistory??{}).flat()].sort((a,b)=>a.id.localeCompare(b.id));
 const ordered=[...state.activities].sort((a,b)=>b.startedAt.localeCompare(a.startedAt));
 $('#activities').innerHTML=ordered.length?ordered.map(activity=>renderActivityCard(activity,linkableDays)).join('')
  :'<div class="card empty-state"><h2>還沒有訓練活動</h2><p>匯入 FIT、同步裝置，或到週課表手動登錄。</p><button type="button" class="secondary" data-tab="connections">前往裝置同步</button></div>';
 refreshActivityFilters();
 for(const details of $('#activities').querySelectorAll('[data-route-activity][open]'))routeVisibility.observe(details);
 $('#actual-form').elements.planId.innerHTML=state.plan.map(p=>`<option value="${p.id}" ${p.id===state.context.date?'selected':''}>${p.id} · ${p.type}</option>`).join('');
 globalThis.AIAC_DEMO?.decorate();
 document.dispatchEvent(new Event('aiac-rendered'));
}
const manualCard=document.createElement('details');manualCard.id='manual-activity';manualCard.className='card manual-activity';manualCard.innerHTML=`<summary>手動登錄實際訓練</summary><form id="actual-form"><div class="fields"><label>對應課表<select name="planId"></select></label><label>實際訓練目的<select name="trainingType"><option>Unknown</option>${types.map(t=>`<option>${t}</option>`).join('')}</select></label><label>開始時間（依今日情境時區）<input name="time" type="time" value="07:00" required></label><label>實際分鐘<input name="minutes" type="number" min="0" max="1440" step="0.1" required></label><label>距離 km（選填）<input name="distanceKm" type="number" min="0" max="1000" step="0.01"></label><label>平均心率 bpm（選填）<input name="avgHeartRate" type="number" min="1" max="250"></label></div><label>實際感受／備註<textarea name="notes" rows="2"></textarea></label><button class="primary">保存實際結果</button> <button type="button" class="secondary" data-tab="activity-log">匯入 FIT 或管理活動 →</button></form>`;$('#plan').append(manualCard);
function fitFeedback(text,kind,showActivity=false){$('#fit-feedback').hidden=false;$('#fit-feedback').dataset.status=kind;$('#fit-status').textContent=text;$('#fit-view').hidden=!showActivity;}
async function uploadFit(file){
 if(!file)return;
 const preview=$('#fit-route-preview');clearRouteMap(preview);preview.hidden=true;previewActivityId=undefined;
 fitFeedback(`正在讀取 ${file.name}…`,'working');$('#fit-drop').setAttribute('aria-busy','true');
 try{
  if(!state)throw Error('試用版尚未完成載入，請重新整理後再試。');
  if(!file.name.toLowerCase().endsWith('.fit'))throw Error('請選擇活動的 .fit 檔；如果是 ZIP，請先解壓縮。');
  const maxMB=globalThis.AIAC_CLOUD?4:20;
  if(file.size===0||file.size>maxMB*1024*1024)throw Error(`檔案必須有內容且不超過 ${maxMB} MB。`);
  const previousIds=new Set(state.activities.map(a=>a.id));
  if(globalThis.AIAC_DEMO)state=await globalThis.AIAC_DEMO.importFit(file);
  else{const r=await fetch('/api/import-fit',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});const data=await r.json();if(!r.ok)throw Error(data.error);state=data;}
  render();
  const {added,duplicates}=state.imported;
  const importedActivities=state.activityIds.map(id=>state.activities.find(a=>a.id===id));
  const first=importedActivities.find(a=>a&&!previousIds.has(a.id));
  const result=added?`已匯入 ${added} 筆${duplicates?`，略過 ${duplicates} 筆重複活動`:''}。${first?`\n${first.date} · ${state.summaries[first.id].facts}`:''}\n選擇對應課程後，才會計入課表完成度。`:`這份檔案的 ${duplicates} 筆活動已存在，沒有重複計算。`;
  const mappedActivity=importedActivities.find(a=>a?.route?.length>=2);
  fitFeedback(result+(mappedActivity?'':'\n這份活動沒有可繪製的 GPS 軌跡。'),'success',true);
  if(mappedActivity){
   previewActivityId=mappedActivity.id;
   preview.hidden=false;
   showRouteMap(preview,mappedActivity.route);
  }
 }catch(e){fitFeedback(`無法匯入 ${file.name}\n${e.message}`,'error');}
 finally{$('#fit-drop').removeAttribute('aria-busy');}
}
function chooseFit(){if(!pending)$('#fit-file').click();}
$('#fit-drop').addEventListener('click',chooseFit);
$('#fit-drop').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();chooseFit();}});
$('#fit-drop').addEventListener('dragover',e=>{e.preventDefault();$('#fit-drop').classList.add('dragging');});
$('#fit-drop').addEventListener('dragleave',()=>$('#fit-drop').classList.remove('dragging'));
$('#fit-drop').addEventListener('drop',e=>{e.preventDefault();$('#fit-drop').classList.remove('dragging');if(!pending)action(()=>uploadFit(e.dataTransfer.files[0]));});
$('#activity-import-button').addEventListener('click',()=>{
 $('#activity-import').open=true;
 $('#fit-file').click();
});
$('#fit-file').addEventListener('change',e=>{const file=e.target.files[0];e.target.value='';if(!pending)action(()=>uploadFit(file));});
$('#fit-view').addEventListener('click',()=>{$('#activities').scrollIntoView({block:'start'});});
$('#activities').addEventListener('toggle',event=>{
 const details=event.target.closest('[data-route-activity]');
 if(!details)return;
 const container=details.querySelector('[data-activity-map]');
 if(details.open){
  collapsedRouteIds.delete(details.dataset.routeActivity);
  if(!container.hasChildNodes())routeVisibility.observe(details);
 }else{
  collapsedRouteIds.add(details.dataset.routeActivity);
  routeVisibility.unobserve(details);
  clearRouteMap(container);
 }
},true);
$('#actual-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{const b=formValue('#actual-form');const offsetDate=new Date(b.planId+'T'+b.time+':00Z');const tz=state.context.timezone;const parts=new Intl.DateTimeFormat('en-US',{timeZone:tz,timeZoneName:'longOffset'}).formatToParts(offsetDate);const offset=parts.find(p=>p.type==='timeZoneName').value.replace('GMT','')||'+00:00';const startedAt=new Date(b.planId+'T'+b.time+':00'+offset).toISOString();state=await api('activities',{source:'manual',activities:[{startedAt,planId:b.planId,trainingType:b.trainingType,durationSeconds:Number(b.minutes)*60,distanceMeters:b.distanceKm===''?null:Number(b.distanceKm)*1000,avgHeartRate:b.avgHeartRate===''?null:Number(b.avgHeartRate),sport:'running',name:'手動登錄訓練',notes:b.notes}]});render();notice('實際結果已保存，完成度已更新。');});});
$('#llm-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{const b=formValue('#llm-form');b.consent=$('#llm-form').elements.consent.checked;b.disableThinking=$('#llm-form').elements.disableThinking.checked;state=await api('connections',b);render();notice('分析設定已保存，未呼叫模型。');});});
$('#clear-key').addEventListener('click',()=>action(async()=>{state=await api('connections',{...state.connections.llm,mode:'mock',clearKey:true});render();notice('Key 已移除，已切回 Mock。');}));
$('#mcp-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{state=await api('mcp-settings',formValue('#mcp-form'));mcpTools=[];$('#mcp-tool-form').hidden=true;$('#mcp-output').textContent='';render();notice('接口已保存，尚未執行工具。');});});
function showMcp(result){if(result.authorizationUrl){$('#mcp-tools').innerHTML=`<p>需要服務商 OAuth 授權：<a target="_blank" rel="noreferrer" href="${esc(result.authorizationUrl)}">前往登入與授權 ↗</a></p>`;return;}if(result.tools){mcpTools=result.tools;$('#mcp-tools').innerHTML=`<p class="small">找到 ${mcpTools.length} 個工具，${mcpTools.filter(t=>t.readOnly).length} 個明確標記唯讀。工具回傳不會自動寫入個人記憶或呼叫 LLM。</p>`;$('#mcp-tool').innerHTML=mcpTools.filter(t=>t.readOnly).map(t=>`<option>${esc(t.name)}</option>`).join('');$('#mcp-tool-form').hidden=!mcpTools.some(t=>t.readOnly);showSchema();}if(result.result){mcpOutput=result.result;$('#mcp-output').innerHTML=`<h3>工具結果預覽</h3><pre>${esc(JSON.stringify(mcpOutput,null,2))}</pre><p class="small">若工具回傳標準活動陣列，或 structuredContent.activities，可確認後匯入；其他結構請自行轉換為上方標準 JSON。不把自由文字猜成訓練數據。</p><button id="import-mcp-output" class="secondary">將標準活動結果匯入</button>`;}}
function showSchema(){const tool=mcpTools.find(t=>t.name===$('#mcp-tool').value);$('#mcp-schema').textContent=tool?JSON.stringify(tool.inputSchema,null,2):'';}
$('#mcp-tool').addEventListener('change',showSchema);
$('#mcp-connect').addEventListener('click',()=>action(async()=>{notice('連接 MCP 中…');const r=await api('mcp-connect',{});state=r;render();showMcp(r.mcpResult);notice('MCP 狀態已更新；未呼叫 LLM。');}));
$('#mcp-disconnect').addEventListener('click',()=>action(async()=>{state=await api('mcp-disconnect',{});mcpTools=[];$('#mcp-tool-form').hidden=true;$('#mcp-tools').textContent='';$('#mcp-output').textContent='';render();notice('本機 MCP 授權已移除；如需撤銷遠端授權，請到服務商帳戶設定。');}));
$('#mcp-tool-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{const args=JSON.parse($('#mcp-args').value);const r=await api('mcp-call',{name:$('#mcp-tool').value,arguments:args,confirm:true});showMcp(r.mcpResult);notice('唯讀工具已執行，結果尚未匯入。');});});
$('#strava-login').addEventListener('click',()=>action(async()=>{
 if(!state?.connections?.strava?.configured)throw Error('AIAC 尚未開通 Strava 連線。開通後，請在 Strava 登入並授權。');
 const r=await api('strava-authorize',{});
 window.location.assign(r.url);
}));
for(const [id,backfill] of [['#strava-sync',false],['#strava-backfill',true]]){
 $(id).addEventListener('click',()=>action(async()=>{
  notice('正在讀取 Strava 活動…');
  state=await api('strava-sync',{backfill});
  render();
  notice(`已匯入 ${state.imported.added} 筆，重複 ${state.imported.duplicates} 筆。${state.complete?'':'已達單次讀取上限，結果非完整歷史。'}`);
 }));
}
$('#garmin-sync').addEventListener('click',()=>action(async()=>{
 notice('正在下載並解析 Garmin 原始 FIT…');
 try{state=await api('garmin-sync',{});}
 catch(error){
  const refreshed=await api('state').catch(()=>null);
  if(refreshed){state=refreshed;render();}
  throw error;
 }
 render();
 const {files,added,duplicates,withoutFit,more}=state.imported;
 notice(`已讀取 ${files} 個 FIT，新增 ${added} 筆，合併或去重 ${duplicates} 筆。${withoutFit?` ${withoutFit} 筆沒有可用 FIT。`:''}${more?' 可再次同步以讀取下一批。':''}`);
}));
$('#strava-disconnect').addEventListener('click',()=>action(async()=>{state=await api('strava-disconnect',{});render();notice('Strava 已撤銷連接；已匯入的活動仍保留。');}));
$('#import-json').addEventListener('click',()=>action(async()=>{state=await api('activities',{source:$('#json-source').value,activities:JSON.parse($('#activity-json').value)});render();notice(`已新增 ${state.imported.added} 筆活動。`);}));
document.addEventListener('click',e=>{const save=e.target.closest('[data-link-save]'),del=e.target.closest('[data-delete-activity]'),analyze=e.target.closest('[data-analyze]');if(save)action(async()=>{const id=save.dataset.linkSave;state=await api('activity-link',{id,planId:document.querySelector(`[data-link-date="${id}"]`).value,trainingType:document.querySelector(`[data-link-type="${id}"]`).value});render();notice('課表對應已保存，時間與目的完成度已重新計算。');});if(del&&window.confirm('確定移除此活動紀錄？原始 FIT 檔會保留到重設全部資料。'))action(async()=>{state=await api('activity-delete',{id:del.dataset.deleteActivity});render();notice('活動紀錄已移除。');});if(analyze)action(async()=>{notice('AI 教練分析中，請稍候…');state=await api('coach',{kind:'workout',message:'請分析這份實際訓練結果，對照預計課表並區分事實與假設。',activityId:analyze.dataset.analyze});render();focusRecommendation();notice('活動分析已保存。');});if(e.target.id==='import-mcp-output')action(async()=>{let data=mcpOutput.structuredContent;if(!data){const t=mcpOutput.content?.find(c=>c.type==='text');data=JSON.parse(t?.text||'null');}const activities=Array.isArray(data)?data:data?.activities;state=await api('activities',{source:new URL(state.connections.mcp.url).hostname==='mcp.strava.com'?'strava-mcp':'mcp',activities});render();notice(`已新增 ${state.imported.added} 筆、重複 ${state.imported.duplicates} 筆。`);});});
$('#activity-search').addEventListener('input',()=>{if(state)filterActivities();});
$('#activity-source-filter').addEventListener('change',()=>{if(state)filterActivities();});
document.addEventListener('click',event=>{
 const open=event.target.closest('[data-open-activity]');
 if(open){
  showPage('activity-log');
  $('#activity-search').value='';
  $('#activity-source-filter').value='';
  filterActivities();
  const card=[...$('#activities').children].find(item=>item.dataset.activityId===open.dataset.openActivity);
  if(card)card.querySelector('.activity-assignment').open=true;
  card?.scrollIntoView({block:'start'});
  card?.querySelector('[data-link-date]')?.focus({preventScroll:true});
  return;
 }
 const button=event.target.closest('[data-plan-link-activity]');
 if(!button)return;
 action(async()=>{
  const id=button.dataset.planLinkActivity;
  const activity=state.activities.find(item=>item.id===id);
  state=await api('activity-link',{id,planId:button.dataset.planLinkDate,trainingType:activity.trainingType});
  render();
  notice('已對應當天課表，時間完成度已更新。');
 });
});
const clearIntervalsDetails=mountIntervalsActivityDetails($('#activities'),{
 fetchDetails:id=>api('intervals-activity-data',{id}),renderCharts:renderActivityCharts,
 renderIntervals:intervals=>intervals.length?renderLapFacts(intervals,'intervals.icu 分段'):'<p class="small">此活動沒有分段資料。</p>'
});
try{state=await api('state');render();if(offlineCopy?.queued().length)void reconnect();}
catch(e){
 state=e.offline?offlineCopy?.open()??undefined:undefined;
 if(state){render();notice('目前離線，顯示這台裝置保存的訓練。可以照常訓練和記錄，連上網路後會自動上傳。');}
 else notice('無法讀取訓練資料。'+e.message);
}

const stravaDetailCache=new WeakMap();
$('#activities').addEventListener('click', event=>{
 const button=event.target.closest('[data-fit-charts]');
 if(!button)return;
 const output=button.closest('details').querySelector('[data-fit-chart-output]');
 if(output.childNodes.length)return;
 action(async()=>{
  notice('正在解析本機 FIT…');
  const id=button.closest('[data-activity-id]').dataset.activityId;
  const data=await api('fit-activity-data',{id});
  renderActivityCharts(output,data.streams);
  output.insertAdjacentHTML('beforeend',renderLapFacts(data.laps??[]));
  notice('');
 });
});
$('#activities').addEventListener('click', event => {
 const button=event.target.closest('[data-strava-download],[data-strava-charts]');
 if(!button)return;
 const panel=button.closest('[data-strava-detail]');
 const id=panel.dataset.stravaDetail;
 action(async()=>{
  notice('正在讀取 Strava 詳情與逐點資料…');
  let data=stravaDetailCache.get(panel);
  if(!data){
   data=await api('strava-activity-data',{id});
   stravaDetailCache.set(panel,data);
  }
  if(button.hasAttribute('data-strava-charts')){
   renderActivityCharts(panel.querySelector('[data-strava-chart-output]'),data.streams);
   renderStravaLaps(panel.querySelector('[data-strava-lap-output]'),data.activity);
   notice('');
   return;
  }
  const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
  const download=document.createElement('a');
  download.href=url;
  download.download='AIAC-Strava-'+id+'.json';
  download.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  notice(data.streams?'已下載 Strava 詳情與逐點資料。':'已下載活動詳情，Strava 未提供逐點資料。');
 });
});
