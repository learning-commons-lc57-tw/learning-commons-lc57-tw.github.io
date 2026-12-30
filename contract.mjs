export const SCOPE='https://www.googleapis.com/auth/drive.file';
const API='https://www.googleapis.com/drive/v3/', UP='https://www.googleapis.com/upload/drive/v3/';
const enc=new TextEncoder();
const fields='id,name,mimeType,trashed,ownedByMe,owners(permissionId),appProperties,permissions(type,role,permissionDetails)';
export async function sha(str){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(str))),x=>x.toString(16).padStart(2,'0')).join('');}
export function payload(run,actor,round){return JSON.stringify({schema:'LC57-https-synthetic-v1',run,actor,round,answer:'合成原答 '+actor+' '+round});}
export const actors=['A','B'];
const assert=(ok,err)=>{if(!ok)throw Error(err);};
export class DriveProbe {
 constructor(fetcher=(...args)=>globalThis.fetch(...args)){this.fetcher=fetcher;this.session=null;}
 async call(token,path,opt={}){
  assert(typeof token==='string'&&token.length>0,'RECONNECT_REQUIRED');
  assert(path.startsWith(API)||path.startsWith(UP),'UNSUPPORTED_DESTINATION');
  const r=await this.fetcher(path,{...opt,headers:{...opt.headers,Authorization:'Bearer '+token},credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
  if(!r.ok)throw Object.assign(Error('HTTP_'+r.status),{status:r.status});
  return r;
 }
 async json(token,url,opt){return (await this.call(token,url,opt)).json();}
 async who(token){const {user}=await this.json(token,API+'about?fields=user(permissionId,me,emailAddress)');assert(user?.me===true&&typeof user.permissionId==='string'&&user.permissionId,'DRIVE_ID_UNVERIFIED');return user;}
 async enroll(token,expectedEmail,actor,checkpoint){
   this.session=null;assert(actors.includes(actor),'BAD_ACTOR');const user=await this.who(token);
   assert(user.emailAddress?.toLowerCase()===expectedEmail.trim().toLowerCase()&&expectedEmail.includes('@'),'ACCOUNT_MISMATCH');
   const identity=await sha(user.permissionId);
   assert(!checkpoint.identities[actor]||checkpoint.identities[actor]===identity,'BOUND_IDENTITY_MISMATCH');
   assert(!actors.some(a=>a!==actor&&checkpoint.identities[a]===identity),'SAME_ACCOUNT');
   this.session={token,actor,identity};return identity;
 }
 close(){this.session=null;}
 async checked(actor,checkpoint){const s=this.session;assert(s&&s.actor===actor,'RECONNECT_REQUIRED');const actual=await this.who(s.token);
  assert(await sha(actual.permissionId)===s.identity&&checkpoint.identities[actor]===s.identity,'ACCOUNT_MISMATCH');return {token:s.token,permissionId:actual.permissionId};}
 async reserve(actor,cp){const {token}=await this.checked(actor,cp);const r=await this.json(token,API+'files/generateIds?count=2&space=drive&type=files');assert(Array.isArray(r.ids)&&r.ids.length===2&&new Set(r.ids).size===2&&r.ids.every(validId),'INVALID_RESERVATION');return r.ids;}
 async meta(token,id){assert(validId(id),'INVALID_ID');return this.json(token,API+'files/'+encodeURIComponent(id)+'?fields='+encodeURIComponent(fields));}
 async exact(actor,cp,row,allowTrash=false){
   const {token,permissionId}=await this.checked(actor,cp);const f=await this.meta(token,row.id);
   assert(f.id===row.id&&f.name===name(cp,actor,row.round)&&f.mimeType==='application/json'&&f.ownedByMe===true&&f.owners?.length===1&&f.owners[0].permissionId===permissionId&&f.appProperties?.lc57===cp.run&&f.appProperties?.actor===actor&&f.appProperties?.round===String(row.round),'FILE_BINDING_MISMATCH');
   assert(Array.isArray(f.permissions)&&f.permissions.length===1&&f.permissions[0].type==='user'&&f.permissions[0].role==='owner','PRIVATE_ACL_UNVERIFIED');
   if(f.trashed){assert(allowTrash,'FILE_ALREADY_TRASHED');return 'TRASH_VERIFIED';}
   const actual=await (await this.call(token,API+'files/'+encodeURIComponent(row.id)+'?alt=media')).arrayBuffer();
   const expected=enc.encode(payload(cp.run,actor,row.round));const bytes=new Uint8Array(actual);
   assert(bytes.length===expected.length&&bytes.every((v,i)=>v===expected[i]),'EXACT_BYTES_MISMATCH');
   return 'READBACK_OK';
 }
 async create(actor,cp,row){
   const {token}=await this.checked(actor,cp);assert(actors.includes(actor)&&cp.events[actor].some(r=>r===row),'UNREGISTERED_ID');
   const metadata={id:row.id,name:name(cp,actor,row.round),mimeType:'application/json',appProperties:{lc57:cp.run,actor,round:String(row.round)}};
   const boundary='lc57_'+crypto.randomUUID(), body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(metadata)+'\r\n--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+payload(cp.run,actor,row.round)+'\r\n--'+boundary+'--\r\n';
   try{await this.call(token,UP+'files?uploadType=multipart&fields=id',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});}catch(e){if(e.status!==409)throw e;}
   return this.exact(actor,cp,row);
 }
 async crossDeny(actor,cp,id){const {token}=await this.checked(actor,cp);
   try{await this.call(token,API+'files/'+encodeURIComponent(id)+'?alt=media');}catch(e){if([403,404].includes(e.status))return 'CROSS_READ_DENIED';throw e;}throw Error('CROSS_READ_UNEXPECTED');
 }
 async cleanup(actor,cp,row){
   const {token}=await this.checked(actor,cp);let before;
   try{before=await this.exact(actor,cp,row,true);}catch(e){if(e.status===404)return 'MISSING_OR_DENIED_UNCONFIRMED';throw e;}
   if(before==='TRASH_VERIFIED')return before;
   await this.json(token,API+'files/'+encodeURIComponent(row.id)+'?fields=id,trashed',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({trashed:true})});
   return this.exact(actor,cp,row,true);
 }
}
export const validId=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{10,200}$/.test(x);
export const newCheckpoint=()=>({schema:'LC57-https-v1',run:crypto.randomUUID(),identities:{},events:{A:[],B:[]}});
const name=(cp,actor,round)=>'LC57-HTTPS-SYNTHETIC-'+cp.run+'-'+actor+'-'+round+'.json';
export function validate(cp){
 assert(cp?.schema==='LC57-https-v1'&&/^[a-f0-9-]{36}$/.test(cp.run),'BAD_CHECKPOINT');
 assert(cp.identities&&cp.events&&Object.keys(cp.identities).every(a=>actors.includes(a)&&/^[a-f0-9]{64}$/.test(cp.identities[a]))&&new Set(Object.values(cp.identities)).size===Object.keys(cp.identities).length,'BAD_IDENTITIES');
 let ids=[];for(const a of actors){const rs=cp.events[a];assert(Array.isArray(rs)&&(rs.length===0||rs.length===2),'BAD_EVENTS');if(rs.length)assert(cp.identities[a],'NO_IDENTITY');rs.forEach((r,i)=>{assert(r.round===i+1&&validId(r.id),'BAD_EVENT');ids.push(r.id);});}
 assert(new Set(ids).size===ids.length,'ID_COLLISION');return cp;
}
