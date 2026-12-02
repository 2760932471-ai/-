export function setKnowledgeDocumentEnabled(doc,enabled){
 doc.enabled=enabled;
 doc.revision++;
 doc.updatedAt=new Date().toISOString();
 doc.index={status:'not_indexed'};
 for(const chunk of doc.chunks)delete chunk.vector;
}

export function disableExperienceKnowledge(d,item){
 if(!item.knowledgeDocumentId)return;
 const doc=d.knowledge.documents.find(x=>x.id===item.knowledgeDocumentId);
 if(doc?.enabled)setKnowledgeDocumentEnabled(doc,false);
}
