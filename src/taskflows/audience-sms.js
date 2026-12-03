const counts={'一':1,'两':2,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10};
const countPattern='([一两二三四五六七八九十]+|[1-9]\\d*)';
// Keep the product modifier in “两版冬装营销短信”. Do not cross a second
// requested object as in “两份报告并写一条短信”.
const beforeChannel=new RegExp(countPattern+'\\s*(?:个版本(?:的)?|版|种|条|份|套)\\s*((?:(?!并|再|另|同时|以及|和|写|制作|报告|报表|海报|草稿|文案|版|份|条)[\\p{L}\\p{N} ·-]){0,28}?)短信','u');
const afterChannel=new RegExp('短信(?:草稿|文案|话术|准备|写|给我|做|的|共|各|要|分成|提供|[：:（(\\s])*'+countPattern+'\\s*(?:个版本|版|种|条|份|套)');
const variantPattern=/(?:第([一二两三四五六七八九十\d]+)|另(?:一(?:个)?)?|一(?:个)?)版(?:的?(?:风格|语气|口吻))?[：:\s]*(?:要|用|偏|更|请|写得|写成|稍微|走)*(正式|商务|专业|亲切|温和|温柔|轻松|友好|自然|简短|简洁)/g;

function numberOf(count){
 if(/^\d+$/.test(count))return Number(count);
 if(counts[count])return counts[count];
 const tens=count.match(/^([二三四五六七八九])?十([一二三四五六七八九])?$/);
 return tens?(counts[tens[1]]||1)*10+(counts[tens[2]]||0):1;
}

export function smsDraftRequest(text){
 const clauses=text.split(/[，,。；;\n]/).map(clause=>clause.trim()).filter(Boolean);
 for(const [index,clause] of clauses.entries()){
  if(!clause.includes('短信'))continue;
  let instructions=clause;
  for(const next of clauses.slice(index+1)){
   if(!/^(?:其中)?(?:第[一二两三四五六七八九十\d]+|另(?:一(?:个)?)?|一(?:个)?)版/.test(next))break;
   instructions+='，'+next;
  }
  if(!/草稿|文案|话术|拟|写|看看|先看|给我看|审阅|版本|版/.test(instructions))continue;
  const before=clause.match(beforeChannel);
  const count=before?.[1]||clause.match(afterChannel)?.[1];
  const styles={};
  let nextOrdinal=1,maxOrdinal=0;
  for(const match of instructions.matchAll(variantPattern)){
   const ordinal=match[1]?numberOf(match[1]):nextOrdinal;
   styles[ordinal]=match[2];
   nextOrdinal=ordinal+1;maxOrdinal=Math.max(ordinal,maxOrdinal);
  }
  const subject=before?.[2]||clause.match(/(?:撰写|写|拟定|起草)(?:一份|一版)?\s*([\p{L}\p{N}·-]{1,24}?)短信/u)?.[1]||'';
  const product=subject.trim().replace(/^(?:不同(?:风格)?的?|备选的?|关于|针对|面向|的)+/,'')
   .replace(/(?:的|营销|推广|邀约|触达|活动|上新|正式|亲切|专业|简洁)+$/,'').trim();
  return {count:Math.max(count?numberOf(count):1,maxOrdinal),product,styles};
 }
 return null;
}

export function smsRevisionTarget(text,nodes){
 const instruction=text.replace(/[“「"][^”」"]*[”」"]/g,'');
 if(/如果|假设|会怎样|会怎么样|怎么改|如何改|[吗么？?]|(?:不要|不必|不用|别|不)(?:再)?(?:修改|调整|动|改|重写)/.test(instruction))return null;
 const mention=instruction.match(/第\s*([一两二三四五六七八九十]|[1-9]\d*)\s*(?:版|条|份)/);
 if(!mention||!/改|调整|缩短|精简|重写|换成|替换为|(?:短|亲切|温和|正式|简短)(?:一?点|些)/.test(instruction))return null;
 const ordinal=counts[mention[1]]||Number(mention[1]);
 const node=nodes.find(n=>n.capability==='audience.sms_draft'&&n.deliverableKey==='audience.sms_draft:'+ordinal);
 if(!node||(!/短信|文案|话术/.test(text)&&nodes.some(n=>n.capability.startsWith('image.'))))return null;
 return node;
}

// Only the offer actually stated by the user is used; CRM tags are internal and
// are not language to address a customer with.
export function smsDraftText(request,ordinal,feedback=''){
 const product=request.product||'产品';
 feedback=feedback||request.smsDraftStyles?.[ordinal]||'';
 const replacement=feedback.match(/(?:正文|内容|文案|短信|第[一二两\d]+版)?(?:直接|全文)?(?:改为|改成|换成|替换为|使用)[：:\s]*[“「"]([^”」"]+)[”」"]/u);
 if(replacement)return replacement[1].trim();
 if(feedback&&/简短|短一点|短点|缩短|精简|简洁/.test(feedback))return ordinal===1?
  '您好，想了解'+product+'吗？可回复咨询。':'需要'+product+'的介绍吗？欢迎回复。';
 if(feedback&&/温和|亲切|温柔|轻松|友好|自然/.test(feedback))return ordinal===1?
  '你好呀，我们整理了'+product+'的介绍。你想了解时，随时回复就好。':
  '你好，挑选'+product+'时有什么想了解的吗？如果需要，我们很乐意帮忙。';
 if(feedback&&/正式|商务|专业/.test(feedback))return ordinal===1?
  '您好，现向您介绍'+product+'。如需进一步了解，请回复索取相关资料。':
  '您好，如需了解'+product+'的相关信息，请回复您关注的问题，我们将为您提供介绍。';
 if(feedback)return null;
 const opening=request.isLaunch?'我们新上了'+product:'想向您介绍一下'+product;
 const variants=[
  '您好，'+opening+'。如果您想了解详情，欢迎回复，我们可以发您一份介绍。',
  '您好，在挑选'+product+'时，您最关心什么？欢迎回复您的需求，我们可以据此整理相关信息。'
 ];
 return variants[ordinal-1]||null;
}
