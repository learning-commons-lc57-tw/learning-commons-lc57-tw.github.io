// LC59 operator harness: in-memory preflight only, not production identity.
import {SCOPE,actors,sha} from './drive-base.mjs';
import {validateEndpoint,post} from './transport.mjs';
const assert=(x,e)=>{if(!x)throw Error(e);},hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const keys=(x,ks)=>x&&Object.keys(x).sort().join(',')===ks.split(',').sort().join(',');
const runOK=x=>typeof x==='string'&&/^lc58-[0-9a-f-]{36}$/.test(x);
const ttl=35*60*1000, minReady=50*60*1000, margin=60*1000, armBuffer=15*60*1000;
export class TeacherPreauth {
 #drive;#now;#post;#pin=null;#session=null;#armed=null;#epoch=0;#inflight=false;
 constructor({drive,now=()=>Date.now(),brokerPost=post}){this.#drive=drive;this.#now=now;this.#post=brokerPost;}
 get state(){if(this.#session&&this.#session.until<=this.#now()){this.disconnect();}if(this.#armed&&this.#armed.manifest.expiry<=this.#now()){this.disconnect();}return this.#armed?'ARMED':this.#session?'PREFLIGHT_READY':this.#pin?'PINNED':'EMPTY';}
 get actor(){return this.#pin?.actor||null;}
 get remaining(){return Math.max(0,(this.#session?.until||0)-this.#now());}
 get context(){assert(this.state==='ARMED','NOT_ARMED');return structuredClone({card:this.#armed.card,cp:{run:this.#armed.card.run,identities:this.#pin.identities}});}
 pin(x,actor){assert(this.state!=='ARMED'&&this.state!=='PREFLIGHT_READY','DISCONNECT_FIRST');assert(actors.includes(actor)&&x?.identities&&actors.every(a=>hex(x.identities[a]))&&x.identities.A!==x.identities.B,'INVALID_PIN');this.disconnect();this.#pin=Object.freeze({actor,identities:Object.freeze({A:x.identities.A,B:x.identities.B})});return this.actor;}
 begin(){assert(this.state==='PINNED'&&!this.#inflight,'PIN_REQUIRED');return ++this.#epoch;}
 cancel(epoch){if(epoch===this.#epoch){this.#epoch++;this.#drive.close();this.#session=null;}}
 async authorize(epoch,r,expectedEmail){assert(this.state==='PINNED'&&epoch===this.#epoch&&!this.#inflight,'STALE_AUTH');this.#inflight=true;const start=this.#now(),expires=Number(r?.expires_in);
  try{assert(!r.error&&typeof r.access_token==='string'&&r.access_token.length>0&&r.scope===SCOPE&&Number.isFinite(expires)&&expires>0,'SCOPE_OR_CONSENT_REJECTED');
   const pin=this.#pin;const id=await this.#drive.enroll(r.access_token,expectedEmail,pin.actor,{identities:pin.identities});assert(epoch===this.#epoch&&this.#pin===pin&&id===pin.identities[pin.actor],'STALE_OR_WRONG_ACCOUNT');const until=Math.min(start+expires*1000,start+60*60*1000)-margin;assert(until-this.#now()>=minReady,'INSUFFICIENT_AUTH_WINDOW');this.#session={until,epoch};return 'PREFLIGHT_READY';
  }catch(e){if(epoch===this.#epoch)this.disconnect();else this.#drive.close();throw e;}finally{this.#inflight=false;}
 }
 async checkReady(){assert(this.state==='PREFLIGHT_READY'||this.state==='ARMED','PREFLIGHT_REQUIRED');try{await this.#drive.checked(this.#pin.actor,{identities:this.#pin.identities});assert(this.state==='PREFLIGHT_READY'||this.state==='ARMED','SESSION_EXPIRED');return this.remaining;}catch(e){this.disconnect();throw e;}}
 async arm(manifest,cardText,explicit){assert(explicit===true&&this.state==='PREFLIGHT_READY','EXPLICIT_ARM_REQUIRED');manifest=structuredClone(manifest);const n=this.#now(),epoch=this.#epoch;assert(keys(manifest,'schema,run,actor,tenant,endpoint,cardSha256,expiry')&&manifest.schema==='LC59-arm-v1'&&runOK(manifest.run)&&manifest.actor===this.actor&&manifest.tenant==='tenant-'+this.actor&&hex(manifest.cardSha256)&&Number.isSafeInteger(manifest.expiry)&&manifest.expiry>n&&manifest.expiry<=n+ttl&&manifest.expiry<=n+this.remaining-armBuffer,'INVALID_ARM');validateEndpoint(manifest.endpoint);
  assert(typeof cardText==='string'&&cardText.length<32000&&await sha(cardText)===manifest.cardSha256,'CARD_DIGEST_MISMATCH');let x=JSON.parse(cardText);assert(x.schema==='LC58-operator-card-v1'&&x.role==='teacher'&&x.actor===manifest.actor&&x.run===manifest.run&&x.endpoint===manifest.endpoint&&x.tenant===manifest.tenant&&actors.every(a=>x.identities?.[a]===this.#pin.identities[a])&&hex(x.readCap)&&hex(x.ackCap)&&x.readCap!==x.ackCap&&x.binding?.tenant===x.tenant&&x.recovery,'WRONG_CARD');
  await this.checkReady();assert(epoch===this.#epoch&&this.state==='PREFLIGHT_READY'&&manifest.expiry<=this.#now()+this.remaining-armBuffer&&manifest.expiry<=this.#now()+ttl&&manifest.expiry>this.#now(),'ARM_EXPIRED');this.#armed={manifest:structuredClone(manifest),card:structuredClone(x)};return 'ARMED';
 }
 async broker(action,data={}){assert(this.state==='ARMED','NOT_ARMED');assert(['inbox','reserve','ack'].includes(action),'WRONG_ROLE');const {manifest:m,card:c}=this.#armed,epoch=this.#epoch;await this.checkReady();assert(epoch===this.#epoch&&this.state==='ARMED'&&m.expiry>this.#now(),'ARM_EXPIRED');let allowed=action==='inbox'?[]:['receipt','ciphertext_hash','file_id','event_hash'];assert(Object.keys(data).length===allowed.length&&allowed.every(k=>typeof data[k]==='string'),'BAD_ACTION_DATA');return this.#post(m.endpoint,{action,run:m.run,tenant:m.tenant,cap:action==='ack'?c.ackCap:c.readCap,...data});}
 disconnect(){this.#epoch++;this.#drive.close();this.#session=null;this.#armed=null;this.#pin=null;}
}
