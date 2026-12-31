// Synthetic operator input only. The local file is for this exact actor, run and
// cryptographic key; no storage, network, logs, DOM text or return of the raw file.
const fields=['schema','run','actor','kid','passphrase'];
const assert=(ok,e)=>{if(!ok)throw Error(e)};
export function recoveryInput(raw,card){
 assert(typeof raw==='string'&&new TextEncoder().encode(raw).length<=4096,'INVALID_RECOVERY_FILE');
 let obj;try{obj=JSON.parse(raw)}catch{throw Error('INVALID_RECOVERY_FILE')}
 assert(obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===fields.length&&fields.every(k=>Object.hasOwn(obj,k))&&JSON.stringify(obj)===raw,'INVALID_RECOVERY_FILE');
 assert(obj.schema==='LC62-synthetic-recovery-input-v1'&&/^lc58-[0-9a-f-]{36}$/.test(obj.run)&&['A','B'].includes(obj.actor)&&/^[0-9a-f]{64}$/.test(obj.kid)&&/^[0-9a-f]{48}$/.test(obj.passphrase),'INVALID_RECOVERY_FILE');
 assert(card?.role==='teacher'&&obj.run===card.run&&obj.actor===card.actor&&obj.kid===card.binding?.kid&&card.recovery?.kid===obj.kid,'RECOVERY_WRONG_BINDING');
 return obj.passphrase
}
export async function readRecoveryFile(file,card){
 assert(file&&Number.isSafeInteger(file.size)&&file.size>0&&file.size<=4096&&typeof file.text==='function','INVALID_RECOVERY_FILE');
 return recoveryInput(await file.text(),card)
}
