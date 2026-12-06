const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const root=path.resolve(__dirname,'..'),catalog=JSON.parse(fs.readFileSync(path.join(root,'catalog.json')));
const instruments=catalog.courses.filter(m=>m.id.startsWith('gbm2330-'));
assert.equal(catalog.courses.length,22);
assert.equal(instruments.length,9);
let total=0,prof=0,multi=0,images=0;
for(const m of catalog.courses.filter(m=>m.id.startsWith('gbm3000-'))){
 const c=JSON.parse(fs.readFileSync(require('../scripts/course-source.cjs')(m.id))),docs=new Map(c.documents.map(d=>[d.id,d]));
 for(const card of c.cards){
  assert(card.choices?.length>=2,card.id);assert(card.correct.length>=1&&card.correct.length<card.choices.length,card.id);
  assert.equal(new Set(card.choices).size,card.choices.length,card.id);
  assert(card.choices.every(x=>x.length<=160),'Keep options short: '+card.id);
  assert(card.correct.every(i=>Number.isInteger(i)&&i>=0&&i<card.choices.length),card.id);
  assert.equal(card.short_answer,card.correct.map(i=>card.choices[i]).join(' ; '));
  assert(card.references.length,card.id);
  for(const r of card.references){assert(docs.has(r.document),r.document);assert(r.pages.every(p=>p>=1&&p<=docs.get(r.document).page_count),card.id);}
  if(card.priority_basis==='Étoile rouge')assert(card.exam);
  if(card.prof_question)prof++;
  if(card.type==='multiple'){multi++;assert(card.correct.length>1);}
  if(/<img\b/.test(card.question_html))images++;
  if(c.number===6&&card.section==='Complément hors examen')assert.equal(card.exam,false);
 }
 total+=c.cards.length;
}
assert.equal(total,1224);assert.equal(prof,32);assert(multi>=2);assert(images>=34);
console.log(`PASS Content: ${total} questions, ${prof} professor questions, ${multi} multiple-answer questions, ${images} diagram questions; references and short choices checked`);
const source=require('../scripts/course-source.cjs');
const packs=new Map(instruments.map(m=>[m.id,JSON.parse(fs.readFileSync(source(m.id)))]));
let chapterCards=0,examCards=0;
for(const m of instruments){
 const c=packs.get(m.id);
 assert.equal(c.cards.length,m.card_count);
 assert.equal(new Set(c.cards.map(q=>q.id)).size,c.cards.length);
 for(const q of c.cards){
  assert(q.short_answer.trim()&&q.source.trim(),q.id);
  if(q.choices){
   assert([2,5].includes(q.choices.length),q.id);
   assert.equal(new Set(q.choices).size,q.choices.length,q.id);
   assert.equal(q.type,'single',q.id);
   assert.equal(q.correct.length,1,q.id);
   assert(Number.isInteger(q.correct[0])&&q.correct[0]>=0&&q.correct[0]<q.choices.length,q.id);
  }
  if(m.id==='gbm2330-final'){
   const {review_course,...card}=q;
   assert.match(review_course,/^gbm2330-ch[1-8]$/);
   assert.deepEqual(card,packs.get(review_course).cards.find(x=>x.id===q.id));
  }else{
   chapterCards++;if(q.exam)examCards++;
  }
 }
}
assert.equal(chapterCards,97);assert.equal(examCards,17);assert.equal(packs.get('gbm2330-final').cards.length,35);
console.log('PASS Instrumentation: 97 chapter cards, 17 adapted exam questions, 35 final cards linked to the same reviews');
