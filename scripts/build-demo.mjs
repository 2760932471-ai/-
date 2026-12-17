import {Script} from 'node:vm';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const read=file=>readFile(new URL(file,root),'utf8');
function moduleBundle(name,source,prelude=''){
 const names=[...source.matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map(m=>m[1]);
 return `const ${name}=(()=>{\n${prelude}\n${source.replace(/^import .*;\n/gm,'').replace(/^export /gm,'')}\nreturn {${names.join(',')}};\n})();`;
}
// The browser runs the same goal contracts, planning checks and assignment code as
// the server. Bind their real named imports so new runtime dependencies cannot
// silently become undefined only in the downloadable preview.
// The offline UI shares the same task and model routes. Bind the current
// pure planning modules too, without enabling network or paid providers.
const skillDependencies=['agent-runtime','report-routing','research-plan','muyaju-process','consumer-evidence','selection-signals','selection-measures','selection-subject','selection-analysis','selection-decisions','research-review','analysis-methods','selection-opportunity','product-planning','report-monitor','report-collection','report-decision','browser-agent'].map(name=>'src/workforce/'+name+'.js');
const methodDependencies=['evidence-chain','method-memory','method-search','derived-method','method-state','pilot-scheduler',
 'capability-contracts','method-planner','method-executor','method-review','exploration-runtime','exploration-delivery']
 .map(name=>'src/taskflows/'+name+'.js');
const planningModules={
 'public/runtime-panel.js':'previewRuntimePanel',
 'public/model-routing.js':'previewModelRouting',
 'public/discussion.js':'previewDiscussionUI',
 ...Object.fromEntries([...skillDependencies,...methodDependencies].map(file=>[file,'preview_'+file.split('/').pop().slice(0,-3).replaceAll('-','_')])),
 'src/knowledge-embedding.js':"({embeddingConfiguration:()=>({configured:false}),embedTexts:async()=>{throw new Error('静态预览不能调用 Embedding')}})",
 'public/cdp-conditions.js':'previewCdpConditions',
 'public/cdp-preview-rules.js':'previewCdpRules',
 'src/browser-connection.js':'previewBrowserConnection',
 'src/taskflows/cdp-preview.js':'previewCdpIntent',
 'src/taskflows/cdp-browser-run.js':'previewCdpBrowserRun',
 'src/taskflows/audience-sms.js':'previewAudienceSms',
 'src/taskflows/failure.js':'previewFlowFailure',
 'src/taskflows/product-images.js':'previewProductImages',
 'src/taskflows/delivery-coverage.js':'previewDeliveryCoverage',
 'src/taskflows/read-sources.js':'previewReadSources',
 'src/taskflows/image-amendments.js':'previewImageAmendments',
 'public/business-csv.js':'previewBusinessCsv',
 'public/task-attachment-limits.js':'previewAttachmentLimits',
 'public/task-attachment-content.js':'previewAttachmentContent',
 'public/task-attachment-context.js':'previewAttachmentContext',
 'public/task-attachment-ui.js':'previewAttachmentUI',
 'public/flows.js':'previewFlowsUI',
 'public/evidence-chain.js':'previewEvidenceChain',
 'public/selection-design.js':'previewSelectionDesign',
 'public/selection-customer.js':'previewSelectionCustomer',
 'public/selection-layout.js':'previewSelectionLayout',
 'public/selection-pdf.js':'previewSelectionPdf',
 'public/selection-visuals.js':'previewSelectionVisuals',
 'public/selection-report.js':'previewSelectionReport',
 'public/skill-library.js':'previewSkillLibrary',
 'public/office-export.js':'previewOfficeExport',
 'src/agents/builtins.js':'previewBuiltins',
 'src/goals.js':'previewGoals',
 'src/workforce/role-design.js':'previewRoleDesign',
 'src/taskflows/discussion-skills.js':'previewDiscussionSkills',
 'public/workforce.js':'previewWorkforceUI',
 'public/employee-categories.js':'previewEmployeeCategories',
 'public/employee-code.js':'previewEmployeeCode',
 'public/employee-experiences.js':'previewEmployeeExperiences',
 'public/operation-effects.js':'previewOperationEffects',
 'public/initiative.js':'previewInitiativeUI',
 'public/operations.js':'previewOperations',
 'public/connectors.js':'previewConnectorsUI',
 'public/selection-example.js':'previewSelectionExample',
 'public/selection-brief.js':'previewSelectionBrief',
 'public/selection-mode.js':'previewSelectionMode',
 'public/artifact-reviews.js':'previewArtifactReviewsUI',
 'public/knowledge-library.js':'previewKnowledgeLibrary',
 'public/knowledge.js':'previewKnowledgeUI',
 'src/artifact-reviews.js':'previewArtifactReviews',
 'src/connectors-mcp.js':'previewConnectorMcp',
 'src/connectors.js':'previewConnectors',
 'src/taskflow-templates.js':'previewFlowTemplates',
 'src/knowledge-import.js':'previewKnowledgeImport',
 'src/task-attachment-pdf.js':'({readPdfAttachment:undefined})',
 'src/workforce/catalog.js':'previewCatalog',
 'src/workforce/content.js':'previewContent',
 'src/workforce/conversation.js':'previewConversation',
 'src/workforce/employees.js':'previewEmployees',
 'src/workforce/experience.js':'previewExperience',
 'src/workforce/experience-use.js':'previewExperienceUse',
 'src/workforce/experience-knowledge.js':'previewExperienceKnowledge',
 'src/workforce/experience-queue.js':'previewExperienceQueue',
 'src/workforce/experience-management.js':'previewExperienceManagement',
 'src/workforce/experience-distill.js':'previewExperienceDistill',
 'src/workforce/experience-analytics.js':'previewExperienceAnalytics',
 'src/workforce/external.js':'previewExternal',
 'src/workforce/general-skills.js':'previewGeneralSkills',
 'src/workforce/main-image-layout.js':'previewImageLayout',
 'src/workforce/method-library.js':'previewMethodLibrary',
 'src/workforce/guide-steps.js':'previewGuideSteps',
 'src/workforce/capability-method.js':'previewCapabilityMethod',
 'src/workforce/sourcing-skill-routing.js':'previewSourcingSkillRouter',
 'src/workforce/analysis-skill-routing.js':'previewAnalysisSkillRouter',
 'src/workforce/image-skill-routing.js':'previewImageSkillRouter',
 'src/workforce/public-skill-methods.js':'previewPublicSkillMethods',
 'src/public-web-transport.js':'previewPublicWebURL',
 'src/initiative/evidence.js':'previewInitiativeEvidence',
 'src/initiative/connector-evidence.js':'previewInitiativeConnectorEvidence',
 'src/initiative/reasoning.js':'previewInitiativeReasoning',
 'src/initiative/manager.js':'previewInitiativeManager',
 'src/workforce/matching.js':'previewMatching',
 'src/workforce/planning.js':'previewPlanning',
 'src/workforce/runtime.js':'previewEmployeeRuntime',
 'src/workforce/starter-skills.js':'previewStarter',
 'src/workforce/team.js':'previewTeam',
 'src/taskflows/audience.js':'previewAudience',
 'src/taskflows/inquiry.js':'previewFlowInquiry',
 'src/taskflows/acceptance.js':'previewFlowAcceptance',
 'src/taskflows/brief.js':'previewFlowBrief',
 'src/taskflows/review.js':'previewDeliveryReview',
 'public/market-comparison.js':'previewMarketComparison',
 'public/goal-language.js':'previewGoalLanguage',
 'public/offer-photos.js':'previewOfferPhotos',
 'public/offer-cards.js':'previewOfferCards',
 'public/deliberation.js':'previewDeliberationSelection',
 'src/taskflows/decision-frame.js':'previewDecisionFrame',
 'src/taskflows/deliberation.js':'previewSupervisorDeliberation',
 'src/taskflows/deliberation-runtime.js':'previewDecisionReview',
 'public/image-routing.js':'previewImageRouting',
 'public/images.js':'previewImagesUI',
 'public/sourcing.js':'previewSourcing',
 'public/pick-browser.js':'previewPickBrowser',
 'src/sources.js':'previewSources',
 'src/knowledge-retrieval.js':'previewKnowledgeRetrieval',
 'src/knowledge.js':'previewKnowledge',
 'src/workforce/content-preparation.js':'previewContentPreparation',
 'src/workforce/skills.js':'previewSkills',
 'src/workforce/commerce.js':'previewCommerce',
 'src/workforce/model.js':'previewModel',
 'src/workforce/routing-catalog.js':'previewRoutingCatalog',
 'src/workforce/research.js':'previewResearch',
 'src/taskflows/catalog.js':'previewFlowCatalog',
 'src/taskflows/study-sources.js':'previewStudySources',
 'src/taskflows/decision-study.js':'previewDecisionStudy',
 'src/taskflows/market-study.js':'previewMarketStudy',
 'src/taskflows/offer-review.js':'previewOfferReview',
 'src/taskflows/contract.js':'previewFlowContract',
 'src/runtime/collaboration.js':'previewCollaboration',
 'src/runtime/growth.js':'previewGrowth',
 'src/runtime/outcomes.js':'previewOutcomes',
 'src/runtime/api.js':'previewRuntimeAPI',
 'src/runtime/mission.js':'previewMission',
 'src/runtime/revisions.js':'previewRevisions',
 'src/taskflows/deliveries.js':'previewFlowDeliveries',
 'src/taskflows/planner.js':'previewFlowPlanner',
 'public/research-progress.js':'previewResearchProgress',
 'src/taskflows/business-memory.js':'previewBusinessMemory',
 'src/taskflows/commission.js':'previewCommission',
 'src/taskflows/employee-proposal.js':'previewEmployeeProposal',
 'src/taskflows/capability-growth.js':'previewCapabilityGrowth',
 'src/taskflows/goal-supervision.js':'previewGoalSupervision',
 'src/taskflows/selection-dispatch.js':'previewSelectionDispatch',
 'src/taskflows/memory.js':'previewFlowMemory',
 'src/taskflows/decision.js':'previewDecision',
 'src/taskflows/manager.js':'previewFlowManager',
 // The static preview has neither a Chrome grant nor workspace SQLite.
 'src/taskflows/report-handoff.js':'({monitoredNode:()=>false,retireReviews(){},finishReportStudy(){throw Error("请在工作台服务中使用已保存的报表。")},stageReport(){throw Error("请在工作台服务中查看已保存的分站记录。")}})',
 'src/workforce/report-checkpoints.js':'({reportCheckpoint(){throw Error("请在工作台服务中核实报表断点。")}})',
 'src/workforce/report-research.js':'({createResearchCheck(){throw Error("请在工作台服务中核对报表。")},researchMode(){throw Error("请在工作台服务中核对报表。")}})',
 'src/workforce/selection-paging.js':'({rankingPosition:()=>({})})',
 'src/workforce/selection-guide.js':'({rankingContext(){return undefined},allowListingDetail(){return false},createSelectionGuide(){throw Error("请在工作台服务中核对选品报表。")},selectionScopeNote(){return ""}})',
 'src/workforce/report-sync.js':'({createReportSync(){throw Error("请在工作台服务中同步报表。")},recentReportDays(){throw Error("请在工作台服务中同步报表。")}})',
 'src/taskflows/offer-search.js':'({searchPublicOffers:async()=>[],fetchOfferDetail:async()=>null})',
 'node:crypto':'({randomUUID:previewUUID,createHash:previewCreateHash})',
};
function bindPreviewImport(file,names,specifier){
 const path=specifier.startsWith('.')?new URL(specifier,new URL(file,root)).href.slice(root.href.length):specifier;
 if(!Object.hasOwn(planningModules,path))throw new Error('Missing preview dependency '+path+' for '+file);
 return 'const {'+names.replace(/\s+as\s+/g,':')+'}='+planningModules[path]+';';
}
async function planningBundle(file){
 const code=await read(file);
 const bound=code.replace(/^import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"];?/gm,(_,names,specifier)=>bindPreviewImport(file,names,specifier));
 if(/^import\b/m.test(bound))throw new Error('Unsupported preview import in '+file);
 return moduleBundle(planningModules[file],bound);
}
const builtins=moduleBundle('previewBuiltins',await read('src/agents/builtins.js'));
const goals=moduleBundle('previewGoals',await read('src/goals.js'),'const goalUUID=previewUUID;');
const registrySource=await read('src/agents/registry.js');
// Keep production configuration/output validators; omit server DNS, credentials and HTTP transport.
const registry=moduleBundle('previewRegistry',registrySource.slice(registrySource.indexOf('export function validateConfig'),registrySource.indexOf('function publicAddress'))+registrySource.slice(registrySource.indexOf('export function validateOutput'),registrySource.indexOf('export async function invokeAgent'))+`
export function defaultConfigs(){return structuredClone(seeds);}
export async function invokeAgent(config,input){if(!config.enabled)throw new Error('Agent已停用');if(config.adapter!=='builtin')throw new Error('外部Agent需要运行完整后端；免安装预览不会发送网络请求');return validateOutput(await builtins[config.id](input,config));}
`,"const {builtins,seeds}=previewBuiltins;const process={env:{}};const isIP=s=>s.includes(':')?6:/^\\d+(?:\\.\\d+){3}$/.test(s)?4:0;");
const catalog=moduleBundle('previewCatalog',await read('src/workforce/catalog.js'));
const previewCdpConditionsModule=await planningBundle('public/cdp-conditions.js');
const previewCdpRulesModule=await planningBundle('public/cdp-preview-rules.js');
const previewBrowserConnectionModule=await planningBundle('src/browser-connection.js');
const previewCdpIntentModule=await planningBundle('src/taskflows/cdp-preview.js');
const previewCdpBrowserRunModule=await planningBundle('src/taskflows/cdp-browser-run.js');
const previewAudienceSmsModule=await planningBundle('src/taskflows/audience-sms.js');
const previewFlowFailureModule=await planningBundle('src/taskflows/failure.js');
const previewProductImagesModule=await planningBundle('src/taskflows/product-images.js');
const previewDeliveryCoverageModule=await planningBundle('src/taskflows/delivery-coverage.js');
const previewReadSourcesModule=await planningBundle('src/taskflows/read-sources.js');
const previewImageAmendmentsModule=await planningBundle('src/taskflows/image-amendments.js');
const businessCsv=await planningBundle('public/business-csv.js');
const attachmentLimits=await planningBundle('public/task-attachment-limits.js');
const attachmentContent=await planningBundle('public/task-attachment-content.js');
const attachmentContext=await planningBundle('public/task-attachment-context.js');
const attachmentUI=await planningBundle('public/task-attachment-ui.js');
const experienceUse=await planningBundle('src/workforce/experience-use.js');
const experienceKnowledge=await planningBundle('src/workforce/experience-knowledge.js');
const experienceQueue=await planningBundle('src/workforce/experience-queue.js');
const experience=await planningBundle('src/workforce/experience.js');
const experienceManagement=await planningBundle('src/workforce/experience-management.js');
const experienceDistill=await planningBundle('src/workforce/experience-distill.js');
const experienceAnalytics=await planningBundle('src/workforce/experience-analytics.js');
const employeeExperiences=await planningBundle('public/employee-experiences.js');
const operationEffects=await planningBundle('public/operation-effects.js');
const initiativeUI=await planningBundle('public/initiative.js');
const operations=await planningBundle('public/operations.js');
const connectorsUI=await planningBundle('public/connectors.js');
const selectionExampleModule=await planningBundle('public/selection-example.js');
const selectionBriefModule=await planningBundle('public/selection-brief.js');
const selectionMode=await planningBundle('public/selection-mode.js');
const artifactReviewsUI=await planningBundle('public/artifact-reviews.js');
const artifactReviews=await planningBundle('src/artifact-reviews.js');
const knowledgeLibrary=await planningBundle('public/knowledge-library.js');
const knowledgeImport=await planningBundle('src/knowledge-import.js');
const generalSkills=await planningBundle('src/workforce/general-skills.js');
const commerce=await planningBundle('src/workforce/commerce.js');
const external=moduleBundle('previewExternal',await read('src/workforce/external.js'),'const process={env:{}};');
const starter=await planningBundle('src/workforce/starter-skills.js');
const conversation=moduleBundle('previewConversation',await read('src/workforce/conversation.js'));
const discussionUI=await planningBundle('public/discussion.js');
const marketComparison=await planningBundle('public/market-comparison.js');
const deliveryReview=await planningBundle('src/taskflows/review.js');
const flowBrief=await planningBundle('src/taskflows/brief.js');
const flowAcceptance=await planningBundle('src/taskflows/acceptance.js');
const flowInquiry=await planningBundle('src/taskflows/inquiry.js');
const goalLanguage=await planningBundle('public/goal-language.js');
const contentPreparation=await planningBundle('src/workforce/content-preparation.js');
const production=moduleBundle('previewProduction',await read('src/workforce/production.js'),'const {imageOutputs,prepareContent,mainImageDescription}=previewContentPreparation;const {ensureArtifactReviews}=previewArtifactReviews;');
const content=moduleBundle('previewContent',await read('src/workforce/content.js'),'const {reviewText}=previewDeliveryReview;const {normalizeChannel,placeholderFact}=previewContentPreparation;');
const selectsUI=moduleBundle('previewSelects',await read('public/selects.js'));
const contentUI=moduleBundle('previewContentUI',await read('public/content.js'));
const skills=await planningBundle('src/workforce/skills.js');
const roleDesign=await planningBundle('src/workforce/role-design.js');
const employeeCategoriesModule=await planningBundle('public/employee-categories.js');
const employeeCodeModule=await planningBundle('public/employee-code.js');
const employees=await planningBundle('src/workforce/employees.js');
const routingCatalog=await planningBundle('src/workforce/routing-catalog.js');
const modelSource=await read('src/workforce/model.js');
const model=moduleBundle('previewModel',modelSource.slice(modelSource.indexOf('export function validateModel'),modelSource.indexOf('export async function callModel'))+`export async function callModel(){throw new Error('静态预览不能调用模型，请运行完整后端并配置连接');}`,'const {modelRoles}=previewModelRouting;const {policyCandidates}=previewRoutingCatalog;const process={env:{}};const codexEnvironment=()=>({enabled:false,sdkInstalled:false,host:"静态预览"});');
const runtime=await planningBundle('src/workforce/runtime.js');
const planning=await planningBundle('src/workforce/planning.js');
const planningUI=moduleBundle('previewPlanningUI',await read('public/planning.js'));
const matching=await planningBundle('src/workforce/matching.js');
const research=moduleBundle('previewResearch',await read('src/workforce/research.js'),'const {bm25}=previewKnowledgeRetrieval;const {materialProblem}=previewSources;const {parseBusinessCsv}=previewCommerce;');
const team=await planningBundle('src/workforce/team.js');
const workforceUI=await planningBundle('public/workforce.js');
const sources=moduleBundle('previewSources',await read('src/sources.js'),`const randomUUID=previewUUID;const process={env:{}};const pullSource=async()=>{throw Object.assign(new Error('静态预览不访问外部来源；请运行完整后端配置授权接口'),{sourceSafe:true});};`);
const sourcesUI=moduleBundle('previewSourcesUI',await read('public/sources.js'));
const knowledgeRetrieval=moduleBundle('previewKnowledgeRetrieval',await read('src/knowledge-retrieval.js'));
const starters=moduleBundle('previewStarters',await read('src/knowledge-starters.js'));
const knowledge=moduleBundle('previewKnowledge',await read('src/knowledge.js'),`const {inspectKnowledgeFile}=previewKnowledgeImport;const {setKnowledgeDocumentEnabled}=previewExperienceKnowledge;const {knowledgeStarters}=previewStarters;const randomUUID=previewUUID;const {chunkText,bm25,cosine,validateVectors}=previewKnowledgeRetrieval;const embeddingConfiguration=()=>({configured:false,model:'',signature:''});const embedTexts=async()=>{throw new Error('静态预览不能调用 Embedding，请使用完整后端');};`);
const knowledgeUI=await planningBundle('public/knowledge.js');
const businessUI=moduleBundle('previewBusinessUI',await read('public/business.js'));
const storeOperations=moduleBundle('previewStoreOperations',await read('src/store-operations.js'),`const randomUUID=previewUUID;const nativeStoreTransport=async()=>{throw Object.assign(new Error('免安装预览不能操作真实店铺，请启动完整后端并配置应用授权'),{code:'PREVIEW_ONLY'});};`);
const storeUI=moduleBundle('previewStoreUI',await read('public/store-operations.js'));
const imageLayout=await planningBundle('src/workforce/main-image-layout.js');
// Local snapshots use the same document matcher, URL validation and SHA-256 as the server.
const webSource=await read('src/public-web-transport.js');
const webURL=moduleBundle('previewPublicWebURL',webSource.slice(webSource.indexOf('export function webpageURL('),webSource.indexOf('async function publicLookup(')),String.raw`const isIP=host=>host.includes(':')||/^(?:\d+\.){3}\d+$/.test(host);`);
const publicSkillMethods=await planningBundle('src/workforce/public-skill-methods.js');
const imageSkillRouter=await planningBundle('src/workforce/image-skill-routing.js');
const analysisSkillRouter=await planningBundle('src/workforce/analysis-skill-routing.js');
const guideSteps=await planningBundle('src/workforce/guide-steps.js');
const methodLibrary=await planningBundle('src/workforce/method-library.js');
const capabilityMethod=await planningBundle('src/workforce/capability-method.js');
const sourcingSkillRouter=await planningBundle('src/workforce/sourcing-skill-routing.js');
const modelRouting=await planningBundle('public/model-routing.js');
const selectionDesignUI=await planningBundle('public/selection-design.js');
const imageRouting=await planningBundle('public/image-routing.js');
const images=moduleBundle('previewImages',await read('src/images.js'),`const {availableSelectionFile,currentMainPlan,imagePlanReference,planningProduct,referencesPlan}=previewSelectionDesign;const {automaticSelectionExample,sameSelectionExample,selectionExampleTarget}=previewSelectionExample;const {imageRoles,imageRole,imageIntent}=previewImageRouting;const {selectImageSkill:routeImageSkill}=previewImageSkillRouter;const {privateWebSubject,requestParts,workspaceSourcesOnly}=previewGoalLanguage;const {artifactProducer,requiredArtifacts}=previewArtifactReviews;const {publicImageBrief,editedCampaignText}=previewDeliveryReview;const createHash=previewCreateHash;const productUpload=()=>{throw new Error("请在完整版使用商品参考图制图");};const {mainImageLayout,mainImageMessages,parseMainDesign,mainImageReport}=previewImageLayout;const fitMainFrame=()=>null;const {assertContentEvidence,prepareContent,imageChannel}=previewContentPreparation;const randomUUID=previewUUID;const {selectConversation,contextSettings,requestsImage}=previewConversation;const {materialProblem}=previewSources;const downloadOfferPhoto=async()=>{throw new Error('静态预览需要生图后端');};const imageCredentialState=()=>false;const testImageConnection=async()=>{throw new Error('免安装预览不能测试服务端连接，请打开完整后端');};const generateImage=async()=>{throw new Error('免安装预览不能生成图片');};const validPNG=()=>{};`);
const imagesUI=await planningBundle('public/images.js');
const market=moduleBundle('previewMarket',await read('src/market-connectors.js'),`const randomUUID=previewUUID;const requestIntegration=async()=>{throw new Error('静态预览不能连接销售平台，请运行完整后端');};`);
const integrations=moduleBundle('previewIntegrations',await read('src/integrations.js'),`const {createMarketConnectors}=previewMarket;const nativeStoreTransport=async()=>{throw Object.assign(new Error('免安装预览不能核验店铺授权，请运行完整后端'),{code:'PREVIEW_ONLY'});};const randomUUID=previewUUID;const process={env:{}};const searchTransport=async()=>{throw Object.assign(new Error('免安装预览不调用外部搜索，请运行完整后端'),{code:'PREVIEW_ONLY'});};const storeTransport=async()=>{throw Object.assign(new Error('免安装预览不能核验店铺授权，请运行完整后端'),{code:'PREVIEW_ONLY'});};`);
const connectorMcp=moduleBundle('previewConnectorMcp',await read('src/connectors-mcp.js'),`const createHash=previewCreateHash;const requestIntegration=async()=>{throw Object.assign(new Error('免安装预览不能连接 MCP 服务，请启动完整后端后测试。'),{code:'PREVIEW_ONLY'});};`);
const connectors=moduleBundle('previewConnectors',await read('src/connectors.js'),`const {tmallProductUrl,tmallSearchUrl}=preview_consumer_evidence;const randomUUID=previewUUID;const process={env:{}};const isIP=s=>s.includes(':')?6:/^\\d+(?:\\.\\d+){3}$/.test(s)?4:0;const {validateExternal,externalInputFields,externalDefinitions,publicExternal}=previewExternal;const {validateOutput}=previewRegistry;const {saveBrowserConnection}=previewBrowserConnection;const {connectMcp,normalizeMcpTool,validateToolArguments,validateToolOutput}=previewConnectorMcp;const invokeExternal=async()=>{throw Object.assign(new Error('免安装预览不能测试 HTTP 接口，请启动完整后端。'),{code:'PREVIEW_ONLY'});};`);
const voucherUI=moduleBundle('previewVoucherUI',await read('public/vouchers.js'));
const cloudUI=moduleBundle('previewCloudUI',await read('public/cloud-browser.js'));
const noticesUI=moduleBundle('previewNoticesUI',await read('public/stock-notices.js'));
const setupUI=moduleBundle('previewSetupUI',await read('public/setup.js'),`const {selectionOwnerId,selectionOwnerName}=previewEmployeeCategories;const {createStockNotices}=previewNoticesUI;const {createStoreUI}=previewStoreUI;const {createCloudBrowser}=previewCloudUI;const {createVoucherUI}=previewVoucherUI;`);
const offerPhotoModule=moduleBundle('previewOfferPhotos',await read('public/offer-photos.js'));
const deliberationSelection=await planningBundle('public/deliberation.js');
const sourcing=await planningBundle('public/sourcing.js');
const offerCards=moduleBundle('previewOfferCards',await read('public/offer-cards.js'));
const pickBrowser=await planningBundle('public/pick-browser.js');
const flowCatalog=await planningBundle('src/taskflows/catalog.js');
const audience=await planningBundle('src/taskflows/audience.js');
const studySources=await planningBundle('src/taskflows/study-sources.js');
const decisionStudy=await planningBundle('src/taskflows/decision-study.js');
const marketStudy=await planningBundle('src/taskflows/market-study.js');
const offerReview=await planningBundle('src/taskflows/offer-review.js');
const flowContract=await planningBundle('src/taskflows/contract.js');
const flowDeliveries=await planningBundle('src/taskflows/deliveries.js');
const supervisorDeliberation=await planningBundle('src/taskflows/deliberation.js');
const decisionFrame=await planningBundle('src/taskflows/decision-frame.js');
const flowPlanner=await planningBundle('src/taskflows/planner.js');
const researchProgress=await planningBundle('public/research-progress.js');
const growthModule=await planningBundle('src/runtime/growth.js');
const outcomesModule=await planningBundle('src/runtime/outcomes.js');
const businessMemory=await planningBundle('src/taskflows/business-memory.js');
const commission=await planningBundle('src/taskflows/commission.js');
const employeeProposal=await planningBundle('src/taskflows/employee-proposal.js');
const capabilityGrowth=await planningBundle('src/taskflows/capability-growth.js');
const goalSupervision=await planningBundle('src/taskflows/goal-supervision.js');
const selectionDispatch=await planningBundle('src/taskflows/selection-dispatch.js');
const flowMemory=await planningBundle('src/taskflows/memory.js');
const decision=await planningBundle('src/taskflows/decision.js');
const discussionSkills=await planningBundle('src/taskflows/discussion-skills.js');
const flowTemplates=await planningBundle('src/taskflow-templates.js');
const decisionReview=await planningBundle('src/taskflows/deliberation-runtime.js');
const runtimeApiModule=await planningBundle("src/runtime/api.js");
const missionModule=await planningBundle('src/runtime/mission.js');
const revisionsModule=await planningBundle('src/runtime/revisions.js');
const collaborationModule=await planningBundle('src/runtime/collaboration.js');
const flowManager=await planningBundle('src/taskflows/manager.js');
const officeExport=await planningBundle('public/office-export.js');
const skillLibrary=await planningBundle('public/skill-library.js');
const evidenceChainUI=await planningBundle('public/evidence-chain.js');
const selectionCustomerUI=await planningBundle('public/selection-customer.js');
const selectionLayoutUI=await planningBundle('public/selection-layout.js');
const selectionPdfUI=await planningBundle('public/selection-pdf.js');
const selectionVisualsUI=await planningBundle('public/selection-visuals.js');
const selectionReportUI=await planningBundle('public/selection-report.js');
const panelModule=await planningBundle('public/runtime-panel.js');
const flowsUI=await planningBundle('public/flows.js');
const initiativeEvidence=await planningBundle('src/initiative/evidence.js');
const initiativeConnectorEvidence=await planningBundle('src/initiative/connector-evidence.js');
const initiativeReasoning=await planningBundle('src/initiative/reasoning.js');
const initiativeManager=await planningBundle('src/initiative/manager.js');
const platformSource=(await read('src/platform.js')).replace(/^import\s*\{([^}]+)\}\s*from\s*['"]((?:(?:\.\.\/public\/task-attachment-|\.\/workforce\/experience)[^'"]*|\.\/(?:artifact-reviews|connectors|taskflow-templates|initiative\/(?:manager|reasoning|evidence|connector-evidence)|workforce\/(?:method-library|sourcing-skill-routing|analysis-methods))\.js))['"];?/gm,
 (_,names,specifier)=>bindPreviewImport('src/platform.js',names,specifier));
const recordManagement=moduleBundle('previewRecords',await read('src/record-management.js'),'const randomUUID=previewUUID;');
const recordUI=moduleBundle('previewRecordUI',await read('public/record-management.js'));
const platform=moduleBundle('previewPlatform',platformSource,`const {growthCatalog,changeGrowth}=previewGrowth;const {trackMission,missionView,evidenceIndex,missionBlock}=previewMission;const {activeOutcomes,recordOutcomeEvent,outcomeHistory,outcomeCategory,outcomeSku,summarizeOutcomes}=previewOutcomes;const {selectionGuide,saveSelectionGuide}=preview_muyaju_process;const {selectionOwnerId}=previewEmployeeCategories;const {decisionTarget}=previewRevisions;const {saveRoutingPolicy}=previewRoutingCatalog;const {reviewedSpecialist}=previewCapabilityGrowth;const {createRecordManagement}=previewRecords;const createReportStore=()=>undefined;const readGithubSkillIndex=async()=>null;const searchGithubSkillManifests=async()=>[];const readPdfAttachment=undefined;const {requestParts,webSkillInput,workspaceSourcesOnly}=previewGoalLanguage;const runWebSkill=async()=>{const message='免安装预览无法访问外部网页。请在完整服务版中使用网页搜索和读取。';return {status:'needs_input',summary:message,missing:[message],artifacts:[],metrics:{}};};const {createMethodSearch}=preview_method_search;const {createTaskflowManager}=previewFlowManager;const {prepareContent,imageOutputs,assertContentEvidence}=previewContentPreparation;const {createProductionManager}=previewProduction;const {createImages}=previewImages;const imageFiles=()=>({save:async()=>{},read:async()=>{throw new Error('预览没有生成图片');}});const {createStoreOperations}=previewStoreOperations;const {createIntegrations}=previewIntegrations;const {createResearchManager,researchInputs,assertResearch,collectResearch,isResearchGoal}=previewResearch;const {contentPacks,validateCopyBrief}=previewContent;const randomUUID=previewUUID;const {readFile,mkdir,writeFile,rename}=previewFS;const path={join:(...parts)=>parts.join('/')};const {createGoal,goalAction,tickGoal}=previewGoals;const {defaultConfigs,publicConfig,validateConfig,invokeAgent}=previewRegistry;const {financeFields,testSample}=previewBuiltins;const {defaultEmployees,codeDraftBlocker}=previewEmployees;const {createTeamManager}=previewTeam;const {createPlanningManager,assertPlanCurrent}=previewPlanning;const {discussionMembers,contextSettings,selectConversation}=previewConversation;const {runEmployee}=previewEmployeeRuntime;const {callModel,requireChatModel,analysisRoute,modelTimeout}=previewModel;const diagnoseModel=async()=>{throw new Error('静态预览不调用模型，请在完整服务版中联调')};const {executeSkill,skillDefinitions}=previewSkills;const {externalDefinitions,externalBlockers,publicExternal}=previewExternal;const invokeExternal=async()=>{throw new Error('静态预览不能调用外部 Agent，请启动完整后端');};const {initialSources,createSourceManager}=previewSources;const {initialKnowledge,createKnowledgeManager}=previewKnowledge;`);
const workspaces=moduleBundle('previewWorkspaces',await read('src/workspaces.js'),`const {selectionOwnerId}=previewEmployeeCategories;const randomUUID=previewUUID;const {readFile,writeFile,mkdir,rename}=previewFS;const path={join:(...parts)=>parts.join('/')};const {createPlatform}=previewPlatform;`);
const bootstrap=`
const workspaceManager=await previewWorkspaces.createWorkspaceManager('/preview');
const localPlatform=await workspaceManager.get('default');
if(!localPlatform.goals().length){
 const g=await localPlatform.create({requestId:'preview-seed-listing',text:'【演示样例】四名员工协作准备角阀上新资料，交付后由我验收',kind:'listing',employeeIds:['employee-merchandise','employee-creative','employee-profit','employee-coordination'],permission:'draft'});
 await localPlatform.action(g.id,{kind:'facts',expectedVersion:g.version,facts:previewBuiltins.testSample('product').facts,confirmed:true});
 const saved=localPlatform.goals()[0];await localPlatform.action(g.id,{kind:'plan',expectedVersion:saved.version});
 for(let i=0;i<4;i++)await localPlatform.pump();
}
const previewAPI=async(route,options={})=>{
 const method=options.method||'GET',input=options.body?JSON.parse(options.body):{};const [resource,id,action]=route.split('/');
 const localPlatform=await workspaceManager.get(previewSession.getItem('workspaceId')||'default');
 const recordChange=previewRecords.recordRoute(route,method,workspaceManager,localPlatform);
 if(recordChange)return recordChange(input);
 if(resource==='workspaces')return method==='GET'?workspaceManager.list():workspaceManager.save(id,input);
 if(resource==='operations'&&id==='initiative'){
  const [, ,findingId,operation]=route.split('/');
  const initiative=localPlatform.initiative;
  const actor={role:'operator',id:'preview',name:'本地预览运营员'};
  if(!findingId&&method==='GET')return {...initiative.view(),canReview:true,previewOnly:true};
  if(findingId==='count'&&method==='GET')return initiative.notifications();
  if(findingId==='mode'&&method==='PUT')return initiative.configure({mode:input.mode},actor);
  if(operation==='decision'&&method==='POST')return initiative.act(findingId,{action:input.action,revision:input.revision,note:input.note},actor);
  throw new Error('无效的总控发现操作');
 }
 if(resource==='operations'&&id==='experiences'){
  const [, ,experienceId,operation,trialAction]=route.split('/');
  const actor={role:'operator',id:'preview',name:'本地预览运营员'};
  if(!experienceId&&method==='GET')return {...localPlatform.experiences.queue(actor),previewOperator:actor.name};
  if(operation==='decision'&&method==='POST')return localPlatform.experiences.decide(experienceId,input,actor);
  if(operation==='publish'&&method==='POST')return localPlatform.experiences.publishReviewed(experienceId,input,actor);
  if(operation==='stats'&&method==='GET')return localPlatform.strategyAnalytics.stats(experienceId,actor);
  if(operation==='trials'&&['start','outcome','close'].includes(trialAction)&&method==='POST')return localPlatform.strategyAnalytics[trialAction](experienceId,input,actor);
  throw new Error('运营操作无效');
 }
 if(resource==='connectors'){
  if(!id&&method==='GET')return {...localPlatform.connectors.view(),previewOnly:true};
  if(!id&&method==='POST')return localPlatform.connectors.save(null,input);
  if(id&&method==='GET')return localPlatform.connectors.get(id);
  if(id&&method==='PUT')return localPlatform.connectors.save(id,input);
  if(action==='test'&&method==='POST')return localPlatform.connectors.test(id,input);
  if(action==='tools'&&method==='POST')return localPlatform.connectors.updateTools(id,input);
  throw new Error('预览中未提供此连接器操作');
 }
 if(resource==='stock-notices'){
  const market=localPlatform.integrations.market;
  if(method==='GET')return {preview:true,items:market.listNotices().map(n=>({...n,available:null}))};
  if(id==='demo')return market.confirmBrowser({confirmed:true,shopId:'演示店',listingId:'DEMO-01',title:'【示例】周末双人餐券',priceFen:10900,sourceName:'美团联盟 · 示例套餐'});
 }
 if(resource==='vouchers'){if(!id&&method==='GET')return {preview:true};throw new Error('静态预览只支持示例券');}
 if(resource==='images'){if(!id)return {...localPlatform.images.view(),previewOnly:true};if(id==='models'){
  const op=route.split('/')[3];
  if(op==='test')return localPlatform.images.test(action,input.revision);
  if(op==='default')return localPlatform.images.setDefault(action,input);
  return localPlatform.images.saveModel(action||null,input);
 }if(id==='config')return localPlatform.images.save(input);if(id==='test')return localPlatform.images.test();if(id==='jobs')return action?localPlatform.images.image(action):localPlatform.images.create(input);}
 if(resource==='integrations'){
  if(!id)return localPlatform.integrations.view();
  if(id==='market'&&['search','prepare','publish','readNotice','confirmBrowser'].includes(action))return localPlatform.integrations.market[action](input);
  if(id==='search')return action?localPlatform.integrations[action==='test'?'testSearch':'query'](input):localPlatform.integrations.saveSearch(input);
  if(id==='stores'){const [, ,shop,type,operationId,operation]=route.split('/');if(type==='products')return localPlatform.storeOperations.list(shop,input);if(type==='operations')return operationId?localPlatform.storeOperations[operation](shop,operationId,input):options?.method==='POST'?localPlatform.storeOperations.prepare(shop,input):localPlatform.storeOperations.history(shop);return type==='test'?localPlatform.integrations.testStore(action):localPlatform.integrations.saveStore(action,input);}
 }

 if(resource==='knowledge'){
  if(!id)return localPlatform.knowledge.view();
  if(id==='market'&&['search','prepare','publish'].includes(action))return localPlatform.integrations.market[action](input);
  if(id==='search')return localPlatform.knowledge.search(input);
  if(id==='preview')return previewKnowledgeRetrieval.chunkText(input.body,{size:Number(input.size),overlap:Number(input.overlap)});
  const op=route.split('/')[3];
  if(method==='DELETE')return localPlatform.knowledge[id==='bases'?'deleteBase':'deleteDocument'](action,input);
  if(id==='documents'&&op)return localPlatform.knowledge[op](action,input);
  if(id==='documents'&&action&&method==='GET')return localPlatform.knowledge.document(action);
  return localPlatform.knowledge[id==='bases'?'saveBase':'saveDocument'](action,input);
 }
 if(resource==='sources'||resource==='materials'){
  if(resource==='sources'&&method==='GET')return localPlatform.sources.view();
  if(action==='sync'&&method==='POST')return localPlatform.sources.sync(id);
  if(action==='review'&&method==='POST')return localPlatform.sources.review(id,input);
  if(['POST','PUT'].includes(method))return localPlatform.sources[resource==='sources'?'saveSource':'saveMaterial'](id,input);
 }
 if(resource==='runtime')return previewRuntimeAPI.runtimeRequest(localPlatform,route,method,input,{role:'operator',id:'preview'});
 if(resource==='flows'){if(!id)return localPlatform.flows.view();if(id==='settings')return localPlatform.flows.saveSettings(input);if(id==='goals')return localPlatform.flows.saveTemplate(action,input);if(id==='templates'&&method==='POST')return localPlatform.flowTemplatesManager.save(null,input);if(id==='templates'&&action&&method==='PUT')return localPlatform.flowTemplatesManager.save(action,input);}
 if(resource==='health')return {ok:true,authenticationRequired:false,accessMode:'preview'};
 if(resource==='workforce'){if(id==='role-design'&&method==='POST')return localPlatform.workforce.designRole(input);if(id==='install')return localPlatform.workforce.install(input.recipeId);if(id==='recommend')return localPlatform.workforce.recommend(input.text);return localPlatform.workforce.view();}
 if(resource==='external-skills'){if(action==='test')return localPlatform.workforce.testExternal(id,input.input);return localPlatform.workforce.saveExternal(id,input);}
 if(resource==='skills'&&action==='run'&&method==='POST')return localPlatform.workforce.runSkill(id,input.input);
 if(resource==='employees'&&action==='experiences'){
  const [,,,experienceId,operation]=route.split('/');
  if(!experienceId&&method==='GET')return localPlatform.experiences.list(id);
  if(experienceId==='distill'&&!operation&&method==='POST')return localPlatform.distillEmployeeExperience(id);
  if(['review','publish'].includes(operation)&&method==='POST')throw Object.assign(new Error('请在运营工作台审核和发布经验'),{status:403});
  throw new Error('员工经验操作无效');
 }
 if(resource==='employees'&&action==='code'&&method==='GET')return localPlatform.workforce.employeeCode(id);
 if(['employees','models','skills'].includes(resource)){
  if(action==='test')return resource==='employees'?localPlatform.workforce.testEmployee(id):resource==='models'?localPlatform.workforce.testModel(id):localPlatform.workforce[id.startsWith('external_')?'testExternal':'testSkill'](id,input.input);
  if(['POST','PUT'].includes(method)&&resource!=='skills')return localPlatform.workforce[resource==='employees'?'saveEmployee':'saveModel'](id,input);
 }
 if(resource==='agents'){
  if(!id&&method==='GET')return localPlatform.agents();
  if(id&&method==='PUT'){if(input.adapter==='http')throw new Error('免安装预览只运行内置代码Agent。请启动完整版后配置外部HTTP接口。');return localPlatform.saveAgent(id,input);}
  if(action==='sample')return localPlatform.sample(id);
  if(action==='test'&&method==='POST')return localPlatform.testAgent(id,input.input);
 }
 if(resource==='goals'){
  if(!id)return method==='POST'?localPlatform.create(input):localPlatform.goals();
  if(action==='attachments'&&method==='GET')return localPlatform.readGoalAttachment(id,route.split('/')[3]);
  if(action?.split('?')[0]==='context'&&method==='GET')return localPlatform.workforce.context(id,new URLSearchParams(action.split('?')[1]||'').get('question'));
  if(action==='planning'&&method==='POST')return localPlatform.planning.propose(id,input);
  if(action==='actions'&&method==='POST'){
   if(['startCdpPreview','finishCdpPreview','failCdpPreview'].includes(input.kind))throw new Error('真实 CDP 人群预览需使用完整版工作台');
   return localPlatform.action(id,input);
  }
 }
 if(resource==='runs'&&method==='GET')return id?localPlatform.run(id):localPlatform.runs();
 if(resource==='goal-preview'&&method==='POST')return previewBuiltins.previewGoal(input.text);
 throw new Error('预览中未提供此操作');
};
setInterval(()=>workspaceManager.pump().catch(error=>{previewBar.textContent='本地运行未完成：'+error.message;}),300);
`;
let app="const createBrowserSessions=()=>({card:()=>'',button:()=>'',tick:()=>{}});const createTmallBrowser=()=>({card:()=>'',tick:()=>{}});const createSupplyBrowser=()=>({preferred:()=>false,option:()=>''});\n"+await read('public/app.js');
if(!/^async function api\(route, options\).*$/m.test(app))throw new Error('API binding changed; review preview builder');
app=app.replace(/^import .*;\n/gm,'').replace(/^async function api\(route, options\).*$/m,'async function api(route,options){return structuredClone(await previewAPI(route,options));}').replaceAll('sessionStorage','previewSession');
const copyReplacements=[['外部 Agent 可通过 HTTP 适配器接入','完整版可通过 HTTP 适配器接入外部 Agent；预览仅运行内置能力'],['代码 Agent 与统一 HTTP 接口已接入；业务连接逐项建设。','此文件使用本地代码 Agent；真实服务请使用完整启动包。'],['在 Agent 配置中选择 HTTP 适配器，设置 HTTPS 地址、服务端密钥变量名与允许域名。','请运行完整后端，再设置 HTTPS 接口、密钥环境变量与允许域名。'],['服务已连接','本地预览已就绪'],['目标、任务与协作空间已保存到服务端','目标、任务与协作空间已保存到当前浏览器'],['服务端持久化','浏览器本地保存'],['使用服务端已保存的配置','使用当前浏览器已保存的配置'],['后端自动执行','浏览器规则执行'],['数据保存在后端','数据保存在当前浏览器'],['等待后端执行','等待本地执行'],['代码 / HTTP 能力','本地代码能力']];
const skillModules=await Promise.all(skillDependencies.map(planningBundle));
const methodModules=await Promise.all(methodDependencies.map(planningBundle));
let code=[await read('scripts/preview-runtime.js'),await read('scripts/preview-sha256.js'),builtins,goals,registry,catalog,employeeCategoriesModule,employeeCodeModule,goalLanguage,selectionMode,selectionDesignUI,selectionBriefModule,selectionExampleModule,imageRouting,modelRouting,routingCatalog,experienceKnowledge,experienceUse,previewCdpConditionsModule,previewCdpRulesModule,previewBrowserConnectionModule,previewCdpIntentModule,previewAudienceSmsModule,previewFlowFailureModule,previewProductImagesModule,previewReadSourcesModule,businessCsv,attachmentLimits,attachmentContent,attachmentContext,attachmentUI,artifactReviews,knowledgeImport,generalSkills,commerce,external,starter,conversation,discussionUI,sources,knowledgeRetrieval,deliveryReview,contentPreparation,production,content,selectsUI,contentUI,...skillModules,skills,flowCatalog,model,experienceQueue,experience,roleDesign,employees,connectorMcp,runtime,planning,planningUI,matching,research,team,officeExport,skillLibrary,employeeExperiences,operationEffects,initiativeUI,operations,connectorsUI,artifactReviewsUI,workforceUI,sourcesUI,starters,knowledge,knowledgeLibrary,knowledgeUI,businessUI,imageLayout,webURL,publicSkillMethods,imageSkillRouter,analysisSkillRouter,images,imagesUI,storeOperations,storeUI,market,integrations,connectors,voucherUI,cloudUI,noticesUI,setupUI,offerPhotoModule,marketComparison,deliberationSelection,sourcing,sourcingSkillRouter,guideSteps,capabilityMethod,methodLibrary,offerCards,pickBrowser,audience,flowBrief,studySources,decisionStudy,marketStudy,offerReview,flowContract,flowDeliveries,flowAcceptance,supervisorDeliberation,decisionFrame,flowPlanner,researchProgress,growthModule,outcomesModule,businessMemory,commission,employeeProposal,capabilityGrowth,goalSupervision,selectionDispatch,flowMemory,flowInquiry,decision,discussionSkills,flowTemplates,previewImageAmendmentsModule,previewDeliveryCoverageModule,previewCdpBrowserRunModule,decisionReview,evidenceChainUI,selectionCustomerUI,selectionLayoutUI,selectionPdfUI,selectionVisualsUI,selectionReportUI,...methodModules,runtimeApiModule,missionModule,revisionsModule,collaborationModule,flowManager,panelModule,flowsUI,experienceManagement,experienceDistill,experienceAnalytics,initiativeEvidence,initiativeConnectorEvidence,initiativeReasoning,initiativeManager,recordManagement,recordUI,platform,workspaces,bootstrap,'const {createRecordUI}=previewRecordUI;const {supervisorVersion}=previewDeliberationSelection;const {createConnectorsUI}=previewConnectorsUI;const {createArtifactReviews}=previewArtifactReviewsUI;const {createTaskAttachmentUI}=previewAttachmentUI;const {createOfficeExport}=previewOfficeExport;const {createPickBrowser}=previewPickBrowser;const {businessBrief,sourcingReport,sourcingIntent}=previewSourcing;const {createRuntimePanel}=previewRuntimePanel;const {createFlowsUI,hasPartialFlowDelivery}=previewFlowsUI;const {createImagesUI}=previewImagesUI;const {initializeSelects}=previewSelects;const {createSetupUI}=previewSetupUI;const {createContentUI}=previewContentUI;const {createDiscussionUI}=previewDiscussionUI;const {createPlanningUI}=previewPlanningUI;const {createWorkforceUI}=previewWorkforceUI;const {createSourcesUI}=previewSourcesUI;const {createKnowledgeUI}=previewKnowledgeUI;const {createBusinessUI}=previewBusinessUI;',app].join('\n');
for(const [from,to]of copyReplacements)code=code.replaceAll(from,to);
code=code.replaceAll('href="/cloud-browser.zip"', 'href="data:application/zip;base64,'+(await readFile(new URL('public/cloud-browser.zip',root))).toString('base64')+'"');
let html=await read('public/index.html');
html=html.replace('href="/favicon.svg"','href="data:image/svg+xml,'+encodeURIComponent(await read('public/favicon.svg'))+'"');
const stylesheetLinks=[...html.matchAll(/<link\s+rel="stylesheet"\s+href="([^"]+)"\s*\/?>(?:\s*)/g)];
const css=(await Promise.all(stylesheetLinks.map(([,href])=>{if(!/^\/[a-zA-Z0-9_.-]+\.css$/.test(href))throw Error('Unsupported preview stylesheet '+href);return read('public'+href);}))).join('\n');
for(const [link]of stylesheetLinks)html=html.replace(link,'');
html=html.replace('</head>',()=>`<style>${css}\n.preview-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 26px;background:#f6f8fc;border-bottom:1px solid var(--line);font-size:12px;color:var(--ink)}.preview-bar p{color:var(--ink)}.preview-bar button{white-space:nowrap;min-height:44px}.preview-bar~main{min-height:calc(100dvh - 164px)}@media(max-width:760px){.preview-bar{padding:2px 12px;font-size:11px}.preview-bar p{line-height:1.7}}\n</style></head>`) .replace('<script type="module" src="/app.js"></script>','')
 .replace('</header><main','</header><div class="preview-bar"><p id="preview-status" role="status">正在打开本地预览…</p><button class="text-button" id="preview-reset">重置样例</button></div><main')
 .replace('服务端工作空间','免安装预览')
 .replace('团队目标交付草案 · 店铺上下架在商品管理中逐项确认','免安装预览 · 本地规则运行 · 模型连接需完整后端 · 无真实业务写入')
 .replace('<option value="http">外部 HTTP Agent</option>','<option value="http" disabled>外部 HTTP Agent（完整版可用）</option>')
 .replace('这里只保存变量名。密钥值由服务器环境提供；域名需加入服务端 AGENT_ALLOWED_HOSTS。','外部 Agent 配置与密钥仅在完整后端中使用，预览不发送网络请求。');
html=html.replace('</body>',()=>`<noscript><p>请用支持 JavaScript 的浏览器打开此文件。</p></noscript><script>\n(async()=>{\n${code.replace(/<\/script/gi,'<\\/script')}\n})().catch(error=>{document.querySelector('#preview-status').textContent='预览未能加载：'+error.message+'。可点击“重置样例”清理此预览的本地数据后重试。';});\n</script></body>`);
new Script(html.match(/<script>([\s\S]*?)<\/script>/)[1],{filename:'preview-inline.js'});
await mkdir(new URL('deliverables/',root),{recursive:true});
for(const file of ['ai-platform-preview.html','AI数字员工协作工作台.html','慕雅居-交互演示.html'])await writeFile(new URL('deliverables/'+file,root),html);
console.log(`Built current offline preview: ${Buffer.byteLength(html)} bytes; no network or backend required. Historical V1 stays archived.`);
