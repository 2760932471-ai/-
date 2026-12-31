// The pairing secret lives in this tab only and is never in the URL, export,
// browser history or local storage. The shell reads it at a hidden prompt.
let sfCurrentPair=null;
function sfNetworkPanel(j){
 const check=j.nodes?.film?.checkNetwork||data.nodes?.film?.checkNetwork;
 if(!check)return '';
 return `<details class="pad sf-network"><summary>检查算家云到中转的连接</summary>
 <p class="note">仅在已开机的 WebShell 测试。此命令不派单，不含配对码，也不会启动 Blender。</p>
 <label>联网检测命令<textarea id="sf-net-cmd" readonly rows="4">${esc(check)}</textarea></label>
 <button id="sf-net-copy" type="button">复制检测命令</button> <small id="sf-net-status" role="status"></small>
 <p class="note pad">依次查看健康页和启动包的响应。正常时分别为 200（JSON）和 200（ZIP）。若出现 403，请暂停配对。若同时看到 Cloudflare 拦截页，请保留时间和 cf-ray 编号，交给<a href="https://help.openai.com/zh-hans-cn/articles/6614161-how-can-i-contact-support" target="_blank" rel="noopener noreferrer">站点支持</a>核查。切勿发送配对码或账号信息。</p>
 <p class="note">等待期间实例仍可能计费。暂时不用时，可在算家云确认无其他任务后关机保留实例。</p></details>`;
}
function sfRelayPanel(j){
 if(j.board?.version!==4||!j.plan?.canFilm||j.commission||j.accepted||data.readOnly)return '';
 const p=j.pair;
 if(!p){
  if(j.state!=='draft'||j.production)return '';
  return `<details class="sf10-relay sf-render-choice" id="sf-link">
  <summary>云端精渲 <span>算家云 4090 · 单独计费</span></summary>
  <p class="note">适合需要精细光影和材质的成片。仅使用已开机的实例，按开机时间计费。</p>
  <p class="note">预演通过后自动制作并回传 540 × 960 正式片。请保持任务页打开。</p>
  <details><summary>传输内容与制作流程</summary><p class="note">本次分镜、选中的 ${j.scene.assets.length} 件模型和渲染程序会加密传给一台设备，不含账号或模型密钥。先测试 24 帧，再制作低清预演，校验通过后继续精渲。</p></details>
  ${sfNetworkPanel(j)}
  <label class="sf-limit">渲染时限<select id="sf-minutes"><option value="1200">20 分钟</option><option value="2100">35 分钟</option></select></label>
  <label class="check"><input type="checkbox" id="sf-permit">我已核对本版分镜和所选时限，同意本次内部试拍。实例按开机时间计费，结束后我会手动关机。</label>
  ${sfMasterChoice(j,'sf-link-sound')}
  <button class="primary pad" id="sf-enrol" disabled>生成一次性配对码</button><small id="sf-link-hint" role="status"></small></details>`;
 }
 const pending=p.phase==='pair'&&j.state==='rendering',waiting=pending&&Date.now()<p.created+895000;
 const reset=p.canWithdraw&&j.state==='failed';
 if(reset)return `<div class="sf10-relay" id="sf-link"><h3>配对已过期 · 原稿已保存</h3>
 <p>没有收到设备制作回执。恢复后仍是第 ${esc(j.revision)} 版，不重新写稿或启动 GPU。</p>
 <button class="primary pad" id="sf-withdraw">恢复原分镜和选材</button>${sfNetworkPanel(j)}</div>`;
 const ticket=waiting&&sfCurrentPair?.job===j.id&&sfCurrentPair?.expires===p.created+900000&&sfCurrentPair.expires>Date.now()?sfCurrentPair:null;
 return `<div class="sf10-relay" id="sf-link"><h3>算家云 4090 · ${esc(p.label)}</h3>
 ${p.device?`<p class="note">${esc(p.device.card)} · ${esc(p.device.backend)} · 24 帧基准 ${(p.device.probeMs/1000).toFixed(1)} 秒 · 峰值 ${p.device.peakMiB} MiB</p>`:''}
 ${waiting?`<p>在本次算家云实例的 WebShell 里粘贴启动命令。看到 NODE_READY 后，粘贴配对码并按回车。</p>
 ${ticket?`<div class="sf10-actions"><button id="sf-copy-cmd" class="primary">复制启动命令</button><button id="sf-copy-code">复制配对码</button></div>
 <small id="sf-copy-hint" role="status">${recent(ticket.expires)} 前有效。请勿将配对码发给他人。</small>
 <details><summary>无法使用剪贴板时手动复制</summary>
 <label>启动命令<textarea readonly id="sf-cmd" rows="4">${esc(ticket.command)}</textarea></label>
 <label>一次性配对码<input readonly type="password" autocomplete="off" aria-label="一次性配对码" id="sf-token" value="${esc(ticket.code)}"></label>
 <button id="sf-show">临时显示配对码</button></details>`:'<button class="primary pad" id="sf-reopen">查看本次配对命令</button>'}`:''}
 ${pending&&!waiting?'<p>配对窗口已结束，正在核对设备是否已领取。请勿重复提交。</p>':''}
 ${pending&&p.canWithdraw?`<p class="note pad">15 分钟内未领取会收回派单并保留原稿。已经领取的任务会继续同步。</p>
 <button class="pad" id="sf-withdraw">撤回未领取的派单</button>${sfNetworkPanel(j)}`:''}
 ${j.state==='rendering'?'<p class="note pad">无需开放端口。保持任务页和 WebShell 在线，私站会自动同步进度和文件。</p><button id="sf-sync" class="pad">立即同步进度</button>':'<p class="note pad">请检查算家云的实例状态。退出程序不会停止实例计费。</p>'}
 </div>`;
}
function sfBindRelay(j,context,base){
 if($('sf-net-copy'))$('sf-net-copy').onclick=async()=>{
  const label=$('sf-net-status'),line=$('sf-net-cmd');
  try{await navigator.clipboard.writeText(line.value);label.textContent='已复制，请在 WebShell 中运行一次。'}
  catch{line.select();label.textContent='已选中命令，请手动复制。'}
 };
 const restore=async()=>{
  if(busy||!j.pair?.canWithdraw)return;
  if(j.state==='rendering'&&!confirm('撤回未领取的派单并保留原稿？已领取的任务会继续制作。'))return;
  clearTimeout(timer);sfCurrentPair=null;
  await post(base+'withdraw',{...context,attempt:j.pair.previewId});
 };
 if($('sf-withdraw'))$('sf-withdraw').onclick=restore;
 if(j.state==='failed'&&j.pair?.canWithdraw&&!data.readOnly)app.querySelectorAll('[data-recover-pair]').forEach(b=>b.onclick=restore);
 if($('sf-minutes'))$('sf-minutes').onchange=()=>{$('sf-permit').checked=false;$('sf-enrol').disabled=true};
 if($('sf-permit'))$('sf-permit').onchange=()=>$('sf-enrol').disabled=!$('sf-permit').checked;
 const requestPair=async restart=>{
  if(busy||!restart&&!$('sf-permit')?.checked)return;
  const button=$(restart?'sf-reopen':'sf-enrol'),mix=$('sf-link-sound')?.checked;
  busy=true;button.disabled=true;clearTimeout(timer);
  if($('sf-link-hint'))$('sf-link-hint').textContent='正在检查网络并加密本次分镜和选材…';
  try{
   const result=await api(base+(restart?'pair-code':'pair'),{...context,pairGeneration:j.pairGeneration,attempt:restart?j.pair.previewId:undefined,existingOnly:true,demoAccepted:true,master:true,autoAfterPreview:true,seconds:restart?j.pair.seconds:Number($('sf-minutes').value)});
   if(!restart)sfExpectMaster(j,mix,{pairedAt:result.expires-900000});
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
