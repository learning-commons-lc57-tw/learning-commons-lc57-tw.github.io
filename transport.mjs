const ENDPOINT=/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,300}\/exec$/;
export function validateEndpoint(s){if(typeof s!=='string'||!ENDPOINT.test(s))throw Error('UNAPPROVED_ENDPOINT');return s;}
export async function post(endpoint,body,fetcher=(...a)=>globalThis.fetch(...a)){
 endpoint=validateEndpoint(endpoint);
 const raw=JSON.stringify(body);
 if(new TextEncoder().encode(raw).length>5000)throw Error('BODY_TOO_LARGE');
 const r=await fetcher(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:raw,credentials:'omit',mode:'cors',cache:'no-store',redirect:'follow',referrerPolicy:'no-referrer'});
 if(!r.ok||r.type==='opaque'||r.type==='opaqueredirect')throw Error('UNREADABLE_RESPONSE');
 const u=new URL(r.url);
 if(u.protocol!=='https:'||!['script.google.com','script.googleusercontent.com'].includes(u.hostname)||u.username||u.password||u.port)throw Error('UNEXPECTED_REDIRECT');
 return await r.json();
}
export async function probe(endpoint,nonce,fetcher){if(!/^[a-f0-9]{32}$/.test(nonce))throw Error('INVALID_NONCE');const out=await post(endpoint,{action:'probe',nonce},fetcher);if(!out||out.ok!==true||out.marker!=='LC58_CORS_READBACK'||out.nonce!==nonce||Object.keys(out).length!==3)throw Error('INVALID_READBACK');return out;}
