import {deliveryFiles} from './deliveries.js';

// Final acceptance reads the user's deliverable list independently of the compiled graph.
// A successful sibling using the same capability cannot discharge this requirement.
export function deliveryCoverageIssues(goal,requirements){
 const issues=[],usedFiles=new Set(),imageJobs=new Set(),draftBodies=new Set();
 const skuByOrdinal=new Map(),ordinalBySku=new Map();
 for(const requirement of requirements.filter(req=>req.deliverableKey)){
  const matched=goal.flow.nodes.filter(n=>n.capability===requirement.capability&&n.deliverableKey===requirement.deliverableKey);
  const node=matched[0];
  if(matched.length!==1||node.status!=='succeeded'){
   issues.push('尚未独立完成「'+requirement.title+'」');continue;
  }
  const image=node.capability.startsWith('image.');
  const files=deliveryFiles(goal,node).filter(file=>image?file.imageJobId&&file.imageJobId===node.imageJobId:
   file.deliverableKey===requirement.deliverableKey&&file.body?.trim()&&!file.partial);
  const file=files[0];
  if(files.length!==1||usedFiles.has(file.id)||image&&imageJobs.has(file.imageJobId)){
   issues.push('「'+requirement.title+'」需要一份独立的本轮文件');continue;
  }
  usedFiles.add(file.id);
  if(image)imageJobs.add(file.imageJobId);
  const sku=image?node.preparation?.candidate?.sku:file.sku;
  const ordinal=requirement.productOrdinal,expectedSku=requirement.productSku||node.productSku;
  if((ordinal&&(!sku||node.productOrdinal!==ordinal))||(expectedSku&&sku!==expectedSku)||(file.sku&&file.sku!==sku)){
   issues.push('「'+requirement.title+'」的文件与指定商品不一致');
  }
  if(ordinal&&sku){
   if((ordinalBySku.has(sku)&&ordinalBySku.get(sku)!==ordinal)||(skuByOrdinal.has(ordinal)&&skuByOrdinal.get(ordinal)!==sku)){
    issues.push('「'+requirement.title+'」的商品序号与其他交付的 SKU 绑定冲突');
   }
   ordinalBySku.set(sku,ordinal);skuByOrdinal.set(ordinal,sku);
  }
  if(node.capability==='audience.sms_draft'){
   const body=file.body.trim();
   if(draftBodies.has(body))issues.push('「'+requirement.title+'」与另一版短信内容相同');
   draftBodies.add(body);
  }
 }
 return issues;
}
