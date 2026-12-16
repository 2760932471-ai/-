// This file is embedded verbatim into the offline report with a CSP digest.
(()=>{
 const one=(q,root=document)=>root.querySelector(q);
 const all=(q,root=document)=>Array.from(root.querySelectorAll(q));
 const buttonGroup=(selector,selected)=>{
  for(const b of all(selector))b.setAttribute('aria-pressed',String(b===selected));
 };
 for(const button of all('[data-scenario]'))button.addEventListener('click',()=>{
  buttonGroup('[data-scenario]',button);
  for(const panel of all('[data-scenario-panel]'))panel.hidden=panel.dataset.scenarioPanel!==button.dataset.scenario;
 });
 const selectPicture=button=>{
  buttonGroup('[data-view]',button);
  const img=one('#'+button.dataset.view);
  for(const elem of all('#zoom img'))elem.hidden=elem!==img;
  one('#save-picture').href=img.src;
  one('#save-picture').download='M11-'+(img.id==='hero'?'带字主图-3x4':'白底参考图-1x1')+'-概念稿.png';
 };
 for(const b of all('[data-view]'))b.addEventListener('click',()=>selectPicture(b));
 selectPicture(one('[data-view="hero"]'));
 one('#zoom').addEventListener('click',()=>{
  const active=one('#zoom img:not([hidden])');
  one('#photo img').src=active.src;
  one('#photo img').alt=active.alt;
  one('#photo').showModal();
 });
 for(const b of all('[data-close]'))b.addEventListener('click',()=>b.closest('dialog').close());
 for(const b of all('[data-table]'))b.addEventListener('click',()=>{
  const dialog=one('#sheet');
  const content=one('#table-'+b.dataset.table).content.cloneNode(true);
  const target=one('[data-tr="'+b.dataset.line+'"]',content);
  if(target){
   target.classList.add('selected');
   target.setAttribute('aria-current','true');
  }
  one('.contents',dialog).replaceChildren(content);
  dialog.showModal();
  if(target)target.scrollIntoView({block:'nearest'});
 });
 for(const b of all('[data-show]'))b.addEventListener('click',()=>{
  buttonGroup('[data-show]',b);
  for(const elem of all('[data-case]'))elem.hidden=elem.dataset.case!==b.dataset.show;
 });
 const form=one('#budget'),money=n=>'¥'+(n/100).toFixed(2).replace(/\.00$/,'');
 const calculate=()=>{
  const valid=all('input',form).every(el=>el.validity.valid);
  const cents=key=>Math.round(form.elements.namedItem(key).valueAsNumber*100);
  const retail=cents('retail'),landed=cents('landed'),required=cents('required');
  const rest=['shipping','channel','returns','marketing'].map(cents);
  const balance=retail-landed-rest.reduce((a,b)=>a+b,0),ceiling=balance+landed-required;
  const inRange=retail>=9900&&retail<=19900;
  one('#balance').textContent=valid?money(balance):'—';
  one('#ceiling').textContent=valid?(ceiling<0?'无可行价':money(ceiling)):'—';
  one('.calculation').classList.toggle('alert',!valid||!inRange||balance<required);
  one('#cost-result').textContent=!valid?'请填入 0–9999 元，最多两位小数':
   !inRange?'超出案例价带，请重选竞品':
   ceiling<0?'即使零货价也达不到目标结余':
   balance<required?'比目标少 '+money(required-balance)+'，需重新询价':
   balance===required?'刚好达到目标结余':'比目标多 '+money(balance-required)+'，可询价验证';
  one('#formula').textContent=valid?[retail,landed,...rest].map(money).join(' − ')+' = '+money(balance):'补齐全部费用后再测算。';
 };
 form.addEventListener('input',calculate);
 // Native reset applies the defaults after the event listeners finish.
 form.addEventListener('reset',()=>setTimeout(calculate,0));
 form.addEventListener('submit',e=>e.preventDefault());
 calculate();
 const search=one('#search'),entries=all('.finding');
 const filter=()=>{
  const terms=search.value.trim().toLowerCase().split(/\s+/);
  let matched=0;
  for(const f of entries){
   const text=f.textContent.toLowerCase();
   f.hidden=!terms.every(t=>text.includes(t));
   if(!f.hidden)matched++;
  }
  one('#matched').textContent=matched?matched+' 条':'没有匹配记录';
 };
 search.addEventListener('input',filter);
 for(const b of all('[data-jump]'))b.addEventListener('click',()=>{
  search.value='';
  filter();
  const target=one('#finding-'+b.dataset.jump);
  target.open=true;
  one('summary',target).focus({preventScroll:true});
  target.scrollIntoView({block:'start'});
 });
 one('#export').addEventListener('click',()=>{
  const link=document.createElement('a');
  const url=URL.createObjectURL(new Blob([one('#markdown').value],{type:'text/markdown;charset=utf-8'}));
  link.href=url;
  link.download='慕雅居-花洒-选品证据链-模拟.md';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
 });
 one('#print').addEventListener('click',()=>window.print());
 // Always print primary sample and label current pricing assumptions.
 const tabs=all('.top nav a');
 const update=()=>{
  const pos=one('.top').getBoundingClientRect().bottom+48;
  const atEnd=scrollY>0&&innerHeight+scrollY>=document.documentElement.scrollHeight-2;
  const current=atEnd?tabs.at(-1):tabs.filter(t=>one(t.hash).getBoundingClientRect().top<=pos).at(-1)||tabs[0];
  if(current.getAttribute('aria-current'))return;
  for(const t of tabs)t.removeAttribute('aria-current');
  current.setAttribute('aria-current','location');
 };
 addEventListener('scroll',update,{passive:true});
 addEventListener('resize',update);
 update();
})();
