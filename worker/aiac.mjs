// Cloudflare entry. Only /api/*, the two pages (/ and /demo/) and unknown addresses arrive here; other files are served without it.
import {createCloudHandler} from '../src/cloud-handler.mjs';
import {withD1State} from '../src/d1-store.mjs';
import {r2FitStore} from '../src/r2-fit-store.mjs';
import {PREVIEW_HEADERS,SECURITY_HEADERS,TRANSPORT_HEADERS} from '../src/security-headers.mjs';

const HEADERS={...SECURITY_HEADERS,...TRANSPORT_HEADERS,...PREVIEW_HEADERS};
const PAGES=new Set(['/','/demo/']);

// Never log request data. D1's own messages describe the database, not the owner's records.
const onError=error=>console.error('AIAC state error:',/^D1/.test(error?.message??'')?error.message:error?.name);
const handlerFor=env=>createCloudHandler({env,httpCron:false,onError,
  withState:env.DB&&(run=>withD1State(env.DB,run)),fitStore:r2FitStore(env.FIT)});

export default {
  async fetch(request,env,ctx) {
    const url=new URL(request.url);
    // The public address answers over https only, before anyone is asked for a password.
    if(url.protocol==='http:'&&url.hostname===new URL(env.AIAC_ORIGIN).hostname){
      url.protocol='https:';return new Response(null,{status:308,headers:{Location:url.href}});
    }
    if(PAGES.has(url.pathname))return env.ASSETS.fetch(request);
    // An unknown address is a plain 404. It must not ask for the password.
    if(!url.pathname.startsWith('/api/'))return new Response('Not found',{status:404,headers:HEADERS});
    const work=handlerFor(env)(request);
    // Finish saving and release the lock even when the phone drops the connection.
    ctx.waitUntil(work.catch(()=>{}));
    const response=await work;
    const headers=new Headers(response.headers);
    for(const [name,value] of Object.entries(HEADERS))headers.set(name,value);
    return new Response(response.body,{status:response.status,headers});
  },
  async scheduled(event,env) {
    const response=await handlerFor(env).sync(env.AIAC_ORIGIN);
    if(!response.ok)console.error('AIAC daily sync:',response.status,(await response.json()).error);
  },
};
