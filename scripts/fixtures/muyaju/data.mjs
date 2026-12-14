// All names, dates, SKUs, quotations and figures below are synthetic. This
// file is not imported by the production server or any connector.
export const sampleBrief='【演示数据】只用本次附件，按慕雅居选品流程，在 99–199 元里评估手持花洒新品。结合市场趋势、市场竞争、关键词需求、产品款式和消费者洞察，对照我方 SKU 选一个值得先打样的方向。列明证据、取舍与采购待核事项，产品资料确认后再做产品策划。';
export const caseLabel='演示数据 · 无真实店铺或账号';
export const period='2026-11-24至2026-11-30';
export const prior='2026-11-17至2026-11-23';
export const sampleFacts={
 productName:'可拆面盖手持花洒',sku:'M11',confirmed:true,channel:'天猫移动端商品介绍样稿',
 source:'模拟采购回执 MYJ-11 · 仅用于演示',
 audience:'希望能定期清洁花洒内侧的家庭',
 facts:['象牙白手持花洒','拆下后可冲洗内侧','单头装，不含软管和支架','单一出水模式','复装后需检查密封','面盖可拆','手持花洒 / 单头装']
};
export const estimate={retail:139,landed:58,shipping:9,channel:7,returns:6,marketing:23,required:25};
export const estimateBalance=(budget=estimate)=>Math.round(100*(budget.retail-budget.landed-budget.shipping-budget.channel-budget.returns-budget.marketing))/100;
export function caseFiles({units=84,secondUnits=units,secondPeriod=period,secondSku='A17',secondUnit='件',secondProduct='面盖可拆手持花洒',price=139,
 otherUnits=96,singleChannel=false,orphan=false}={}){
 const files={
  '达摩盘 · 热销新品':[
   ['商品名称','SKU','统计周期','售价','销量','计量单位','上架日期'],
   ['全套恒温花洒','X90',period,799,921,'件','2026-11-01'],
   ['厨房水龙头','Y10',period,149,680,'件','2026-11-04'],
   ['面盖可拆手持花洒','A17',period,price,units,'件','2026-11-11'],
   ['三挡手持花洒','B26',period,119,otherUnits,'件','2026-11-08'],
   ['面盖可拆手持花洒','A17',prior,price,60,'件','2026-11-11'],
   ['三挡手持花洒','B26',prior,119,94,'件','2026-11-08']
  ],
  '生意参谋 · 商品成交':[
   ['商品名称','SKU','统计周期','售价','销量','计量单位'],
   [secondProduct,secondSku,secondPeriod,price,secondUnits,secondUnit],
   ['三挡手持花洒','B26',period,119,otherUnits,'件']
  ],
  '生意参谋 · 搜索词':[
   ['搜索词','统计周期','搜索人数'],
   ['可拆洗花洒',period,560],['三挡花洒',period,920]
  ],
  '边界 BI · 竞店上新':[
   ['店铺','商品名称','归属','SKU','售价','上架日期','功能','包装'],
   ['演示甲店','面盖可拆手持花洒','竞品','A17',price,'2026-11-11','面盖可拆','单头'],
   ['演示乙店','三挡手持花洒','竞品','B26',119,'2026-11-08','三挡切换','单头']
  ],
  '本店 · 在售规格':[
   ['店铺','商品名称','归属','SKU','售价','功能','包装','面盖'],
   ['演示自营店','三挡手持花洒',orphan?'竞品':'本店','M10',109,'三挡切换','单头','固定']
  ],
  '天猫 · 评价与问答':[
   ['商品名称','归属','SKU','日期','评价内容','问大家'],
   ...[
    ['2026-11-21','用久了想洗里面，面盖打不开。',''],
    ['2026-11-24','接口接得上，三个挡都试过了。',''],
    ['2026-11-25','小孔有水垢，想拆下来冲洗。',''],
    ['2026-11-26','洗头喜欢切到柔一点的挡位。',''],
    ['2026-11-27','用久了想洗里面，面盖打不开。',''],
    ['2026-11-28','我家水压低，出水有点弱。',''],
    ['2026-11-29','','面盖可以自己打开清洗吗？'],
    ['2026-11-30','','原来的软管能接吗？']
   ].map(row=>['三挡手持花洒',orphan?'竞品':'本店','M10',...row])
  ]
 };
 if(singleChannel)delete files['生意参谋 · 商品成交'];
 return Object.entries(files).map(([name,rows])=>({
  name:name+'（模拟）.csv',mime:'text/csv',
  csv:rows.map(row=>row.map(cell=>String(cell).includes(',')?'"'+String(cell).replaceAll('"','""')+'"':cell).join(',')).join('\n')
 }));
}
export const asUploads=files=>files.map(({name,mime,csv})=>({name,mime,base64:Buffer.from(csv).toString('base64')}));
