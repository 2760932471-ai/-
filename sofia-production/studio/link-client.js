// The pairing secret lives in this tab only and is never in the URL, export,
// browser history or local storage. The shell reads it at a hidden prompt.
let sfCurrentPair=null;
function sfRelayPanel(j){
 if(j.board?.version!==4||!j.plan?.canFilm||j.commission||j.accepted||data.readOnly)return '';
 const p=j.pair;
 if(!p){
  if(j.state!=='draft'||j.production)return '';
  return `<div class="sf10-relay" id="sf-link">
  <h3>连接算家云 4090</h3><p class="note">只用你已开机的实例。将本次分镜、选中的 ${j.scene.assets.length} 件模型和受信渲染程序加密传给一台设备。不传账号或模型密钥。</p>
  <p class="note">先渲染 24 帧基准，再做低清预演。私站校验预演后，自动制作同版 540 × 960 正式片，并回传任务。请保持任务页打开。</p>
  <label>本次程序总时限<select id="sf-minutes"><option value="1200">20 分钟</option><option value="2100">35 分钟</option></select></label>
  <label class="check"><input type="checkbox" id="sf-permit">我已核对本版分镜和所选时限，同意本次内部试拍。实例按开机时间计费，结束后我会手动关机。</label>
  <button class="primary pad" id="sf-enrol" disabled>生成一次性配对码</button><small id="sf-link-hint" role="status"></small></div>`;
 }
 const waiting=p.phase==='pair'&&j.state==='rendering';
 const ticket=waiting&&sfCurrentPair?.job===j.id&&sfCurrentPair.expires>Date.now()?sfCurrentPair:null;
 return `<div class="sf10-relay" id="sf-link"><h3>算家云 4090 · ${esc(p.label)}</h3>
 ${p.device?`<p class="note">${esc(p.device.card)} · ${esc(p.device.backend)} · 24 帧基准 ${(p.device.probeMs/1000).toFixed(1)} 秒 · 峰值 ${p.device.peakMiB} MiB</p>`:''}
 ${waiting?`<p>在本次算家云实例的 WebShell 里粘贴启动命令。看到 NODE_READY 后，粘贴配对码并按回车。</p>
 ${ticket?`<div class="sf10-actions"><button id="sf-copy-cmd" class="primary">复制启动命令</button><button id="sf-copy-code">复制配对码</button></div>
 <small id="sf-copy-hint" role="status">${recent(ticket.expires)} 前有效。请勿将配对码发给他人。</small>
 <details><summary>无法使用剪贴板时手动复制</summary>
 <label>启动命令<textarea readonly id="sf-cmd" rows="4">${esc(ticket.command)}</textarea></label>
 <label>一次性配对码<input readonly type="password" autocomplete="off" aria-label="一次性配对码" id="sf-token" value="${esc(ticket.code)}"></label>
 <button id="sf-show">临时显示配对码</button></details>`:'<button class="primary pad" id="sf-reopen">查看本次配对命令</button>'}`:''}
 ${j.state==='rendering'?'<p class="note pad">无需开放端口。保持任务页和 WebShell 在线，私站会自动同步进度和文件。</p><button id="sf-sync" class="pad">立即同步进度</button>':'<p class="note pad">请检查算家云的实例状态。退出程序不会停止实例计费。</p>'}
 </div>`;
}
function sfBindRelay(j,context,base){
 if($('sf-minutes'))$('sf-minutes').onchange=()=>{$('sf-permit').checked=false;$('sf-enrol').disabled=true};
 if($('sf-permit'))$('sf-permit').onchange=()=>$('sf-enrol').disabled=!$('sf-permit').checked;
 const requestPair=async restart=>{
  if(busy||!restart&&!$('sf-permit')?.checked)return;
  const button=$(restart?'sf-reopen':'sf-enrol');
  busy=true;button.disabled=true;clearTimeout(timer);
  if($('sf-link-hint'))$('sf-link-hint').textContent='正在检查网络并加密本次分镜和选材…';
  try{
   const result=await api(base+(restart?'pair-code':'pair'),{...context,existingOnly:true,demoAccepted:true,master:true,autoAfterPreview:true,seconds:restart?j.pair.seconds:Number($('sf-minutes').value)});
   sfCurrentPair={...result,job:j.id};
   tab='work';busy=false;await detail(j.id);
   $('sf-link')?.scrollIntoView({block:'center'});
  }catch(e){
   busy=false;warn(e.message+' 请先同步本次状态，无需再次写稿。');
   if($('sf-link-hint'))$('sf-link-hint').textContent='未收到配对码，请刷新核对任务状态。';
   if(restart)timer=setTimeout(()=>detail(j.id),10000);
  }
 };
 if($('sf-enrol'))$('sf-enrol').onclick=()=>requestPair(false);
 if($('sf-reopen'))$('sf-reopen').onclick=()=>requestPair(true);
 if($('sf-sync'))$('sf-sync').onclick=()=>{clearTimeout(timer);detail(j.id)};
 if($('sf-show'))$('sf-show').onclick=()=>{
  const el=$('sf-token');el.type=el.type==='password'?'text':'password';
  $('sf-show').textContent=el.type==='password'?'临时显示配对码':'隐藏配对码';
  if(el.type==='text'){el.select();setTimeout(()=>{el.type='password';if($('sf-show'))$('sf-show').textContent='临时显示配对码'},12000)}
 };
 for(const [id,key] of [['sf-copy-cmd','command'],['sf-copy-code','code']]){
  if($(id))$(id).onclick=async()=>{
   const hint=$('sf-copy-hint');
   if(!sfCurrentPair||sfCurrentPair.expires<Date.now()){hint.textContent='当前配对已经过期。';return}
   try{
    await navigator.clipboard.writeText(sfCurrentPair[key]);
    hint.textContent=key==='command'?'已复制，请到 WebShell 执行。':'已复制，请在隐藏输入提示下粘贴，按回车。';
   }catch{hint.textContent='无法访问剪贴板，请展开下方内容手动复制。'}
  };
 }
}
function sfTaskDeviceLine(j){
 return j.pair?'本次 GPU 程序已用 '+elapsed(j.result.elapsed)+'，限时 '+(j.pair.seconds/60)+' 分钟。实例费用以算家云为准。':
  '估算 '+cost(j.result.estimateCents)+' · 授权上限 '+cost(j.result.maxCents)+'。实际账单以服务商为准。';
}
