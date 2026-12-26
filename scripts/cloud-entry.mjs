import {createOfflineCopy} from '../src/offline-copy.mjs';
import {mountHomeScreen} from './app/home-screen.js';
document.body.classList.add('cloud-preview');
const disabled=['#llm-form button','#llm-form input','#llm-form select','#clear-key','#mcp-form button','#mcp-form input',
 '#strava-login','#strava-sync','#strava-backfill','#strava-disconnect','#garmin-sync','#reset'];
const decorate=()=>{
  for(const node of document.querySelectorAll(disabled.join(',')))node.disabled=true;
  document.querySelector('#key-status').textContent='雲端試用使用伺服器設定的模型與額度。';
  // The shared texts explain the local version's .env file, which the hosted version does not have.
  const intervals=document.querySelector('#intervals-status'),garmin=document.querySelector('#garmin-status');
  if(intervals.textContent.startsWith('尚未設定'))intervals.textContent='尚未設定，同步先停用。請在伺服器加入 INTERVALS_API_KEY 與 INTERVALS_ATHLETE_ID。';
  if(garmin.textContent.includes('.env'))garmin.textContent='雲端版不直接連 Garmin，請透過 intervals.icu 同步。';
};
globalThis.AIAC_CLOUD={offlineCopy:createOfflineCopy({storage:localStorage})};
mountHomeScreen();
document.addEventListener('aiac-rendered',decorate);
const fitHelp=document.querySelector('#fit-drop p');
if(fitHelp)fitHelp.textContent='選擇或拖入 FIT · 雲端上限 4 MB';
const signIn=document.createElement('a');
signIn.href='/api/state';
signIn.className='secondary';
signIn.textContent='登入雲端試用';
document.querySelector('main > header').append(signIn);
// The mode label is filled in only after the owner's data has loaded. A failed attempt keeps the way to sign in on screen.
const entrances=[signIn],signedIn=()=>document.querySelector('#mode').textContent.trim()!=='';
document.addEventListener('aiac-rendered',()=>{for(const link of entrances)link.hidden=signedIn();});
// Set by scripts/build-cloudflare.mjs, where the demo lives on the same address.
if(AIAC_DEMO_PATH){
  const demo=Object.assign(document.createElement('a'),{href:AIAC_DEMO_PATH,className:'secondary',textContent:'免登入試用'});
  signIn.after(demo);entrances.push(demo);
}
await import('../public/app.js');
decorate();
