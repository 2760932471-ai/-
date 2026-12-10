import assert from 'node:assert/strict';
import test from 'node:test';
import {derivedDefinitions,prepareDerived,registerDerived,runDerived} from '../src/taskflows/derived-method.js';

const volume = {
  alias:'calc_carton_volume', name:'纸箱体积（立方厘米）', inputs:['length','width','height'],
  expression:{op:'multiply',args:[{input:'height'},{op:'multiply',args:[{input:'width'},{input:'length'}]}]},
  examples:[{inputs:{length:1,width:2,height:3},expected:6},{inputs:{length:2,width:2,height:3},expected:12}]
};

test('a generated calculation can be restored and used on previously unseen input',()=>{
  const data = {};
  const entries = prepareDerived([volume]);
  assert.equal(entries.length,1);
  registerDerived(data,entries);
  registerDerived(data,prepareDerived([{...volume, inputs:[...volume.inputs].reverse()}]));
  const restored = derivedDefinitions(JSON.parse(JSON.stringify(data)));
  assert.equal(restored.length,1);
  assert.equal(runDerived(restored[0],{height:3,width:4,length:5}).structuredContent.value,60);
  assert.throws(()=>runDerived(restored[0],{height:3,width:4}));
  assert.throws(()=>runDerived(restored[0],{height:3,width:4,length:NaN}));
});

test('unsupported operations, an incorrect example or an undefined quotient cannot become verified results',()=>{
  const op = (operator)=>({op:operator,args:[{input:'a'},{input:'b'}]});
  const recipe = {alias:'calc_quotient', name:'比值',inputs:['a','b'],expression:op('divide'),
    examples:[{inputs:{a:5,b:5},expected:1},{inputs:{a:4,b:2},expected:2}]};
  assert.equal(prepareDerived([{...recipe,expression:op('fetch')}]).length,0);
  assert.equal(prepareDerived([{...recipe,examples:[recipe.examples[0],{inputs:{a:8,b:2},expected:3}]}]).length,0);
  const [{definition}] = prepareDerived([recipe]);
  assert.throws(()=>runDerived(definition,{a:2,b:0}),/分母/);
});
