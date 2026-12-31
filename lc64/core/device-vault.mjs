// Student device grants and unsent drafts are local to this browser only. No teacher bearer
// data, no credentials in URL/log. Each task has one durable send marker, no resealing on unknown.
export async function devices(){
 const db=await new Promise((ok,no)=>{const r=indexedDB.open('lc64-synthetic-device',2);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('cards'))r.result.createObjectStore('cards',{keyPath:'student'});if(!r.result.objectStoreNames.contains('drafts'))r.result.createObjectStore('drafts')};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
 const get=(store,key)=>new Promise((ok,no)=>{const r=db.transaction(store).objectStore(store).get(key);r.onsuccess=()=>ok(r.result??null);r.onerror=()=>no(r.error)});
 const update=(key,fn)=>new Promise((ok,no)=>{const tx=db.transaction('drafts','readwrite'),s=tx.objectStore('drafts'),r=s.get(key);let error,v;r.onsuccess=()=>{try{v=fn(r.result);s.put(v,key)}catch(e){error=e;tx.abort()}};tx.oncomplete=()=>ok(v);tx.onabort=()=>no(error||tx.error);tx.onerror=()=>no(tx.error)});
 return {
  all:()=>new Promise((ok,no)=>{const r=db.transaction('cards').objectStore('cards').getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)}),
  put:v=>new Promise((ok,no)=>{const tx=db.transaction('cards','readwrite');tx.objectStore('cards').put(v);tx.oncomplete=ok;tx.onerror=()=>no(tx.error)}),
  draft:key=>get('drafts',key),
  edit:(key,answer)=>update(key,v=>{if(v?.state==='ATTEMPTED'||v?.state==='RECEIVED')return v;return {state:'DRAFT',answer}}),
  attempt:(key,answer,ciphertext_hash)=>update(key,v=>{if(v?.state==='ATTEMPTED'||v?.state==='RECEIVED')throw Error('RECEIPT_CHECK_ONLY');return {state:'ATTEMPTED',answer,ciphertext_hash}}),
  confirm:(key,ciphertext_hash,receipt)=>update(key,v=>{if(!v||v.ciphertext_hash!==ciphertext_hash||!['ATTEMPTED','RECEIVED'].includes(v.state))throw Error('RECEIPT_TARGET_MISMATCH');return {...v,state:'RECEIVED',receipt}})
 }
}
