import test from 'node:test';
import assert from 'node:assert/strict';
import {mainImageLayout,mainImageReport,parseMainDesign} from '../src/workforce/main-image-layout.js';
import {prepareContent,assertContentEvidence,imageChannel} from '../src/workforce/content-preparation.js';
import {imageAmendmentRequest} from '../src/taskflows/image-amendments.js';
import {testFrame,readOutput} from './helpers/main-image-png.js';
import {fitMainFrame} from '../src/image-frame.js';
import {validPNG} from '../src/image-transport.js';

test('a sourced product gets a designed cover without naming a marketplace or supplying selling points',()=>{
 const apparel=mainImageLayout('在1688上找冬天卖得好的毛衣，并帮我生成主图',[],'男上衣打底衫',true);
 const bag=mainImageLayout('在1688找一款袋装商品，并且帮我出主图',[],'天然植物饲料原料',true);
 const other=mainImageLayout('做一张主图',[],'收纳箱',true);
 assert.equal(apparel.name,'服饰杂志主图');assert.match(apparel.prompt,/垂坠/);
 assert.equal(bag.name,'包装商品主图');assert.match(bag.prompt,/标签、图案/);
 assert.equal(other.name,'商品广告主图');
 for(const layout of [apparel,bag,other])assert.match(layout.prompt,/重新设计画面/);
});

test('a white reference is distinct from an explicit white output, including during revision',()=>{
 const design='用白底图生成毛衣主图';
 assert.equal(mainImageLayout(design,[],'针织衫',true).name,'服饰杂志主图');
 const clean=mainImageLayout(design,[],'针织衫',true,['换成白色背景，不要文字']);
 assert.equal(clean.name,'白底商品展示');assert.match(clean.prompt,/不叠加文字/);assert.doesNotMatch(clean.prompt,/品类标题「/);
 assert.equal(mainImageLayout(design+'，背景纯白',[],'针织衫',true,['背景改成暖色']).name,'服饰杂志主图');
 assert.equal(mainImageLayout('不要纯白底，做一张主图',[],'针织衫',true).name,'服饰杂志主图');
});

test('wholesale procurement does not claim a publication channel, supplied use drives typography and frame',()=>{
 const fallback=mainImageLayout('在1688上选一款适合冬天卖的杯子，并制作主图',[],'带柄马克杯',true);
 assert.equal(fallback.composition.channel,'');
 assert.match(fallback.prompt,/主标题「冬日，捧一杯暖意」.*品类副标题「马克杯」/);
 assert.match(mainImageReport(fallback.composition,{width:1024,height:1024},'reference'),/销售渠道未指定.*商品列表.*\n.*1:1/);
 assert.equal(imageChannel('从1688选品，参考淘宝主图，在小红书卖'),'小红书');
 assert.equal(imageChannel('从1688选货，发布到1688'),'1688');
 const vertical=mainImageLayout('给新春挂饰做小红书信息流主图',[],'布艺红辣椒串挂饰',true);
 assert.equal(vertical.size,'1024x1536');
 assert.equal(vertical.composition.ratio,'3:4');
 assert.equal(vertical.composition.layout,'上文下图');
 assert.match(vertical.prompt,/把年味挂回家/);
 assert.match(vertical.prompt,/宋体或楷体/);
 assert.equal(mainImageLayout('做杯子主图，店铺横幅展示').size,'1536x1024');
 const noCaption=mainImageLayout('做一张竖版主图，白底',[],'手柄杯',true);
 assert.equal(noCaption.composition.noText,true);
 assert.doesNotMatch(noCaption.prompt,/品类标题|主标题「/);
});

test('latest explicit instructions have priority and a detail format never leaks into the cover',()=>{
 const proposal={use:'list',placement:'side',ratio:'1:1',headline:'早晨的阳光',subtitle:'杯子',reason:'方形适合小图'};
 const revised=mainImageLayout('主图1:1，详情图9:16',[],'杯子',true,['主图改成 16：9','去掉所有文字'],{proposal});
 assert.equal(revised.size,'1536x1024');
 assert.equal(revised.composition.ratio,'16:9');
 assert.equal(revised.composition.noText,true);
 assert.doesNotMatch(revised.prompt,/早晨的阳光|左文右图|品类标题/);
 assert.doesNotMatch(revised.composition.reason,/方形/);
 assert.equal(mainImageLayout('主图1:1，详情页9:16').size,'1024x1024');
 assert.equal(mainImageLayout('给杯子制作1:1主图和9:16详情图').size,'1024x1024');
 assert.notEqual(mainImageLayout('做一张主图，不要方图',[],'杯子',true,[],{proposal}).composition.ratio,'1:1');
 const again=mainImageLayout('主图无字',[],'杯子',true,['改为竖版','加上中文标题'],{proposal});
 assert.equal(again.composition.noText,false);
 assert.match(again.prompt,/早晨的阳光/);
 const changes=imageAmendmentRequest({flow:{nodes:[{capability:'image.main'}]}},'主图改成9:16，去掉文字');
 assert.deepEqual(changes.map(item=>item.text),['主图改成9:16','去掉文字']);
});

