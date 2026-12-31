// Both modes use the SAME workbench UI and real candidate modules, with distinct adapters.
// Fixture only accepts loopback; live mode generated separately following Human approval.
import {config} from './config.mjs?v=lc64b-8df897c-v28';
import {sha256} from './core/envelope.mjs';
import {gisTeacherLogin,gisDriveAccess} from './core/identity.mjs';
const c=(x,e)=>{if(!x)throw Error(e)},approvedOrigin='https://learning-commons-lc57-tw.github.io';
export const isFixture=config.mode==='fixture';
if(isFixture)c(['127.0.0.1','localhost'].includes(location.hostname),'LOCAL_FIXTURE_ONLY');else c(config.mode==='google-test'&&location.origin===approvedOrigin&&/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,300}\/exec$/.test(config.endpoint)&&typeof config.client_id==='string'&&config.client_id.endsWith('.apps.googleusercontent.com'),'LIVE_CONFIG_NOT_APPROVED');
const pins=[['lesson.json','9de732f6cc8e112ce0e3c873043bf41298d506644e0792fd42c240b859f0d3c9'],['lesson2.json','6eaac3806545a1a2fb7b33d9e3da839da357bbb34d8db2daecffc68463e68eaa']];
export async function loadCatalog(){if(isFixture)return (await fetch('/fixture/catalog')).json();const items=[];for(const [file,pin] of pins){const r=await fetch('./'+file,{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});c(r.ok,'MATERIAL_UNAVAILABLE');const raw=await r.text();c(await sha256(raw)===pin,'MATERIAL_SHA_MISMATCH');const lesson=JSON.parse(raw);items.push({file,lesson,pack:{pack_id:lesson.pack_id,version:lesson.version,sha256:pin}})}return {...items[0],items}}
async function fixturePost(path,data){c(isFixture,'FIXTURE_FORBIDDEN');const r=await fetch('/fixture/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),credentials:'omit',cache:'no-store'}),x=await r.json();c(r.ok&&x.ok!==false,x.error||'未取得確認');return x}
export async function brokerCall(body){
 if(isFixture)return fixturePost('broker',body);
 const raw=JSON.stringify(body);c(new TextEncoder().encode(raw).length<=10000,'BODY_LIMIT');
 // ContentService's prior real LC58/62 CORS transport: simple text/plain POST, redirects only
 // on pinned Google endpoint, CSP limits destinations. Never URL/query token or no-cors.
 const r=await fetch(config.endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:raw,credentials:'omit',mode:'cors',cache:'no-store',redirect:'follow',referrerPolicy:'no-referrer'});
 c(r.ok&&!['opaque','opaqueredirect'].includes(r.type),'BROKER_RESPONSE_UNCONFIRMED');const u=new URL(r.url);c(u.protocol==='https:'&&['script.google.com','script.googleusercontent.com'].includes(u.hostname)&&!u.username&&!u.password&&!u.port,'BROKER_REDIRECT_DENIED');const x=await r.json();c(x.ok,x.error||'BROKER_REJECTED');return x;
}
export async function requestIdentity(actor,nonce,button){
 if(isFixture)return (await fixturePost('idp',{actor,nonce})).credential;
 c(globalThis.google?.accounts?.id,'GOOGLE_SIGNIN_NOT_READY');
 return new Promise((ok,no)=>{const timeout=setTimeout(()=>no(Error('SIGNIN_TIMEOUT_REOPEN')),170000);gisTeacherLogin({client_id:config.client_id,nonce,button,callback:x=>{clearTimeout(timeout);button.replaceChildren();ok(x)},onError:e=>{clearTimeout(timeout);no(e)}})});
}
export async function requestDrive(actor,email,button){
 if(isFixture)return {scope:'https://www.googleapis.com/auth/drive.file',access_token:'LC64-synthetic-'+actor};
 c(globalThis.google?.accounts?.oauth2,'GOOGLE_AUTH_NOT_READY');
 return new Promise((ok,no)=>{const timeout=setTimeout(()=>{button.hidden=true;no(Error('DRIVE_AUTH_TIMEOUT'))},170000);
  const tokenClient=gisDriveAccess({client_id:config.client_id,verifiedEmail:email,callback:x=>{clearTimeout(timeout);button.hidden=true;ok(x)},onError:e=>{clearTimeout(timeout);button.hidden=true;no(e)}});button.hidden=false;button.onclick=()=>tokenClient.requestAccessToken({prompt:'select_account'});
 });
}
export const driveFetch=(url,opt)=>{if(!isFixture)return fetch(url,opt);const p=new URL(url);c(p.hostname==='www.googleapis.com','DESTINATION');return fetch('/fixture/drive'+p.pathname+p.search,opt)};
