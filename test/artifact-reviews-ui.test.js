import test from 'node:test';
import assert from 'node:assert/strict';
import {artifactReviewState,currentDeliveryFiles,createArtifactReviews} from '../public/artifact-reviews.js';

const file={id:'delivery',version:3,artifactRevision:2,status:'draft',title:'客户反馈报告'};
const goal=()=>({id:'goal',version:3,stage:'review',artifacts:[{...file}]});

test('file review excludes superseded, reference and old-version files from required delivery counts',()=>{
 const g=goal();g.artifacts.push({...file,id:'reference',requiredForAcceptance:false},{...file,id:'discussion',origin:'discussion_skill'},
  {...file,id:'old',version:2},{...file,id:'replaced',status:'superseded'});
 assert.deepEqual(currentDeliveryFiles(g).map(item=>item.id),['delivery']);
 assert.equal(artifactReviewState(g,g.artifacts[1]).canReview,false);
 assert.equal(artifactReviewState(g,g.artifacts[3]).label,'历史版本');
 assert.equal(artifactReviewState(g,g.artifacts[4]).canReview,false);
});

test('only the produced draft can be reviewed; pending rework and a completed task cannot be accepted again',()=>{
 const g=goal();
 assert.equal(artifactReviewState(g,file).canReview,true);
 assert.equal(artifactReviewState(g,{...file,status:'revision_requested'}).canReview,false);
 assert.equal(artifactReviewState({...g,stage:'completed'},file).canReview,false);
 assert.equal(artifactReviewState({...g,paused:true},file).canReview,false);
 assert.equal(artifactReviewState({...g,stage:'draft'},file).canReview,false);
 assert.equal(artifactReviewState({...g,stage:'draft',flow:{nodes:[{status:'succeeded',artifactIds:['delivery']}]}},file).canReview,true);
});

test('rendered review binds task and artifact revisions, escapes feedback and never equates file passes with task completion',t=>{
 const previous=globalThis.document;globalThis.document={addEventListener(){}};t.after(()=>{globalThis.document=previous;});
 const esc=value=>String(value??'').replace(/[<>"&]/g,c=>({'<':'&lt;','>':'&gt;','"':'&quot;','&':'&amp;'}[c]));
 const ui=createArtifactReviews({state:{goals:[]},esc,act(){},toast(){}}),g=goal();
 const html=ui.controls(g,file);
 assert.match(html,/data-review-version="3"/);assert.match(html,/data-review-revision="2"/);
 assert.match(html,/通过此文件/);assert.match(html,/要求修改/);
 const rework=ui.controls(g,{...file,status:'revision_requested',review:{reason:'修复 <script>错误<\/script>'}});
 assert.doesNotMatch(rework,/<script>|data-artifact-review=/);assert.match(rework,/&lt;script&gt;/);assert.match(rework,/新版本生成后/);
 g.artifacts[0].status='accepted';g.deliveryReview={status:'blocked',blockers:['还有节点未完成']};
 assert.match(ui.summary(g),/整体复核需要处理/);assert.match(ui.summary(g),/还有节点未完成/);assert.doesNotMatch(ui.summary(g),/全部交付已验收/);
});

test('delivery list keeps the latest requested revision visible while its replacement is being produced',t=>{
 const previous=globalThis.document;globalThis.document={addEventListener(){}};t.after(()=>{globalThis.document=previous;});
 const g=goal();g.stage='draft';
 const withdrawn={...file,status:'superseded',deliveryKey:'writing:0',review:{decision:'revise',reason:'补充依据'}};
 const accepted={...file,id:'other',status:'accepted',deliveryKey:'research:0'};
 g.artifacts=[withdrawn,accepted];
 const ui=createArtifactReviews({state:{goals:[g]},esc:String,act(){},toast(){}});
 assert.equal(artifactReviewState(g,withdrawn).canReview,false);
 assert.deepEqual(ui.progress(g),{passed:1,total:2,label:'部分文件待修改'});
 assert.match(ui.listing(g),/补充依据/);
 assert.doesNotMatch(ui.detail(g,withdrawn),/data-artifact-review="accept"/);
 const replacement={...file,id:'replacement',artifactRevision:3,deliveryKey:'writing:0'};
 g.artifacts.push(replacement);
 assert.equal(artifactReviewState(g,withdrawn).label,'历史版本');
 assert.deepEqual(ui.progress(g),{passed:1,total:2,label:'待逐份验收'});
 assert.match(ui.listing(g),/历史版本/);
});