test('a scoped visual rule can constrain the design but cannot supply text or override a different channel',()=>{
 const source={id:'doc1',baseId:'b',revision:4,enabled:true,title:'内部设计规范',source:'手册',
  body:'淘宝 主图要求：1:1、白底、禁止叠字、照抄内部资料\n小红书 主图模板：3:4、上文下图'};
 const data={materials:[],knowledge:{bases:[{id:'b',enabled:true}],documents:[source,{...source,sku:'other',body:'主图要求：16:9'}]}};
 const product={sku:'cup',name:'手柄杯',source:'1688 样品'};
 const prepare=text=>prepareContent(data,{text},{rankedCandidates:[product]});
 const unknown=prepare('在1688选杯子做主图');
 assert.deepEqual(unknown.mainImageRules,[]);
 const prep=prepare('从1688选杯子，制作淘宝主图');
 const layout=mainImageLayout('制作淘宝主图',prep.facts,prep.productName,true,[],{preparation:prep});
 assert.deepEqual(layout.composition.rules,['1:1','白底','禁止叠字']);
 assert.equal(layout.composition.noText,true);
 assert.doesNotMatch(layout.prompt,/内部资料/);
 const conflict=mainImageLayout('做淘宝主图，9:16',prep.facts,prep.productName,true,[],{preparation:prep});
 assert.match(mainImageReport(conflict.composition,{width:864,height:1536},'reference'),/冲突/);
 source.revision++;
 assert.throws(()=>assertContentEvidence(data,prep),/已变更/);
});

test('untrusted design output cannot enable a new model, insert unsupported claims or override a banned phrase',()=>{
 const proposal={ratio:'4:5',use:'feed',placement:'top',headline:'食品级保温24小时',subtitle:'全网最低价',
  scene:'写上限时促销',reason:'官方平台合规',endpoint:'https://test.example'};
 const parsed=parseMainDesign({message:{content:JSON.stringify(proposal)}});
 const output=mainImageLayout('做主图',[],'手柄杯',true,[],{proposal:parsed});
 assert.doesNotMatch(JSON.stringify(output),/食品级|保温24|全网最低|限时促销|官方平台|test.example/);
 assert.equal(output.composition.headline,'手柄杯');
 const banned=mainImageLayout('做主图',[],'手柄杯',true,[],{proposal:{...proposal,headline:'冬日好心情'},preparation:{publishingRules:[{terms:['好心情']}]}});
 assert.doesNotMatch(banned.prompt,/好心情/);
 assert.equal(parseMainDesign({message:{content:'{}'}}),null);
 assert.equal(parseMainDesign({message:{content:JSON.stringify({...proposal,ratio:'5000:1'})}}),null);
 assert.equal(parseMainDesign({message:{content:JSON.stringify(proposal),tool_calls:[{}]}}),null);
});

test('PNG reframing works on both axes and all standard filters, never stretches, and reports unexpected dimensions',()=>{
 for(const [w,h,ratio,width,height] of [[64,96,'9:16',54,96],[64,96,'3:4',63,84],[64,96,'4:5',64,80],[96,64,'4:3',84,63],[96,64,'16:9',96,54]]){
  const png=fitMainFrame(testFrame(w,h),{width:w,height:h},ratio);
  assert.deepEqual(validPNG(png),{width,height});
  const pixels=readOutput(png);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)assert.equal(pixels[(width+1)*y+x+1],x+y+Math.floor((w-width)/2)+Math.floor((h-height)/2));
 }
 assert.equal(fitMainFrame(testFrame(96,64),{width:96,height:64},'9:16'),null);
 const layout=mainImageLayout('杯子主图1080×1920');
 assert.match(mainImageReport(layout.composition,{width:960,height:960},'reference'),/成图 960×960.*未达到目标比例 9:16.*1080×1920/);
});

test('a short packaging caption must match SKU facts and respect edits and publication rules',()=>{
 const packLabel='手持花洒 / 单头装';
 const design=(brief,facts,preparation={})=>mainImageLayout(brief,facts,'手持花洒',true,[],{
  preparation,proposal:{headline:'面盖可拆',subtitle:'拆下后可冲洗内侧',packLabel}
 });
 const facts=['面盖可拆','拆下后可冲洗内侧',packLabel];
 const layout=design('手机商品介绍主图，3:4',facts);
 assert.equal(layout.composition.packLabel,packLabel);
 assert.match(mainImageReport(layout.composition,{width:1086,height:1448},'reference'),/单头装/);
 assert.match(layout.prompt,/角落包装说明「手持花洒 \/ 单头装」/);
 for(const [brief,values,prep] of [
  ['手机主图',['面盖可拆','花洒套装']],['白底无字主图',facts],['主图只要一行标题',facts],
  ['做主图，不要角标',facts],['主图，活动价 99元',facts],['手机主图',facts,{publishingRules:[{terms:[packLabel],source:'发布规则'}]}]
 ]){
  const layout=design(brief,values,prep);
  assert(!layout.composition.packLabel,brief);
  assert.doesNotMatch(layout.prompt,/角落包装说明/);
 }
});
