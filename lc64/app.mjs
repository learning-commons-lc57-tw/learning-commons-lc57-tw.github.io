// Local synthetic fixture assembly using actual LC64 candidate modules. Not real Google or AI.
import {TeacherSession,secret,newId,eightDigits} from './core/identity.mjs';
import {TeacherDriveWorkspace} from './core/drive-workspace.mjs';
import {prepareNewKey,restoreKey,KeyVault} from './core/key-vault.mjs';
import {SetupCheckpoints} from './core/setup-checkpoints.mjs';
import {PrivateJournal,makeRecord,parseRecord,attemptFromTask,eventId,parseDraft} from './core/journal.mjs?v=lc65-v29-20270101';
import {devices} from './core/device-vault.mjs';
import {sha256,seal,open} from './core/envelope.mjs';
import {isFixture,loadCatalog,brokerCall as call,requestIdentity,requestDrive,driveFetch} from './runtime.mjs?v=lc65-v29-20270101';
const $=x=>document.getElementById(x),role=document.body.dataset.role,known=await loadCatalog();
if(!isFixture){document.querySelectorAll('[data-fixture-only]').forEach(e=>e.hidden=true);document.querySelectorAll('[data-live-only]').forEach(e=>e.hidden=false);}
const catalog=p=>(known.items||[known]).some(x=>JSON.stringify(x.pack)===JSON.stringify(p));const resolveMaterial=m=>(known.items||[known]).find(x=>JSON.stringify(x.lesson)===JSON.stringify(m))?.pack||null;
const c=(x,e)=>{if(!x)throw Error(e)},say=x=>$('status').textContent=x,err=x=>$('error').textContent=x;
let busy=false;
const bind=(id,f)=>$(id).onclick=async()=>{if(busy)return;busy=true;err('');say('處理中…');try{await f()}catch(e){err('尚未完成：'+e.message)}finally{busy=false}};
const hash=(d,x)=>sha256(d+'\0'+x);
if(role==='teacher'){
 let auth,drive,cp,journal,vault,key,prepared,state,view,preview,caseInfo,selected,assignmentTask,studentReadN=0,caseRows=[];const observationDrafts=new Map();
 for(const entry of known.items){const o=document.createElement('option');o.value=entry.pack.pack_id+':'+entry.pack.version;o.textContent=entry.lesson.title;$('material').append(o)}
 const selectedPack=()=>known.items.find(x=>x.pack.pack_id+':'+x.pack.version===$('material').value).pack;
 const session=new TeacherSession(call),broker=(action,p)=>session.call(action,p),refresh=async()=>{
  view=await journal.refresh();let old=$('students').value;$('students').replaceChildren(...view.students.map(s=>{let o=document.createElement('option');o.value=s.id;o.textContent=s.alias+'（'+(s.grade??'未知')+'年級）';return o}));if(view.students.some(s=>s.id===old))$('students').value=old;selected=$('students').value;await readSelected();
 };
 // A durable write/ack is not a completed screen refresh. Do not report a write as failed if only the subsequent view read fails.
 async function refreshConfirmed(message){try{await refresh();say(message)}catch(e){say(message+'；畫面更新未確認，請重新讀取學習紀錄，不重送。');err('畫面更新失敗：'+e.message)}}
 function showCase(task){
  caseInfo=caseRows.find(x=>x.body.task===task&&x.student===selected)||null;
  $('aiCase').textContent=caseInfo?auth.tenant+':'+caseInfo.body.task:'';
  $('aiConfirm').value='';$('aiRequestLink').hidden=!caseInfo||isFixture;
  if(caseInfo&&!isFixture)$('aiRequestLink').href='https://drive.google.com/open?id='+encodeURIComponent(caseInfo.id);else $('aiRequestLink').removeAttribute('href');
  if(!caseInfo){$('aiCaseState').textContent='尚未準備個案。';$('aiIssue').disabled=true;return}
  const t=caseInfo.task,now=Date.now(),active=t.grant_until>now;
  $('aiCaseState').textContent=t.received?'已收件，禁止重發。':t.revoked||t.grant_closed?'個案已撤銷。':t.expired?'個案已到期，保留歷史。':active?'短效票仍有效，等待代理申請／核准。':t.grant_count>=3?'已達換發上限，保留歷史。':'分析準備完成，尚未開啟收件。';
  $('aiIssue').disabled=t.received||t.revoked||t.grant_closed||t.expired||active||t.grant_count>=3;
 }
 async function readSelected(){
  const n=++studentReadN,target=$('students').value,priorCase=caseInfo?.student===target?caseInfo?.body.task:null;
  selected=target;$('observation').value=observationDrafts.get(target)||'';preview=null;caseInfo=null;caseRows=[];$('raw').textContent='';$('history').textContent='';$('tasks').replaceChildren();$('aiCases').replaceChildren();showCase(null);
  if(!target)return;const st=view.students.find(s=>s.id===target);$('current').textContent='正在管理：'+st.alias;
  const own=journal.forStudent(target),adopted=new Set(own.filter(x=>x.record.kind==='ai_adopt').map(x=>x.record.body.draft_task));
  $('history').textContent=own.map(x=>x.record.kind==='attempt'?'原始答案：'+x.record.body.answer:x.record.kind==='observation'?'觀察：'+x.record.body.note:x.record.kind==='ai_draft'?(adopted.has(x.record.body.task)?'AI 草稿：已採用':'AI 草稿：待老師採用'):x.record.kind==='ai_adopt'?'老師已確認採用':null).filter(Boolean).join('\n');
  const r=await broker('teacher_inbox',{student:target});if(n!==studentReadN||$('students').value!==target)return;
  for(const t of r.tasks.filter(t=>!t.quarantined&&t.received&&!t.revoked)){let o=document.createElement('option');o.value=t.task;o.textContent=(t.kind==='ai_draft'?'AI 待審':'學生原答')+(t.acknowledged?'｜已保存':'｜待保存');$('tasks').append(o)}
  for(const x of own.filter(x=>x.record.kind==='ai_request')){
   const t=r.tasks.find(t=>t.task===x.record.body.task&&t.kind==='ai_draft'&&!t.quarantined);if(!t)continue;
   caseRows.push({id:x.id,student:target,body:x.record.body,task:t});
   const o=document.createElement('option');o.value=t.task;o.textContent='協助個案 '+t.task.slice(-6)+(t.received?'｜已收件':t.expired?'｜已到期':t.grant_closed||t.revoked?'｜已撤銷':'｜待分析／收件');$('aiCases').append(o)
  }
  if(priorCase&&caseRows.some(x=>x.body.task===priorCase))$('aiCases').value=priorCase;
  showCase($('aiCases').value);
 }
 async function ready(){$('setup').hidden=$('restore').hidden=true;$('work').hidden=false;journal=new PrivateJournal(drive,cp);if(!isFixture){$('driveFolder').hidden=false;$('driveFolder').href='https://drive.google.com/drive/folders/'+encodeURIComponent(drive.folderId)}await refresh();say(isFixture?'已登入並讀取自己的私人工作台（本機模擬）':'已登入並讀取自己的私人 Drive 工作台')}
 bind('signIn',async()=>{const actor=$('account').value,nonce=await session.begin(),credential=await requestIdentity(actor,nonce,$('gisButton'));auth=await session.finish(credential);cp=await SetupCheckpoints.open();vault=await KeyVault.open();
  drive=new TeacherDriveWorkspace(auth,driveFetch);const access=await requestDrive(actor,auth.verified_email,$('driveAuthorize'));await drive.connect(access);await drive.ensureFolder(auth,broker,cp);state=await broker('who',{});$('login').hidden=true;
  if(state.key?.state==='OWNER_READBACK_CONFIRMED'){try{key=await vault.read(auth.tenant,state.epoch,state.key.kid,state.key.public_key);await ready()}catch(e){if(e.message!=='RECOVERY_REQUIRED')throw e;$('restore').hidden=false;say('新裝置：需要一次復原碼。')}}
  else if(state.key){$('restore').hidden=false;say('待確認的復原備份；只能讀回，不重新產生。')}
  else{prepared=await prepareNewKey(auth.tenant,state.epoch);$('setup').hidden=false;$('recoveryCode').textContent=prepared.code;say('第一次設定，請保存復原碼。')}
 });
 bind('finishSetup',async()=>{c($('savedCode').checked,'請先安全保管復原碼');key=prepared;await drive.createRecovery(state.epoch,prepared,broker,cp);await vault.save(auth.tenant,state.epoch,key);$('recoveryCode').textContent='';prepared=null;await ready()});
 bind('restoreKey',async()=>{const code=$('restoreCode').value;$('restoreCode').value='';const raw=await drive.readRecovery(state.epoch,state.key);key=await restoreKey(auth.tenant,state.epoch,state.key.kid,raw,state.key.recovery_digest,code);await vault.save(auth.tenant,state.epoch,key);if(state.key.state==='RESERVED')await broker('key_confirm',{epoch:state.epoch,kid:key.kid,proof_digest:state.key.recovery_digest});await ready()});
 $('students').onchange=()=>readSelected().catch(e=>err(e.message));$('observation').oninput=()=>{if(selected=== $('students').value)observationDrafts.set(selected,$('observation').value)};$('aiCases').onchange=()=>showCase($('aiCases').value);
 bind('add',async()=>{const student=newId('s'),grade=$('grade').value?Number($('grade').value):null;await journal.appendLocal(makeRecord({tenant:auth.tenant,student,op:'add_'+student,kind:'student_add',body:{alias:$('alias').value,grade}}));$('alias').value='';await refresh();$('students').value=student;await readSelected();say('新增成功')});
 bind('recordObservation',async()=>{c(selected&&selected===$('students').value,'請選學生');const learner=selected,note=$('observation').value;await journal.appendLocal(makeRecord({tenant:auth.tenant,student:learner,op:newId('o'),kind:'observation',body:{note}}));if(observationDrafts.get(learner)===note)observationDrafts.delete(learner);await refresh();say('觀察已保存')});
 bind('pair',async()=>{c(selected,'請選學生');const code=eightDigits();await broker('pair_issue',{student:selected,code});$('pairCode').textContent=code;say('學生輸入配對碼後，請核對他畫面上的確認碼。')});
 bind('approve',async()=>{await broker('pair_approve',{student:selected,confirm_code:$('confirmCode').value});$('confirmCode').value='';$('pairCode').textContent='';say('裝置已核准，之後可繼續使用')});
 bind('assign',async()=>{c(selected,'請選學生');const prior=await broker('teacher_inbox',{student:selected});if(prior.tasks.some(t=>t.kind==='attempt'&&!t.quarantined&&!t.revoked&&!t.acknowledged&&(!t.expired||t.received))){say('已有進行中教材，請先完成或處理舊待件。');return}await journal.refresh();const unconfirmed=journal.forStudent(selected).filter(x=>x.record.kind==='assignment'&&!prior.tasks.some(y=>y.task===x.record.body.task));c(unconfirmed.length<=1,'多筆待確認指派，請先核對');const intended=unconfirmed[0]?.record.body||{task:newId('q'),pack:selectedPack(),source_draft:null};c(JSON.stringify(intended.pack)===JSON.stringify(selectedPack()),'既有待確認教材不同');assignmentTask=intended.task;if(!unconfirmed.length)await journal.appendLocal(makeRecord({tenant:auth.tenant,student:selected,op:'assign_'+assignmentTask,kind:'assignment',body:intended}));await broker('assign',{student:selected,task:assignmentTask,pack:intended.pack});say('已指派教材')});
 bind('refresh',async()=>{await refresh();say('已更新原答與收件狀態')});
 bind('preview',async()=>{const task=$('tasks').value;c(task,'尚無收件');const r=await broker('teacher_read',{task});c(r.task.student===selected&&r.record,'選定學生不符');const p=await open({binding:r.task.binding,envelope:r.record.envelope,ciphertext_hash:r.record.ciphertext_hash,privateKey:key.privateKey});const record=parseRecord(p.text,auth.tenant);c(record.student===selected,'來源不符');preview={...r,raw:p.text,source:record};$('raw').textContent=record.kind==='attempt'?record.body.answer:record.body.native_result;say(r.conflict?'發現內容衝突，禁止自動採納':r.acknowledged?'已保存原件':'請核對後再保存')});
 bind('aiInvite',async()=>{
  c(selected,'請選學生');const learner=selected,chosen=preview;c(chosen?.source.kind==='attempt'&&chosen.source.student===learner&&chosen.acknowledged&&!chosen.conflict,'請先選定並預覽已保存的無衝突原答');
  await journal.refresh();c(selected===learner,'個案學生已切換');const source=journal.forStudent(learner).find(x=>x.record.kind==='attempt'&&x.record.body.task===chosen.task.task);c(source,'請先保存原答');
  const snapshot=await journal.sourceContext(learner,source.record.body.task);
  const task='q_'+(await sha256('lc64-analysis-case-v2\0'+auth.tenant+'\0'+learner+'\0'+source.record.body.task+'\0'+snapshot.context_hash)).slice(0,32);
  const r=await broker('ai_prepare',{student:learner,task,pack:source.record.body.pack,source_hash:source.digest,source_task:source.record.body.task,context_hash:snapshot.context_hash});
  const body={task,source_task:source.record.body.task,source_hash:source.digest,context_hash:snapshot.context_hash,source_file_id:source.id,pack:source.record.body.pack,grade:snapshot.grade,note_hashes:snapshot.note_hashes,grade_hash:snapshot.grade_hash,expires:r.task.expires};
  await journal.appendLocal(makeRecord({tenant:auth.tenant,student:learner,op:'case_'+task,kind:'ai_request',body}));
  await refresh();if(selected===learner){$('aiCases').value=task;showCase(task)}
  say('分析資料已準備，尚無寫入權。分析完成後再開啟短效收件碼。')
 });
 bind('aiIssue',async()=>{
  c(caseInfo?.student===selected,'個案學生不符');const info=caseInfo,learner=selected;await journal.refresh();
  const snapshot=await journal.sourceContext(learner,info.body.source_task);c(snapshot.source.digest===info.body.source_hash&&snapshot.context_hash===info.body.context_hash,'AI_CONTEXT_CHANGED_REVIEW_AGAIN');
  c(selected===learner&&$('aiCases').value===info.body.task,'個案已切換，請重選');
  const code=eightDigits(),r=await broker('ai_issue',{task:info.body.task,source_hash:info.body.source_hash,context_hash:info.body.context_hash,code});
  c(selected===learner&&$('aiCases').value===info.body.task,'個案已切換，請重選');
  c(r.status==='INVITED'&&r.task.grant_until>Date.now(),'AI_GRANT_UNCONFIRMED');
  info.task.grant_until=r.task.grant_until;info.task.grant_count=r.task.grant_count;
  $('aiCase').textContent=auth.tenant+':'+info.body.task+'\n'+code;$('aiCaseState').textContent='短效收件碼已開啟（5 分鐘內），等待代理確認；逾期未收件才能重新開啟同個案。';$('aiIssue').disabled=true;
  say('短效收件碼已開啟，代理提交前須核准');setTimeout(()=>{if(caseInfo===info&&Date.now()>=info.task.grant_until){showCase(info.body.task);$('aiCaseState').textContent='短效票已到期；先按重新讀取學習紀錄確認是否已有收件。';$('aiIssue').disabled=true}},Math.max(0,r.task.grant_until-Date.now()))
 });
 bind('aiApprove',async()=>{c(caseInfo?.student===selected&&caseInfo.body.task===$('aiCases').value,'個案學生不符');const info=caseInfo,learner=selected,confirm_code=$('aiConfirm').value;await journal.refresh();const cxt=await journal.sourceContext(learner,info.body.source_task);c(cxt.context_hash===info.body.context_hash&&cxt.source.digest===info.body.source_hash,'AI_CONTEXT_CHANGED_REVIEW_AGAIN');c(selected===learner&&$('aiCases').value===info.body.task,'個案已切換');await broker('ai_approve',{task:info.body.task,confirm_code});$('aiConfirm').value='';say('已核准草稿收件，未指派學生')});
 bind('adopt',async()=>{c(preview?.source.kind==='ai_draft'&&preview.source.student===selected&&!preview.conflict,'請選已保存的無衝突 AI 草稿');await journal.adopt(selected,preview.task.task,true,'q_'+(await sha256('lc64-followup-v1\0'+auth.tenant+'\0'+preview.task.task)).slice(0,32),resolveMaterial,broker);await refreshConfirmed('老師已核准並指派下一次練習')});
 bind('logout',async()=>{await session.close();drive.close();vault.close();cp.close();location.reload()});
 // Exact receipt from broker is kept separate from parsed original record.
 $('save').onclick=async()=>{if(busy)return;busy=true;err('');say('處理中…');try{c(preview?.source.student===selected,'請先預覽');await journal.saveReceived(preview.raw,preview.task,preview.record,broker);await refreshConfirmed(isFixture?'已逐字讀回並存入私人 Drive（本機模擬）':'已逐字讀回並存入你的私人 Drive')}catch(e){err(e.message)}finally{busy=false}}
}else if(role==='student'){
 const store=await devices();let savedCards=await store.all(),current,task,publicKey,studentViewN=0;const draftKey=()=>current.tenant+':'+current.student+':'+task.task;
 function cards(){let old=$('cards').value;$('cards').replaceChildren(...savedCards.map(s=>{let o=document.createElement('option');o.value=s.student;o.textContent=s.alias;return o}));if(savedCards.some(s=>s.student===old))$('cards').value=old}
 cards();$('cards').onchange=()=>{studentViewN++;$('practice').hidden=true;$('experiment').replaceChildren();task=null;$('answer').value=''};
 function roleArgs(){const p=savedCards.find(x=>x.student===$('cards').value);c(p,'先選擇已配對學生');return {tenant:p.tenant,student:p.student,device_cap:p.cap}}
 bind('join',async()=>{const cap=secret(),confirm=eightDigits(),r=await call({action:'pair_join',code:$('pairInput').value,device_hash:await hash('lc64-device',cap),confirm_hash:await hash('lc64-pair-confirm',confirm)});await store.put({tenant:r.tenant,student:r.student,cap,alias:$('localAlias').value||'合成學生'});savedCards=await store.all();cards();$('cards').value=r.student;$('studentConfirm').textContent=confirm;$('pairInput').value='';say('等待老師核准：請將畫面上的確認碼給老師。')});
 bind('check',async()=>{const active=roleArgs(),n=++studentViewN;const st=await call({action:'student_state',...active});if(n!==studentViewN||$('cards').value!==active.student)return;current=active;if(st.status!=='ACTIVE'){say('尚未配對完成：'+st.status);$('practice').hidden=true;return}const r=await call({action:'student_task',...active});if(n!==studentViewN||$('cards').value!==active.student)return;task=r.task;publicKey=r.public_key;if(!task){say('沒有待練習教材');$('practice').hidden=true;return}c(catalog(task.pack),'教材版本無法核對');const lesson=known.items.find(x=>JSON.stringify(x.pack)===JSON.stringify(task.pack)).lesson;$('title').textContent=lesson.title;$('question').textContent=lesson.question;$('instruction').textContent=lesson.instructions;$('practice').hidden=false;$('experiment').replaceChildren();if(typeof window.fractions==='function')window.fractions($('experiment'));const prior=await store.draft(draftKey());if(n!==studentViewN||$('cards').value!==active.student)return;$('answer').value=prior?.answer||'';$('answer').disabled=!!(prior?.ciphertext_hash||r.received);$('submit').disabled=!!(prior?.ciphertext_hash||r.received);$('receiptCheck').hidden=!prior?.ciphertext_hash;if(prior?.ciphertext_hash){const check=await call({action:'student_receipt',...current,task:task.task,ciphertext_hash:prior.ciphertext_hash});if(check.status==='RECEIVED'){await store.confirm(draftKey(),prior.ciphertext_hash,check.receipt);say('已收到原答，等待老師保存。');$('practice').hidden=true}else say('收件結果未知，只查核，不重送。')}else if(r.received){say('此任務已有收件，請老師核對。');$('practice').hidden=true}else say('目前可練習。')});
 $('answer').oninput=()=>{if(task&&current.student===$('cards').value)store.edit(draftKey(),$('answer').value).catch(e=>err(e.message))};
 bind('receiptCheck',async()=>{c(task,'尚無待查核原答');const slot=draftKey(),prior=await store.draft(slot);c(prior?.ciphertext_hash,'尚無原答雜湊');const r=await call({action:'student_receipt',...current,task:task.task,ciphertext_hash:prior.ciphertext_hash});if(r.status==='RECEIVED'){await store.confirm(slot,prior.ciphertext_hash,r.receipt);say('已收到原答，等待老師保存。');$('practice').hidden=true}else say('仍未知，保留原答，不重送。')});
 bind('submit',async()=>{c(task&&current.student===$('cards').value,'請核對目前學生');const slot=draftKey(),answer=$('answer').value,raw=attemptFromTask(current.tenant,task,answer),e=await seal({binding:task.binding,public_key:publicKey,original:raw});await store.attempt(slot,answer,e.ciphertext_hash);$('submit').disabled=true;$('answer').disabled=true;$('receiptCheck').hidden=false;try{const r=await call({action:'student_submit',...current,task:task.task,...e});c(r.status==='RECEIVED','收件未確認或衝突');await store.confirm(slot,e.ciphertext_hash,r.receipt);say('已收到原始答案，等待老師保存。');$('practice').hidden=true;task=null}catch(e1){say('收件結果未知，請保留原答，勿重送。');throw e1}});

}else{
 let current,cap,task,sourceTask,publicKey,pendingAi;
 bind('claim',async()=>{
  const parts=$('caseRef').value.split(':');c(parts.length===2,'個案參考錯誤');const [tenant,taskId]=parts;cap=secret();const confirm=eightDigits();
  await call({action:'ai_claim',tenant,task:taskId,code:$('agentCode').value,agent_hash:await hash('lc64-ai',cap),confirm_hash:await hash('lc64-pair-confirm',confirm)});
  current={tenant,task:taskId,ai_cap:cap};task=null;pendingAi=null;publicKey=null;$('agentSubmit').disabled=true;$('agentReceiptCheck').hidden=true;$('agentConfirm').textContent=confirm;$('agentCode').value='';say('等待老師核准')
 });
 bind('agentCheck',async()=>{c(current,'請先申請收件');const r=await call({action:'ai_state',...current});say(r.status);if(r.status==='APPROVED'){task=r.task;sourceTask=r.source_task;publicKey=r.public_key;$('agentSubmit').disabled=!!pendingAi}});
 bind('agentReceiptCheck',async()=>{
  c(pendingAi&&task,'尚未提交草稿');const r=await call({action:'ai_receipt',...current,grant_id:pendingAi.grant_id,ciphertext_hash:pendingAi.ciphertext_hash});
  if(r.status==='RECEIVED'){say('草稿已收件，等待老師採用');$('agentReceiptCheck').hidden=true}else say('草稿收件未知，保留原文，請老師核對，不重送')
 });
 bind('agentSubmit',async()=>{
  c(task&&!pendingAi,'尚未核准或收件未確認');const native_result=$('proposal').value;parseDraft(native_result,task.pack,task.task,resolveMaterial);
  const raw=makeRecord({tenant:current.tenant,student:task.student,op:task.task,kind:'ai_draft',body:{task:task.task,source_task:sourceTask,source_hash:task.binding.source_hash,context_hash:task.context_hash,pack:task.pack,native_result}});
  const e=await seal({binding:task.binding,public_key:publicKey,original:raw});pendingAi={grant_id:task.binding.grant_id,ciphertext_hash:e.ciphertext_hash};
  $('agentSubmit').disabled=true;$('agentReceiptCheck').hidden=false;
  try{const r=await call({action:'ai_submit',...current,grant_id:pendingAi.grant_id,...e});c(r.status==='RECEIVED','AI 收件不明或衝突');say('草稿已收件，等待老師採用');$('agentReceiptCheck').hidden=true}
  catch(e1){say('草稿收件未知，保留原文，請老師核對，不重送。');throw e1}
 });

}
