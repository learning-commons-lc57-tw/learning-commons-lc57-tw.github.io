// Local synthetic fixture assembly using actual LC64 candidate modules. Not real Google or AI.
import {TeacherSession,secret,newId,eightDigits} from './core/identity.mjs';
import {TeacherDriveWorkspace} from './lc68-drive-workspace.mjs?v=lc68-20270102';
import {prepareNewKey,restoreKey,KeyVault} from './core/key-vault.mjs';
import {SetupCheckpoints} from './lc68-setup-checkpoints.mjs?v=lc68-20270102';
import {PrivateJournal,makeRecord,parseRecord,attemptFromTask,eventId,parseDraft} from './lc68-journal.mjs?v=lc68-20270102';
import {devices} from './core/device-vault.mjs';
import {sha256,seal,open} from './core/envelope.mjs';
import {isFixture,loadCatalog,brokerCall as call,requestIdentity,requestDrive,driveFetch} from './runtime.mjs?v=lc65-v29-20270101';
const $=x=>document.getElementById(x),role=document.body.dataset.role;
const aliasValid=x=>typeof x==='string'&&!!x.trim()&&new TextEncoder().encode(x).length<=64;
function readPairLink(){
 if(role!=='student'||!location.hash)return {invite:null,bad:false};
 const q=new URLSearchParams(location.hash.slice(1));
 // The fragment never reaches the server; discard it before any other work.
 history.replaceState(null,'',location.pathname+location.search);
 const keys=['lc68','tenant','student','code','alias','expires'];
 const good=keys.every(k=>q.getAll(k).length===1)&&[...q.keys()].length===keys.length&&q.get('lc68')==='pair'&&/^t_[a-f0-9]{64}$/.test(q.get('tenant'))&&/^s_[a-f0-9]{32}$/.test(q.get('student'))&&/^\d{8}$/.test(q.get('code'))&&aliasValid(q.get('alias'))&&/^\d{13}$/.test(q.get('expires'))&&Number(q.get('expires'))>Date.now();
 return {invite:good?Object.fromEntries(q):null,bad:!good};
}
const pairEntry=readPairLink();
function pairUrl(tenant,student,alias,code,expires){const u=new URL('./student.html?v=lc68-20270102',location.href);u.hash=new URLSearchParams({lc68:'pair',tenant,student,code,alias,expires:String(expires)}).toString();return u.href}
async function copyText(field,message){const e=$(field);c(e.value,'尚未準備完成');try{await navigator.clipboard.writeText(e.value);say(message,'success');return true}catch{const d=e.closest('details');if(d)d.open=true;e.focus();e.select();say('已選取文字：請使用裝置的複製功能。','info');return false}}

