import {requestAPI} from './api-response.js';
import {IDEAS,PICS} from './sofia-assets.js';
const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s)),modal=$('#modal');
const icon=(key,cl='')=>'<svg class="ico '+cl+'" aria-hidden="true"><use href="#i'+key+'"/></svg>';
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const logo='<svg viewBox="0 0 40 40" aria-hidden="true"><defs><linearGradient id="bl" x1="0" x2="1" y1="0" y2="1"><stop stop-color="#7b9bff"/><stop offset="1" stop-color="#224df9"/></linearGradient></defs><path fill="#2344dc" d="M2 27 20 17 38 27 20 37Z"/><path fill="#5486ff" d="M2 20 20 10 38 20 20 30Z"/><path fill="url(#bl)" d="M2 13 20 3 38 13 20 23Z"/><path d="M20 23v-8L2 13z" fill="#2254ea" opacity=".55"/><path d="m20 3 6 10-6 10-6-10Z" fill="#c1d5ff" opacity=".56"/></svg>';
const brands=['索菲亚','欧派','志邦','尚品宅配'],marks=['S','O','Z','S'];
function mark(i,mini=''){return '<span class="brandMark brandMark-'+i+' '+mini+'"><i>'+(marks[i]||'✦')+'</i></span>'}
const platform=p=>p==='抖音'?'<span class="platformLogo dy" role="img" aria-label="抖音"><svg viewBox="0 0 24 24"><path d="M13 2h3c.3 3.4 2.7 5.4 5.5 5.4v3.2c-2.1 0-4-.7-5.5-1.9v7a6.4 6.4 0 1 1-7.7-6.2v3.4a3.2 3.2 0 1 0 4.7 2.8z" fill="#25f4ee" transform="translate(-1 -.6)"/><path d="M13 2h3c.3 3.4 2.7 5.4 5.5 5.4v3.2c-2.1 0-4-.7-5.5-1.9v7a6.4 6.4 0 1 1-7.7-6.2v3.4a3.2 3.2 0 1 0 4.7 2.8z" fill="#ff2759" transform="translate(1 1)"/><path fill="white" d="M13 2h3c.3 3.4 2.7 5.4 5.5 5.4v3.2c-2.1 0-4-.7-5.5-1.9v7a6.4 6.4 0 1 1-7.7-6.2v3.4a3.2 3.2 0 1 0 4.7 2.8z"/></svg></span>':'<span class="platformLogo xhs">小红书</span>';
const topics=['全部','实景案例','收纳技巧','设计灵感','装修避坑','选材指南'];
const meta=[
[0,0,1,'索菲亚全屋定制',28600,1268,2,'00:36','客厅只做一面柜<br><span>小家也能显大</span>'],
[1,1,2,'欧派家居',23100,986,3,'9','步入式衣帽间<small>WALK-IN CLOSET</small>'],
[0,0,4,'设计师小乔',19700,853,1,'00:48','全屋定制<br><em>报价避坑指南</em>'],
[1,2,3,'住进理想家',16500,742,5,'6','<span>1㎡</span> 玄关<small>小户型的收纳巧思</small>'],
[1,0,3,'索菲亚家居设计',14200,607,4,'8','<small>我的理想卧室</small>衣柜与梳妆台'],
[0,1,1,'欧派厨房日记',13600,618,6,'00:52','我家岛台<em>好用吗？</em>'],
[1,3,2,'阿梨的收纳日记',12300,326,3,'7','<span>抽屉收纳小妙招</span>'],
[0,2,4,'志邦家居',10800,251,7,'01:08','阳台这样做<br>洗烘更顺手'],
[1,1,3,'设计师林一',9516,484,6,'5','书房里的光'],
[0,3,2,'尚品宅配',8786,267,8,'00:33','会<em>长大</em>的衣柜'],
[0,0,5,'索菲亚设计研习社',8041,308,2,'00:46','<span>选色先看光线</span>'],
[1,3,1,'小满的家',7235,226,9,'8','在家开间咖啡馆']
];
const db=meta.map(([p,b,t,author,likes,comments,days,length,cover],id)=>({...IDEAS[id],id,platform:p?'小红书':'抖音',b,topic:topics[t],author,likes,comments,days,length,cover,img:PICS[id]}));
const pages=[['Compass','素材发现'],['Bookmark','我的收藏'],['SquarePen','脚本创作'],['FolderClosed','我的作品'],['ChartNoAxesCombined','投放复盘']];
let memory={favorites:[],drafts:[],extra:[],reports:[],watched:[0,1,2,3]};

