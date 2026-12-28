// Only the exact official root in the private Sofia runtime may resolve the
// visitor's OpenAI binding. This never populates a process-wide env variable.
export function imagesPatch({backend,once,patch}){
 let s=once(backend,'function _g(e){',`
function sfOfficialPic(item){
 return Ae.env.SOFIA_PRIVATE_MODEL==="1"&&item.provider==="openai"&&item.endpoint==="https://api.openai.com/v1"&&item.secretEnv==="IMAGE_SECRET_PRIMARY";
}
function sfPicValue(item){
 if(!sfOfficialPic(item))return Ae.env[item.secretEnv];
 return gc?.state==="bound"&&qm()?.allowed?gc.value:undefined;
}
async function sfValidPic(item,action){
 if(!sfOfficialPic(item))return;
 if(!sfPicValue(item)||!gc.revision||(action&&item.sfRevision!==gc.revision)||!await gc.current())throw An("个人绑定已经变更，请回到索菲亚核对后重新确认。");
}
function sfPicSnapshot(item){
 return sfOfficialPic(item)?{...structuredClone(item),sfRevision:gc?.revision}:structuredClone(item);
}
function sfPreparePic(item){
 if(item?.connection!=="site-images")return item;
 if(Ae.env.SOFIA_PRIVATE_MODEL!=="1"||item.provider!=="openai"||"endpoint" in item||"secretEnv" in item)yt("请在索菲亚私站选择官方图片模型。",403);
 return {...item,endpoint:"https://api.openai.com/v1",secretEnv:"IMAGE_SECRET_PRIMARY"};
}
function _g(e){`);
 const replace=(a,b)=>{s=once(s,a,b)};
 replace('function SI(e){let t=e.provider','function SI(e){e=sfPreparePic(e);let t=e.provider');
 replace('return!!(e.secretEnv&&Ae.env[e.secretEnv])}function $g','return!!(e.secretEnv&&sfPicValue(e))}function $g');
 replace('function y(Y,oe=e()){let ge=typeof Ae','function y(Y,oe=e()){if(sfOfficialPic(Y))return Y;let ge=typeof Ae');
 replace(':"图片模型「"+Y.model+"」缺少服务端密钥变量 "',':sfOfficialPic(Y)?(qm()?.allowed?"请在索菲亚私站绑定个人 OpenAI 密钥。":"本站未允许 OpenAI 官方域名。"):"图片模型「"+Y.model+"」缺少服务端密钥变量 "');
 replace('Ne=se?ge.secretEnv||"Codex":""','Ne=se?sfOfficialPic(Y)?"私站个人 OpenAI 绑定":ge.secretEnv||"Codex":""');
 replace('credentialSource:Ne,ready:!Ce,problem:Ce,recent:te','credentialSource:Ne,ready:!Ce,problem:Ce,recent:te,...(sfOfficialPic(Y)?{connection:"site-images",lastTest:se&&Y.lastTest?.sfRevision===gc?.revision?Y.lastTest:null}:{})');
 replace('Ne.lastTest={status:se?"failed":"succeeded",revision:ge.revision,at:mi(),scope:ge.provider','Ne.lastTest={...(sfOfficialPic(ge)?{sfRevision:gc?.revision}:{}),status:se?"failed":"succeeded",revision:ge.revision,at:mi(),scope:ge.provider');
 replace('let r=Ae.env[e.secretEnv],o=AbortSignal.timeout(2e4)','let r=sfPicValue(e),o=AbortSignal.timeout(2e4)');
 replace('let o=Ae.env[e.secretEnv],a=XP(e)','let o=sfPicValue(e),a=XP(e)');
 replace('await ti(a,n);let l=await t(a,{headers:c','await ti(a,n);await sfValidPic(e,false);let l=await t(a,{headers:c');
 replace('r?.(),d=!0;let m=await n(c,{method:"POST",headers:f','await sfValidPic(e,true);r?.(),d=!0;let m=await n(c,{method:"POST",headers:f');
 replace('if(!_g(e))throw An("请在完整后端配置 IMAGE_SECRET_ 生图密钥")','if(!_g(e))throw An(sfOfficialPic(e)?"索菲亚个人绑定不可用。":"请在完整后端配置 IMAGE_SECRET_ 生图密钥")');
 replace('if(!_g(e))throw An("请先配置服务器密钥变量 "+e.secretEnv)','if(!_g(e))throw An(sfOfficialPic(e)?"请先核对个人绑定。":"请先配置服务器密钥变量 "+e.secretEnv)');
 replace('config:structuredClone(ke),mode:"concept"','config:sfPicSnapshot(ke),mode:"concept"');
 replace('config:structuredClone(it),...Ce?{mainJobId','config:sfPicSnapshot(it),...Ce?{mainJobId');
 replace('yt("尚未连接可用生图服务。"+oe.problem),structuredClone(ge)','yt("尚未连接可用生图服务。"+oe.problem),sfPicSnapshot(ge)');
 patch('sofia-openai',a=>once(a,'我同意仅在本人索菲亚空间的 OpenAI 官方对话连接中使用此密钥。','我同意仅在本人索菲亚空间的 OpenAI 官方对话和官方图片接口中使用此密钥。试生成图片需另行确认。'));
 patch('images.js',a=>{
  a=once(a,' function modelFields(v){',` function modelFields(v,sofia=false,choice){
  const official=sofia&&v.provider==='openai'&&(choice?choice==='personal':v.endpoint==='https://api.openai.com/v1'&&v.secretEnv==='IMAGE_SECRET_PRIMARY');
  const connection=state.agentBrowserStatus?.sofiaConnection;
  const bound=connection?.binding==='bound'&&connection.allowed;
  const kinds=sofia?{personal:'OpenAI 官方图片 · 私站绑定',...providers}:providers;
  const selected=official?'personal':v.provider;`);
  a=once(a,'Object.entries(providers).map','Object.entries(kinds).map');
  a=once(a,"key===v.provider?'selected':''","key===selected?'selected':''");
  a=once(a,'   <label>API 根地址<input name="endpoint"',`   \${official?\`<section class="sf-model-path"><div><strong>OpenAI 官方图片</strong><span>\${bound?'已复用个人绑定':'请检查绑定'}</span></div>
   <p>与本人的对话模型共用私站凭据，仅连接 api.openai.com。测试连接只检查访问权限，不生成图片。</p>
   <a href="/sofia-openai" class="staff-link" target="_blank" rel="noopener noreferrer">\${bound?'管理个人绑定':'绑定个人 OpenAI 密钥'} ↗</a></section>\`:\`<label>API 根地址<input name="endpoint"`);
  return once(a,"MODEL_SECRET_PRIMARY。':''}</small></label>\x60}", "MODEL_SECRET_PRIMARY。':''}</small></label>\x60}\x60}");
 });
 patch('workforce.js',a=>{
  a=once(a,'imagesUI.modelFields(v):','imagesUI.modelFields(v,sofiaStudioEnabled(),draft.choice):');
  a=once(a,'modelDraft.values={...imagesUI.modelValues(event.target.value),name,enabled};',`const personal=sofiaStudioEnabled()&&event.target.value==='personal';
   modelDraft.choice=event.target.value;
   const previous=modelDraft.values;
   modelDraft.values={...imagesUI.modelValues(personal?'openai':event.target.value),name,enabled};
   if(sofiaStudioEnabled()&&modelDraft.values.provider==='openai'){
    if(previous.provider==='openai')modelDraft.values.model=previous.model;
    if(personal)modelDraft.values.endpoint='https://api.openai.com/v1';
    else if(modelDraft.values.endpoint==='https://api.openai.com/v1')modelDraft.values.endpoint='';
   }`);
  a=once(a,'const draft=modelDraft,v=draft.values,local=!info','const draft=modelDraft,v=draft.values,local=!info');
  a=once(a,'   const result=await api(path+(draft.id?',`   let bodyValues=modelPayload(draft.values,info?.official);
   if(draft.image&&sofiaStudioEnabled()&&draft.values.provider==='openai'){
    const personal=draft.choice?draft.choice==='personal':draft.values.endpoint==='https://api.openai.com/v1'&&draft.values.secretEnv==='IMAGE_SECRET_PRIMARY';
    if(personal){
     const {name,enabled,model}=draft.values;
     bodyValues={name,enabled,model,provider:'openai',connection:'site-images'};
    }else if(draft.values.endpoint.replace(/\\/$/,'')==='https://api.openai.com/v1'&&draft.values.secretEnv==='IMAGE_SECRET_PRIMARY')throw Error('该地址请直接选择 OpenAI 官方图片。');
   }
   const result=await api(path+(draft.id?`);
  return once(a,'...modelPayload(draft.values,info?.official),...(draft.image?', '...bodyValues,...(draft.image?');
 });
 return s;
}
