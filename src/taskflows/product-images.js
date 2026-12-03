import {requestedImages,requestParts} from '../../public/goal-language.js';

const numerals='零一二三四五六七八九';
const productCount=/([0-9]+|[一二两三四五六七八九十]+)\s*(?:款|种(?:商品|产品)|个(?:商品|产品))/;
const numberedProduct=/第\s*([0-9]+|[一二两三四五六七八九十]+)\s*(?:款|个|种)/g;
const perProduct=/每(?:一)?款|每个商品|各(?:自)?(?:做|制作|画|出|要|生成|提供|设计|一张|1张)|分别|都(?:做|出|要|生成|制作)/;
const alternative=/第\s*[一二三四五六七八九十\d]+(?:款|个|种)?\s*(?:或者|还是|或)\s*第?\s*[一二三四五六七八九十\d]+(?:款|个|种)/;
export const imageChoiceQuestion='这张主图要用候选中的哪一款？请回复商品序号，例如“第二款”。';
export const imageCountQuestion='这次要给哪几款商品分别做主图？请提供商品序号或数量，例如“前两款”。';

function numberOf(value){
 if(/^\d+$/.test(value))return Number(value);
 const text=value.replace(/两/g,'二');
 if(text.includes('十')){
  const [tens,units]=text.split('十');
  return (tens?numerals.indexOf(tens):1)*10+(units?numerals.indexOf(units):0);
 }
 return numerals.indexOf(text);
}

// An ordinal refers to the candidate order the user saw, not an SKU or a
// permission to generate images. The caller decides whether the turn asks for work.
export function requestedProductOrdinals(text){
 const {requested}=requestParts(text);
 const clauses=requested.split('，');
 const imageClauses=clauses.filter(clause=>requestedImages(clause).includes('main'));
 const scope=imageClauses.length?imageClauses.join('，'):requested;
 let reference=scope;
 if(!productCount.test(reference)&&perProduct.test(scope))reference=requested;
 if(alternative.test(reference))return [];
 reference=reference.replace(/第([一二三四五六七八九十\d]+)([、和与及])第?([一二三四五六七八九十\d]+)(款|个|种)/g,'第$1$4$2第$3$4');
 const explicit=[...reference.matchAll(numberedProduct)].map(match=>numberOf(match[1])).filter(n=>n>0);
 if(explicit.length)return [...new Set(explicit)];
 if(!perProduct.test(scope)&&!/^(?:前|这)?\s*(?:[0-9]+|[一二两三四五六七八九十]+)\s*款$/.test(scope.trim()))return [];
 const count=numberOf(reference.match(productCount)?.[1]||'');
 // Plans are capped at 16 nodes; larger quantities cannot fit in one plan.
 if(count>16)throw Error('本次逐款交付的数量超过单个计划的步骤上限，请分批交付。');
 return count>0?Array.from({length:count},(_,i)=>i+1):[];
}

export function productImageQuestion(text){
 if(alternative.test(text))return /任选|随便选|你来选|你决定/.test(text)?null:imageChoiceQuestion;
 const clauses=requestParts(text).requested.split('，');
 return clauses.some(clause=>requestedImages(clause).includes('main')&&perProduct.test(clause))?imageCountQuestion:null;
}

export function discussesImageDesign(text){
 const {requested}=requestParts(text);
 if(!/图|海报|背景|色调|风格|暖色|冷色/.test(requested))return false;
 if(/如果可以的话|就请|就帮我|就直接|请直接/.test(requested))return false;
 const asks=/为什么|为何|怎么会|怎么样|会怎样|效果如何|会有什么|怎么做|怎么设计|如何(?:做|设计)|(?:哪种|什么)(?:构图|风格)|给点建议|有什么建议|好不好|合适吗|好看吗|需要.{0,15}吗/;
 const hypothetical=/(?:如果|假如|假设|要是).{0,65}(?:主图|背景|做图|暖色|冷色|色调|构图|换成|改成)/;
 const clauses=requested.split('，');
 const directive=/(?:请|给我|帮我|直接|现在|马上).{0,10}(?:制作|生成|出图|做|修改|调整|画)/;
 if(clauses.some(clause=>directive.test(clause)&&!asks.test(clause)&&!hypothetical.test(clause)))return false;
 return asks.test(requested)||hypothetical.test(requested);
}