let known;
try{known=await loadCatalog()}catch(e){$('stateLabel').textContent='載入失敗';$('statusDock').dataset.state='error';$('status').textContent='教材無法載入，未執行任何操作。請確認網路後重新開啟頁面。';throw e}
if(!isFixture){document.querySelectorAll('[data-fixture-only]').forEach(e=>e.hidden=true);document.querySelectorAll('[data-live-only]').forEach(e=>e.hidden=false);}
const catalog=p=>(known.items||[known]).some(x=>JSON.stringify(x.pack)===JSON.stringify(p));const resolveMaterial=m=>(known.items||[known]).find(x=>JSON.stringify(x.lesson)===JSON.stringify(m))?.pack||null;
const c=(x,e)=>{if(!x)throw Error(e)},err=x=>$('error').textContent=x;
const states={loading:'載入中',busy:'處理中',info:'下一步',success:'已完成',waiting:'等待中',unknown:'待查核',error:'未完成'};
let busy=false,slowTimer=null,mode='loading',paintGuideState=()=>{},busyAction=null;
function say(x,state='info'){$('status').textContent=x;mode=state;$('statusDock').dataset.state=state;$('stateLabel').textContent=state==='success'&&x.startsWith('已更新')?'清單已更新':state==='success'&&x.startsWith('分析資料已準備')?'資料已備妥':states[state];
 paintGuideState(state);
}
const actionLabels={signIn:'連結 Google',finishSetup:'首次設定',restoreKey:'復原工作台',add:'新增學生',recordObservation:'保存觀察',pair:'產生學生加入連結',approve:'核准學生裝置',assign:'指派教材',refresh:'讀取學習紀錄',preview:'讀取原文',save:'核對並保存',aiInvite:'準備 AI 協助資料',aiIssue:'開啟短效收件碼',aiApprove:'核准 AI 收件',adopt:'採用與指派',exportHistory:'準備私人下載',copyPairLink:'複製學生加入連結',renameCard:'儲存顯示代號',copyAiHandoff:'複製 Muse 任務指令',copyAiReceipt:'複製 Muse 收件指令',resumeAi:'接續準備 AI 資料',restartAi:'重新確認最新資料',logout:'離開工作台',join:'加入裝置',check:'查看練習',submit:'送出原答',receiptCheck:'查核原答',claim:'申請收件',agentCheck:'查看核准狀態',agentSubmit:'送出草稿',agentReceiptCheck:'查核草稿'};
const mutating=new Set(['finishSetup','add','recordObservation','pair','approve','assign','save','aiInvite','aiIssue','aiApprove','adopt','join','submit','claim','agentSubmit']);
const understood={STUDENT_FIELDS:'請輸入學生代號，年級限 1 至 12 或留空。',OBSERVATION_FIELDS:'請輸入觀察內容（不可空白或過長）。',ANSWER_FIELDS:'請輸入答案（不可空白或過長）。',APPROVAL_DENIED:'確認碼未核准，先確認學生畫面及有效時間。',AI_APPROVAL_DENIED:'確認碼未核准，先確認代理畫面及有效時間。',PAIR_MISSING:'此學生尚無配對紀錄。',STUDENT_NOT_PAIRED_OR_INVITED:'請先為目前學生建立配對。',DEVICE_EXISTS_REVOKE_EXPLICITLY:'此學生已有配對，先更新狀態，不要重複產生。',AI_CONTEXT_CHANGED_REVIEW_AGAIN:'學習紀錄已變動，請重新核對來源。',AI_PROPOSAL_NOT_ADOPTABLE:'草稿格式或來源不符，未採用。',AI_MATERIAL_NOT_PINNED_OR_SAME:'草稿教材不符已驗證版本。',AI_ALREADY_RECEIVED_OR_CONFLICT:'此個案可能已有收件或衝突，先更新紀錄。'};
// Unknown outcomes retain the existing protocol guards. No automatic retry is performed.
const unknownLocks=new Map();let scopeKey=()=>role;const locked=id=>unknownLocks.get(id)?.has(scopeKey(id));
function lockUnknown(id,key=scopeKey(id)){if(!unknownLocks.has(id))unknownLocks.set(id,new Set());unknownLocks.get(id).add(key)}
function unlockUnknown(id,key=scopeKey(id)){unknownLocks.get(id)?.delete(key)}
function showLocks(){for(const b of document.querySelectorAll('[data-operation]')){b.setAttribute('aria-disabled',String(busy||locked(b.id)));if(locked(b.id))b.dataset.result='unknown';else delete b.dataset.result}}
function setBusy(value){busy=value;const ids=role==='teacher'?['students','tasks','aiCases','material','account']:role==='student'?['cards']:[];for(const id of ids)if($(id))$(id).disabled=value;showLocks();document.querySelectorAll('[data-panel],#nextAction,#statusRefresh').forEach(b=>b.setAttribute('aria-disabled',String(value)));}
async function runAction(id,f,button=$(id)){
 if(busy)return; // current operation status stays in view; all competing actions visibly locked
 if(locked(id)){err('此操作的前次結果待查核，請先更新紀錄，不要重送。');say('前次操作尚未確認。','unknown');return}
 const label=actionLabels[id]||'讀取學生紀錄',old=button?.textContent,startedScope=scopeKey(id);
 busyAction=id;setBusy(true);err('');say(label+'中，尚未完成。請勿重複操作。','busy');
 if(button){button.setAttribute('aria-busy','true');button.textContent=label+'中…';}
 slowTimer=setTimeout(()=>{if(busy&&mode==='busy'&&!['aiInvite','resumeAi','restartAi'].includes(id))say('仍在'+label+'，可能需要等待網路或 Google。尚未完成，請勿重按。','busy')},3000);
 try{await f();if(mode==='busy')say('操作已結束，但畫面尚未確認結果；請更新紀錄。','unknown')}
 catch(e){
  const message=String(e?.message||'未取得回應'),known=understood[message]||(/^[\p{Script=Han}].*$/u.test(message)&&!message.includes('未知')?message:null);
  if(mutating.has(id)&&(!known||mode==='unknown')){
   lockUnknown(id,startedScope);say(label+'結果未確認。請先查核，不要重送。','unknown');err(known||'可能已送出但未取得完整確認，請更新狀態；不得假設成功或失敗。');
  }else{say(label+'未完成。','error');err(known||'無法讀取或連線，請確認網路與目前頁面狀態後再試。')}
 }finally{clearTimeout(slowTimer);if(button){button.textContent=old;button.removeAttribute('aria-busy')}setBusy(false);busyAction=null}
}
const bind=(id,f)=>{const b=$(id);b.dataset.operation='true';b.onclick=()=>runAction(id,f,b)};
const hash=(d,x)=>sha256(d+'\0'+x);
if(role==='teacher'){
 let auth,drive,cp,journal,vault,key,prepared,state,view,preview,caseInfo,selected,assignmentTask,studentReadN=0,previewN=0,caseRows=[],readReady=false,inboxRows=[],pairState='UNKNOWN',activePanel='roster',nextPanel=null,nextText='選擇目前學生。';const observationDrafts=new Map(),pendingLocal=new Map();let pairInvite=null,aiJobs=[],aiJobStage='';
 scopeKey=id=>id==='add'||id==='finishSetup'?'teacher':['save','adopt','aiInvite'].includes(id)?(selected||'teacher')+':'+($('tasks').value||'none'):['aiIssue','aiApprove'].includes(id)?(selected||'teacher')+':'+($('aiCases').value||'none'):selected||'teacher';
 function go(panel){if(!['roster','practicePanel','reviewPanel','aiPanel'].includes(panel))return;activePanel=panel;document.querySelectorAll('[data-stage]').forEach(x=>x.hidden=x.id!==panel);document.querySelectorAll('[data-panel]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.panel===panel)));paintGuideState(mode);if(panel==='reviewPanel')$('historyDetails').open=false}
 document.querySelectorAll('[data-panel]').forEach(x=>x.onclick=()=>{if(!busy)go(x.dataset.panel)});
 $('nextAction').onclick=()=>{if(!busy&&nextPanel)go(nextPanel)};$('statusRefresh').onclick=()=>{if(!busy)$('refresh').click()};
 paintGuideState=state=>{
  const visible=!$('work').hidden;$('nextBlock').hidden=!visible;$('statusRefresh').hidden=state!=='unknown'||!visible;
  $('nextHint').textContent='下一步：'+(state==='busy'?(['aiInvite','resumeAi','restartAi'].includes(busyAction)&&aiJobs.some(x=>x.state==='PENDING')?'已記下準備需求。可以先離開；若頁面停住，重新開啟即可接續。':'等這次操作完成，請勿重按。'):state==='unknown'?'先查核狀態，不要再次提交。':nextText);
  $('nextAction').hidden=state==='busy'||state==='unknown'||!nextPanel||nextPanel===activePanel;
  $('nextAction').textContent=({roster:'前往學生',practicePanel:'前往安排',reviewPanel:'前往作答',aiPanel:'前往 AI 協助'})[nextPanel]||'前往下一步';
  if(state==='unknown'&&locked('save'))$('receiptGuide').textContent='保存結果尚未確認：請先查核狀態，不要再次保存。';
 };
 function next(text,panel=null){nextText=text;nextPanel=panel;paintGuideState(mode)}
 function showPair(){const link=pairInvite&&pairInvite.student===selected&&pairInvite.expires>Date.now()&&['INVITED','WAITING_TEACHER'].includes(pairState)?pairInvite:null;$('pairLinkBox').hidden=!link;$('pairLink').value=link?.url||'';
 const texts={UNKNOWN:'配對狀態尚未確認，請更新紀錄。',NONE:'尚未加入裝置。先產生配對碼，請學生在自己的裝置輸入。',INVITED:'等待學生輸入配對碼。若已輸入，請核對學生頁的確認碼。',WAITING_TEACHER:'等待你核准：請輸入學生畫面確認碼。',ACTIVE:'學生裝置已核准，可在原學生網址練習。',REVOKED:'原裝置已撤銷，可重新配對。'};$('pairState').textContent=texts[pairState]||texts.UNKNOWN;
  $('pair').disabled=!selected||pairState==='UNKNOWN'||pairState==='ACTIVE'||pairState==='WAITING_TEACHER';$('approve').disabled=!selected||!['INVITED','WAITING_TEACHER'].includes(pairState);$('assign').disabled=!selected||!readReady||!['ACTIVE','INVITED','WAITING_TEACHER'].includes(pairState)||inboxRows.some(t=>t.kind==='attempt'&&!t.quarantined&&!t.revoked&&!t.acknowledged&&(!t.expired||t.received));
 }
 function guidance(){showPair();if(!selected){next('新增一位學生。','roster');return}if(!readReady){next('學生紀錄尚未讀取完成，請等待或更新紀錄。');return}
  const pending=inboxRows.filter(t=>t.received&&!t.acknowledged&&!t.revoked&&!t.quarantined),active=inboxRows.some(t=>t.kind==='attempt'&&!t.acknowledged&&!t.revoked&&!t.quarantined&&!t.expired&&!t.received),saved=inboxRows.some(t=>t.kind==='attempt'&&t.acknowledged&&!t.revoked&&!t.quarantined);
  $('assignmentState').textContent=active?'已指派，等待學生完成。請勿重複指派。':pending.length?'有待保存收件，先查看作答。':saved?'已有保存紀錄；可視需要安排新的練習。':'尚無已確認的指派。';
  if(isChosen(preview)&&preview.conflict){next('這筆收件有衝突，請先查核，暫不保存或採用。','reviewPanel');return}
  if(isChosen(preview)&&!preview.acknowledged){next(preview.source.kind==='attempt'?'已顯示學生原答，核對後按「保存這筆原答」。':'已顯示 AI 草稿，核對後按「保存這筆 AI 草稿」。','reviewPanel');return}
  if(pending.length){const chosenPending=pending.some(t=>t.task===$('tasks').value);next('有 '+pending.length+' 筆待保存收件，'+(chosenPending?'先按「查看這筆內容」。':'目前選取的不是待保存收件。先在收件清單選「待保存」項目，再按「查看這筆內容」。'),'reviewPanel');return}
  if(isChosen(preview)&&preview.acknowledged&&!preview.conflict){if(preview.source.kind==='attempt'&&!caseRows.some(x=>x.body.source_task===preview.task.task)){next('原答已保存。需要 AI 時才準備協助資料；也可安排下一次練習。','reviewPanel');return}if(preview.source.kind==='ai_draft'&&!$('adopt').disabled){next('AI 草稿已保存，請由你決定是否採用。','reviewPanel');return}}
  if(pairState==='NONE'||pairState==='REVOKED'){next('為這位學生加入裝置。','practicePanel');return}
  if(pairState==='INVITED'||pairState==='WAITING_TEACHER'){next('請學生輸入配對碼，並由你核准確認碼。','practicePanel');return}
  if(pairState==='UNKNOWN'){next('配對狀態尚未確認，請更新紀錄。');return}
  if(active){next('等待學生在練習頁作答；完成後按「查詢最新紀錄」。');return}
  if(caseRows.some(x=>!x.task.received&&!x.task.revoked&&!x.task.expired&&!x.task.grant_closed)){next('把完整指令交給 Muse；等它回覆分析完成，再開啟收件。','aiPanel');return}
  if(saved){next('查看已保存的原答；需要時請 AI 協助，或再指派練習。','reviewPanel');return}
  next('選擇並指派這次教材。','practicePanel');
 }

 for(const entry of known.items){const o=document.createElement('option');o.value=entry.pack.pack_id+':'+entry.pack.version;o.textContent=entry.lesson.title;$('material').append(o)}
 const selectedPack=()=>known.items.find(x=>x.pack.pack_id+':'+x.pack.version===$('material').value).pack;
 const isChosen=p=>!!(p&&p.source.student===selected&&selected===$('students').value&&p.task.task===$('tasks').value);
 function controls(){
  const ok=isChosen(preview),safe=ok&&!preview.conflict,ack=safe&&preview.acknowledged,draft=ack&&preview.source.kind==='ai_draft';
  $('preview').disabled=!readReady||!$('tasks').value;
  $('save').disabled=!safe||preview.acknowledged;
  $('aiInvite').disabled=!(ack&&preview.source.kind==='attempt');
  $('adopt').disabled=!(draft&&!journal.forStudent(selected).some(x=>x.record.kind==='ai_adopt'&&x.record.body.draft_task===preview.task.task));
  const pendingElsewhere=inboxRows.some(t=>t.received&&!t.acknowledged&&!t.revoked&&!t.quarantined)&&!inboxRows.some(t=>t.task===$('tasks').value&&t.received&&!t.acknowledged&&!t.revoked&&!t.quarantined);
  $('receiptGuide').textContent=!readReady?'正在核對目前學生紀錄，尚未確認。':!$('tasks').value?'目前沒有可查看的收件；學生完成後按更新。':!ok?(pendingElsewhere?'目前選取的不是待保存收件。若要處理待保存收件，先在清單選「待保存」項目，再查看內容。':'目前收件已選好，請按「查看這筆內容」。'):preview.conflict?'此筆內容有衝突，暫不保存或採用。':!ack?'尚未保存：核對這筆原文，再按保存。':preview.source.kind==='attempt'?'已保存。需要補充練習才請 AI 協助。':$('adopt').disabled?'已保存；尚無可採用的新草稿。':'已保存。請由老師決定是否採用。';
  $('recordObservation').disabled=!selected||!readReady;$('rawCard').hidden=!ok;
  for(const id of ['save','aiInvite','adopt'])$(id).hidden=$(id).disabled;
  $('preview').classList.toggle('secondary',ok);guidance();
 }
 function clearPreview(){previewN++;preview=null;$('raw').textContent='';$('rawSummary').textContent='';$('rawSummary').hidden=true;controls()}
 const session=new TeacherSession(call),broker=(action,p)=>session.call(action,p),refresh=async()=>{
  view=await journal.refresh();let old=$('students').value;$('students').replaceChildren(...view.students.map(s=>{let o=document.createElement('option');o.value=s.id;o.textContent=s.alias+'（'+(s.grade??'未知')+'年級）';return o}));if(view.students.some(s=>s.id===old))$('students').value=old;selected=$('students').value;await readSelected();
 };
 // A durable write/ack is not a completed screen refresh. Do not report a write as failed if only the subsequent view read fails.
 async function refreshConfirmed(message,keep=null){
  try{
   await refresh();
   if(keep&&selected===keep.source.student){
    c([...$('tasks').options].some(o=>o.value===keep.task.task),'已保存收件未在重新讀取清單');$('tasks').value=keep.task.task;await readPreview(keep.raw);
    c(isChosen(preview)&&preview.acknowledged&&!preview.conflict,'已保存但再次核對狀態未確認');
   }
   say(message+(keep&&selected!==keep.source.student?'（前一位學生的紀錄；目前已切換）':''),'success');
  }catch(e){clearPreview();say(message+'；畫面更新未確認，請重新讀取學習紀錄，不重送。','unknown');err('紀錄更新失敗，請勿重送。')}
 }
 async function readPreview(expectedRaw=null){
  const task=$('tasks').value,learner=$('students').value;
  c(readReady&&task&&learner===selected,'尚無已確認的收件清單');
  clearPreview();const n=previewN,live=()=>n===previewN&&learner===selected&&learner===$('students').value&&task===$('tasks').value;
  const r=await broker('teacher_read',{task});if(!live())return;
  c(r.task.student===learner&&r.task.task===task&&r.record,'選定學生或收件不符');
  const p=await open({binding:r.task.binding,envelope:r.record.envelope,ciphertext_hash:r.record.ciphertext_hash,privateKey:key.privateKey});if(!live())return;
  const record=parseRecord(p.text,auth.tenant);c(record.student===learner&&record.body.task===task,'來源不符');
  c(expectedRaw===null||p.text===expectedRaw,'已保存原文的再次讀回不符');
  preview={...r,raw:p.text,source:record};$('raw').textContent=record.kind==='attempt'?record.body.answer:record.body.native_result;
  $('rawTitle').textContent=record.kind==='attempt'?'學生原始答案':'AI 建議草稿';$('save').textContent=record.kind==='attempt'?'保存這筆原答至私人 Drive':'保存這筆 AI 草稿至私人 Drive';$('rawDetail').open=record.kind==='attempt';$('rawSummary').hidden=true;
  if(record.kind==='ai_draft'){try{const d=parseDraft(record.body.native_result,record.body.pack,record.body.task,resolveMaterial);$('rawSummary').textContent='AI 初步判斷：'+({correct:'正確',incorrect:'不正確',unknown:'未知'})[d.correctness]+'\n建議：'+d.suggestion+'\n下一教材：'+d.material.title;$('rawSummary').hidden=false}catch{$('rawDetail').open=true}}
  controls();say(r.conflict?'發現內容衝突，禁止採納':r.acknowledged?'已保存原件，可繼續':'請核對後再保存',r.conflict?'error':r.acknowledged?'success':'info');
 }
 const providerNames={gemini:'Gemini',chatgpt:'ChatGPT',muse:'Muse 自行分析',auto:'請 Muse 推薦（先確認）'};
 const handoffKey=info=>'ai-handoff:'+auth.tenant+':'+info.body.task;
 function updateCountdown(){const t=caseInfo?.task,n=Date.now(),live=!!t&&t.grant_until>n&&!t.received&&!t.revoked&&!t.expired&&!t.grant_closed;$('aiConfirmContext').hidden=!live;if(live){const sec=Math.max(0,Math.ceil((t.grant_until-n)/1000));$('aiCountdown').textContent='這次收件剩餘 '+Math.floor(sec/60)+' 分 '+sec%60+' 秒';const learner=view?.students.find(x=>x.id===selected)?.alias||'目前學生',lesson=known.items.find(x=>JSON.stringify(x.pack)===JSON.stringify(caseInfo.body.pack))?.lesson.title||'這次練習';$('aiConfirmContext').textContent='核對：'+learner+'｜'+lesson+'。只核准 Muse 剛提供的確認碼。'}else if(t?.grant_until&&t.grant_until<=n){$('aiReceiptHandoffBox').hidden=true;$('aiApprove').disabled=true}}
 setInterval(updateCountdown,1000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')updateCountdown()});
 function renderHandoff(){
  const t=caseInfo?.task,has=!!caseInfo&&!t.received&&!t.revoked&&!t.expired&&!t.grant_closed;
  $('aiHandoffBox').hidden=!has;$('aiReceiptHandoffBox').hidden=true;$('aiConfirmContext').hidden=true;$('aiHandoff').value='';$('aiReceiptHandoff').value='';
  if(!has)return;
  const selectedProvider=$('aiProvider').value,provider=({'gemini':'Gemini 免費可用模式','chatgpt':'ChatGPT 免費可用模式','muse':'Muse 自行分析（不得轉交其他工具）','auto':'Muse 先推薦免費 AI，由我確認後才能交付'})[selectedProvider]||'Gemini 免費可用模式';
  const help=new URL('./AI_HELP.md?v=lc68-20270102',location.href).href,agent=new URL('./agent.html?v=lc68-20270102',location.href).href;
  const link=isFixture?'[本機合成個案，沒有真正私人 Drive]':'https://drive.google.com/open?id='+encodeURIComponent(caseInfo.id);
  const ref=auth.tenant+':'+caseInfo.body.task,info=caseInfo;
  $('aiShareScope').textContent='只將目前學生這次的合成個案連結貼到自己與 Muse 的私人對話，不擴張 Google 權限；第三方 AI 的資料使用不受工作台控制。個案回傳期限：'+new Date(t.expires).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false})+'（臺灣）。';
  $('aiHandoffProgress').textContent='資料已備妥，等待你交給 Muse。';
  void cp.get(handoffKey(info)).then(mark=>{if(caseInfo===info&&mark?.kind==='handoff'){$('aiHandoffProgress').textContent='已複製給 Muse（'+(providerNames[mark.provider]||'已選 AI')+'）。尚無法確認你是否貼出；等 Muse 回覆分析完成。';if(!info.task.received&&!(info.task.grant_until>Date.now()))$('aiCaseState').textContent='指令已複製，等待 Muse 明確回覆分析完成。'}}).catch(()=>{});

  $('aiHandoff').value='Muse，請協助我處理這一筆 Learning Commons 學習個案。\n指定分析 AI：'+provider+'。僅使用免費且已授權的能力。\n個案連結：'+link+'\n工作規範：'+help+'\n如果選擇推薦工具，先列出免費可用選項並取得我的確認，才把個案資料交付給所選 AI；不得默默更換已指定 AI。請自行讀取此精確個案與其指定原答，核對來源、雜湊及教材版本後產生合適的建議。只使用合成資料，不要求我複製原答或 JSON；若權限不足，告訴我只需完成哪個安全授權，不擴張分享。完成分析後保留原始結果，回覆「分析完成，請回工作台開啟收件。」，再依我提供的收件指令自動回傳。請不要自動指派教材、修改原答或採用建議。';
  const code=$('aiCase').textContent.split('\n')[1];
  if(/^\d{8}$/.test(code||'')&&t.grant_until>Date.now()){
   $('aiReceiptHandoffBox').hidden=false;$('aiReceiptHandoff').value='Muse，請將剛才已完成且核對過的同一份 AI 原始草稿回傳 Learning Commons。\n代理入口：'+agent+'\n個案參考：'+ref+'\n本次 5 分鐘短效收件碼：'+code+'\n請在代理頁展開「我是 AI 代理」，申請收件，把畫面上的 8 位確認碼告訴我；等我在老師工作台核准才提交確切原草稿一次。收到後告訴我，未知則查核，不重送、不重新產生、不替老師採用。';
  }
  updateCountdown();
 }
 $('aiProvider').onchange=renderHandoff;
 bind('copyAiHandoff',async()=>{const info=caseInfo,provider=$('aiProvider').value;c(info,'尚未準備 AI 協助資料');const copied=await copyText('aiHandoff','已複製完整指令，請貼到你自己與 Muse 的私人對話並送出。');if(copied){try{await cp.handoff(handoffKey(info),provider)}catch{}renderHandoff()}});
 bind('copyAiReceipt',()=>{renderHandoff();c(!$('aiReceiptHandoffBox').hidden,'收件碼尚未開啟或已到期');return copyText('aiReceiptHandoff','已複製給 Muse 的短效收件指令。')});
 function currentJob(){return aiJobs.find(x=>x.student===selected)||aiJobs[0]||null}
 function renderJobs(){const job=currentJob();$('aiJobBanner').hidden=!job;$('resumeAi').hidden=!job||job.state!=='PENDING';$('restartAi').hidden=!job||job.state!=='REVIEW';if(!job){$('aiJobText').textContent='';return}
  const name=view?.students.find(x=>x.id===job.student)?.alias||'已選學生';
  $('aiJobText').textContent=job.state==='REVIEW'?name+'：來源紀錄已有變更，需重新確認最新資料；舊個案未自動重送。':name+'：'+(aiJobStage||'先前準備需求已保留。若頁面停住，可以關閉再回到工作台，接續查核同一筆；可能需要重新連結 Google。');
  $('resumeAi').disabled=false;$('restartAi').disabled=false;
 }
 async function syncJobs(){if(auth&&cp){aiJobs=await cp.aiList(auth.tenant);renderJobs()}}
 const aiKey=(learner,sourceTask)=>'ai-intent:'+auth.tenant+':'+learner+':'+sourceTask;
 async function prepareJob(job){
  const run=async()=>{
   try{
    aiJobStage='正在核對已保存的原答與學習紀錄。你可以離開這個頁面。';await syncJobs();say(aiJobStage,'busy');
    await journal.refresh();const snapshot=await journal.sourceContext(job.student,job.source_task),source=snapshot.source;
    const caseId='q_'+(await sha256('lc64-analysis-case-v2\0'+auth.tenant+'\0'+job.student+'\0'+job.source_task+'\0'+snapshot.context_hash)).slice(0,32);
    if(source.digest!==job.source_hash||(job.task&&(job.task!==caseId||job.context_hash!==snapshot.context_hash))){await cp.aiReview(job.key);aiJobStage='';await syncJobs();say('學習紀錄已有變更，請重新確認最新資料。','info');return}
    job={key:job.key,...await cp.pinAi(job.key,caseId,snapshot.context_hash)};
    aiJobStage='正在建立同一個 AI 協助個案，不會開啟寫入權限。可離開。';renderJobs();say(aiJobStage,'busy');
    // Read exact broker state first on every resume, and never create another ID.
    const inbox=await broker('teacher_inbox',{student:job.student}),row=inbox.tasks.find(x=>x.task===caseId);
    let remote;if(row){c(!row.quarantined&&!row.revoked&&!row.expired,'AI_CASE_EXPIRED_OR_REVOKED');remote=await broker('teacher_read',{task:caseId});c(!remote.conflict,'AI_CASE_CONFLICT')}
    else remote=await broker('ai_prepare',{student:job.student,task:caseId,pack:source.record.body.pack,source_hash:source.digest,source_task:job.source_task,context_hash:snapshot.context_hash});
    const t=remote.task;c(t?.task===caseId&&t.student===job.student&&t.kind==='ai_draft'&&t.binding?.source_hash===source.digest&&t.context_hash===snapshot.context_hash&&JSON.stringify(t.pack)===JSON.stringify(source.record.body.pack)&&t.expires>Date.now(),'AI_CASE_BINDING_MISMATCH');
    const body={task:caseId,source_task:job.source_task,source_hash:source.digest,context_hash:snapshot.context_hash,source_file_id:source.id,pack:source.record.body.pack,grade:snapshot.grade,note_hashes:snapshot.note_hashes,grade_hash:snapshot.grade_hash,expires:t.expires};
    aiJobStage='正在核對私人 Drive 是否已保存。結果不明時只查核，不重送。';renderJobs();say(aiJobStage,'busy');
    await journal.appendPreparedCase(makeRecord({tenant:auth.tenant,student:job.student,op:'case_'+caseId,kind:'ai_request',body}));
    await refresh();const latest=await journal.sourceContext(job.student,job.source_task);
    if(latest.context_hash!==snapshot.context_hash){await cp.aiReview(job.key);aiJobStage='';await syncJobs();say('準備期間學習紀錄已有變更，請重新確認最新資料。','info');return}
    c(view.events.some(x=>x.record.kind==='ai_request'&&x.record.student===job.student&&x.record.body.task===caseId&&x.record.body.context_hash===snapshot.context_hash),'AI_CASE_PRIVATE_READBACK_REQUIRED');
    await cp.aiDone(job.key,caseId);aiJobStage='';await syncJobs();
    if(selected===job.student){$('aiCases').value=caseId;showCase(caseId);go('aiPanel');guidance()}
    say('分析資料已準備。請在 AI 協助區選擇 AI，複製完整指令給 Muse。尚無寫入權。','success');
   }catch(e){aiJobStage='';try{await syncJobs()}catch{};say('準備結果尚未確認。已記下原需求；請重新連結或接續查核，不要重送。','unknown');err(e.message==='AI_CONTEXT_CHANGED_REVIEW_AGAIN'?'來源已變更，重新確認後才可處理。':'若瀏覽器或網路中斷，返回可以接續同一個案。');}
  };
  if(navigator.locks){await navigator.locks.request('lc68:'+job.key,{ifAvailable:true},async lock=>{if(!lock){say('另一個分頁正在處理同一個案；請稍後接續查核。','waiting');return}await run()})}else await run();
 }
 bind('resumeAi',async()=>{const job=currentJob();c(job?.state==='PENDING','尚無待接續工作');if(selected!==job.student){$('students').value=job.student;await readSelected()}await prepareJob(job)});
 bind('restartAi',async()=>{const job=currentJob();c(job?.state==='REVIEW','尚無需重新確認的工作');await journal.refresh();const snapshot=await journal.sourceContext(job.student,job.source_task);const next=await cp.beginAi(job.key,{student:job.student,source_task:job.source_task,source_hash:snapshot.source.digest});if(selected!==job.student){$('students').value=job.student;await readSelected()}await prepareJob({key:job.key,...next})});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&auth&&cp&&!busy)void syncJobs().catch(()=>{})});
  function showCase(task){
  caseInfo=caseRows.find(x=>x.body.task===task&&x.student===selected)||null;
  $('aiCase').textContent=caseInfo?auth.tenant+':'+caseInfo.body.task:'';
  $('aiConfirm').value='';$('aiRequestLink').hidden=!caseInfo||isFixture;
  if(caseInfo&&!isFixture)$('aiRequestLink').href='https://drive.google.com/open?id='+encodeURIComponent(caseInfo.id);else $('aiRequestLink').removeAttribute('href');
  if(!caseInfo){$('aiCaseState').textContent='尚未準備個案。先從已保存的學生原答準備 AI 協助。';$('aiIssue').disabled=true;$('aiApprove').disabled=true;renderHandoff();return}
  const t=caseInfo.task,now=Date.now(),active=t.grant_until>now;
  $('aiCaseState').textContent=t.received?'已收件，禁止重發。':t.revoked||t.grant_closed?'個案已撤銷。':t.expired?'個案已到期，保留歷史。':active?'短效票仍有效，等待代理申請／核准。':t.grant_count>=3?'已達換發上限，保留歷史。':'資料已備妥，先複製完整指令給 Muse。回來後依 Muse 回覆接續。';
  $('aiIssue').disabled=t.received||t.revoked||t.grant_closed||t.expired||active||t.grant_count>=3;$('aiApprove').disabled=t.received||t.revoked||t.grant_closed||t.expired||!active;renderHandoff();
 }
 async function readSelected(){
  const n=++studentReadN,target=$('students').value,priorCase=caseInfo?.student===target?caseInfo?.body.task:null,priorTask=selected===target?$('tasks').value:null,priorPairCode=selected===target?$('pairCode').textContent:'',priorCaseCode=priorCase?$('aiCase').textContent.split('\n')[1]:null,priorGrant=priorCase?caseInfo.task.grant_until:null;
  selected=target;readReady=false;inboxRows=[];pairState='UNKNOWN';$('pairCode').textContent='';$('confirmCode').value='';$('current').textContent=target?'正在讀取學生…':'尚未選擇學生';showLocks();$('observation').value=observationDrafts.get(target)||'';caseInfo=null;caseRows=[];$('history').textContent='';$('tasks').replaceChildren();$('aiCases').replaceChildren();clearPreview();showCase(null);
  if(!target){pairState='NONE';guidance();return}const st=view.students.find(s=>s.id===target);$('current').textContent='正在管理：'+st.alias+'（'+(st.grade?st.grade+'年級':'年級未填')+'）';
  const own=journal.forStudent(target),adopted=new Set(own.filter(x=>x.record.kind==='ai_adopt').map(x=>x.record.body.draft_task));
  $('history').textContent=own.map(x=>x.record.kind==='attempt'?'原始答案：'+x.record.body.answer:x.record.kind==='observation'?'觀察：'+x.record.body.note:x.record.kind==='ai_draft'?(adopted.has(x.record.body.task)?'AI 草稿：已採用':'AI 草稿：待老師採用'):x.record.kind==='ai_adopt'?'老師已確認採用':null).filter(Boolean).join('\n');
  const [r,pair]=await Promise.all([broker('teacher_inbox',{student:target}),broker('pair_status',{student:target}).then(x=>x.status).catch(e=>e.message==='PAIR_MISSING'?'NONE':'UNKNOWN')]);if(n!==studentReadN||$('students').value!==target)return;
  inboxRows=r.tasks;pairState=pair;const opKeys=[...pendingLocal];for(const [id,p] of opKeys){if(view.events.some(x=>x.record.op===p.op&&x.record.student===p.student)){unlockUnknown(p.action,p.scope);pendingLocal.delete(id)}}
  if(pair==='ACTIVE')unlockUnknown('approve');if(pair==='INVITED'||pair==='WAITING_TEACHER'||pair==='ACTIVE')unlockUnknown('pair');
  if(['INVITED','WAITING_TEACHER'].includes(pair))$('pairCode').textContent=priorPairCode;
  for(const item of r.tasks.filter(x=>x.acknowledged&&!x.revoked&&!x.quarantined))unlockUnknown('save',target+':'+item.task);
  if(assignmentTask&&r.tasks.some(x=>x.task===assignmentTask&&x.kind==='attempt'&&!x.revoked&&!x.quarantined))unlockUnknown('assign',target);
  for(const t of r.tasks.filter(t=>!t.quarantined&&t.received&&!t.revoked)){let o=document.createElement('option');o.value=t.task;o.textContent=(t.kind==='ai_draft'?'AI 待審':'學生原答')+(t.acknowledged?'｜已保存':'｜待保存');$('tasks').append(o)}
  for(const x of own.filter(x=>x.record.kind==='ai_request')){
   const t=r.tasks.find(t=>t.task===x.record.body.task&&t.kind==='ai_draft'&&!t.quarantined);if(!t)continue;
   caseRows.push({id:x.id,student:target,body:x.record.body,task:t});if(t.received||t.grant_count>0)unlockUnknown('aiIssue',target+':'+t.task);if(t.received)unlockUnknown('aiApprove',target+':'+t.task);unlockUnknown('aiInvite',target+':'+x.record.body.source_task);
   const o=document.createElement('option');o.value=t.task;o.textContent=(known.items.find(e=>JSON.stringify(e.pack)===JSON.stringify(x.record.body.pack))?.lesson.title||'協助個案')+' · '+t.task.slice(-6)+(t.received?'｜已收件':t.expired?'｜已到期':t.grant_closed||t.revoked?'｜已撤銷':'｜待分析／收件');$('aiCases').append(o)
  }
  if(priorCase&&caseRows.some(x=>x.body.task===priorCase))$('aiCases').value=priorCase;
  if(priorTask&&[...$('tasks').options].some(o=>o.value===priorTask))$('tasks').value=priorTask;
  else {const pending=r.tasks.find(t=>!t.quarantined&&t.received&&!t.revoked&&!t.acknowledged);if(pending)$('tasks').value=pending.task;}
  showCase($('aiCases').value);
  if(priorCaseCode&&caseInfo?.body.task===priorCase&&caseInfo.task.grant_until===priorGrant&&priorGrant>Date.now()&&!caseInfo.task.received&&!caseInfo.task.revoked&&!caseInfo.task.grant_closed)$('aiCase').textContent+='\n'+priorCaseCode;
  readReady=true;controls();showLocks();renderJobs();renderHandoff();
 }
 async function ready(){$('setup').hidden=$('restore').hidden=true;$('work').hidden=false;$('current').hidden=false;journal=new PrivateJournal(drive,cp);if(!isFixture){$('driveFolder').hidden=false;$('driveFolder').href='https://drive.google.com/drive/folders/'+encodeURIComponent(drive.folderId)}await refresh();await syncJobs();go(selected?(inboxRows.some(t=>t.received&&!t.acknowledged&&!t.revoked&&!t.quarantined)?'reviewPanel':'practicePanel'):'roster');say(isFixture?'已登入並讀取自己的私人工作台（本機模擬）':'已登入並讀取自己的私人 Drive 工作台','success')}
 bind('signIn',async()=>{const actor=$('account').value,nonce=await session.begin(),credential=await requestIdentity(actor,nonce,$('gisButton'));auth=await session.finish(credential);cp=await SetupCheckpoints.open();vault=await KeyVault.open();
  drive=new TeacherDriveWorkspace(auth,driveFetch);const access=await requestDrive(actor,auth.verified_email,$('driveAuthorize'));await drive.connect(access);await drive.ensureFolder(auth,broker,cp);state=await broker('who',{});$('login').hidden=true;
  if(state.key?.state==='OWNER_READBACK_CONFIRMED'){try{key=await vault.read(auth.tenant,state.epoch,state.key.kid,state.key.public_key);await ready()}catch(e){if(e.message!=='RECOVERY_REQUIRED')throw e;$('restore').hidden=false;say('新裝置：需要一次復原碼。','info')}}
  else if(state.key){$('restore').hidden=false;say('待確認的復原備份；只能讀回，不重新產生。')}
  else{prepared=await prepareNewKey(auth.tenant,state.epoch);$('setup').hidden=false;$('recoveryCode').textContent=prepared.code;say('第一次設定，請保存復原碼。','info')}
 });
 bind('finishSetup',async()=>{c($('savedCode').checked,'請先安全保管復原碼');key=prepared;await drive.createRecovery(state.epoch,prepared,broker,cp);await vault.save(auth.tenant,state.epoch,key);$('recoveryCode').textContent='';prepared=null;await ready()});
 bind('restoreKey',async()=>{const code=$('restoreCode').value;$('restoreCode').value='';const raw=await drive.readRecovery(state.epoch,state.key);key=await restoreKey(auth.tenant,state.epoch,state.key.kid,raw,state.key.recovery_digest,code);await vault.save(auth.tenant,state.epoch,key);if(state.key.state==='RESERVED')await broker('key_confirm',{epoch:state.epoch,kid:key.kid,proof_digest:state.key.recovery_digest});await ready()});
 $('students').onchange=()=>{if(busy)return;runAction('selectStudent',async()=>{await readSelected();say('已切換學生並讀取紀錄','success')},null)};$('tasks').onchange=()=>{clearPreview();say('已切換收件，請預覽並核對這一筆。')};$('observation').oninput=()=>{if(selected=== $('students').value)observationDrafts.set(selected,$('observation').value)};$('aiCases').onchange=()=>showCase($('aiCases').value);
 bind('add',async()=>{const student=newId('s'),grade=$('grade').value?Number($('grade').value):null,op='add_'+student;const raw=makeRecord({tenant:auth.tenant,student,op,kind:'student_add',body:{alias:$('alias').value,grade}});pendingLocal.set('add',{action:'add',student,op,scope:scopeKey('add')});await journal.appendLocal(raw);$('alias').value='';await refresh();$('students').value=student;await readSelected();pendingLocal.delete('add');say('新增成功：'+view.students.find(s=>s.id===student).alias,'success')});
 bind('recordObservation',async()=>{c(selected&&selected===$('students').value,'請選學生');const learner=selected,note=$('observation').value,op=newId('o'),raw=makeRecord({tenant:auth.tenant,student:learner,op,kind:'observation',body:{note}});pendingLocal.set('recordObservation:'+learner,{action:'recordObservation',student:learner,op,scope:scopeKey('recordObservation')});await journal.appendLocal(raw);if(observationDrafts.get(learner)===note)observationDrafts.delete(learner);pendingLocal.delete('recordObservation:'+learner);await refreshConfirmed('觀察已保存')});
 bind('pair',async()=>{c(selected,'請選學生');const code=eightDigits(),reply=await broker('pair_issue',{student:selected,code});c(reply.status==='INVITED','PAIR_UNCONFIRMED');$('pairCode').textContent=code;pairState='INVITED';const alias=view.students.find(x=>x.id===selected)?.alias;c(aliasValid(alias),'學生代號無法確認');pairInvite={student:selected,expires:reply.expires,url:pairUrl(auth.tenant,selected,alias,code,reply.expires)};guidance();say('加入連結已準備（2 分鐘內有效）。複製給這位學生，代號會自動帶入。核對學生確認碼後再核准。','success');const learner=selected;setTimeout(()=>{if(selected===learner&&$('pairCode').textContent===code){$('pairCode').textContent='';pairInvite=null;showPair();$('pairState').textContent='配對碼顯示期限已過，若學生已輸入請先更新狀態，不要重複配對。'}},Math.max(0,reply.expires-Date.now()))});
 bind('copyPairLink',()=>{showPair();c(pairInvite?.student===selected&&pairInvite.expires>Date.now()&&$('pairLink').value,'加入連結已到期，請重新核對配對狀態');return copyText('pairLink','已複製學生加入連結，請只分享給這位學生。')});
 bind('approve',async()=>{c(/^\d{8}$/.test($('confirmCode').value),'請輸入學生頁顯示的 8 位確認碼');const reply=await broker('pair_approve',{student:selected,confirm_code:$('confirmCode').value});c(reply.status==='ACTIVE','PAIR_UNCONFIRMED');$('confirmCode').value='';$('pairCode').textContent='';pairInvite=null;pairState='ACTIVE';guidance();say('裝置已核准，之後可繼續使用。現在可安排練習。','success')});
 bind('assign',async()=>{c(selected,'請選學生');const prior=await broker('teacher_inbox',{student:selected});if(prior.tasks.some(t=>t.kind==='attempt'&&!t.quarantined&&!t.revoked&&!t.acknowledged&&(!t.expired||t.received))){say('已有進行中教材，請先完成或處理舊待件。');return}await journal.refresh();const unconfirmed=journal.forStudent(selected).filter(x=>x.record.kind==='assignment'&&!prior.tasks.some(y=>y.task===x.record.body.task));c(unconfirmed.length<=1,'多筆待確認指派，請先核對');const intended=unconfirmed[0]?.record.body||{task:newId('q'),pack:selectedPack(),source_draft:null};c(JSON.stringify(intended.pack)===JSON.stringify(selectedPack()),'既有待確認教材不同');assignmentTask=intended.task;if(!unconfirmed.length)await journal.appendLocal(makeRecord({tenant:auth.tenant,student:selected,op:'assign_'+assignmentTask,kind:'assignment',body:intended}));await broker('assign',{student:selected,task:assignmentTask,pack:intended.pack});await refreshConfirmed('已指派教材。學生可開啟原練習頁查看。')});
 bind('refresh',async()=>{await refresh();say('已更新收件清單。待保存的內容仍需核對保存。','success')});
 bind('preview',()=>readPreview());
 bind('aiInvite',async()=>{
  c(selected,'請選學生');const learner=selected,chosen=preview;c(isChosen(chosen)&&chosen.source.kind==='attempt'&&chosen.acknowledged&&!chosen.conflict,'請先選定並預覽已保存的無衝突原答');
  const source_hash=chosen.record?.reservation?.event_hash;c(/^[a-f0-9]{64}$/.test(source_hash||''),'尚未確認原答已保存');
  const source_task=chosen.task.task,key=aiKey(learner,source_task),intent=await cp.beginAi(key,{student:learner,source_task,source_hash});await syncJobs();go('aiPanel');
  await prepareJob({key,...intent})
 });
 bind('aiIssue',async()=>{
  c(caseInfo?.student===selected,'個案學生不符');const info=caseInfo,learner=selected;await journal.refresh();
  const snapshot=await journal.sourceContext(learner,info.body.source_task);c(snapshot.source.digest===info.body.source_hash&&snapshot.context_hash===info.body.context_hash,'AI_CONTEXT_CHANGED_REVIEW_AGAIN');
  c(selected===learner&&$('aiCases').value===info.body.task,'個案已切換，請重選');
  const code=eightDigits(),r=await broker('ai_issue',{task:info.body.task,source_hash:info.body.source_hash,context_hash:info.body.context_hash,code});
  c(selected===learner&&$('aiCases').value===info.body.task,'個案已切換，請重選');
  c(r.status==='INVITED'&&r.task.grant_until>Date.now(),'AI_GRANT_UNCONFIRMED');
  info.task.grant_until=r.task.grant_until;info.task.grant_count=r.task.grant_count;
  $('aiCase').textContent=auth.tenant+':'+info.body.task+'\n'+code;$('aiApprove').disabled=false;renderHandoff();$('aiCaseState').textContent='短效收件碼已開啟（5 分鐘內），等待代理確認；逾期未收件才能重新開啟同個案。';$('aiIssue').disabled=true;
  say('短效收件碼已開啟。請複製收件指令給 Muse，收到它的確認碼再核准。','success');setTimeout(()=>{if(caseInfo===info&&Date.now()>=info.task.grant_until){showCase(info.body.task);$('aiCaseState').textContent='短效票已到期；先按重新讀取學習紀錄確認是否已有收件。';$('aiIssue').disabled=true}},Math.max(0,r.task.grant_until-Date.now()))
 });
 bind('aiApprove',async()=>{c(caseInfo?.student===selected&&caseInfo.body.task===$('aiCases').value,'個案學生不符');const info=caseInfo,learner=selected,confirm_code=$('aiConfirm').value;c(/^\d{8}$/.test(confirm_code),'請輸入代理畫面顯示的 8 位確認碼');await journal.refresh();const cxt=await journal.sourceContext(learner,info.body.source_task);c(cxt.context_hash===info.body.context_hash&&cxt.source.digest===info.body.source_hash,'AI_CONTEXT_CHANGED_REVIEW_AGAIN');c(selected===learner&&$('aiCases').value===info.body.task,'個案已切換');await broker('ai_approve',{task:info.body.task,confirm_code});$('aiConfirm').value='';$('aiApprove').disabled=true;say('已核准草稿收件，未指派學生。等待代理提交後更新紀錄。','success')});
 bind('adopt',async()=>{const chosen=preview;c(isChosen(chosen)&&chosen.source.kind==='ai_draft'&&chosen.acknowledged&&!chosen.conflict,'請選已保存的無衝突 AI 草稿');await journal.adopt(chosen.source.student,chosen.task.task,true,'q_'+(await sha256('lc64-followup-v1\0'+auth.tenant+'\0'+chosen.task.task)).slice(0,32),resolveMaterial,broker);await refreshConfirmed('老師已核准並指派下一次練習')});
 bind('logout',async()=>{await session.close();drive.close();vault.close();cp.close();location.reload()});
 // Exact receipt from broker is kept separate from parsed original record.
 bind('save',async()=>{
  const chosen=preview;c(isChosen(chosen)&&!chosen.acknowledged&&!chosen.conflict,'請先預覽待保存的無衝突收件');
  await journal.saveReceived(chosen.raw,chosen.task,chosen.record,broker);unlockUnknown('save');
  await refreshConfirmed(isFixture?'已逐字讀回並存入私人 Drive（本機模擬）':'已逐字讀回並存入你的私人 Drive',chosen);
 });
 // A visible login control must not accept clicks before the async catalog/module has bound handlers.
 $('signIn').disabled=false;say('工作台已就緒，請連結你的 Google。','info');
}else if(role==='student'){
 const store=await devices();let savedCards=await store.all(),current,task,publicKey,studentViewN=0;const draftKey=()=>current.tenant+':'+current.student+':'+task.task;
 function cards(){let old=$('cards').value;$('cards').replaceChildren(...savedCards.map(s=>{let o=document.createElement('option');o.value=s.student;o.textContent=s.alias;return o}));if(savedCards.some(s=>s.student===old))$('cards').value=old;$('renameDetails').hidden=!savedCards.length;if(savedCards.find(x=>x.student===$('cards').value)?.alias==='合成學生')$('renameDetails').open=true}
 cards();let invite=null;
 function applyPairEntry(entry){invite=entry.invite;$('joinDetails').open=savedCards.length===0||!!invite||entry.bad;$('pairInput').readOnly=$('localAlias').readOnly=!!invite;$('inviteName').hidden=!invite;
  $('pairInput').value=invite?.code||'';$('localAlias').value=invite?.alias||'';
  if(invite){$('inviteName').textContent='老師邀請你加入：'+invite.alias+'。請按加入，再把確認碼交給老師。';say('已帶入老師設定的代號，按加入裝置，再請老師核准。','info')}
  else if(entry.bad)say('加入連結無效或已逾時，請向老師取得新的連結。','error');
 }
 applyPairEntry(pairEntry);
 window.addEventListener('hashchange',()=>{if(!location.hash)return;const entry=readPairLink();if(busy){say('正在處理前一次操作，請完成後再開啟新的加入連結。','waiting');return}applyPairEntry(entry)});$('check').disabled=savedCards.length===0;$('join').disabled=false;scopeKey=id=>id==='submit'?($('cards').value||'student')+':'+(task?.task||'none'):$('cards').value||'student';$('cards').onchange=()=>{studentViewN++;$('practice').hidden=true;$('experiment').replaceChildren();task=null;$('answer').value='';$('renameAlias').value=''};
 bind('renameCard',async()=>{const old=savedCards.find(x=>x.student===$('cards').value),alias=$('renameAlias').value;c(old&&aliasValid(alias),'請輸入老師原本設定的學生代號');await store.put({...old,alias});savedCards=await store.all();cards();$('cards').value=old.student;$('renameAlias').value='';$('renameDetails').open=false;say('已修正這台裝置的顯示代號。原配對與作答不變。','success')});
 function roleArgs(){const p=savedCards.find(x=>x.student===$('cards').value);c(p,'先選擇已配對學生');return {tenant:p.tenant,student:p.student,device_cap:p.cap}}
 bind('join',async()=>{const alias=$('localAlias').value,code=$('pairInput').value;c(aliasValid(alias),'請輸入老師設定的學生代號，或使用老師傳給你的加入連結');c(/^\d{8}$/.test(code),'請輸入有效的 8 位配對碼');if(invite)c(code===invite.code&&alias===invite.alias&&Number(invite.expires)>Date.now(),'邀請已失效，請老師重新提供加入連結');const cap=secret(),confirm=eightDigits(),r=await call({action:'pair_join',code,device_hash:await hash('lc64-device',cap),confirm_hash:await hash('lc64-pair-confirm',confirm)});if(invite)c(r.tenant===invite.tenant&&r.student===invite.student,'邀請連結的學生與配對結果不符，未加入裝置');await store.put({tenant:r.tenant,student:r.student,cap,alias});savedCards=await store.all();cards();$('cards').value=r.student;studentViewN++;$('practice').hidden=true;task=null;$('answer').value='';$('studentConfirm').textContent=confirm;$('studentConfirmBox').hidden=false;$('check').disabled=false;$('pairInput').value='';$('localAlias').value='';invite=null;$('pairInput').readOnly=$('localAlias').readOnly=false;$('inviteName').hidden=true;say('等待老師核准：請將畫面上的確認碼給老師。','waiting')});
 bind('check',async()=>{const active=roleArgs(),n=++studentViewN;const st=await call({action:'student_state',...active});if(n!==studentViewN||$('cards').value!==active.student)return;current=active;if(st.status!=='ACTIVE'){say('尚未配對完成：請老師核准確認碼後再查看練習。','waiting');$('practice').hidden=true;return}$('joinDetails').open=false;$('studentConfirmBox').hidden=true;const r=await call({action:'student_task',...active});if(n!==studentViewN||$('cards').value!==active.student)return;task=r.task;publicKey=r.public_key;if(!task){say('沒有待練習教材。請等待老師指派，再按查看目前練習。','waiting');$('practice').hidden=true;return}c(catalog(task.pack),'教材版本無法核對');const lesson=known.items.find(x=>JSON.stringify(x.pack)===JSON.stringify(task.pack)).lesson;$('title').textContent=lesson.title;$('question').textContent=lesson.question;$('instruction').textContent=lesson.instructions;$('answer').disabled=true;$('submit').disabled=true;$('practice').hidden=false;$('experiment').replaceChildren();if(typeof window.fractions==='function')window.fractions($('experiment'));const prior=await store.draft(draftKey());if(n!==studentViewN||$('cards').value!==active.student)return;$('answer').value=prior?.answer||'';$('answer').disabled=!!(prior?.ciphertext_hash||r.received);$('submit').disabled=!!(prior?.ciphertext_hash||r.received);$('receiptCheck').hidden=!prior?.ciphertext_hash;if(prior?.ciphertext_hash){const check=await call({action:'student_receipt',...current,task:task.task,ciphertext_hash:prior.ciphertext_hash});if(check.status==='RECEIVED'){await store.confirm(draftKey(),prior.ciphertext_hash,check.receipt);say('已收到原答，等待老師保存。','success');unlockUnknown('submit');$('practice').hidden=true}else say('收件結果未知，只查核，不重送。','unknown')}else if(r.received){say('此任務已有收件，請老師核對。','success');$('practice').hidden=true}else say('目前可練習。完成後送出原始答案。','info')});
 $('answer').oninput=()=>{if(task&&!$('answer').disabled&&current.student===$('cards').value)store.edit(draftKey(),$('answer').value).catch(e=>err(e.message))};
 bind('receiptCheck',async()=>{c(task,'尚無待查核原答');const slot=draftKey(),prior=await store.draft(slot);c(prior?.ciphertext_hash,'尚無原答雜湊');const r=await call({action:'student_receipt',...current,task:task.task,ciphertext_hash:prior.ciphertext_hash});if(r.status==='RECEIVED'){await store.confirm(slot,prior.ciphertext_hash,r.receipt);say('已收到原答，等待老師保存。','success');unlockUnknown('submit');$('practice').hidden=true}else say('仍未知，保留原答，不重送。','unknown')});
 bind('submit',async()=>{
  c(task&&current.student===$('cards').value,'請核對目前學生');
  const slot=draftKey(),field=$('answer'),answer=field.value,raw=attemptFromTask(current.tenant,task,answer);
  // Freeze the exact click-time answer before any local async preparation.
  field.disabled=true;$('submit').disabled=true;$('receiptCheck').hidden=true;
  let e;
  try{e=await seal({binding:task.binding,public_key:publicKey,original:raw});await store.attempt(slot,answer,e.ciphertext_hash)}
  catch(preSendError){
   // No broker student_submit has been called by this handler. Only unlock after
   // a successful read proves there is no durable attempt (including another tab).
   let prior;
   try{prior=await store.draft(slot)}
   catch{say('送出前的本機狀態尚未確認，請先查看目前練習，不要重送。','unknown');err('無法核對本機送出紀錄，答案保留在畫面。');return}
   if(prior?.state==='ATTEMPTED'||prior?.state==='RECEIVED'){
    field.value=prior.answer;$('receiptCheck').hidden=!prior.ciphertext_hash;lockUnknown('submit');say('已有原答送出紀錄，請先查核收件，不要重送。','unknown');return
   }
   field.value=answer;field.disabled=false;$('submit').disabled=false;
   say('送出前未完成，這次沒有送出原答。答案保留在畫面，可修正或再試。','error');err('本機準備未完成，尚未呼叫收件服務。');return
  }
  field.value=answer;$('receiptCheck').hidden=false;
  try{const r=await call({action:'student_submit',...current,task:task.task,...e});c(r.status==='RECEIVED','收件未確認或衝突');await store.confirm(slot,e.ciphertext_hash,r.receipt);say('已收到原始答案，等待老師保存。','success');unlockUnknown('submit');$('practice').hidden=true;task=null}catch(e1){say('收件結果未知，請保留原答，勿重送。','unknown');throw e1}
 });
 say(pairEntry.bad?'加入連結無效或已逾時，請向老師取得新的連結。':invite?'已帶入老師設定的代號，按加入裝置，再請老師核准。':savedCards.length?'選擇學生後查看目前練習。':'首次使用：請老師提供加入連結。','info');
}else{
 let current,cap,task,sourceTask,publicKey,pendingAi;scopeKey=()=>current?.task||'agent';
 bind('claim',async()=>{
  const parts=$('caseRef').value.split(':');c(parts.length===2,'個案參考錯誤');const [tenant,taskId]=parts;cap=secret();const confirm=eightDigits();
  await call({action:'ai_claim',tenant,task:taskId,code:$('agentCode').value,agent_hash:await hash('lc64-ai',cap),confirm_hash:await hash('lc64-pair-confirm',confirm)});
  current={tenant,task:taskId,ai_cap:cap};task=null;pendingAi=null;publicKey=null;$('agentSubmit').disabled=true;$('agentReceiptCheck').hidden=true;$('agentConfirm').textContent=confirm;$('agentCode').value='';say('等待老師核准：請將確認碼交給老師。','waiting')
 });
 bind('agentCheck',async()=>{c(current,'請先申請收件');const r=await call({action:'ai_state',...current});say(r.status==='APPROVED'?'APPROVED 已核准，可以提交草稿。':'等待老師核准，尚未開啟寫入。',r.status==='APPROVED'?'success':'waiting');if(r.status==='APPROVED'){task=r.task;sourceTask=r.source_task;publicKey=r.public_key;$('agentSubmit').disabled=!!pendingAi}});
 bind('agentReceiptCheck',async()=>{
  c(pendingAi&&task,'尚未提交草稿');const r=await call({action:'ai_receipt',...current,grant_id:pendingAi.grant_id,ciphertext_hash:pendingAi.ciphertext_hash});
  if(r.status==='RECEIVED'){say('草稿已收件，等待老師採用','success');unlockUnknown('agentSubmit');$('agentReceiptCheck').hidden=true}else say('草稿收件未知，保留原文，請老師核對，不重送','unknown')
 });
 bind('agentSubmit',async()=>{
  c(task&&!pendingAi,'尚未核准或收件未確認');const native_result=$('proposal').value;parseDraft(native_result,task.pack,task.task,resolveMaterial);
  const raw=makeRecord({tenant:current.tenant,student:task.student,op:task.task,kind:'ai_draft',body:{task:task.task,source_task:sourceTask,source_hash:task.binding.source_hash,context_hash:task.context_hash,pack:task.pack,native_result}});
  const e=await seal({binding:task.binding,public_key:publicKey,original:raw});pendingAi={grant_id:task.binding.grant_id,ciphertext_hash:e.ciphertext_hash};
  $('agentSubmit').disabled=true;$('agentReceiptCheck').hidden=false;
  try{const r=await call({action:'ai_submit',...current,grant_id:pendingAi.grant_id,...e});c(r.status==='RECEIVED','AI 收件不明或衝突');say('草稿已收件，等待老師採用','success');unlockUnknown('agentSubmit');$('agentReceiptCheck').hidden=true}
  catch(e1){say('草稿收件未知，保留原文，請老師核對，不重送。');throw e1}
 });

 $('claim').disabled=false;$('agentCheck').disabled=false;say('填入老師授權的個案參考與短效碼，申請收件。','info');
}
