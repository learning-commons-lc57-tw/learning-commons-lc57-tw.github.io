// Exact LC55 strict parser; preserved from LC56 candidate/owner/Protocol.gs.
function lc55Strict_(raw){
 if(typeof raw!=="string"||raw.length>6000)return null;
 let i=0,count=0;const ws=()=>{while(i<raw.length&&/[ \n\r\t]/.test(raw[i]))i++};
 const str=()=>{ws();if(raw[i]!=='"')throw Error("JSON_STRING");let a=i++;while(i<raw.length){let c=raw[i++];if(c==='\\'){i++;continue}if(c==='"')return JSON.parse(raw.slice(a,i));}throw Error("JSON_STRING");};
 function value(d){if(d>16||++count>500)throw Error("SIZE");ws();let c=raw[i];if(c==="{"){i++;ws();let keys=new Set();if(raw[i]==="}"){i++;return}while(true){let k=str();if(keys.has(k))throw Error("DUPLICATE_KEY");keys.add(k);ws();if(raw[i++]!==":")throw Error("JSON");value(d+1);ws();c=raw[i++];if(c==="}")return;if(c!==",")throw Error("JSON");}}else if(c==="["){i++;ws();if(raw[i]==="]"){i++;return}while(true){value(d+1);ws();c=raw[i++];if(c==="]")return;if(c!==",")throw Error("JSON");}}else if(c==='"')str();else{const m=raw.slice(i).match(/^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/);if(!m)throw Error("JSON");i+=m[0].length}}
 try{value(0);ws();if(i!==raw.length)return null;return JSON.parse(raw)}catch(_){return null}
}

export {lc55Strict_ as strictJson};
