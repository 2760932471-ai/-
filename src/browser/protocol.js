const string={type:'string',minLength:1,maxLength:200};
const object=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
const snapshotSchema=object({sessionId:string,snapshotId:string,url:{type:'string',maxLength:2048},
 title:{type:'string',maxLength:160},text:{type:'string',maxLength:7000},observedAt:string,blocked:{type:'string',maxLength:200},
 market:object({category:{type:'string',maxLength:28},subject:{type:'string',enum:['店铺','宝贝','商品']},period:{type:'string',maxLength:8}},[]),
 section:{type:'array',maxItems:12,items:{type:'string',maxLength:48}},
 scopeHash:{type:'string',minLength:64,maxLength:64},
 biShops:{type:'array',maxItems:60,items:object({index:{type:'integer',minimum:1,maximum:9999},key:{type:'string',minLength:24,maxLength:24}},['index','key'])},
 scroll:object({filter:{type:'string',enum:['category','period']},contentHash:{type:'string',minLength:64,maxLength:64},contentRows:{type:'integer',minimum:1},more:{type:'boolean'},report:{type:'boolean'},truncated:{type:'boolean'},up:{type:'boolean'},down:{type:'boolean'},position:{type:'integer',minimum:0,maximum:10000000}},['up','down','position']),
 controls:{type:'array',maxItems:60,items:object({ref:string,label:{type:'string',maxLength:120},actions:{type:'array',items:{type:'string',enum:['click','fill','select']}}},['ref','label','actions'])},
 tables:{type:'array',maxItems:3,items:{type:'array',maxItems:30,items:{type:'array',maxItems:12,items:{type:'string',maxLength:120}}}}
},['sessionId','snapshotId','url','title','text','observedAt','blocked','controls','tables']);
export const browserTools=[
 {name:'workbench_browser_snapshot',description:'读取专用浏览器当前页面。使用节点配置的入口，仅收集可见资料。',
  inputSchema:object({sessionId:string,entryUrl:{type:'string',maxLength:2048},reviewMode:{type:'string',enum:['tmall','tmall_search']}},['sessionId'])},
 {name:'workbench_browser_action',description:'在已授权的查询控件中操作并回读页面。只支持节点管理员确认的无业务写入动作。',
  inputSchema:object({sessionId:string,snapshotId:string,commandId:string,
   action:{type:'string',enum:['click','fill','select','scroll']},ref:string,value:{type:'string',maxLength:500}},['sessionId','snapshotId','commandId','action'])}
 ].map(tool=>({...tool,outputSchema:snapshotSchema,annotations:{readOnlyHint:true,destructiveHint:false}}));
browserTools.push({name:'workbench_browser_release',description:'结束本次查询，释放任务专用标签页。',
 inputSchema:object({sessionId:string},['sessionId']),outputSchema:object({released:{type:'boolean'}},['released']),
 annotations:{readOnlyHint:true,destructiveHint:false}});
