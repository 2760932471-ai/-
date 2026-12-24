initializeSelects();
await refresh();
let cycleBusy=false;
async function advanceSite(){
 if(cycleBusy||busy||document.hidden)return;
 cycleBusy=true;
 try{
  if(state.agents.length){
   try{await api('site/pump',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})}
   catch(e){if(e.status!==409){$('#connection-state').textContent='调度暂缓';$('#connection-state').title=e.message;return}}
  }
  await refresh();
 }finally{cycleBusy=false}
}
setInterval(advanceSite,4000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)advanceSite()});
