import {probe} from './transport.mjs';
const $=id=>document.getElementById(id);
$('test').disabled=location.origin!=='https://learning-commons-lc57-tw.github.io';
$('test').onclick=async()=>{if($('test').disabled)return;$('test').disabled=true;$('result').textContent='測試中，尚未通過';try{const nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');await probe($('endpoint').value.trim(),nonce);$('result').textContent='LC58_CORS_READBACK_OK';}catch(e){$('result').textContent='BLOCKED：'+String(e.message||'FAILED').slice(0,100)+'；不降級 no-cors，不傳任何資料。';}finally{$('test').disabled=false;}};