let page=0,tab='全部平台',topic='全部',brand=-1,query='',order=0,view=0,toastTimer,creator=null,previousFocus=null;
const all=()=>[...memory.extra,...db],find=id=>all().find(x=>x.id===Number(id))||db[0],fav=id=>memory.favorites.includes(+id),fmt=n=>n==null?'—':n>=10000?(n/10000).toFixed(1)+'万':n.toLocaleString('en-US'),count=num=>num?'<span class="num">'+num+'</span>':'';
const btn=(text,action,ic='',type='',attr='')=>'<button type="button" class="btn '+type+'" data-a="'+action+'" '+attr+'>'+(ic?icon(ic):'')+text+'</button>';
const ib=(ic,act,label,cl='iconBtn',attr='')=>'<button type="button" class="'+cl+'" data-a="'+act+'" aria-label="'+label+'" title="'+label+'" '+attr+'>'+icon(ic)+'</button>';
function toast(s){if(modal.open){let msg=modal.querySelector('.boxFeedback');if(!msg){msg=document.createElement('p');msg.className='boxFeedback';msg.setAttribute('role','status');modal.querySelector('.modalHead').after(msg)}msg.textContent=s;return}const t=$('#toasts');clearTimeout(toastTimer);t.textContent=s;t.classList.add('show');toastTimer=setTimeout(()=>t.classList.remove('show'),2700)}

