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
 // Browser-local teacher intent, never token/raw answer/name. Exact operation is
 // durable before network work. Same-key transactions serialize across pages.
 async beginAi(k,x){return this.#change(k,v=>!v||v.state==='DONE'||v.state==='REVIEW'||(v.state==='PENDING'&&v.student===x.student&&v.source_task===x.source_task&&v.source_hash===x.source_hash),v=>v?.state==='PENDING'?v:{...x,state:'PENDING',task:null,context_hash:null})}
 async pinAi(k,task,context_hash){return this.#change(k,v=>v?.state==='PENDING'&&(!v.task||(v.task===task&&v.context_hash===context_hash)),v=>({...v,task,context_hash}))}
 async aiDone(k,task){return this.#change(k,v=>v?.state==='PENDING'&&v.task===task,v=>({...v,state:'DONE'}))}
 async aiReview(k){return this.#change(k,v=>v?.state==='PENDING',v=>({...v,state:'REVIEW'}))}
 async handoff(k,provider){return this.#change(k,v=>!v||v.kind==='handoff',()=>({kind:'handoff',provider,at:Date.now()}))}
 async aiList(tenant){const prefix='ai-intent:'+tenant+':';return new Promise((ok,no)=>{const tx=this.#db.transaction('rows'),s=tx.objectStore('rows'),r=s.openCursor(IDBKeyRange.bound(prefix,prefix+'\uffff')),out=[];r.onsuccess=()=>{const cur=r.result;if(!cur){ok(out);return}if(['PENDING','REVIEW'].includes(cur.value?.state))out.push({key:cur.key,...cur.value});cur.continue()};r.onerror=()=>no(r.error);tx.onabort=()=>no(tx.error)})}
 close(){this.#db.close()}
}
