// LC64 teacher-only browser candidate: actual Drive REST shape, no central token.
// Store only app-created, owner-private files. No scope changes, sharing or deletes.
import {sha256} from './core/envelope.mjs';
const API='https://www.googleapis.com/drive/v3/',UP='https://www.googleapis.com/upload/drive/v3/',SCOPE='https://www.googleapis.com/auth/drive.file';
const FOLDER='application/vnd.google-apps.folder',JSON_TYPE='application/json',T=/^t_[a-f0-9]{64}$/,ID=/^[A-Za-z0-9_-]{10,200}$/,H=/^[a-f0-9]{64}$/;
const fields='id,mimeType,trashed,ownedByMe,owners(permissionId),permissions(type,role),appProperties,parents';
const c=(x,e)=>{if(!x)throw Error(e)};
const fieldHash=id=>sha256('lc64-folder-v1\0'+id);
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
export class TeacherDriveWorkspace {
 #token=null;#who=null;#tenant;#folder=null;#email;#fetch;
 constructor(identity,fetcher=fetch){c(T.test(identity?.tenant)&&typeof identity.verified_email==='string','LOGIN_REQUIRED');this.#tenant=identity.tenant;this.#email=identity.verified_email.toLowerCase();this.#fetch=fetcher;}
 get tenant(){return this.#tenant}
 get folderId(){return this.#folder}
 close(){this.#token=this.#who=this.#folder=null}
 async #call(url,opts={}){c(this.#token&&(url.startsWith(API)||url.startsWith(UP)),'DRIVE_RECONNECT_OR_DESTINATION');const r=await this.#fetch(url,{...opts,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{...opts.headers,Authorization:'Bearer '+this.#token}});if(!r.ok)throw Object.assign(Error('DRIVE_HTTP_'+r.status),{status:r.status});return r}
 async #json(url,opts){return (await this.#call(url,opts)).json()}
 async #identity(){const {user}=await this.#json(API+'about?fields=user(permissionId,me,emailAddress)');c(user?.me===true&&typeof user.permissionId==='string'&&user.permissionId&&user.emailAddress?.toLowerCase()===this.#email,'DRIVE_WRONG_ACCOUNT');if(this.#who)c(this.#who===user.permissionId,'DRIVE_ACCOUNT_CHANGED');return user.permissionId}
 async connect(access,{priorPermissionHash=null}={}){this.close();c(access?.scope===SCOPE&&typeof access.access_token==='string'&&access.access_token.length>0,'DRIVE_SCOPE_MISMATCH');this.#token=access.access_token;try{const p=await this.#identity(),hash=await sha256(p);c(!priorPermissionHash||priorPermissionHash===hash,'DRIVE_WRONG_ACCOUNT');this.#who=p;return hash}catch(e){this.close();throw e}}
 async #check(){return this.#identity()} // Before each group of reads/writes, trusted Google directly.
 async #meta(id){c(ID.test(id),'BAD_FILE_ID');return this.#json(API+'files/'+encodeURIComponent(id)+'?fields='+encodeURIComponent(fields))}
 #private(meta,id,mime,props,parent){c(meta?.id===id&&meta.mimeType===mime&&meta.trashed===false&&meta.ownedByMe===true&&meta.owners?.length===1&&meta.owners[0].permissionId===this.#who,'OWNER_FILE_MISMATCH');c(meta.permissions?.length===1&&meta.permissions[0].type==='user'&&meta.permissions[0].role==='owner','OWNER_PRIVATE_ACL_REQUIRED');c(Object.entries(props).every(([k,v])=>meta.appProperties?.[k]===v),'APP_BINDING_MISMATCH');if(parent)c(meta.parents?.length===1&&meta.parents[0]===parent,'WRONG_WORKSPACE');}
 async #exactList(props,parent=null){await this.#check();let q="trashed = false";if(parent){c(ID.test(parent),'BAD_FOLDER');q+=" and '"+parent+"' in parents"}for(const [k,v] of Object.entries(props)){c(/^[A-Za-z0-9_-]+$/.test(k)&&/^[A-Za-z0-9_-]+$/.test(v),'QUERY_BINDING');q+=" and appProperties has { key='"+k+"' and value='"+v+"' }"}let page=await this.#json(API+'files?spaces=drive&corpora=user&pageSize=100&q='+encodeURIComponent(q)+'&fields='+encodeURIComponent('nextPageToken,incompleteSearch,files(id)'));c(page.incompleteSearch===false&&!page.nextPageToken&&Array.isArray(page.files)&&page.files.every(x=>ID.test(x.id)),'DRIVE_SEARCH_INCOMPLETE');c(page.files.length<=1,'DUPLICATE_EXACT_APP_RESOURCE');return page.files[0]?.id||null}
 #folderProps(){return {lc64:'workspace',tenant:this.#tenant}}
 async reserveId(){await this.#check();const x=await this.#json(API+'files/generateIds?count=1&space=drive&type=files');c(x.ids?.length===1&&ID.test(x.ids[0]),'DRIVE_ID_UNKNOWN');return x.ids[0]}
 async readFolder(id,expectedHash){await this.#check();c(await fieldHash(id)===expectedHash,'FOLDER_ID_HASH_MISMATCH');this.#private(await this.#meta(id),id,FOLDER,this.#folderProps(),null);this.#folder=id;return id}
 // Broker stores only folder-ID hash. On lost reply, find/read exact ID; no replacement.
 async ensureFolder(registry,broker,checkpoint){
  const found=await this.#exactList(this.#folderProps());
  if(registry.workspace){let id=found;if(!id){const prior=await checkpoint.get('folder:'+this.#tenant);id=prior?.id||null}c(id,'FOLDER_RECOVERY_REQUIRED');await this.readFolder(id,registry.workspace.hash);if(registry.workspace.state!=='OWNER_READBACK_CONFIRMED')await broker('workspace_confirm',{folder_hash:registry.workspace.hash});return id}
  c(!found,'UNBOUND_EXISTING_FOLDER_REVIEW_REQUIRED');const slot='folder:'+this.#tenant;
  c(!(await checkpoint.get(slot)),'FOLDER_RESERVATION_UNKNOWN');const id=await this.reserveId(),folder_hash=await fieldHash(id);
  await checkpoint.once(slot,{id,folder_hash});
  const r=await broker('workspace_reserve',{folder_hash});c(r.workspace?.hash===folder_hash&&r.workspace?.state==='RESERVED','FOLDER_RESERVATION_UNKNOWN');
  await this.#check();await checkpoint.attempt(slot); // durable compare-and-set before one create; no repeat
  try{await this.#json(API+'files?fields=id',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,name:'Learning Commons（私人合成測試）',mimeType:FOLDER,appProperties:this.#folderProps()})})}catch(e){if(e.status===401||e.status===403)throw e} // exact read only
  await this.readFolder(id,folder_hash);await checkpoint.confirm(slot);await broker('workspace_confirm',{folder_hash});return id;
 }
 #recoveryProps(epoch,kid){c(Number.isSafeInteger(epoch)&&epoch>0&&H.test(kid),'KEY_CONTEXT');return {lc64:'recovery',tenant:this.#tenant,epoch:String(epoch),kid}}
 #sameGroup(g){c(g.token===this.#token&&g.who===this.#who&&g.folder===this.#folder,'DRIVE_GROUP_CHANGED')}
 async #readBlob(id,props,expectedHash,group=null){if(group)this.#sameGroup(group);else await this.#check();c(this.#folder,'WORKSPACE_REQUIRED');const meta=await this.#meta(id);if(group)this.#sameGroup(group);this.#private(meta,id,JSON_TYPE,props,this.#folder);const bytes=new Uint8Array(await(await this.#call(API+'files/'+encodeURIComponent(id)+'?alt=media')).arrayBuffer());if(group)this.#sameGroup(group);const raw=dec.decode(bytes),round=enc.encode(raw);c(round.length===bytes.length&&round.every((x,i)=>x===bytes[i])&&await sha256(raw)===expectedHash,'DRIVE_RAW_HASH_MISMATCH');if(group)this.#sameGroup(group);return raw;}
 async #upload(id,name,props,raw){await this.#check();c(this.#folder&&ID.test(id),'WORKSPACE_REQUIRED');const boundary='lc64_'+crypto.randomUUID(),meta={id,name,mimeType:JSON_TYPE,parents:[this.#folder],appProperties:props};const body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(meta)+'\r\n--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+raw+'\r\n--'+boundary+'--\r\n';
  return this.#json(UP+'files?uploadType=multipart&fields=id',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
 }
 async readRecovery(epoch,key){c(key&&H.test(key.recovery_digest)&&this.#folder,'KEY_RECOVERY_REQUIRED');const props=this.#recoveryProps(epoch,key.kid),id=await this.#exactList(props,this.#folder);c(id,'KEY_RECOVERY_REQUIRED');return this.#readBlob(id,props,key.recovery_digest)}
 // Caller must prove it freshly won the key reservation in its current invocation.
 // If previous reservation exists, ONLY readRecovery; do not write another packet.
 async createRecovery(epoch,prepared,broker,checkpoint){
  c(this.#folder&&await sha256(prepared.raw)===prepared.digest,'RECOVERY_DIGEST');const props=this.#recoveryProps(epoch,prepared.kid),slot='key:'+this.#tenant+':'+epoch;
  c(!(await checkpoint.get(slot)),'RECOVERY_RESERVATION_UNKNOWN');
  c(!(await this.#exactList(props,this.#folder)),'RECOVERY_ALREADY_PRESENT');
  const id=await this.reserveId(),proof_digest=prepared.digest;await checkpoint.once(slot,{id,kid:prepared.kid,proof_digest});
  const r=await broker('key_reserve',{epoch,kid:prepared.kid,public_key:prepared.public_key,proof_digest});
  c(r.key?.state==='RESERVED'&&r.key?.kid===prepared.kid&&r.key?.recovery_digest===proof_digest,'KEY_RESERVATION_UNKNOWN');
  await checkpoint.attempt(slot);try{await this.#upload(id,'加密復原備份-'+epoch+'.json',props,prepared.raw)}catch(e){if(e.status===401||e.status===403)throw e}
  c(await this.#readBlob(id,props,proof_digest)===prepared.raw,'RECOVERY_READBACK_MISMATCH');await checkpoint.confirm(slot);
  return broker('key_confirm',{epoch,kid:prepared.kid,proof_digest});
 }
 // An immutable learning event upload is called only after a broker/private journal reservation
 // grants the exact file ID, and caller checkpoint has burned its one-shot send.
 async writeEventOnce(fileId,eventId,raw,digest){c(H.test(eventId)&&H.test(digest)&&await sha256(raw)===digest,'INVALID_EVENT');const props={lc64:'event',tenant:this.#tenant,event:eventId,digest};try{await this.#upload(fileId,'學習紀錄-'+eventId.slice(0,12)+'.json',props,raw)}catch(e){if(e.status===401||e.status===403)throw e}c(await this.#readBlob(fileId,props,digest)===raw,'EVENT_READBACK_MISMATCH');return 'EXACT_READBACK_OK'}
 async readEvent(fileId,eventId,digest){c(H.test(eventId)&&H.test(digest),'INVALID_EVENT');return this.#readBlob(fileId,{lc64:'event',tenant:this.#tenant,event:eventId,digest},digest)}
 async findEvent(eventId,digest){c(H.test(eventId)&&H.test(digest)&&this.#folder,'INVALID_EVENT');const props={lc64:'event',tenant:this.#tenant,event:eventId},id=await this.#exactList(props,this.#folder);if(!id)return null;return {id,raw:await this.readEvent(id,eventId,digest)}}
 async listEvents(){await this.#check();c(this.#folder&&ID.test(this.#folder),'WORKSPACE_REQUIRED');const group={token:this.#token,who:this.#who,folder:this.#folder};let token=null,seen=new Set(),rows=[];const q="trashed = false and '"+group.folder+"' in parents and appProperties has { key='lc64' and value='event' } and appProperties has { key='tenant' and value='"+this.#tenant+"' }";
  // Complete the list and reject any duplicate or incomplete page before reading bytes.
  for(let pages=0;pages<10;pages++){this.#sameGroup(group);const url=API+'files?spaces=drive&corpora=user&pageSize=100&q='+encodeURIComponent(q)+'&fields='+encodeURIComponent('nextPageToken,incompleteSearch,files(id,appProperties)')+(token?'&pageToken='+encodeURIComponent(token):'');const r=await this.#json(url);this.#sameGroup(group);c(r.incompleteSearch===false&&Array.isArray(r.files),'DRIVE_SEARCH_INCOMPLETE');
   for(const f of r.files){const x=f.appProperties;c(ID.test(f.id)&&H.test(x?.event)&&H.test(x?.digest)&&!seen.has(x.event),'DUPLICATE_OR_INVALID_EVENT');seen.add(x.event);rows.push({id:f.id,event:x.event,digest:x.digest})}
   if(!r.nextPageToken){
    // One verified identity group, at most 4 independent files concurrent; each
    // still verifies exact owner ACL, parent, app binding and raw SHA separately.
    const out=[];for(let i=0;i<rows.length;i+=4){const block=await Promise.all(rows.slice(i,i+4).map(async x=>({...x,raw:await this.#readBlob(x.id,{lc64:'event',tenant:this.#tenant,event:x.event,digest:x.digest},x.digest,group)})));out.push(...block)}
    this.#sameGroup(group);await this.#check();this.#sameGroup(group);return out;
   }
   c(typeof r.nextPageToken==='string'&&r.nextPageToken!==token,'DRIVE_CURSOR_ERROR');token=r.nextPageToken;
  }throw Error('DRIVE_SEARCH_LIMIT');
 }

}