function side(){return '<div class="brand">'+logo+'<span>AI 数字员工</span>'+ib('X','hidenav','关闭导航','iconBtn mobileOnly')+'</div><button class="workspace" data-a="workspace">'+mark(0)+'<span class="grow"><b>索菲亚全屋定制</b><small>创意工作台</small></span>'+icon('ChevronDown','muted')+'</button><nav class="navGroup"><div class="navTitle">创作中心</div>'+pages.map(([i,v],n)=>'<button data-a="page" data-id="'+n+'" class="navItem '+(page===n?'active':'')+'" '+(page===n?'aria-current="page"':'')+'>'+icon(i)+v+(n===1?count(memory.favorites.length):n===3?count(memory.drafts.length):'')+'</button>').join('')+'</nav><section class="navGroup"><div class="navTitle">关注品牌'+ib('Plus','watch','管理关注品牌')+'</div>'+memory.watched.map(i=>'<button class="navItem sub '+(brand===i?'active':'')+'" data-a="brand" data-id="'+i+'">'+mark(i,'mini')+brands[i]+'</button>').join('')+'</section><div class="endNav"><button class="navItem" data-a="source">'+icon('CircleHelp')+'数据来源说明</button><button class="navItem" data-a="offline">'+icon('MonitorDown')+'下载离线版</button></div><div class="profile"><span class="avatar">苏</span><div><b>苏小菲</b><small>素材创作专员 · 示例</small></div></div>'}
function renderHead(){return '<header class="bar top"><div class="row left">'+ib('Menu','shownav','打开导航','iconBtn mobileOnly')+'<h1>'+pages[page][1]+'</h1><button class="demo" data-a="source">演示数据 '+icon('Info')+'</button></div><div class="tools">'+(page<2?'<label class="search">'+icon('Search')+'<input id="q" aria-label="搜索素材、账号、关键词" type="search" placeholder="搜索素材、账号、关键词" value="'+esc(query)+'"><kbd>/</kbd></label>'+btn('导入素材','import','Plus','primary'):page===3?btn('新建脚本','new','Plus','primary'):page===4?btn('录入数据','report','Plus','primary'):'')+'</div></header>'}
function draw(){if(modal.open)modal.close();document.body.classList.remove('navOpen');$('#shell').innerHTML='<div class="shade" data-a="hidenav"></div><aside>'+side()+'</aside><main>'+renderHead()+'<div id="canvas"></div></main>';if(page<2)library();else if(page===2)studio();else if(page===3)works();else review()}
function switchPage(n){page=+n;brand=-1;topic='全部';tab='全部平台';query='';order=0;draw();window.scrollTo(0,0)}
function present(){let items=all().filter(x=>(page!==1||fav(x.id))&&(brand===-1||x.b===brand)&&(tab==='全部平台'||x.platform===tab)&&(topic==='全部'||topic==='已导入'&&x.local||topic===x.topic)&&[x.author,x.title,brands[x.b],x.platform,...x.tags,x.hook,x.topic].join(' ').toLowerCase().includes(query.toLowerCase().trim()));return items.sort((a,b)=>order===1?a.days-b.days:order===2?(b.comments||0)-(a.comments||0):(b.likes||0)-(a.likes||0))}
function selectBox(options,i,id,ic=''){return '<label class="selectBox">'+(ic?icon(ic):'')+esc(options[i])+'<select id="'+id+'" aria-label="排序方式">'+options.map((s,j)=>'<option value="'+j+'" '+(i===j?'selected':'')+'>'+s+'</option>').join('')+'</select>'+icon('ChevronDown')+'</label>'}
function library(){const tabs=['全部平台','抖音','小红书'];$('#canvas').innerHTML='<div class="platforms bar"><div class="tabs">'+tabs.map((s,i)=>'<button data-a="tab" data-v="'+s+'" class="tab '+(tab===s?'active':'')+'" aria-pressed="'+(tab===s)+'">'+(i?platform(s):'')+s+'</button>').join('')+'</div><div class="total" id="total"></div></div><div class="filters bar"><div class="filter">'+[...topics,...(memory.extra.length?['已导入']:[])].map(t=>'<button class="chip '+(topic===t?'active':'')+'" data-a="topic" data-v="'+t+'" aria-pressed="'+(topic===t)+'">'+t+'</button>').join('')+'</div><div class="sort">'+selectBox(['热度优先','最新发布','评论最多'],order,'order','ArrowDownWideNarrow')+'<div class="segments">'+['LayoutGrid','List'].map((ic,n)=>ib(ic,'view',n?'列表视图':'卡片视图',n===view?'active':'','data-id="'+n+'" aria-pressed="'+(view===n)+'"')).join('')+'</div></div></div>'+(brand>=0?'<div class="bar summaryLine"><b>品牌 · '+brands[brand]+'</b><button class="clear" data-a="clearbrand">清除筛选 '+icon('X')+'</button></div>':'')+'<div id="grid" class="grid '+(view?'list':'')+'"></div>';results()}
function art(x,withSave=true){return '<div class="art">'+(x.img?'<img alt="'+esc(x.noteTitle)+'" draggable="false" src="'+x.img+'">':'<div class="manualbg">'+icon('ScanText')+'<b>'+esc(x.title)+'</b></div>')+'<div class="artBrand">'+platform(x.platform)+'</div>'+(withSave?saveBtn(x):'')+(x.cover?'<div class="overlay o'+x.id+'">'+x.cover+'</div>':'')+'<div class="stamp">'+(x.local?'已导入':x.platform==='抖音'?icon('Play','play')+x.length:icon('Images')+x.length+' 张')+'</div></div>'}
function saveBtn(x){return ib('Bookmark','fav',fav(x.id)?'取消收藏':'收藏素材','save '+(fav(x.id)?'marked':''),'data-id="'+x.id+'" aria-pressed="'+fav(x.id)+'"')}
function author(x){return '<div class="source">'+(x.local?icon('FileText'):[2,3,6,8,11].includes(x.id)?'<img alt="" class="face face'+x.id+'" src="'+PICS[x.id]+'">':mark(x.b,'mini'))+'<span class="clip">'+esc(x.author)+'</span><span class="age">'+(x.local?'导入素材':x.days+' 天前')+'</span></div>'}
function card(x){return '<article class="card" data-a="detail" data-id="'+x.id+'" aria-label="'+esc(x.title)+'" tabindex="0">'+art(x)+'<div class="body"><h3 class="cardTitle">'+esc(x.title)+'</h3>'+author(x)+'<div class="statistics"><span class="stat" title="点赞">'+icon('Heart')+fmt(x.likes)+'</span><span class="stat" title="评论">'+icon('MessageCircle')+fmt(x.comments)+'</span><button class="ai" data-a="detail" data-id="'+x.id+'">'+icon('Sparkles')+'创意拆解</button></div></div></article>'}
function empty(ic,head,desc,cta,action){return '<div class="empty"><span>'+icon(ic)+'</span><h3>'+head+'</h3><p>'+desc+'</p>'+btn(cta,action,'','primary')+'</div>'}
function results(){const items=present();$('#total').textContent='共 '+items.length+' 条素材';$('#grid').innerHTML=items.length?items.map(card).join(''):page===1&&!memory.favorites.length?empty('Bookmark','还没有收藏素材','点素材右上角的书签，就能在这里找到它。','去发现素材','home'):empty('Search','没有匹配的素材','换个关键词，或清除已选条件再试。','清除筛选','reset')}
function openBox(name,html,large=false){previousFocus=document.activeElement;modal.className=large?'wide':'';modal.innerHTML='<div class="bar modalHead"><h2 id="dialogName">'+name+'</h2>'+ib('X','close','关闭')+'</div>'+html;modal.setAttribute('aria-labelledby','dialogName');if(!modal.open)modal.showModal();modal.scrollTop=0;document.body.classList.add('locked')}
modal.addEventListener('close',()=>{document.body.classList.remove('locked');if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true})});
const footer=(contents)=>'<div class="foot actions">'+contents+'</div>';
const item=(ic,title,body)=>'<div class="piece"><h4>'+icon(ic)+title+'</h4><p>'+body+'</p></div>';
function detail(id){const x=find(id);let inner='<div class="dl"><div class="viewer">'+art(x,false)+author(x)+'<div class="numbers">'+(x.local?'用户导入 · 暂无互动数据':'演示互动　点赞 '+fmt(x.likes)+'　评论 '+fmt(x.comments))+'</div></div><div class="explain"><h3>'+esc(x.title)+'</h3><div class="keywords">'+x.tags.map(t=>'<span># '+esc(t)+'</span>').join('')+'</div>'+item('MousePointerClick','开场钩子',esc(x.hook))+item('Target','用户痛点',esc(x.pain))+item('Lightbulb','值得借鉴的拍法',esc(x.angle))+'<div class="hint">'+(x.local?'套用「'+esc(x.topic)+'」示例框架，已保留原文供你比对。':'创意拆解示例，未接入真实投放数据。')+'</div></div></div>';openBox(icon('Sparkles')+'创意拆解',inner+footer(btn(fav(id)?'已收藏':'收藏素材','fav','Bookmark',fav(id)?'soft marked':'','data-id="'+id+'"')+'<div class="grow"></div>'+btn('用此素材创作','make','WandSparkles','primary','data-id="'+id+'"')),true)}
const when=['00–03s','03–12s','12–22s','22–30s'];
function makeScript(x,p){const prefix=x.local?'参考原文 · '+x.original+'\n\n':'';return prefix+(p===0?x.shots.map((s,i)=>when[i]+'  '+['开场','提出问题','展示方案','引导互动'][i]+'\n画面  '+s.visual+'\n口播  '+s.line).join('\n\n'):x.noteTitle+'\n\n'+x.note.join('\n\n')+'\n\n'+x.tags.map(t=>'#'+t).join(' '))}
function make(id,p=0){const x=find(id);creator={id:x.id,p,text:[makeScript(x,0),makeScript(x,1)],names:[x.title,x.noteTitle],saved:[null,null]};switchPage(2)}
function studio(){if(!creator){const first=find(memory.favorites[0]??0);creator={id:first.id,p:0,text:[makeScript(first,0),makeScript(first,1)],names:[first.title,first.noteTitle],saved:[null,null]}}const c=creator,x=find(c.id);$('#canvas').innerHTML='<div class="split"><section class="panel reference"><div class="bar"><h3>参考素材</h3><button class="clear" data-a="pick">'+icon('RefreshCw')+'更换素材</button></div>'+art(x,false)+'<b>'+esc(x.title)+'</b>'+item('Target','创作切入点',esc(x.angle))+'</section><section class="panel editor"><div class="tabs">'+['抖音','小红书'].map((s,i)=>'<button data-a="format" data-id="'+i+'" class="tab '+(c.p===i?'active':'')+'">'+platform(s)+s+(i?'图文笔记':' 30 秒分镜')+'</button>').join('')+'</div><label class="control">作品标题<input id="workTitle" class="field" value="'+esc(c.names[c.p])+'" maxlength="80"></label><label class="control"><div class="bar"><span>'+(c.p?'笔记正文':'拍摄脚本')+'</span><small class="muted" id="length">'+c.text[c.p].length+' 字</small></div><textarea class="field" id="writing">'+esc(c.text[c.p])+'</textarea></label><p class="hint">'+(x.local?'根据导入内容匹配示例模板，请按原文修改。':'演示文案可直接改写，发布前请核对实景、授权和套餐信息。')+'</p>'+footer(btn('复制','copy','Copy')+btn('下载','txt','FileDown')+'<div class="grow"></div>'+btn('保存作品','save','Check','primary'))+'</section></div>'}
function pick(){openBox('选择参考素材','<div class="modalBody picker">'+all().map(x=>'<button data-a="make" data-id="'+x.id+'">'+(x.img?'<img alt="" src="'+x.img+'">':icon('FileText'))+'<span class="grow">'+esc(x.title)+'</span>'+platform(x.platform)+'</button>').join('')+'</div>')}
function saveDraft(){const c=creator,p=c.p;if(!c.names[p].trim()||!c.text[p].trim())return toast('请补全标题和正文');let d={id:c.saved[p]??Date.now(),ref:c.id,name:c.names[p],body:c.text[p],p,updated:new Date().toLocaleDateString('zh-CN')};memory.drafts=[d,...memory.drafts.filter(x=>x.id!==d.id)];c.saved[p]=d.id;keep('已加入「我的作品」，可在那里发起任务或存入知识库');$('aside').innerHTML=side()}
function works(){$('#canvas').innerHTML=memory.drafts.length?'<section class="entries">'+memory.drafts.map(d=>'<div class="entry">'+art(find(d.ref),false)+'<div class="grow"><div class="row gap">'+platform(d.p?'小红书':'抖音')+'<small class="muted">'+(d.p?'图文笔记':'短视频脚本')+' · '+esc(d.updated)+'</small></div><h3 class="clip">'+esc(d.name)+'</h3><p class="clip">'+esc(d.body)+'</p></div><div class="row gap workButtons">'+btn('发起任务','handoff','','soft','data-id="'+d.id+'"')+btn('存入知识库','toKnowledge','','','data-id="'+d.id+'"')+btn('编辑','edit','Pencil','','data-id="'+d.id+'"')+ib('Download','downloadDraft','下载作品','iconBtn','data-id="'+d.id+'"')+ib('Trash2','removeDraft','删除作品','iconBtn','data-id="'+d.id+'"')+'</div></div>').join('')+'</section>':empty('FolderClosed','这里会存放你保存的作品','从素材中选择一个灵感，编辑脚本或笔记后保存。','开始创作','new')}
function importBox(){openBox('导入素材','<form id="importForm"><div class="modalBody"><p class="explanation">粘贴分享文案或手动摘录。文案和压缩后的封面会保存到索菲亚空间。请仅导入已获授权的素材。</p><div class="pair"><label class="control">来源平台<select class="field" name="p"><option>抖音</option><option>小红书</option></select></label><label class="control">品牌<select class="field" name="b">'+[...brands,'其他'].map((s,i)=>'<option value="'+i+'">'+s+'</option>').join('')+'</select></label></div><label class="control">参考文案<textarea required maxlength="1200" class="field" rows="4" name="raw" placeholder="例如，家里玄关只有一平米，怎么把换鞋凳和收纳柜放进去？"></textarea></label><label class="control">匹配创作模板<select class="field" name="seed">'+db.map(x=>'<option value="'+x.id+'">'+esc(x.noteTitle)+'</option>').join('')+'</select></label><label class="control">封面图片（可选）<input class="field" type="file" accept="image/jpeg,image/png,image/webp" name="photo"></label></div>'+footer(btn('取消','close')+'<button class="btn primary" type="submit">'+icon('Plus')+'加入素材库</button>')+'</form>')}
async function importIdea(form){const fd=new FormData(form),raw=fd.get('raw').trim(),seed=find(fd.get('seed')),file=fd.get('photo');let img='';if(!raw||!raw.replace(/https?:\/\/\S+/g,'').trim())return toast('请粘贴文案，暂不支持直接读取链接');if(file.size){try{if(file.size>12000000||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error();const pic=await createImageBitmap(file),canvas=document.createElement('canvas'),scale=Math.min(1,600/Math.max(pic.width,pic.height));canvas.width=Math.round(pic.width*scale);canvas.height=Math.round(pic.height*scale);canvas.getContext('2d').drawImage(pic,0,0,canvas.width,canvas.height);img=canvas.toDataURL('image/jpeg',.83);pic.close()}catch{return toast('请选择 12 MB 以内的 JPG、PNG 或 WebP 图片')}}
const clean=raw.replace(/https?:\/\/\S+/g,'').trim(),title=clean.slice(0,40),hook=clean.split(/[。！\n]/)[0].slice(0,32);
memory.extra.unshift({...seed,seedId:seed.id,id:Date.now(),platform:fd.get('p'),b:+fd.get('b'),author:'手动导入',local:true,title,cover:'',original:raw,img,hook,likes:null,comments:null,days:0,noteTitle:title,note:[hook,...seed.note.slice(1)],shots:[{...seed.shots[0],line:hook},...seed.shots.slice(1)]});switchPage(0);topic='已导入';order=1;library();keep('已导入素材，已匹配所选模板')}
function review(){let r=memory.reports;const sum=k=>r.reduce((a,b)=>a+b[k],0);$('#canvas').innerHTML='<div class="explanation notice">'+icon('Info')+'这里只统计手动录入的投放记录。有效线索由业务确认，未录入时显示为空。</div>'+(r.length?'<div class="kpis">'+[['总消耗','¥'+sum('cost').toFixed(2)],['留资数',sum('leads')],['有效线索',sum('valid')],['有效线索成本',sum('valid')?'¥'+(sum('cost')/sum('valid')).toFixed(2):'—']].map(([label,v])=>'<div class="panel"><small>'+label+'</small><h2>'+v+'</h2></div>').join('')+'</div><section class="entries">'+r.map(d=>'<div class="entry"><div class="grow"><b>'+esc(d.title)+'</b><p>消耗 ¥'+d.cost+'　留资 '+d.leads+'　有效 '+d.valid+'</p></div><div class="row gap"><b>'+(d.valid?'¥'+(d.cost/d.valid).toFixed(2)+' / 有效线索':'暂无有效线索')+'</b>'+ib('Trash2','removeReport','删除记录','iconBtn','data-id="'+d.id+'"')+'</div></div>').join('')+'</section>':empty('ChartColumnBig','暂未录入投放数据','填入一条素材的消耗、留资和有效线索数，即可计算获客成本。','录入第一条数据','report'))}
function reportBox(){openBox('录入投放数据','<form id="reportForm"><div class="modalBody"><p class="explanation">仅记录汇总数据，无需提供手机号或客户姓名。同一素材、同一周期请勿重复录入。</p><label class="control">素材名称与投放周期<input class="field" name="title" required maxlength="75" placeholder="例如，12 月首周 · 抖音电视柜实拍" list="draftNames"><datalist id="draftNames">'+memory.drafts.map(d=>'<option value="'+esc(d.name)+'">').join('')+'</datalist></label>'+['投放消耗（元）','留资数','有效线索数'].map((s,i)=>'<label class="control">'+s+'<input class="field" type="number" required name="'+['cost','leads','valid'][i]+'" min="0" step="'+(i===0?'0.01':'1')+'" max="99999999" placeholder="0"></label>').join('')+'</div>'+footer(btn('取消','close')+'<button class="btn primary" type="submit">保存数据</button>')+'</form>')}
function helpBox(){openBox('数据来源说明','<div class="modalBody">'+item('Images','素材发现','12 组家居场景为 AI 生成示意图。标题、账号、发布时间、互动数字和品牌关联均为演示，不代表真实发布或广告效果。视频卡片展示静态封面。')+item('Sparkles','创意拆解与脚本','示例来自预写文案。导入素材后可选模板，替换开场并编辑。此处未连接模型、抖音、小红书或广告账户。保存作品后，可从「我的作品」带入工作台发起任务。')+item('ChartNoAxesCombined','投放复盘','手动录入消耗、留资数与有效线索数。有效线索成本等于总消耗除以有效线索数，未产生有效线索时不计算。')+item('FolderClosed','空间同步','收藏、作品、导入素材和复盘数据会同步到索菲亚空间。离线版只含初始示例，需要保留作品时请单独下载。')+'</div>'+footer(btn('知道了','close','','primary')))}

function watch(){openBox('管理关注品牌','<form id="watchForm"><div class="modalBody"><p class="explanation">勾选后可在侧栏快速查看对应品牌的演示素材。</p>'+brands.map((b,i)=>'<label class="check">'+mark(i,'mini')+b+'<input type="checkbox" value="'+i+'" '+(memory.watched.includes(i)?'checked':'')+'></label>').join('')+'</div>'+footer(btn('取消','close')+'<button class="btn primary">保存设置</button>')+'</form>')}
function download(file,txt,type='text/plain'){const href=URL.createObjectURL(new Blob([txt],{type:type+';charset=utf-8'})),a=document.createElement('a');a.download=file;a.href=href;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),1800)}
function offline(){const a=document.createElement('a');a.href='/sofia-offline.zip';a.download='索菲亚-素材创作工作台.zip';a.click()}
async function copy(){const txt=creator.text[creator.p];try{await navigator.clipboard.writeText(txt);toast('已复制正文')}catch{const input=$('#writing');input.focus();input.select();try{if(document.execCommand('copy'))return toast('已复制正文')}catch{}toast('已选中正文，请手动复制')}}
document.addEventListener('submit',async e=>{e.preventDefault();const f=e.target;if(f.id==='addToKnowledge')return saveKnowledge(f);if(f.id==='importForm')return importIdea(f);if(f.id==='reportForm'){const q=Object.fromEntries(new FormData(f));if(!q.title.trim()||+q.valid>+q.leads)return toast(!q.title.trim()?'请填写素材名称':'有效线索不可超过留资数');memory.reports.unshift({title:q.title,cost:+q.cost,leads:+q.leads,valid:+q.valid,id:Date.now()});modal.close();review();keep('记录已保存')}if(f.id==='watchForm'){memory.watched=$$('#watchForm input:checked').map(el=>+el.value);if(!memory.watched.includes(brand))brand=-1;draw();keep('已更新关注品牌')}});
document.addEventListener('input',e=>{if(e.target.id==='q'){query=e.target.value;results()}if(e.target.id==='writing'){creator.text[creator.p]=e.target.value;$('#length').textContent=e.target.value.length+' 字'}if(e.target.id==='workTitle')creator.names[creator.p]=e.target.value});
document.addEventListener('change',e=>{if(e.target.id==='order'){order=+e.target.value;library()}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){document.body.classList.remove('navOpen')}if(e.key==='/'&&$('#q')&&!modal.open&&!['INPUT','TEXTAREA'].includes(e.target.tagName)){e.preventDefault();$('#q').focus()}if((e.key==='Enter'||e.key===' ')&&e.target.matches('.card')){e.preventDefault();e.target.click()}});
document.addEventListener('click',e=>{const el=e.target.closest('[data-a]');if(!el){if(e.target===modal){let r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}return}
const a=el.dataset.a,id=Number(el.dataset.id),v=el.dataset.v,d=memory.drafts.find(x=>x.id===id);
switch(a){
case 'close':modal.close();break;
case 'shownav':document.body.classList.add('navOpen');break;
case 'hidenav':document.body.classList.remove('navOpen');break;
case 'source':helpBox();break;
case 'workspace':case 'suiteSpaces':goSuite('studio-switch');break;
case 'suiteTasks':goSuite('overview/home');break;
case 'suiteEmployees':goSuite('employees');break;
case 'suiteKnowledge':goSuite('knowledge');break;
case 'handoff':handoff(d);break;
case 'toKnowledge':chooseBase(d,el);break;
case 'downloadBackup':downloadBackup();break;
case 'retrySync':if(!conflict&&!saving){blocked='';flush()}break;
case 'reload':location.reload();break;
case 'offline':offline();break;
case 'page':switchPage(id);break;
case 'home':switchPage(0);break;
case 'reset':switchPage(page);break;
case 'brand':{let same=brand===id;switchPage(0);brand=same?-1:id;$('aside').innerHTML=side();library();break}
case 'clearbrand':brand=-1;$('aside').innerHTML=side();library();break;
case 'watch':watch();break;
case 'tab':tab=v;library();break;
case 'topic':{let start=$('.filter').scrollLeft;topic=v;library();$('.filter').scrollLeft=start;break}
case 'view':view=id;library();break;
case 'detail':detail(id);break;
case 'fav':{const before=fav(id);memory.favorites=before?memory.favorites.filter(i=>i!==id):[id,...memory.favorites];keep(before?'已取消收藏':'已加入「我的收藏」');$('aside').innerHTML=side();if(page===1)results();else{const b=$('.save[data-id="'+id+'"]');if(b)b.outerHTML=saveBtn(find(id))}if(modal.open){el.classList.toggle('marked',!before);el.classList.toggle('soft',!before);el.innerHTML=icon('Bookmark')+(before?'收藏素材':'已收藏')}break}
case 'import':importBox();break;
case 'make':make(id,find(id).platform==='小红书'?1:0);break;
case 'new':pick();break;
case 'pick':pick();break;
case 'format':creator.p=id;studio();break;
case 'save':saveDraft();break;
case 'copy':copy();break;
case 'txt':download(creator.names[creator.p].slice(0,28)+'.txt',creator.names[creator.p]+'\n\n'+creator.text[creator.p]);break;
case 'downloadDraft':download(d.name.slice(0,28)+'.txt',d.name+'\n\n'+d.body);break;
case 'edit':make(d.ref,d.p);creator.names[d.p]=d.name;creator.saved[d.p]=d.id;creator.text[d.p]=d.body;studio();break;
case 'removeDraft':case 'removeReport':{const type=a==='removeDraft'?'作品':'记录';openBox('删除'+type,'<div class="modalBody">确定删除这条'+type+'吗？删除后无法恢复。</div>'+footer(btn('取消','close')+btn('确认删除',a==='removeDraft'?'dropD':'dropR','Trash2','danger','data-id="'+id+'"')));break}
case 'dropD':memory.drafts=memory.drafts.filter(i=>i.id!==id);keep('作品已删除');draw();break;
case 'dropR':memory.reports=memory.reports.filter(i=>i.id!==id);keep('记录已删除');draw();break;
case 'report':reportBox();break
}});

