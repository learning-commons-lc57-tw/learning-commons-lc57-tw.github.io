// Reuse proven LC57 minimal OAuth identity + Drive REST transport, with one exact decrypted event.
import {DriveProbe,sha,validId} from './drive-base.mjs';
const API='https://www.googleapis.com/drive/v3/',UP='https://www.googleapis.com/upload/drive/v3/',enc=new TextEncoder();
const assert=(ok,e)=>{if(!ok)throw Error(e);};
export class DriveEvent extends DriveProbe{
 async generate(actor,cp){const {token}=await this.checked(actor,cp);const r=await this.json(token,API+'files/generateIds?count=1&space=drive&type=files');assert(r.ids?.length===1&&validId(r.ids[0]),'INVALID_ID');return r.ids[0];}
 async validateTarget(cp,actor,t,raw){assert(t&&validId(t.file_id)&&/^[0-9a-f-]{36}$/.test(t.receipt)&&t.tenant==='tenant-'+actor&&t.run===cp.run&&t.event_hash===await sha(raw),'INVALID_TARGET');const q=JSON.parse(raw);assert(JSON.stringify(q)===raw&&q.schema==='LC58-synthetic-v1'&&q.run===t.run&&q.actor===actor&&q.answer==='合成原答 '+actor+' 🌱'&&Object.keys(q).length===4,'SYNTHETIC_ONLY');}
 metadata(t){return {id:t.file_id,name:'LC58-SYNTHETIC-'+t.run+'-'+t.tenant+'.json',mimeType:'application/json',appProperties:{lc58:t.run,tenant:t.tenant,receipt:t.receipt}};}
 async readExact(actor,cp,t,raw,allowTrash=false){
  await this.validateTarget(cp,actor,t,raw);const {token,permissionId}=await this.checked(actor,cp),m=this.metadata(t),f=await this.meta(token,t.file_id);
  assert(f.id===m.id&&f.name===m.name&&f.mimeType===m.mimeType&&f.ownedByMe===true&&f.owners?.length===1&&f.owners[0].permissionId===permissionId&&Object.entries(m.appProperties).every(([k,v])=>f.appProperties?.[k]===v),'FILE_BINDING_MISMATCH');
  assert(Array.isArray(f.permissions)&&f.permissions.length===1&&f.permissions[0].type==='user'&&f.permissions[0].role==='owner','PRIVATE_ACL_UNVERIFIED');
  if(f.trashed){assert(allowTrash,'FILE_ALREADY_TRASHED');return 'TRASH_VERIFIED';}
  const bytes=new Uint8Array(await (await this.call(token,API+'files/'+encodeURIComponent(t.file_id)+'?alt=media')).arrayBuffer()),expect=enc.encode(raw);
  assert(bytes.length===expect.length&&bytes.every((v,i)=>v===expect[i]),'EXACT_BYTES_MISMATCH');return 'EXACT_READBACK_OK';
 }
 async write(actor,cp,t,raw){
  await this.validateTarget(cp,actor,t,raw);const {token}=await this.checked(actor,cp);
  const boundary='lc58_'+crypto.randomUUID(),body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(this.metadata(t))+'\r\n--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+raw+'\r\n--'+boundary+'--\r\n';
  try{await this.call(token,UP+'files?uploadType=multipart&fields=id',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});}catch(e){if(e.status!==409)throw e;}
  return this.readExact(actor,cp,t,raw);
 }
 async trash(actor,cp,t,raw){const prior=await this.readExact(actor,cp,t,raw,true);if(prior==='TRASH_VERIFIED')return prior;const {token}=await this.checked(actor,cp);await this.json(token,API+'files/'+encodeURIComponent(t.file_id)+'?fields=id,trashed',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({trashed:true})});return this.readExact(actor,cp,t,raw,true);}
}
