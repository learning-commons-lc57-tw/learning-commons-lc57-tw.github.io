// LC57 candidate. Browser WebCrypto; no HTTP, no credentials, no persistence.
// Private keys are returned to the caller only and are never sent to the broker.
const wc=()=>globalThis.crypto;
const enc=new TextEncoder(), dec=new TextDecoder('utf-8',{fatal:true});
export const aadKeys=['tenant','kid','kind','student','task','submission_id','grant_id','case_id','source_hash'];
function bytes(x){return x instanceof Uint8Array?x:new Uint8Array(x)}
export const b64url=x=>btoa(Array.from(bytes(x),b=>String.fromCharCode(b)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export function from64(x){if(typeof x!=='string'||!/^[A-Za-z0-9_-]+$/.test(x))throw Error('INVALID_BASE64URL');const d=Uint8Array.from(atob(x.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));if(b64url(d)!==x)throw Error('INVALID_BASE64URL');return d}
export const canonical=x=>JSON.stringify(Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b,'en'))));
export const sha256=async x=>Array.from(bytes(await wc().subtle.digest('SHA-256',typeof x==='string'?enc.encode(x):bytes(x))),v=>v.toString(16).padStart(2,'0')).join('');
const fixed=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(x); const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function checkBinding(x){if(!fixed(x,aadKeys)||!['tenant','student','task','submission_id','grant_id'].every(k=>id(x[k]))||!hex(x.kid))throw Error('BAD_BINDING');if(x.kind==='attempt'){if(x.case_id!==''||x.source_hash!=='')throw Error('BAD_BINDING')}else if(x.kind==='ai_draft'){if(!id(x.case_id)||!hex(x.source_hash))throw Error('BAD_BINDING')}else throw Error('BAD_BINDING');return enc.encode(canonical(x))}
const rsa={name:'RSA-OAEP',hash:'SHA-256'};
async function publicFrom(spki,kid){let der=from64(spki);if(await sha256(der)!==kid)throw Error('KEY_FINGERPRINT_MISMATCH');let pub=await wc().subtle.importKey('spki',der,rsa,true,['encrypt']);if(![2048,3072,4096].includes(pub.algorithm.modulusLength))throw Error('KEY_SIZE');return pub}
export async function createTeacherKey(){const {publicKey,privateKey}=await wc().subtle.generateKey({name:'RSA-OAEP',modulusLength:3072,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['encrypt','decrypt']);const der=await wc().subtle.exportKey('spki',publicKey);return {kid:await sha256(der),public_key:b64url(der),privateKey}}
export async function seal({binding,public_key,original}){
const aad=checkBinding(binding),pub=await publicFrom(public_key,binding.kid);let raw=typeof original==='string'?enc.encode(original):bytes(original);if(!raw.length||raw.length>32752)throw Error('PAYLOAD_SIZE'); dec.decode(raw);
const iv=wc().getRandomValues(new Uint8Array(12)),sym=await wc().subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt','decrypt']);const keyraw=await wc().subtle.exportKey('raw',sym);
const wrapped=await wc().subtle.encrypt({name:'RSA-OAEP'},pub,keyraw);const cipher=await wc().subtle.encrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128},sym,raw);
const envelope={v:1,alg:'RSA-OAEP-256+A256GCM',kid:binding.kid,wrapped_key:b64url(wrapped),iv:b64url(iv),ciphertext:b64url(cipher)};return {envelope,ciphertext_hash:await sha256(canonical(envelope))};
}
export async function open({binding,envelope,ciphertext_hash,privateKey}){
const aad=checkBinding(binding);if(!fixed(envelope,['v','alg','kid','wrapped_key','iv','ciphertext'])||envelope.v!==1||envelope.alg!=='RSA-OAEP-256+A256GCM'||binding.kid!==envelope.kid||!hex(ciphertext_hash)||await sha256(canonical(envelope))!==ciphertext_hash)throw Error('ENVELOPE_INVALID');
const iv=from64(envelope.iv),cipher=from64(envelope.ciphertext);if(iv.length!==12||cipher.length<17||cipher.length>32768)throw Error('ENVELOPE_INVALID');
const rawkey=await wc().subtle.decrypt({name:'RSA-OAEP'},privateKey,from64(envelope.wrapped_key));if(rawkey.byteLength!==32)throw Error('KEY_INVALID');const aes=await wc().subtle.importKey('raw',rawkey,{name:'AES-GCM'},false,['decrypt']);const original=bytes(await wc().subtle.decrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128},aes,cipher));const text=dec.decode(original);return {original,text,plaintext_hash:await sha256(original)};
}
const ITER=600000;
async function backupKey(passphrase,salt){if(typeof passphrase!=='string'||passphrase.length<16||passphrase.length>1024)throw Error('PASSPHRASE_LENGTH');const k=await wc().subtle.importKey('raw',enc.encode(passphrase),'PBKDF2',false,['deriveKey']);return wc().subtle.deriveKey({name:'PBKDF2',salt,iterations:ITER,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
function backupAAD(o){return enc.encode(canonical({v:o.v,kid:o.kid,public_key:o.public_key,kdf:o.kdf,iterations:o.iterations,salt:o.salt,iv:o.iv}))}
export async function exportRecovery(key,passphrase){await publicFrom(key.public_key,key.kid);const salt=wc().getRandomValues(new Uint8Array(16)),iv=wc().getRandomValues(new Uint8Array(12)),aes=await backupKey(passphrase,salt);const meta={v:1,kid:key.kid,public_key:key.public_key,kdf:'PBKDF2-SHA256',iterations:ITER,salt:b64url(salt),iv:b64url(iv)};
const privateDer=await wc().subtle.exportKey('pkcs8',key.privateKey);const ciphertext=await wc().subtle.encrypt({name:'AES-GCM',iv,additionalData:backupAAD(meta)},aes,privateDer);return {...meta,ciphertext:b64url(ciphertext)};}
export async function restoreRecovery(bundle,passphrase,expectedKid){if(!fixed(bundle,['v','kid','public_key','kdf','iterations','salt','iv','ciphertext'])||bundle.v!==1||bundle.kdf!=='PBKDF2-SHA256'||bundle.iterations!==ITER||bundle.kid!==expectedKid)throw Error('BACKUP_IDENTITY');const pub=await publicFrom(bundle.public_key,expectedKid);const salt=from64(bundle.salt),iv=from64(bundle.iv),cipher=from64(bundle.ciphertext);if(salt.length!==16||iv.length!==12||cipher.length>8192)throw Error('BACKUP_FORMAT');const aes=await backupKey(passphrase,salt);const pkcs8=await wc().subtle.decrypt({name:'AES-GCM',iv,additionalData:backupAAD(bundle)},aes,cipher);const privateKey=await wc().subtle.importKey('pkcs8',pkcs8,rsa,true,['decrypt']);let challenge=wc().getRandomValues(new Uint8Array(32)),wrap=await wc().subtle.encrypt({name:'RSA-OAEP'},pub,challenge);let result=await wc().subtle.decrypt({name:'RSA-OAEP'},privateKey,wrap);if(b64url(result)!==b64url(challenge))throw Error('BACKUP_KEY_MISMATCH');return {kid:expectedKid,public_key:bundle.public_key,privateKey};}