// Keep workspace data separate from the offline demo. Only a user action can
// mutate the cloud. A failed write is retained as a separate tab-local copy.
const studioRoute='sofia/studio',backupKey='sofia.workspace.unsynced.v1';
const active=()=>sessionStorage.getItem('workspaceId')==='sofia';
const api=(route,options={})=>{
 if(!active())throw Error('已切换工作空间，请从索菲亚重新进入。');
 return requestAPI(route,{...options,headers:{'Content-Type':'application/json'}},'sofia');
};
let version=0,change=0,ack=0,saving=null,blocked='',conflict=false,ready=false;
let previousBackup='',backupSaved=false,downloaded=0;
function status(text,warning=false){
 const el=$('#sync');el.textContent=text;el.classList.toggle('warn',warning);
}
function warning(html=''){
 const el=$('#recovery');
 el.innerHTML=html;el.hidden=!html;
}
function validate(value){
 if(!value)throw Error('索菲亚数据为空。');
 const expect=ok=>{if(!ok)throw Error('索菲亚数据格式异常，已停止写入。')};
 const id=n=>Number.isSafeInteger(n)&&n>=0;
 const text=x=>typeof x==='string';
 const {favorites,drafts,extra,reports,watched}=value;
 expect([favorites,drafts,extra,reports,watched].every(Array.isArray));
 expect(favorites.every(id)&&watched.every(i=>id(i)&&i<brands.length));
 drafts.forEach(d=>expect(id(d?.id)&&id(d.ref)&&[0,1].includes(d.p)&&[d.name,d.body,d.updated].every(text)));
 reports.forEach(r=>expect(id(r?.id)&&text(r.title)&&[r.cost,r.valid,r.leads].every(v=>Number.isFinite(v)&&v>=0)&&r.valid<=r.leads));
 // Only static assets supply markup. Rebuild imports from a known template.
 const safeExtra=extra.map(x=>{
  expect(id(x?.id)&&id(x.seedId)&&x.seedId<db.length&&id(x.b)&&x.b<=brands.length);
  expect([x.title,x.hook,x.img,x.original].every(text)&&['小红书','抖音'].includes(x.platform));
  expect(!x.img||/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+={0,2}$/.test(x.img));
  const seed=db[x.seedId];
  return {...seed,seedId:x.seedId,id:x.id,platform:x.platform,b:x.b,author:'手动导入',local:true,title:x.title,
   cover:'',original:x.original,img:x.img,hook:x.hook,likes:null,comments:null,days:0,noteTitle:x.title,
   note:[x.hook,...seed.note.slice(1)],shots:[{...seed.shots[0],line:x.hook},...seed.shots.slice(1)]};
 });
 return {favorites,drafts,extra:safeExtra,reports,watched};
}
function backup(){
 try{
  sessionStorage.setItem(backupKey,JSON.stringify({version,memory,workspace:'sofia'}));
  backupSaved=true;
 }catch{backupSaved=false;}
}
function downloadBackup(){
 const entries=[];
 if(previousBackup)entries.push(JSON.parse(previousBackup));
 if(change!==ack){entries.push({version,memory,workspace:'sofia'});downloaded=change;}
 if(entries.length)download('索菲亚-未同步草稿.json',JSON.stringify(entries,null,2),'application/json');
}
function warnBackup(){
 if(blocked){
  status('未同步 · 请检查草稿',true);
  warning('<span>'+esc(blocked)+(backupSaved?' 已留在当前标签页。':' 请保留本页并下载草稿。')+'</span>'+
   '<button data-a="downloadBackup">下载草稿</button>'+
   (conflict?'':'<button data-a="retrySync">重试同步</button>')+
   '<button data-a="reload">读取云端版本</button>');
 }else if(previousBackup){
  warning('<span>此标签页保留有未同步的旧草稿，当前展示云端内容。</span><button data-a="downloadBackup">下载旧草稿</button>');
 }else warning();
}
function keep(message){
 if(!ready||!active())return toast('工作空间已变更，请重新打开。');
 change++;if(message)toast(message);
 if(blocked){backup();warnBackup();return;}
 flush();
}
function flush(){
 if(saving)return saving;
 if(blocked||ack===change||!ready)return;
 saving=Promise.resolve().then(async()=>{
  try{
   while(ack!==change){
    const snapshot=change,body=JSON.stringify({version,memory});
    if(new TextEncoder().encode(body).length>5*1024*1024)throw Error('素材库超过 5 MB，暂时无法同步。');
    status('正在同步…');
    const next=await api(studioRoute,{method:'PUT',body});
    if(!Number.isSafeInteger(next.version)||next.version<=version)throw Error('未能确认云端版本。');
    version=next.version;ack=snapshot;
   }
   if(backupSaved){
    try{if(previousBackup)sessionStorage.setItem(backupKey,previousBackup);else sessionStorage.removeItem(backupKey);}catch{}
    backupSaved=false;
   }
   status('已同步到索菲亚空间');warnBackup();
  }catch(e){
   conflict=e.status===409;
   blocked=conflict?'其他页面已更新，未覆盖云端内容。请先下载草稿，再读取云端版本。':e.message;
   backup();warnBackup();
  }finally{saving=null;}
 });
 return saving;
}
window.addEventListener('beforeunload',e=>{
 if(change!==ack&&downloaded!==change){backup();e.preventDefault();e.returnValue=true;}
});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
async function goSuite(route){
 await flush();
 if(change!==ack&&downloaded!==change){toast('请先下载未同步草稿，或重试同步');window.scrollTo(0,0);return;}
 location.assign('/#'+route);
}
function handoff(d){
 if(!active()||!d)return;
 const text='请为索菲亚全屋定制润色以下'+(d.p?'小红书图文笔记':'抖音短视频脚本')+'，检查卖点和表述，列出需要核实的信息。仅输出草稿，不发布。以下内容为创作参考，示例信息不得作为真实投放数据。\n\n'+d.name+'\n'+d.body;
 if(text.length>2000)return toast('任务描述上限 2000 字，请精简作品后再发起，或先存入知识库。');
 try{sessionStorage.setItem('sofia.task.v1',JSON.stringify({workspace:'sofia',text,at:Date.now()}));}
 catch{return toast('浏览器无法暂存任务草稿，请复制作品后发起。');}
 goSuite('studio-request');
}
async function chooseBase(d,button){
 if(!d)return;
 button.disabled=true;
 try{
  const {bases}=await api('knowledge');
  if(!button.isConnected||!active())return;
  const options=bases.filter(x=>x.enabled).map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('');
  if(!options)return openBox('存入知识库','<div class="modalBody">请先在索菲亚空间创建并启用一个资料分类。</div>'+footer(btn('取消','close')+btn('前往知识库','suiteKnowledge','','primary')));
  openBox('存入索菲亚知识库','<form id="addToKnowledge" data-id="'+d.id+'"><div class="modalBody">'+
   '<label class="control">资料分类<select name="baseId" class="field" required>'+options+'</select></label>'+
   '<h3>'+esc(d.name)+'</h3><pre>'+esc(d.body)+'</pre>'+
   '<label class="row gap"><input name="confirmed" type="checkbox" required>我有权使用这份作品，并同意作为创意参考供本空间检索。</label>'+
   '</div>'+footer(btn('取消','close')+'<button class="btn primary" type="submit">确认存入</button>')+'</form>');
 }catch(e){toast(e.message)}finally{button.disabled=false;}
}
async function saveKnowledge(form){
 const d=memory.drafts.find(d=>d.id===Number(form.dataset.id)),submit=form.querySelector('[type="submit"]');
 if(!d||!form.elements.confirmed.checked||submit.disabled)return;
 submit.disabled=true;
 try{
  const input={baseId:form.elements.baseId.value,title:d.name,body:d.body,source:'索菲亚素材创作 · '+(d.p?'小红书图文笔记':'抖音短视频脚本')+' · 含示例模板，仅供创意参考',sku:'',size:700,overlap:100,confirmed:true,enabled:true};
  const doc=await api('knowledge/documents',{method:'POST',body:JSON.stringify(input)});
  if(modal.open&&form.isConnected){
   openBox('已存入索菲亚知识库','<div class="modalBody">已保存「'+esc(d.name)+'」的文字副本。</div>'+footer(btn('继续创作','close')+btn('查看资料','suiteKnowledge','','primary')));
   modal.querySelector('[data-a="suiteKnowledge"]').onclick=event=>{event.stopPropagation();goSuite(doc?.id?'knowledge/document/'+encodeURIComponent(doc.id):'knowledge')};
  }else toast('已存入索菲亚知识库');
 }catch(e){toast(e.message);submit.disabled=false;}
}
async function boot(){
 if(!active()){
  status('请切换到索菲亚空间',true);
  warning('请在工作台选择「索菲亚全屋定制」后进入素材库。<button data-a="suiteSpaces">切换空间</button>');
  return;
 }
 try{
  const result=await api(studioRoute);
  if(!active()||!Number.isSafeInteger(result.version)||result.version<0)throw Error('未能确认索菲亚空间版本。');
  if(result.memory!==null||result.version!==0)memory=validate(result.memory);
  version=result.version;
  try{
   const raw=sessionStorage.getItem(backupKey);
   if(raw&&JSON.parse(raw)?.workspace==='sofia')previousBackup=raw;
  }catch{}
  ready=true;draw();status('已同步到索菲亚空间');warnBackup();
 }catch(e){
  status('暂时无法打开素材库',true);
  warning('<span>'+esc(e.message)+'</span><button data-a="reload">重试</button><button data-a="suiteTasks">返回工作台</button>');
 }
}
await boot();
