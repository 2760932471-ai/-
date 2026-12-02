import test from 'node:test';
import assert from 'node:assert/strict';
import {flowTemplateToolInput} from '../public/flows.js';

const mcp={id:'connector_tool_search',connectorId:'search-service',revision:8,inputSchema:{type:'object',required:['query'],properties:{query:{type:'string'}}}};
test('MCP flow parameters preserve an object and pin the current connector revision',()=>{
 assert.deepEqual(flowTemplateToolInput(mcp,'{"query":"带来源的采购交期","limit":3}'),{connectorRevision:8,toolInput:{query:'带来源的采购交期',limit:3}});
});
test('malformed JSON and scalar or array parameters are rejected before saving a template',()=>{
 for(const raw of ['{query:1}','[]','null','"text"','15','true'])assert.throws(()=>flowTemplateToolInput(mcp,raw),/JSON 对象/);
 assert.throws(()=>flowTemplateToolInput(mcp,' '.repeat(64001)),/64 KB/);
});
test('HTTP connector steps bind only a revision and never send a plan-authored fact override',()=>{
 assert.deepEqual(flowTemplateToolInput({...mcp,id:'external_report'},'{"facts":{"price":1}}'),{connectorRevision:8});
 assert.deepEqual(flowTemplateToolInput({id:'analysis.reason'},'{"query":"ignored"}'),{});
});
