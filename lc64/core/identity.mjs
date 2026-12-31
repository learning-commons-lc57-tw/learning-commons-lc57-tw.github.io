// Teacher browser only; credential and Drive token are not persisted.
// Live GIS adapter uses the approved client/origin only; not enabled in local fixture.
import {sha256} from './envelope.mjs';
export const secret=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
export const nonceFor=c=>sha256('lc64-session-v1\0'+c);
export const newId=p=>p+'_'+crypto.randomUUID().replaceAll('-','');
export function eightDigits(){const m=100000000,limit=Math.floor(4294967296/m)*m;let n;do{n=crypto.getRandomValues(new Uint32Array(1))[0]}while(n>=limit);return String(n%m).padStart(8,'0')}
export class TeacherSession{
 #cap=null; #call;constructor(call){this.#call=call}
 async begin(){this.#cap=secret();const nonce=await nonceFor(this.#cap);await this.#call({action:'begin',nonce});return nonce}
 async finish(credential){if(!this.#cap)throw Error('SIGNIN_REQUIRED');try{return await this.#call({action:'finish',cap:this.#cap,credential})}catch(e){this.#cap=null;throw e}}
 async call(action,p={}){if(!this.#cap)throw Error('SIGNIN_REQUIRED');return this.#call({action,cap:this.#cap,...p})}
 async close(){try{if(this.#cap)await this.call('logout')}finally{this.#cap=null}}
}
export function gisTeacherLogin({client_id,nonce,button,callback,onError}){if(!client_id.endsWith('.apps.googleusercontent.com'))throw Error('CLIENT_NOT_APPROVED');google.accounts.id.initialize({client_id,nonce,callback:r=>{if(!r.credential)onError(Error('GOOGLE_ID_UNAVAILABLE'));else callback(r.credential)}});google.accounts.id.renderButton(button,{theme:'outline',size:'large',text:'signin_with'});}
export function gisDriveAccess({client_id,verifiedEmail,callback,onError}){return google.accounts.oauth2.initTokenClient({client_id,scope:'https://www.googleapis.com/auth/drive.file',include_granted_scopes:false,login_hint:verifiedEmail,callback:r=>{if(r.error)onError(Error('GOOGLE_DRIVE_DENIED'));else callback(r)},error_callback:()=>onError(Error('GOOGLE_DRIVE_UNCONFIRMED'))});}
