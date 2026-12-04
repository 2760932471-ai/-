import test from 'node:test';
import assert from 'node:assert/strict';
import {mainImageLayout} from '../src/workforce/main-image-layout.js';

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
