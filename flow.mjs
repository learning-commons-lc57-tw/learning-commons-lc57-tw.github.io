// Operator-only short synthetic teacher/student/witness flow. No local or server access token storage.
import {post,validateEndpoint} from './transport.mjs';
import {sha256,seal,open,restoreRecovery} from './envelope.mjs';
import {DriveEvent} from './drive-event.mjs';
import {SCOPE} from './drive-base.mjs';
const $=id=>document.getElementById(id),actor=()=>card?.actor,drive=new DriveEvent();
let card=null,encrypted=null,raw=null,target=null,readback=false,checkpointSaved=false,witnessRecord=null,busy=false,cp=null,confirmed=false;
const allowed=location.origin==='https://learning-commons-lc57-tw.github.io';
const assert=(x,e)=>{if(!x)throw Error(e);};
function status(s){$('log').textContent+=s+'\n';}
function refresh(){
 const role=card?.role,teacher=role==='teacher',student=role==='student',wit=role==='witness',online=teacher&&!!drive.session,active=allowed&&!busy;
 for(const id of ['login','receive','reserve','save','write','ack','check','clean','disconnect','send','witness','witnessLoad','recover'])$(id).disabled=true;
 $('card').disabled=!active||!!drive.session;
 $('login').disabled=!active||!teacher||online;$('recover').disabled=!active||!teacher;$('receive').disabled=!active||!online;
 $('reserve').disabled=!active||!online||!raw;$('save').disabled=!active||!target;
 $('write').disabled=!active||!online||!checkpointSaved||!target||!raw;
 $('ack').disabled=!active||!online||!readback;$('check').disabled=!active||!online||!target;
 $('clean').disabled=!active||!online||!raw||!confirmed||!checkpointSaved;
 $('disconnect').disabled=!active||!online;
 $('send').disabled=!active||!student;$('witnessLoad').disabled=!active||!wit;$('witness').disabled=!active||!wit||!witnessRecord;
}
async function work(fn){if(!allowed||busy)return;busy=true;refresh();try{await fn();}catch(e){status('BLOCKED '+String(e.message||'ERROR').slice(0,90));}finally{busy=false;refresh();}}
function broker(action,cap,data={}){assert($('endpoint').value.trim()===card.endpoint,'ENDPOINT_MISMATCH');return post(card.endpoint,{action,run:card.run,tenant:card.tenant,cap,...data}).then(r=>{if(!r?.ok)throw Error(r?.error||'BROKER_REJECTED');return r;});}
function expectedRaw(){return JSON.stringify({schema:'LC58-synthetic-v1',run:card.run,actor:actor(),answer:'合成原答 '+actor()+' 🌱'});}
function evidence(){return {receipt:target.receipt,ciphertext_hash:target.ciphertext_hash,file_id:target.file_id,event_hash:target.event_hash};}
$('card').onchange=()=>work(async()=>{
 let f=$('card').files[0];assert(f&&f.size<32000,'INVALID_PRIVATE_CARD');let x=JSON.parse(await f.text());
 assert(x.schema==='LC58-operator-card-v1'&&['teacher','student','witness'].includes(x.role)&&['A','B'].includes(x.actor)&&x.tenant==='tenant-'+x.actor&&/^[a-zA-Z0-9_-]{8,96}$/.test(x.run),'INVALID_CARD');
 validateEndpoint(x.endpoint);$('endpoint').value=x.endpoint;drive.close();card=x;cp={run:x.run,identities:x.identities||{}};encrypted=raw=target=witnessRecord=null;readback=checkpointSaved=confirmed=false;
 status('已載入合成測試角色 '+x.actor+' '+x.role+'；未顯示憑證。');
});
$('login').onclick=()=>{
 if(!allowed||busy||card?.role!=='teacher'||!window.google?.accounts?.oauth2)return status('GIS_NOT_READY');
 assert(/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test($('client').value),'CLIENT_REQUIRED');
 const email=$('email').value.trim();assert(email.includes('@')&&cp.identities?.[actor()],'IDENTITY_PIN_REQUIRED');
 const client=google.accounts.oauth2.initTokenClient({client_id:$('client').value.trim(),scope:SCOPE,include_granted_scopes:false,callback:r=>work(async()=>{
 assert(!r.error&&r.access_token&&google.accounts.oauth2.hasGrantedAllScopes(r,SCOPE)&&String(r.scope||'').split(' ').filter(Boolean).every(s=>s===SCOPE),'SCOPE_OR_CONSENT_REJECTED');
 const id=await drive.enroll(r.access_token,email,actor(),cp);assert(id===cp.identities[actor()],'BOUND_ACCOUNT_MISMATCH');$('email').value='';status('ACCOUNT_OK_OWN_DRIVE_ONLY');
 }),error_callback:()=>status('OAUTH_DIALOG_ERROR')});client.requestAccessToken({prompt:'select_account'});
};
$('send').onclick=()=>work(async()=>{assert(card.role==='student','DENIED');if(!encrypted)encrypted=await seal({binding:card.binding,public_key:card.public_key,original:expectedRaw()});let r=await broker('submit',card.cap,{binding:card.binding,...encrypted});status(r.status+'；答案已收到，等待老師同步（不是 Drive 已保存）。');});
$('receive').onclick=()=>work(async()=>{assert(card.role==='teacher','DENIED');const r=await broker('inbox',card.readCap);assert(r.pending,'NO_PENDING');const recovered=await restoreRecovery(card.recovery,$('pass').value,card.binding.kid);const out=await open({binding:r.binding,envelope:r.pending.envelope,ciphertext_hash:r.pending.ciphertext_hash,privateKey:recovered.privateKey});assert(out.text===expectedRaw(),'SYNTHETIC_ORIGINAL_MISMATCH');raw=out.text;encrypted={receipt:r.pending.receipt,ciphertext_hash:r.pending.ciphertext_hash,reservation:r.pending.reservation};$('pass').value='';status('DECRYPTED_EXACT_ORIGINAL; 尚未寫入 Drive');});
$('reserve').onclick=()=>work(async()=>{
 assert(raw&&encrypted&&drive.session,'NOT_READY');const hash=await sha256(raw),id=encrypted.reservation?.file_id||await drive.generate(actor(),cp);
 assert(!encrypted.reservation||encrypted.reservation.event_hash===hash,'RESERVATION_HASH_MISMATCH');
 const r=await broker('reserve',card.readCap,{receipt:encrypted.receipt,ciphertext_hash:encrypted.ciphertext_hash,file_id:id,event_hash:hash});
 assert(r.status==='RESERVED'&&r.reservation.file_id===id&&r.reservation.event_hash===hash,'RESERVATION_UNCONFIRMED');
 target={run:card.run,tenant:card.tenant,receipt:encrypted.receipt,ciphertext_hash:encrypted.ciphertext_hash,file_id:id,event_hash:hash};checkpointSaved=false;status('RESERVED_FIXED_ID; 請先下載檢查點');
});
$('save').onclick=()=>{if(!allowed||!target)return;const x={schema:'LC58-exact-checkpoint-v1',...target,readback};const url=URL.createObjectURL(new Blob([JSON.stringify(x)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='LC58-checkpoint-'+actor()+'.json';a.click();URL.revokeObjectURL(url);checkpointSaved=true;refresh();status('CHECKPOINT_DOWNLOAD_REQUESTED; 確認保存後才寫入');};
$('recover').onchange=()=>work(async()=>{assert(card.role==='teacher','DENIED');let f=$('recover').files[0];assert(f&&f.size<2048,'INVALID_CHECKPOINT');const x=JSON.parse(await f.text());assert(x.schema==='LC58-exact-checkpoint-v1'&&x.run===card.run&&x.tenant===card.tenant&&x.event_hash===await sha256(expectedRaw()),'CHECKPOINT_MISMATCH');const r=await broker('inbox',card.readCap);assert((r.pending?.receipt===x.receipt&&r.pending?.ciphertext_hash===x.ciphertext_hash&&r.pending?.reservation?.file_id===x.file_id&&r.pending?.reservation?.event_hash===x.event_hash)||(r.pending===null&&r.confirmed?.receipt===x.receipt&&r.confirmed.ciphertext_hash===x.ciphertext_hash),'UNKNOWN_CHECKPOINT');target={run:x.run,tenant:x.tenant,receipt:x.receipt,ciphertext_hash:x.ciphertext_hash,file_id:x.file_id,event_hash:x.event_hash};checkpointSaved=true;readback=false;confirmed=r.pending===null;if(confirmed){raw=expectedRaw();status('SYNTHETIC_ONLY_CLEANUP_RECOVERY');}else{status('RESERVATION_RESTORED; 仍須解密原件並驗讀，不直接重建。');}});
$('write').onclick=()=>work(async()=>{if(!window.confirm('檢查點已確認保存？只建立本輪精確預留 ID 的合成檔。'))return;status(await drive.write(actor(),cp,target,raw));readback=true;});
$('ack').onclick=()=>work(async()=>{assert(readback,'DRIVE_READBACK_REQUIRED');assert(await drive.readExact(actor(),cp,target,raw)==='EXACT_READBACK_OK','DRIVE_READBACK_REQUIRED');let r=await broker('ack',card.ackCap,evidence());status(r.status+'；仍保留密文，等待獨立操作員見證。');});
$('witnessLoad').onchange=()=>work(async()=>{assert(card.role==='witness','DENIED');let f=$('witnessLoad').files[0];assert(f&&f.size<2048,'INVALID_CHECKPOINT');let x=JSON.parse(await f.text());assert(x.schema==='LC58-exact-checkpoint-v1'&&x.run===card.run&&x.tenant===card.tenant&&x.readback===true,'INVALID_READBACK_CHECKPOINT');witnessRecord=x;status('見證候選已載入；需人工/測試操作員檢查實際 Google 讀回才可確認。');});
$('witness').onclick=()=>work(async()=>{if(!window.confirm('已獨立確認該老師真 Google 原文讀回？此為本輪合成見證，不是正式 broker 驗證。'))return;const {receipt,ciphertext_hash,file_id,event_hash}=witnessRecord;status((await broker('witness',card.cap,{receipt,ciphertext_hash,file_id,event_hash})).status);});
$('check').onclick=()=>work(async()=>{const r=await broker('inbox',card.readCap);assert(r.pending===null&&r.confirmed?.receipt===target.receipt&&r.confirmed.ciphertext_hash===target.ciphertext_hash,'STILL_PENDING');confirmed=true;status('CENTRAL_PAYLOAD_REMOVED');});
$('clean').onclick=()=>work(async()=>{if(!window.confirm('只清理本輪精確識別的合成 Drive 檔案？'))return;status(await drive.trash(actor(),cp,target,raw));});
$('disconnect').onclick=()=>{drive.close();$('email').value=$('pass').value='';raw=encrypted=target=null;readback=checkpointSaved=confirmed=false;status('DISCONNECTED');refresh();};
refresh();
