// Test-only server preload. No external model requests.
import dns from 'node:dns/promises';
import {syncBuiltinESMExports} from 'node:module';
dns.lookup=async host=>{
 if(host!=='models.example.test')throw Error('Unexpected domain');
 return [{address:'8.8.8.8',family:4}];
};
syncBuiltinESMExports();
globalThis.fetch=async(url,options)=>{
 const request=JSON.parse(options.body);
 if(new URL(url).hostname!=='models.example.test'||JSON.parse(request.messages.at(-1).content).request!=='test_model_connection')
  throw Error('Only model probes allowed');
 return Response.json({choices:[{message:{content:'{"ok":true}'}}]});
};
