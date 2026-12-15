import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import {createAgentReports} from '../src/browser/agent-reports.js';
import {navigationLabel} from '../src/browser/report-navigation.js';
import {reportEntries} from '../src/browser/report-sites.js';

test('the planner accepts only the supported date shortcuts and read-only pager labels',()=>{
 for(const label of ['近5天','近5日','昨天','昨日','前天','日期','统计日期','选择日期','日期筛选','时间范围',
   '本月','上月','下一屏','下页','下一页','近7天','近30日','统计周期','搜索排行'])
  assert.equal(navigationLabel(label),true,label);
 for(const label of ['5','1日','12月','日期范围','日期输入','近0天','近05天','近1000天','近5天之后',
   '日期筛选确认','昨天登录','昨日账号','日期支付','选择日期后提交','本月订单','上月导出',
   '下页删除','下一屏保存','下一屏 13812345678','选择日期 token','上月 123456','账户 · 统计日期'])
  assert.equal(navigationLabel(label),false,label);
});

test('date buttons must show a complete real date no later than today in China',t=>{
 let now=Date.UTC(2025,1,28,15,59,59);
 t.mock.method(Date,'now',()=>now);
 for(const label of ['2024-02-29','2024年2月29日','2024年02月09日','2025-02-28','2025年2月8日'])
  assert.equal(navigationLabel(label),true,label);
 for(const label of ['2025-03-01','2025年3月1日','2025-02-29','2024年2月30日','2024-02-00','2024-00-01',
   '2024年13月1日','0000-01-01','24-01-01','2024-2-01','2024/02/01','20240101','2024年2月',
   '2024-01-01日','2024年1月1','2024-01-01查看','市场2025-02-29','2024年1月1日账号','2024-01-01 12'])
  assert.equal(navigationLabel(label),false,label);
 now+=1000;
 assert.equal(navigationLabel('2025-03-01'),true);
 assert.equal(navigationLabel('2025年3月1日'),true);
 assert.equal(navigationLabel('2025-03-02'),false);
});

test('all three guided report readers recheck date labels and issue click-only controls',async()=>{
 for(const [site,entryUrl] of Object.entries(reportEntries)){
  const labels=['选择日期','近5天','2024-02-29','下页','下一屏'];
  const api=createAgentReports({enabled:s=>s===site,supervised:()=>true,openSession:async()=>({
   async open(){},async blocked(){return false;},async close(){},
   async localSnapshot(){
    return {condition:'ok',url:entryUrl,tables:[],controls:labels.map(label=>({ref:randomUUID(),label,actions:['click','fill']}))};
   }
  })});
  const read=()=>api.invoke('agent-browser-'+site+'-workbench_browser_snapshot',
   {sessionId:'date-filter',entryUrl},{supervised:true});
  const {structuredContent:{controls}}=await read();
  assert.deepEqual(controls.map(c=>c.label),labels);
  for(const c of controls)assert.deepEqual(c.actions,['click']);
  await api.close();
  labels.push('9999-12-31');
  await assert.rejects(read(),/入口或会话不可用/);
 }
});
