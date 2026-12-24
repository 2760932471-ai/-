// The Worker cannot open sockets or resolve DNS itself. Its fetch layer owns
// DNS and TLS. Only an operator-configured *exact* public HTTPS host may be
// handed to that layer. No per-task or per-supplier host can broaden the list.
export function isIP(address) {
 if (typeof address!=='string') return 0;
 if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(address)) {
  return address.split('.').every(n=>String(Number(n))===n&&Number(n)<=255)?4:0;
 }
 if (!address.includes(':')) return 0;
 const value=address.replace(/^\[|\]$/g,'');
 if(!/^[0-9a-f:.]+$/i.test(value))return 0;
 try{return new URL('https://['+value+']/').hostname.startsWith('[')?6:0;}catch{return 0;}
}
export function publicAddress(address){
 if(isIP(address)===4){
  const [a,b,c]=address.split('.').map(Number);
  return a>0&&a<224&&a!==10&&a!==127&&!(a===100&&b>=64&&b<128)&&
   !(a===169&&b===254)&&!(a===172&&b>=16&&b<32)&&!(a===192&&(b===168||b===0||b===88&&c===99))&&
   !(a===198&&(b===18||b===19||b===51&&c===100))&&!(a===203&&b===0&&c===113);
 }
 if(isIP(address)!==6)return false;
 const s=new URL('https://['+address.replace(/^\[|\]$/g,'')+']/').hostname.slice(1,-1);
 return /^[23][0-9a-f]{3}:/.test(s)&&!s.startsWith('2002:')&&!/^2001:(?:0*:|0*[12][0-9a-f]?:|db8:)/.test(s);
}
export function validSiteURL(url){
 const host=url.hostname;
 return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&host.includes('.')&&host.length<=253&&
  !isIP(host)&&host.split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))&&
  !/(?:^|\.)(?:localhost|local|internal|localdomain|lan|home|test|invalid|onion|arpa|corp|intranet|localnet|private)$/i.test(host);
}
export function requireAllowedHost(input){
 const url=new URL(input);
 const allowed=(process.env.AGENT_ALLOWED_HOSTS||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
 if(!validSiteURL(url)||!allowed.includes(url.hostname)) {
  throw Object.assign(Error('该域名未在站点 AGENT_ALLOWED_HOSTS 中授权，请核对站点环境变量。'),{failureKind:'authorization'});
 }
 return url;
}
