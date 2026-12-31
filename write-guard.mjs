// Local candidate for the short synthetic operator path. No external calls itself.
// A confirmed NEW broker reservation grants one upload attempt, never two.
// A recovered reservation, lost response or ambiguous read grants read-only reconciliation.
const targetKey=(actor,t)=>{
 if(!['A','B'].includes(actor)||!t||t.tenant!=='tenant-'+actor||
   !['run','tenant','receipt','ciphertext_hash','file_id','event_hash'].every(k=>typeof t[k]==='string'&&t[k]))
   throw Error('INVALID_WRITE_BINDING');
 return JSON.stringify([actor,t.run,t.tenant,t.receipt,t.ciphertext_hash,t.file_id,t.event_hash]);
};
export class WriteGuard {
 #key=null;#phase='UNBOUND';
 get phase(){return this.#phase}
 bind(actor,target,{freshReservation=false}={}){
   const key=targetKey(actor,target);
   if(this.#key!==null){if(key!==this.#key)throw Error('WRITE_TARGET_CHANGED');return this.#phase}
   this.#key=key;this.#phase=freshReservation?'READY_NEW':'READBACK_REQUIRED';return this.#phase
 }
 assertTarget(actor,target){if(this.#key===null||targetKey(actor,target)!==this.#key)throw Error('WRITE_TARGET_CHANGED')}
 async write(actor,target,send){
   this.assertTarget(actor,target);
   if(this.#phase!=='READY_NEW')throw Error('VERIFY_ONLY_NO_RESEND');
   // Burn the one-shot permission BEFORE awaiting network. A failed/ambiguous response never rearms.
   this.#phase='READBACK_REQUIRED';
   const out=await send();if(out!=='EXACT_READBACK_OK')throw Error('READBACK_UNCONFIRMED');
   this.#phase='VERIFIED';return out
 }
 async verify(actor,target,read){
   this.assertTarget(actor,target);
   if(this.#phase==='READY_NEW')throw Error('NEW_WRITE_NOT_ATTEMPTED');
   this.#phase='READBACK_REQUIRED';
   const out=await read();if(out!=='EXACT_READBACK_OK')throw Error('READBACK_UNCONFIRMED');
   this.#phase='VERIFIED';return out
 }
}
