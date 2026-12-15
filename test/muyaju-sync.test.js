import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectionOwnerId} from '../public/employee-categories.js';
import {createMuyajuSync} from '../src/muyaju-sync.js';
import {initialReportGoal} from '../public/deliberation.js';

test('opt-in startup sync requires the same bound workspace, three live approved sites and a model',async()=>{
 const space={id:'s1',name:'慕雅居',employeeBindings:[selectionOwnerId]};
 const sites=['dmp','sycm','bi'].map(site=>({id:'agent-browser-'+site,ready:true,monitored:true,supervised:true}));
 const state={modelReady:true,settings:{revision:1,maxCalls:24}},records=[];
 const platform={reportSyncSources:()=>sites,flows:{view:()=>state},async create(task){records.push(task);}};
 const now=Date.parse('2026-12-15T16:01:00.000Z');
 const join=createMuyajuSync(space.id,()=>{},()=>now);
 for(const invalid of [null,{...space,id:'s2'},{...space,employeeBindings:[]},{...space,name:'另一空间'}])
  await join(invalid,platform);
 for(const field of ['monitored','supervised','ready','loginRequired']){
  sites[2][field]=field==='loginRequired';
  await join(space,platform);
  sites[2][field]=!sites[2][field];
 }
 state.modelReady=false;
 await join(space,platform);
 state.modelReady=true;
 state.settings.revision=2;
 await join(space,platform);
 assert.equal(records.length,0);
 state.settings.monitorReports=true;
 await Promise.all([join(space,platform),join(space,platform)]);
 assert.deepEqual(records,[{requestId:'muyaju-initial-2026-12-16',executionMode:'flow',text:initialReportGoal}]);
 await createMuyajuSync(space.id,()=>{},()=>now+1000)(space,platform);
 assert.deepEqual(records[0],records[1]);
});
