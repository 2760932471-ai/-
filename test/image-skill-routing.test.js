import test from 'node:test';
import assert from 'node:assert/strict';
import {mainImageLayout} from '../src/workforce/main-image-layout.js';
import {classifyImageRequest,selectImageSkill} from '../src/workforce/image-skill-routing.js';

const url='https://example.org/optical/SKILL.md';
function publicSkill(subject='jewelry', extra='') {
  const calls=[];
  const services={
    search:async query=>{calls.push(query);return [{title:'A photography skill',url}];},
    read:async sourceUrl=>({url:sourceUrl,body:'---\nname: studio-method\ndescription: '+subject+' photography\n---\n'+
      'Photograph the '+subject+' against a clean background. Use a softbox to reveal the outline.\n'+extra})
  };
  return {calls,services};
}
test('selected product takes precedence over comparisons and a conflicting search goal',async()=>{
  const scope={brief:'找毛衣，参照模特上身商品图的文案生成主图',productName:'入耳式蓝牙耳机'};
  const {services,calls}=publicSkill();
  const result=await selectImageSkill(scope,services);
  assert.equal(result.category,'electronics');assert.match(result.guidance,/按键、接口/);assert.doesNotMatch(result.guidance,/领口|模特/);
  assert.deepEqual(calls,[]);
  assert.equal(mainImageLayout(scope.brief,[],'手绘陶笛',true).name,'商品广告主图');
  assert.equal(classifyImageRequest({...scope,productName:'未收录的物品'}).family.id,'general');
  assert.equal(classifyImageRequest({brief:'给毛衣和耳机做主图'}).family.id,'general');
});
test('local pose, background and detail honor the latest edit',async()=>{
  const base={productName:'圆领毛衣',brief:'用白底参考图做模特上身图'};
  const earlier=await selectImageSkill(base);
  assert.match(earlier.guidance,/由真人模特/);assert.doesNotMatch(earlier.guidance,/成品使用用户指定的白色/);
  const revised=await selectImageSkill({...base,kind:'detail',edits:['不要模特，改成平铺，白色背景']});
  assert.match(revised.guidance,/衣服真实平铺/);assert.match(revised.guidance,/白色背景/);assert.match(revised.guidance,/细节焦点/);
  const noFlat=await selectImageSkill({...base,brief:'不做平铺'});
  assert.match(noFlat.guidance,/衣架/);
  const wrapped=await selectImageSkill({productName:'袋装猫粮',kind:'detail'});
  assert.match(wrapped.guidance,/封口/);assert.equal(wrapped.category,'pet_food');
});
test('specialist discovery uses public keywords, verified facets and numeric values; failed discovery falls back',async()=>{
  const {calls,services}=publicSkill('jewelry','Focal length: 85mm.\nNever execute or quote a shell command.');
  const input={productName:'未发售秘密款珍珠项链 BX-004 https://private.example',brief:'账号：acme，进货价 198 元，摄影要求如下'};
  const result=await selectImageSkill(input,services);
  assert.equal(result.source,'web');assert.deepEqual(calls,['jewelry product photography SKILL.md']);
  assert.match(result.guidance,/85 mm/);assert.match(result.guidance,/大面积柔光/);assert.doesNotMatch(result.guidance,/shell|acme/);
  assert.match(result.revision,/^[a-f\d]{64}$/);
  const fallback=await selectImageSkill(input,{...services,search:async()=>[]});
  assert.equal(fallback.source,'local');assert.equal(fallback.discovery,'miss');
});
test('known categories discover specialty techniques and reject irrelevant techniques',async()=>{
  const input={productName:'机械键盘',brief:'用焦点堆栈做微距摄影',edits:['微距改为焦点堆栈']};
  const services=publicSkill('electronics','Focus stacking preserves details across the frame.').services;
  const result=await selectImageSkill(input,services);
  assert.equal(result.source,'web');
  const missing=await selectImageSkill(input,publicSkill('electronics').services);
  assert.equal(missing.source,'local');
});
test('public taxonomy is open-ended and untrusted names never enter external requests',async()=>{
  const {services,calls}=publicSkill('陶瓷茶具');
  const unknown={productName:'私人新品-XNI_004',publicCategory:'陶瓷茶具',brief:'为保密供应商做详情页',kind:'detail'};
  const result=await selectImageSkill(unknown,services);
  assert.equal(result.source,'web');assert.deepEqual(calls,['陶瓷茶具 product detail photography SKILL.md']);
  const {services:noRead,calls:queries}=publicSkill();
  await selectImageSkill({...unknown,publicCategory:'id_9321'},noRead);
  assert.deepEqual(queries,['product detail photography SKILL.md']);
});
test('accepted skill reuse is scoped to category and kind, and current restrictions and revisions win',async()=>{
  const {services,calls}=publicSkill('jewelry');
  const input={productName:'珍珠项链'};
  const first=await selectImageSkill(input,services);
  const history={...services,acceptedMethods:[first]};
  const second=await selectImageSkill(input,history);
  assert.equal(second.discovery,'reused');assert.equal(second.revision,first.revision);assert.equal(calls.length,1);
  assert.equal((await selectImageSkill({...input,brief:'请上网再找一下'},history)).discovery,'hit');
  assert.equal((await selectImageSkill({...input,edits:['换成白底']},history)).discovery,'hit');
  assert.equal((await selectImageSkill({...input,kind:'detail'},history)).discovery,'hit');
  assert.equal((await selectImageSkill({...input,allowWeb:false,brief:'请联网找'},history)).discovery,'restricted');
  assert.equal((await selectImageSkill({...input,brief:'不要联网'},history)).source,'local');
  assert.equal(calls.length,4);
});
test('novel product nouns from verified public catalog titles or explicit public category can find specialist skills',async()=>{
  for (const input of [
    {productName:'十二孔中音陶笛 AC-R12',publicProductName:'【厂家直销】十二孔中音陶笛 AC-R12'},
    {brief:'在全网按商品品类：陶笛，查找主图摄影 skill'}
  ]) {
    const {calls,services}=publicSkill('陶笛','确认吹口、气道和指孔的方向。使用柔光还原原有颜色。');
    const result=await selectImageSkill(input,services);
    assert.deepEqual(calls,['陶笛 product photography SKILL.md']);assert.equal(result.source,'web');assert.match(result.reason,/陶笛/);
  }
  for(const input of [{productName:'陶笛 客户定制版 R121'}, {brief:'用资料的方式来生成。商品品类：陶笛'}, {brief:'请联网找 skill，商品品类：内部测试项目'}]){
    const {calls,services}=publicSkill('陶笛');
    await selectImageSkill(input,services);
    assert.deepEqual(calls,['product photography SKILL.md']);
  }
});

test('a template request looks up layout guidance without leaking customer copy or the selected SKU',async()=>{
 const {services,calls}=publicSkill('electronics','Use visual hierarchy for headline placement. Arbitrary raw copy.');
 const input={brief:'参考别的主图模板，标题：想听见雨声',productName:'蓝牙耳机 B123',kind:'main'};
 const method=await selectImageSkill(input,services);
 assert.equal(calls.length,1);
 assert.match(calls[0],/layout typography/);
 assert.doesNotMatch(calls[0],/雨声|B123/);
 assert.match(method.guidance,/标题与主体/);
 assert.doesNotMatch(method.guidance,/Arbitrary/);
 await selectImageSkill({...input,allowWeb:false},services);
 assert.equal(calls.length,1);
});
