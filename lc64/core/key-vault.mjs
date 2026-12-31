// Browser-only candidate. A teacher's private key is never sent to any service.
// Recovery packet contains only authenticated ciphertext and public data.
// Preserve the inherited LC57 AES/PBKDF2/RSA-OAEP code unchanged.
import {createTeacherKey,exportRecovery,restoreRecovery,b64url,from64,sha256} from './envelope.mjs';
const RSA={name:'RSA-OAEP',hash:'SHA-256'},T=/^t_[a-f0-9]{64}$/;
const check=(x,msg)=>{if(!x)throw Error(msg)};
const ctx=(tenant,epoch)=>{check(T.test(tenant)&&Number.isSafeInteger(epoch)&&epoch>0,'BAD_KEY_CONTEXT');return {tenant,epoch}};
const contextPass=async(tenant,epoch,code)=>{ctx(tenant,epoch);check(typeof code==='string'&&code.length===43&&from64(code).length===32,'RECOVERY_CODE_INVALID');return sha256('lc64-recovery-v1\0'+tenant+'\0'+epoch+'\0'+code)};
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
async function nonextractable(key){let bytes=new Uint8Array(await crypto.subtle.exportKey('pkcs8',key));try{return await crypto.subtle.importKey('pkcs8',bytes,RSA,false,['decrypt'])}finally{bytes.fill(0)}}
export async function prepareNewKey(tenant,epoch){
 ctx(tenant,epoch);const key=await createTeacherKey(),code=b64url(crypto.getRandomValues(new Uint8Array(32))),pw=await contextPass(tenant,epoch,code);
 const bundle=await exportRecovery(key,pw),packet={schema:'LC64-encrypted-recovery-v1',tenant,epoch,bundle},raw=JSON.stringify(packet);
 return {code,raw,digest:await sha256(raw),kid:key.kid,public_key:key.public_key,privateKey:await nonextractable(key.privateKey)};
}
export async function restoreKey(tenant,epoch,kid,raw,expectedDigest,code){
 ctx(tenant,epoch);check(hex(kid)&&hex(expectedDigest)&&typeof raw==='string'&&raw.length<=12000&&await sha256(raw)===expectedDigest,'RECOVERY_DIGEST_MISMATCH');
 const p=JSON.parse(raw);check(exact(p,['schema','tenant','epoch','bundle'])&&p.schema==='LC64-encrypted-recovery-v1'&&p.tenant===tenant&&p.epoch===epoch&&p.bundle?.kid===kid,'RECOVERY_CONTEXT_MISMATCH');
 const pw=await contextPass(tenant,epoch,code),key=await restoreRecovery(p.bundle,pw,kid);
 return {kid,public_key:key.public_key,privateKey:await nonextractable(key.privateKey)};
}
export async function checkKey(record,tenant,epoch,kid,public_key){
 ctx(tenant,epoch);check(record?.tenant===tenant&&record.epoch===epoch&&record.kid===kid&&record.public_key===public_key&&record.privateKey?.type==='private'&&record.privateKey.extractable===false&&record.privateKey.algorithm.name==='RSA-OAEP'&&record.privateKey.usages.includes('decrypt'),'VAULT_KEY_MISMATCH');
 const bytes=from64(public_key);check(await sha256(bytes)===kid,'KEY_FINGERPRINT');
 const pub=await crypto.subtle.importKey('spki',bytes,RSA,false,['encrypt']),challenge=crypto.getRandomValues(new Uint8Array(32));
 const cipher=await crypto.subtle.encrypt(RSA,pub,challenge),plain=new Uint8Array(await crypto.subtle.decrypt(RSA,record.privateKey,cipher));
 check(plain.length===challenge.length&&plain.every((v,i)=>v===challenge[i]),'VAULT_KEY_MISMATCH');return record;
}
export class KeyVault{
 #db;constructor(db){this.#db=db}
 static async open(name='lc64-synthetic-teacher-key-vault'){let db=await new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>r.result.createObjectStore('keys',{keyPath:['tenant','epoch']});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('VAULT_BLOCKED'));});return new KeyVault(db)}
 async save(tenant,epoch,key){const row=await checkKey({tenant,epoch,kid:key.kid,public_key:key.public_key,privateKey:key.privateKey},tenant,epoch,key.kid,key.public_key);
 return new Promise((resolve,reject)=>{const tx=this.#db.transaction('keys','readwrite'),store=tx.objectStore('keys'),r=store.get([tenant,epoch]);r.onsuccess=()=>{try{const prior=r.result;if(prior){if(prior.kid!==row.kid||prior.public_key!==row.public_key){tx.abort();reject(Error('VAULT_ALREADY_BOUND'))}return}store.add(row)}catch(e){tx.abort();reject(e)}};tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('VAULT_ABORTED'));})}
 async read(tenant,epoch,kid,public_key){ctx(tenant,epoch);const row=await new Promise((resolve,reject)=>{const tx=this.#db.transaction('keys','readonly'),r=tx.objectStore('keys').get([tenant,epoch]);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});if(!row)throw Error('RECOVERY_REQUIRED');return checkKey(row,tenant,epoch,kid,public_key)}
 close(){this.#db.close()}
}
