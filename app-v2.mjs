import {DriveProbe,SCOPE,newCheckpoint,validate,actors} from './contract-v2.mjs';
import {APPROVED_ORIGIN} from './config.mjs';
const $=id=>document.getElementById(id), probe=new DriveProbe(), key='LC57-HTTPS-SYNTHETIC-v1';
let cp=newCheckpoint(), saved=false, busy=false, verified=false, generation=0;
const enabled=location.protocol==='https:'&&location.origin===APPROVED_ORIGIN;
const label=()=>$('actor').value;
function log(x){$('log').textContent+=x+'\n';}
function persist(){validate(cp);localStorage.setItem(key,JSON.stringify(cp));if(localStorage.getItem(key)!==JSON.stringify(cp))throw Error('CHECKPOINT_NOT_DURABLE');}
function refresh(){const a=label(),online=!!probe.session&&probe.session.actor===a&&!busy;
 $('login').disabled=!enabled||busy;$('reserve').disabled=!enabled||!online||!!cp.events[a].length;
 $('save').disabled=!enabled||busy||!cp.events[a].length;
 $('write').disabled=!enabled||!online||!saved||cp.events[a].length!==2;
 $('cleanup').disabled=!enabled||!online||!saved||cp.events[a].length!==2;
 $('cross').disabled=!enabled||!online||!verified||!cp.events[actors.find(x=>x!==a)].length;
 $('disconnect').disabled=!enabled||busy;$('restore').disabled=!enabled||busy||!!probe.session;
 $('actor').disabled=busy;
}
function close(){generation++;probe.close();verified=false;saved=false;$('email').value='';refresh();}
async function work(fn){if(busy)return;busy=true;refresh();try{await fn();}catch(e){log(e?.status===401?'RECONNECT_REQUIRED':(e?.message||'TEST_ERROR').slice(0,96));if(e?.status===401||e?.message==='ACCOUNT_MISMATCH')close();}finally{busy=false;refresh();}}
if(enabled){try{const raw=localStorage.getItem(key);if(raw)cp=validate(JSON.parse(raw));persist();$('status').textContent='LC57 獨立 HTTPS 測試來源已鎖定；需既有 OAuth 來源核准及老師授權才能寫入。';}catch{$('status').textContent='檢查點不可用；停止，不建立檔案。';throw Error('CHECKPOINT_UNAVAILABLE');}}
$('actor').onchange=close;
$('disconnect').onclick=()=>{close();log('DISCONNECTED; 尚未讀回的原始資料不得當作已同步');};
$('login').onclick=()=>{
 if(!enabled||busy||!window.google?.accounts?.oauth2)return log('GIS_NOT_READY');
 const clientId=$('client').value.trim();if(!/^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId))return log('請輸入既有網頁 OAuth Client ID');
 const actor=label(),email=$('email').value.trim();if(!email||!email.includes('@'))return log('請先輸入當次預期帳號');
 probe.close();const g=++generation;verified=false;saved=false;refresh();
 const client=google.accounts.oauth2.initTokenClient({client_id:clientId,scope:SCOPE,include_granted_scopes:false,prompt:'select_account',callback:async r=>{
   if(g!==generation||actor!==label())return;
   await work(async()=>{if(r.error||!r.access_token||!google.accounts.oauth2.hasGrantedAllScopes(r,SCOPE)||String(r.scope||'').split(' ').filter(Boolean).some(x=>x!==SCOPE))throw Error('OAUTH_SCOPE_OR_CONSENT_REJECTED');
    const identity=await probe.enroll(r.access_token,email,actor,cp);cp.identities[actor]=identity;persist();$('email').value='';log(actor+':ACCOUNT_OK_OWN_DRIVE_ONLY');});
 },error_callback:()=>log('GOOGLE_OAUTH_DIALOG_ERROR')});
 client.requestAccessToken({prompt:'select_account'});
};
$('reserve').onclick=()=>work(async()=>{const a=label();if(cp.events[a].length)throw Error('ALREADY_RESERVED');const ids=await probe.reserve(a,cp);cp.events[a]=ids.map((id,i)=>({id,round:i+1}));persist();saved=false;log(a+':RESERVED_2; 請先下載檢查點');});
$('save').onclick=()=>{if(!enabled||!cp.events[label()].length)return;try{persist();const url=URL.createObjectURL(new Blob([JSON.stringify(cp,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='LC57-recovery-'+cp.run+'.json';a.click();URL.revokeObjectURL(url);saved=true;log('CHECKPOINT_DOWNLOAD_REQUESTED; 操作者需確認已保存再寫入');refresh();}catch{log('CHECKPOINT_FAILED');}};
$('restore').onchange=()=>work(async()=>{if(probe.session)throw Error('DISCONNECT_FIRST');const f=$('restore').files[0];if(!f||f.size>65536)throw Error('INVALID_CHECKPOINT');const x=validate(JSON.parse(await f.text()));if(actors.some(a=>cp.events[a].length)&&(cp.run!==x.run||actors.some(a=>cp.events[a].some((r,i)=>r.id!==x.events[a][i]?.id))))throw Error('CANNOT_REPLACE_EXISTING_RESERVATION');cp=x;persist();saved=false;log('CHECKPOINT_RESTORED');});
$('write').onclick=()=>work(async()=>{const a=label();if(!saved||!window.confirm('已確認下載檢查點可供恢復？僅建立兩份本輪合成檔。'))return;for(const row of cp.events[a]){log(a+':'+row.round+':'+await probe.create(a,cp,row));}for(const row of cp.events[a]){log(a+':RETRY_'+row.round+':'+await probe.create(a,cp,row));}for(const row of cp.events[a])await probe.exact(a,cp,row);verified=true;log(a+':READ_1_2_IMMUTABLE_OK');});
$('cross').onclick=()=>work(async()=>{const a=label(),other=actors.find(x=>x!==a);if(!verified||cp.events[other].length!==2)throw Error('OTHER_NOT_READY');for(const row of cp.events[other])log(a+':'+await probe.crossDeny(a,cp,row.id));});
$('cleanup').onclick=()=>work(async()=>{const a=label();if(!saved||!window.confirm('只移入垃圾桶：本輪已預留、擁有者與合成標記精確相符的檔案？'))return;for(const row of cp.events[a])log(a+':'+row.round+':'+await probe.cleanup(a,cp,row));});
refresh();
