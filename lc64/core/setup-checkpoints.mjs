// Non-secret setup reservation local durability; one conditional create transition.
// Keys are opaque scoped digests. Browser IDB commit must succeed BEFORE upload.
export class SetupCheckpoints{
 #db;constructor(db){this.#db=db}
 static async open(){const db=await new Promise((ok,no)=>{const r=indexedDB.open('lc64-setup-synthetic',1);r.onupgradeneeded=()=>r.result.createObjectStore('rows');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);r.onblocked=()=>no(Error('CHECKPOINT_BLOCKED'))});return new SetupCheckpoints(db)}
 async get(k){return new Promise((ok,no)=>{const r=this.#db.transaction('rows').objectStore('rows').get(k);r.onsuccess=()=>ok(r.result??null);r.onerror=()=>no(r.error)})}
 async #change(k,check,mutate){return new Promise((ok,no)=>{const tx=this.#db.transaction('rows','readwrite'),s=tx.objectStore('rows'),r=s.get(k);let result,err;r.onsuccess=()=>{try{if(!check(r.result))throw Error('CHECKPOINT_NOT_FRESH');result=mutate(r.result);s.put(result,k)}catch(e){err=e;tx.abort()}};tx.oncomplete=()=>ok(result);tx.onabort=()=>no(err||tx.error||Error('CHECKPOINT_ABORTED'));tx.onerror=()=>no(tx.error)})}
 async once(k,x){return this.#change(k,v=>!v,()=>({...x,state:'RESERVED'}))}
 async attempt(k){return this.#change(k,v=>v?.state==='RESERVED',v=>({...v,state:'ATTEMPTED'}))}
 async confirm(k){return this.#change(k,v=>v?.state==='ATTEMPTED'||v?.state==='CONFIRMED',v=>({...v,state:'CONFIRMED'}))}
 close(){this.#db.close()}
}
