// Operator-only short synthetic teacher/student/witness flow. No local or server access token storage.
import {TeacherPreauth} from './preauth.mjs';
import {sha256,seal,open,restoreRecovery} from './envelope.mjs';
import {DriveEvent} from './drive-event.mjs';
import {SCOPE} from './drive-base.mjs';
const $=id=>document.getElementById(id),actor=()=>card?.actor,drive=new DriveEvent(),gate=new TeacherPreauth({drive});
let pendingCard=null,armManifest=null,authPending=false,oauthGeneration=0,wasReady=false,card=null,encrypted=null,raw=null,target=null,readback=false,checkpointSaved=false,witnessRecord=null,busy=false,cp=null,confirmed=false;
const allowed=location.origin==='https://learning-commons-lc57-tw.github.io';
const assert=(x,e)=>{if(!x)throw Error(e);};
function status(s){$('log').textContent+=s+'\n';}
function refresh(){
 const state=gate.state,armed=state==='ARMED',ready=state==='PREFLIGHT_READY',active=allowed&&!busy&&!authPending;
 let human={EMPTY:'準備登入，尚未同步',PINNED:'已固定身份，準備登入，尚未同步',PREFLIGHT_READY:'身份已驗證，尚未同步',ARMED:'已啟用，待收件／同步'}[state];if((state==='PREFLIGHT_READY'||state==='ARMED'))wasReady=true;if(state==='EMPTY'&&wasReady){human='逾期或登入失效／已離開，中止同步';}if(state==='ARMED'&&readback)human='已寫入且已逐字讀回';if(state==='ARMED'&&confirmed)human='中央已確認（本輪見證）';$('state').textContent=state+'：'+human+'；本頁僅合成驗證。';
 $('pin').disabled=!active||state!=='EMPTY';$('actor').disabled=!active||state!=='EMPTY';
 $('login').disabled=!active||state!=='PINNED';
 $('checkReady').disabled=!active||!ready;
 $('card').disabled=!active||!ready;$('armManifest').disabled=!active||!ready;
 $('arm').disabled=!active||!ready||!pendingCard||!armManifest;
 for(const id of ['receive','reserve','save','write','ack','check','clean','recover'])$(id).disabled=true;
 $('recover').disabled=!active||!armed;$('receive').disabled=!active||!armed;
 $('reserve').disabled=!active||!armed||!raw;$('save').disabled=!active||!armed||!target;
 $('write').disabled=!active||!armed||!checkpointSaved||!target||!raw;
 $('ack').disabled=!active||!armed||!readback;$('check').disabled=!active||!armed||!target;
 $('clean').disabled=!active||!armed||!raw||!confirmed||!checkpointSaved;
 $('disconnect').disabled=busy||state==='EMPTY'&&!authPending;
}
function clear(){pendingCard=armManifest=card=encrypted=raw=target=cp=null;readback=checkpointSaved=confirmed=false;for(const id of ['pin','card','armManifest','recover','email','pass'])$(id).value='';}
async function work(fn){if(!allowed||busy||authPending)return;busy=true;refresh();try{await fn();}catch(e){status('BLOCKED '+String(e.message||'ERROR').slice(0,90));}finally{busy=false;refresh();}}
async function broker(action,cap,data={}){const r=await gate.broker(action,data);if(!r?.ok)throw Error(r?.error||'BROKER_REJECTED');return r;}
function expectedRaw(){return JSON.stringify({schema:'LC58-synthetic-v1',run:card.run,actor:actor(),answer:'合成原答 '+actor()+' 🌱'});}
function evidence(){return {receipt:target.receipt,ciphertext_hash:target.ciphertext_hash,file_id:target.file_id,event_hash:target.event_hash};}
$('pin').onchange=()=>work(async()=>{let f=$('pin').files[0];assert(f&&f.size<32000,'INVALID_PIN_FILE');gate.pin(JSON.parse(await f.text()),$('actor').value);wasReady=false;status('已固定教師身份；尚未登入／部署／寫入。');});
$('login').onclick=()=>{
 if(!allowed||busy||authPending||gate.state!=='PINNED'||!window.google?.accounts?.oauth2)return status('GIS_NOT_READY');
 let epoch;const attempt=++oauthGeneration;
 try{
  assert(/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test($('client').value),'CLIENT_REQUIRED');
  const email=$('email').value.trim();assert(email.includes('@'),'EMAIL_REQUIRED');epoch=gate.begin();authPending=true;refresh();
  const client=google.accounts.oauth2.initTokenClient({client_id:$('client').value.trim(),scope:SCOPE,include_granted_scopes:false,callback:async r=>{
   if(attempt!==oauthGeneration)return;try{assert(google.accounts.oauth2.hasGrantedAllScopes(r,SCOPE),'SCOPE_OR_CONSENT_REJECTED');await gate.authorize(epoch,r,email);$('email').value='';status('PREFLIGHT_READY；僅真 Google 身份讀回，尚無 GAS / Drive 寫入。');}catch(e){gate.cancel(epoch);status('AUTH_BLOCKED；請重新固定身份。');}finally{if(attempt===oauthGeneration){authPending=false;refresh();}}
  },error_callback:()=>{if(attempt!==oauthGeneration)return;gate.cancel(epoch);authPending=false;status('OAUTH_DIALOG_ERROR');refresh();}});client.requestAccessToken({prompt:'select_account'});
 }catch(e){if(epoch)gate.cancel(epoch);authPending=false;status('AUTH_BLOCKED');refresh();}
};
$('checkReady').onclick=()=>work(async()=>{const ms=await gate.checkReady();assert(ms>=50*60*1000,'INSUFFICIENT_AUTH_WINDOW');status('READY_CHECK_OK；可用秒數 '+Math.floor(ms/1000));});
$('card').onchange=()=>work(async()=>{pendingCard=null;const f=$('card').files[0];assert(f&&f.size<32000,'INVALID_PRIVATE_CARD');pendingCard=await f.text();status('教師卡待核對，未啟用。');});
$('armManifest').onchange=()=>work(async()=>{armManifest=null;const f=$('armManifest').files[0];assert(f&&f.size<4000,'INVALID_ARM_FILE');armManifest=JSON.parse(await f.text());status('部署核准清單待核對，未啟用。');});
$('arm').onclick=()=>work(async()=>{if(!window.confirm('確認這是已核准的新短效合成部署及精確角色卡？'))return;await gate.arm(armManifest,pendingCard,true);const ctx=gate.context;card=ctx.card;cp=ctx.cp;pendingCard=armManifest=null;$('card').value=$('armManifest').value='';status('ARMED；尚未收件／寫入。');});
$('receive').onclick=()=>work(async()=>{assert(card.role==='teacher','DENIED');const r=await broker('inbox',card.readCap);assert(r.pending,'NO_PENDING');const recovered=await restoreRecovery(card.recovery,$('pass').value,card.binding.kid);const out=await open({binding:r.binding,envelope:r.pending.envelope,ciphertext_hash:r.pending.ciphertext_hash,privateKey:recovered.privateKey});assert(out.text===expectedRaw(),'SYNTHETIC_ORIGINAL_MISMATCH');raw=out.text;encrypted={receipt:r.pending.receipt,ciphertext_hash:r.pending.ciphertext_hash,reservation:r.pending.reservation};$('pass').value='';status('DECRYPTED_EXACT_ORIGINAL；已收到待同步，尚未寫入 Drive。');});
$('reserve').onclick=()=>work(async()=>{
 assert(raw&&encrypted&&drive.session,'NOT_READY');await gate.checkReady();assert(gate.state==='ARMED','NOT_ARMED');const hash=await sha256(raw),id=encrypted.reservation?.file_id||await drive.generate(actor(),cp);
 assert(!encrypted.reservation||encrypted.reservation.event_hash===hash,'RESERVATION_HASH_MISMATCH');
 const r=await broker('reserve',card.readCap,{receipt:encrypted.receipt,ciphertext_hash:encrypted.ciphertext_hash,file_id:id,event_hash:hash});
 assert(r.status==='RESERVED'&&r.reservation.file_id===id&&r.reservation.event_hash===hash,'RESERVATION_UNCONFIRMED');
 target={run:card.run,tenant:card.tenant,receipt:encrypted.receipt,ciphertext_hash:encrypted.ciphertext_hash,file_id:id,event_hash:hash};checkpointSaved=false;status('RESERVED_FIXED_ID; 請先下載檢查點');
});
$('save').onclick=()=>{if(!allowed||!target)return;const x={schema:'LC58-exact-checkpoint-v1',...target,readback};const url=URL.createObjectURL(new Blob([JSON.stringify(x)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='LC58-checkpoint-'+actor()+'.json';a.click();URL.revokeObjectURL(url);checkpointSaved=true;refresh();status('CHECKPOINT_DOWNLOAD_REQUESTED; 確認保存後才寫入');};
$('recover').onchange=()=>work(async()=>{assert(card.role==='teacher','DENIED');let f=$('recover').files[0];assert(f&&f.size<2048,'INVALID_CHECKPOINT');const x=JSON.parse(await f.text());assert(x.schema==='LC58-exact-checkpoint-v1'&&x.run===card.run&&x.tenant===card.tenant&&x.event_hash===await sha256(expectedRaw()),'CHECKPOINT_MISMATCH');const r=await broker('inbox',card.readCap);assert((r.pending?.receipt===x.receipt&&r.pending?.ciphertext_hash===x.ciphertext_hash&&r.pending?.reservation?.file_id===x.file_id&&r.pending?.reservation?.event_hash===x.event_hash)||(r.pending===null&&r.confirmed?.receipt===x.receipt&&r.confirmed.ciphertext_hash===x.ciphertext_hash),'UNKNOWN_CHECKPOINT');target={run:x.run,tenant:x.tenant,receipt:x.receipt,ciphertext_hash:x.ciphertext_hash,file_id:x.file_id,event_hash:x.event_hash};checkpointSaved=true;readback=false;confirmed=r.pending===null;if(confirmed){raw=expectedRaw();status('SYNTHETIC_ONLY_CLEANUP_RECOVERY');}else{status('RESERVATION_RESTORED; 仍須解密原件並驗讀，不直接重建。');}});
$('write').onclick=()=>work(async()=>{if(!window.confirm('檢查點已確認保存？只建立本輪精確預留 ID 的合成檔。'))return;await gate.checkReady();assert(gate.state==='ARMED','NOT_ARMED');const result=await drive.write(actor(),cp,target,raw);assert(result==='EXACT_READBACK_OK','READBACK_UNCONFIRMED');readback=true;status(result+'；已寫入且已逐字讀回，尚待中央確認。');});
$('ack').onclick=()=>work(async()=>{assert(readback,'DRIVE_READBACK_REQUIRED');await gate.checkReady();assert(gate.state==='ARMED','NOT_ARMED');assert(await drive.readExact(actor(),cp,target,raw)==='EXACT_READBACK_OK','DRIVE_READBACK_REQUIRED');let r=await broker('ack',card.ackCap,evidence());status(r.status+'；仍保留密文，等待獨立操作員見證。');});
$('check').onclick=()=>work(async()=>{const r=await broker('inbox',card.readCap);assert(r.pending===null&&r.confirmed?.receipt===target.receipt&&r.confirmed.ciphertext_hash===target.ciphertext_hash,'STILL_PENDING');confirmed=true;status('CENTRAL_PAYLOAD_REMOVED；中央已確認，密文已清除。');});
$('clean').onclick=()=>work(async()=>{if(!window.confirm('只清理本輪精確識別的合成 Drive 檔案？'))return;await gate.checkReady();assert(gate.state==='ARMED','NOT_ARMED');status(await drive.trash(actor(),cp,target,raw));});
$('disconnect').onclick=()=>{oauthGeneration++;gate.disconnect();clear();authPending=false;status('DISCONNECTED；重新開頁須重新 Google 驗證及啟用，保存的精確檢查點仍可復核。');refresh();};
window.addEventListener('pagehide',()=>{gate.disconnect();clear();});
setInterval(()=>{if(gate.state==='EMPTY'&&(card||pendingCard||armManifest)){clear();status('逾期或登入失效，中止同步。精確檢查點仍應保存供清場。');}refresh();},1000);
refresh();
