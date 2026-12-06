const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=process.env.STUDYHUB_TEST_OUTPUT||path.join(root,'test-results');fs.mkdirSync(out,{recursive:true});
const catalog=JSON.parse(fs.readFileSync(path.join(root,'catalog.json'))),source=require('../scripts/course-source.cjs');
const courses=catalog.courses.filter(m=>m.id.startsWith('gbm3000-')).map(m=>JSON.parse(fs.readFileSync(source(m.id)))),token='00000000-0000-4000-8000-000000000000.'+'a'.repeat(64)+'.'+'b'.repeat(64);
const server=http.createServer((req,res)=>{
 const rel=new URL(req.url,'http://localhost').pathname;
 if(rel==='/api/redeem')return res.end(JSON.stringify({token,activatedAt:Date.now()}));
 if(rel.startsWith('/api/courses/')){assert.equal(req.headers.authorization,'Bearer '+token);return res.end(fs.readFileSync(source(rel.split('/').pop())));}
 const file=rel.replace(/^\/Study-hub\//,'')||'index.html';
 if(file==='catalog.json')return res.end(JSON.stringify({...catalog,courses:catalog.courses.map(m=>({...m,url:`http://127.0.0.1:${server.address().port}/api/courses/${m.id}`}))}));
 if(file==='access.js'){res.setHeader('Content-Type','text/javascript');return res.end(fs.readFileSync(path.join(root,file),'utf8').replace('https://study-hub-activation.zoutommy12.chatgpt.site',`http://127.0.0.1:${server.address().port}`));}
 const target=path.resolve(root,file);if(!target.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
 res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.webp':'image/webp','.webmanifest':'application/manifest+json'})[path.extname(file)]||'text/plain');
 try{res.end(fs.readFileSync(target));}catch{res.writeHead(404);res.end();}
});
const ready=async p=>{await p.waitForFunction(()=>document.querySelector('#accessCode')||document.body.textContent.includes('Prêt pour le hors ligne')||document.body.textContent.includes('Mode hors ligne'));if(await p.locator('#accessCode').count()){await p.locator('#accessCode').fill('ABCD');await p.locator('#activate button').click();}await p.waitForFunction(()=>document.body.textContent.includes('Prêt pour le hors ligne')||document.body.textContent.includes('Mode hors ligne'));await p.locator('.sync-button:not([disabled])').waitFor();if(await p.locator('[data-subject=physio]').count())await p.locator('[data-subject=physio]').click();};
const home=async p=>{if(await p.locator('[data-action=home]').count())await p.locator('[data-action=home]').click();if(await p.locator('[data-action=library]').count())await p.locator('[data-action=library]').first().click();};
const detail=async(p,id)=>{await home(p);const card=p.locator(`[data-course="${id}"]`);if(!await card.isVisible())await p.locator('#archives:not([open]) > summary').click();await card.click();};
const position=async(p,id,card)=>{await p.evaluate(async({id,card})=>StudyStorage.put('progress',{...await StudyStorage.get('progress','positions'),[id+':all']:card},'positions'),{id,card});await p.reload();await ready(p);};
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(`http://127.0.0.1:${server.address().port}/Study-hub/`);await ready(p);
  assert.equal(await p.evaluate(async()=>(await StudyStorage.all('courses')).length),catalog.courses.length);
  assert.equal(await p.locator('#courseList .course-tile').count(),7);
  assert.equal(await p.locator('#archives .course-tile').count(),6);
  assert.equal(await p.locator('#archives .course-tile:visible').count(),0);
  await p.locator('#archives > summary').click();
  assert.equal(await p.locator('#archives .course-tile:visible').count(),6);
  await p.locator('[data-action=sync]').click();await ready(p);
  assert.equal(await p.locator('#archives[open]').count(),1);
  console.log('PASS Six archived courses hidden on open, accessible in Archives and retained through sync');
  for(const c of courses){await detail(p,c.id);assert.equal(await p.locator('.detail-modes button').count(),[2,4].includes(c.number)?4:3);assert.equal(await p.locator('[data-mode=exam]').count(),[2,4].includes(c.number)?1:0);assert.equal(await p.locator('[data-topic],.topics,.topic-heading').count(),0);assert.match(await p.locator('[data-mode=all]').innerText(),/Questions/);assert.equal(await p.locator('[data-mode=qcm] small').innerText(),String(c.cards.filter(q=>q.prof_question||q.qcm).length));}
  console.log('PASS Requested categories in every course; stars only in cardio; no themes');
  const c=courses[0],prof=c.cards.find(q=>q.prof_question);
  await position(p,c.id,prof.id);await detail(p,c.id);await p.locator('[data-mode=all]').click();await p.clock.install();await p.locator('[data-choice="0"]').click();await p.locator('[data-rate=again]').click();await detail(p,c.id);assert(await p.locator('[data-mode=due]').isDisabled());
  await p.clock.fastForward(599000);await detail(p,c.id);assert(await p.locator('[data-mode=due]').isDisabled());
  await p.clock.fastForward(16000);await detail(p,c.id);assert.equal(await p.locator('[data-mode=due] small').innerText(),'1');await p.locator('[data-mode=due]').click();assert.equal(await p.locator('.question-content').innerText(),prof.question_html);await p.locator('[data-choice="0"]').click();await p.locator('[data-rate=hard]').click();assert(await p.locator('[data-mode=due]').isDisabled());
  await p.clock.fastForward(86399000);await detail(p,c.id);assert(await p.locator('[data-mode=due]').isDisabled());await p.clock.fastForward(16000);await detail(p,c.id);assert.equal(await p.locator('[data-mode=due] small').innerText(),'1');
  console.log('PASS Professor question enters review after 10 minutes; rescheduling 1 day excludes it until its deadline');
  await p.evaluate(async id=>{const r=await StudyStorage.get('progress','reviews')||{};for(const k of Object.keys(r))delete r[k];r[id+':c1-001']={hard:true,due:Date.now()-1};r[id+':c1-002']={hard:true,due:Date.now()-1};await StudyStorage.put('progress',r,'reviews');},c.id);await p.reload();await ready(p);await detail(p,c.id);await p.locator('[data-mode=due]').click();await p.locator('[data-choice="0"]').click();await p.locator('[data-rate=hard]').click();await p.waitForFunction(()=>document.querySelector('.session-info')?.textContent.includes('QUESTION 1 / 1'));assert(await p.locator('[data-action=prev]').isDisabled());await p.locator('[data-choice="0"]').click();await p.locator('[data-rate=hard]').click();await p.waitForFunction(()=>document.querySelector('[data-mode=due]')?.disabled);console.log('PASS Reviewed cards leave the active due queue immediately, including back navigation');
  for(const c of courses){
   const combo=c.cards.find(q=>q.format==='combination');await position(p,c.id,combo.id);await detail(p,c.id);await p.locator('[data-mode=all]').click();assert.equal(await p.locator('.choice').count(),5);assert.deepEqual(await p.locator('.choice-letter').allTextContents(),['1','2','3','4','5']);await p.locator(`[data-choice="${combo.correct[0]}"]`).click();assert.equal(await p.locator('.result-label').innerText(),'Bonne réponse');
   for(const q of c.cards.filter(q=>q.format==='identification')){await position(p,c.id,q.id);await detail(p,c.id);await p.locator('[data-mode=all]').click();await p.waitForFunction(()=>document.querySelector('.question img')?.naturalWidth>0);await p.locator('.question img').click();assert(await p.locator('#figureViewer').isVisible());await p.locator('#figureViewer button').click();await p.locator(`[data-choice="${q.correct[0]}"]`).click();await p.waitForFunction(()=>document.querySelector('.answer img')?.naturalWidth>0);assert(await p.locator('.answer').isVisible());if(q.id===c.cards.at(-1).id){await p.screenshot({path:path.join(out,`c${c.number}-image-correction.png`)});}}
  }
  console.log('PASS All courses: combination labels survive shuffle; all PDF identifications and labelled corrections load and enlarge');
  const digestif=courses.find(c=>c.number===11);
  await detail(p,digestif.id);await p.locator('[data-mode=qcm]').click();
  assert.equal(await p.locator('.question-content').innerText(),digestif.cards.find(q=>q.prof_question).question_html);
  await p.locator('[data-action=mark]').click();await home(p);await detail(p,digestif.id);
  assert.equal(await p.locator('[data-mode=due] small').innerText(),'1');
  const additions=courses.filter(c=>c.number>=7);
  const previousCounts=[110,51,54,50,65,51,49];let checked=0;
  for(const course of additions){
   const first=previousCounts[course.number-7];
   await position(p,course.id,course.cards[first].id);await detail(p,course.id);await p.locator('[data-mode=all]').click();
   for(let i=first;i<course.cards.length;i++){const q=course.cards[i];assert.equal(await p.locator('.choice').count(),q.choices.length);assert(await p.locator('.question-content').innerText());if(q.question_html.includes('<table>'))assert(await p.locator('.question-content table').isVisible());await p.locator(`[data-choice="${q.correct[0]}"]`).click();assert.equal(await p.locator('.result-label').innerText(),'Bonne réponse',q.id);assert((await p.locator('.explanation').innerText()).length>30);if(q.answer_html.includes('<img'))await p.waitForFunction(()=>document.querySelector('.answer img')?.naturalWidth>0);if(i<course.cards.length-1)await p.locator('[data-action=next]').click();checked++;}
   console.log('PASS All choices, feedback, explanations and navigation for',course.title);
  }
  const last=additions.at(-1);
  assert.equal(checked,232);
  await position(p,last.id,last.cards.find(q=>q.question_html.includes('<table>')).id);
  await ctx.setOffline(true);await p.reload();await ready(p);
  assert.equal(await p.locator('#courseList .course-tile').count(),7);assert.equal(await p.locator('#archives .course-tile:visible').count(),0);
  await p.locator(`[data-course="${last.id}"]`).click();await p.locator('[data-mode=all]').click();await p.locator('.question-content table').waitFor();
  await p.screenshot({path:path.join(out,'offline-table.png')});await p.locator('[data-action=next]').click();await p.locator('[data-choice="0"]').click();await p.waitForFunction(()=>document.querySelector('.answer img')?.naturalWidth>0);await p.screenshot({path:path.join(out,'offline-correction.png')});console.log('PASS Offline archives, saved position in an expanded course, data table and PDF correction');
  const originalReview=await p.evaluate(()=>StudyStorage.get('progress','reviews'));
  await home(p);await p.locator('[data-action=subjects]').click();
  await p.screenshot({path:path.join(out,'subjects.png')});
  await p.locator('[data-subject=instru]').click();
  assert.equal(await p.locator('#courseList .course-tile').count(),9);
  assert.equal(await p.locator('#archives').count(),0);
  await p.locator('[data-course=gbm2330-ch1]').click();
  assert.equal(await p.locator('[data-mode=exam] small').innerText(),'4');
  await p.locator('[data-mode=exam]').click();
  assert.equal(await p.locator('.choice').count(),5);
  await p.locator('[data-choice="0"]').click();
  assert.equal(await p.locator('.result-label').innerText(),'Bonne réponse');
  await home(p);await p.locator('[data-course=gbm2330-final]').click();
  await p.locator('[data-mode=images]').click();
  await p.waitForFunction(()=>document.querySelector('.question img')?.naturalWidth>0);
  await p.locator('[data-action=reveal]').click();
  await p.waitForFunction(()=>document.querySelector('.answer img')?.naturalWidth>0);
  await p.locator('[data-action=mark]').click();
  await p.waitForFunction(()=>document.querySelector('.mark-button')?.getAttribute('aria-pressed')==='true');
  const final=JSON.parse(fs.readFileSync(source('gbm2330-final')));
  const firstFigure=final.cards.find(q=>q.question_html.includes('<img'));
  const review=await p.evaluate(()=>StudyStorage.get('progress','reviews'));
  const key=firstFigure.review_course+':'+firstFigure.id;
  assert(review[key].hard);assert.equal(review['gbm2330-final:'+firstFigure.id],undefined);
  const { [key]: addedReview, ...existingReview }=review;
  assert.deepEqual(existingReview,originalReview);
  await detail(p,firstFigure.review_course);
  assert.equal(await p.locator('[data-mode=due] small').innerText(),'1');
  console.log('PASS GBM2330 offline: all sections, exam choices, illustrated final, shared review and existing physiology progress');
  assert.deepEqual(errors,[]);await ctx.close();
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
