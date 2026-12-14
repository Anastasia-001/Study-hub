/* Activation runs on the access service. The issued license stays in this browser's IndexedDB. */
window.StudyAccess=(()=>{
 const API='https://study-hub-activation.zoutommy12.chatgpt.site';
 const licensePattern=/^[a-f0-9-]+\.[a-f0-9]{64}\.[a-f0-9]{64}$/;
 let grant=null;
 function remote(path){const url=new URL(path,location.href);return url.origin===API&&/^\/api\/courses\/[a-z0-9-]+$/.test(url.pathname);}
 function deviceIdentity(){return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
 async function saveLicense(db,result){
  if(typeof result.token!=='string'||!licensePattern.test(result.token))throw Error('Réponse d’activation invalide.');
  const next={token:result.token,activatedAt:result.activatedAt};
  await db.put('settings',next,'access');
  grant=next;
 }
 async function accessRequest(path,input,timeout=15000){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
  try{
   const options={signal:controller.signal,cache:'no-store',redirect:'error'};
   if(input)Object.assign(options,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
   const response=await fetch(API+path,options);
   let result;
   try{result=await response.json();}catch{throw Error('Le service d’activation est indisponible. Réessaie.');}
   if(!response.ok)throw Error(result.error||'Activation impossible.');
   return result;
  }finally{clearTimeout(timer);}
 }
 async function unlockWithEmail(db,device){
  const target=document.querySelector('#app');
  target.innerHTML=`<main class="access-screen"><section class="access-card">
   <div class="brand"><span class="brand-mark">S</span>study<span class="brand-light">hub</span><span class="brand-dot">.</span></div>
   <div class="access-heading"><h1>Accès à Study Hub</h1><p id="accessStatus" role="status"></p></div>
   <form id="activate">
    <div id="requestEmail"><label for="accessEmail">Adresse courriel</label><input id="accessEmail" type="email" autocomplete="email" maxlength="254" placeholder="toi@exemple.com"></div>
    <div id="requestVerification" hidden><label for="accessPin">Code reçu par courriel</label><input id="accessPin" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6"></div>
    <p id="accessError" class="access-error" role="alert"></p>
    <button id="accessContinue" class="primary" type="submit">Demander l’accès</button>
   </form>
   <div class="access-links"><a class="text-button" href="?acces=code" style="font-size:14px;color:var(--ink)">J’ai un code à 4 caractères</a></div>
   <div id="requestActions" hidden><button id="changeEmail" type="button" class="text-button">Changer d’adresse</button>
    <button id="refreshRequest" type="button" class="text-button" hidden>Actualiser ma demande</button></div>
   <p class="access-footnote">Tes révisions restent disponibles hors ligne après l’activation.</p>
  </section></main>`;
  const form=target.querySelector('#activate'),button=target.querySelector('#accessContinue');
  const status=target.querySelector('#accessStatus'),error=target.querySelector('#accessError');
  const actions=target.querySelector('#requestActions'),refresh=target.querySelector('#refreshRequest'),change=target.querySelector('#changeEmail');
  const emailField=target.querySelector('#accessEmail'),pinField=target.querySelector('#accessPin');
  let saved=await db.get('settings','emailAccess');
  let phase=saved?'pending':'request';
  function render(){
   const needsEmail=phase==='request',needsPin=phase==='verify';
   target.querySelector('#requestEmail').hidden=!needsEmail;
   target.querySelector('#requestVerification').hidden=!needsPin;
   emailField.required=needsEmail;
   emailField.disabled=!needsEmail;
   pinField.disabled=!needsPin;
   pinField.required=needsPin;
   actions.hidden=needsEmail;
   actions.classList.toggle('access-links',!needsEmail);
   refresh.hidden=!needsPin;
   status.textContent=needsEmail?'Entre ton adresse pour demander l’accès.':needsPin?
    'Demande approuvée. Entre le code envoyé à '+saved.email+'.':
    'Demande envoyée. Tu recevras un code à '+saved.email+' après approbation.';
   button.textContent=needsEmail?'Demander l’accès':needsPin?'Activer mon accès':'Vérifier ma demande';
  }
  await new Promise(resolve=>{
   let busy=false;
   function resumeRequest(){
    if(!document.hidden&&phase==='pending'&&navigator.onLine)check('status');
   }
   async function check(action){
    if(busy)return;
    busy=true;
    button.disabled=true;
    error.textContent='';
    try{
     if(!navigator.onLine)throw Error('Connecte-toi à Internet pour activer ton accès.');
     const input={deviceSecret:device};
     if(action==='request')input.email=emailField.value.trim();
     else input.id=saved.id;
     if(action==='verify')input.code=pinField.value;
     const result=await accessRequest('/api/email/'+action,input);
     if(result.token){
      await saveLicense(db,result);
      document.removeEventListener('visibilitychange',resumeRequest);
      await db.put('settings',null,'emailAccess');
      resolve();
      return;
     }
     if(typeof result.id!=='string'||!['pending','verify'].includes(result.status))throw Error('Réponse d’activation invalide.');
     if(action==='request'){
      saved={id:result.id,email:input.email};
      await db.put('settings',saved,'emailAccess');
     }
     phase=result.status;
     render();
    }catch(e){
     error.textContent=e.name==='AbortError'?'La connexion a pris trop de temps. Réessaie.':e instanceof TypeError?'Connexion au service impossible. Réessaie.':e.message;
    }finally{
     busy=false;
     button.disabled=false;
    }
   }
   form.addEventListener('submit',event=>{event.preventDefault();check(phase==='pending'?'status':phase);});
   refresh.addEventListener('click',()=>check('status'));
   change.addEventListener('click',async()=>{
    if(busy)return;
    await db.put('settings',null,'emailAccess');
    saved=null;
    phase='request';
    emailField.value=pinField.value=error.textContent='';
    render();
    emailField.focus();
   });
   document.addEventListener('visibilitychange',resumeRequest);
   render();
   if(saved)check('status');
  });
 }
 async function unlock(db){
  const saved=await db.get('settings','access');
  if(typeof saved?.token==='string'&&licensePattern.test(saved.token)){grant=saved;return;}
  let device=await db.get('settings','accessDevice');
  if(!/^[A-Za-z0-9_-]{43}$/.test(device||'')){device=deviceIdentity();await db.put('settings',device,'accessDevice');}
  let emailApproval=!!await db.get('settings','emailAccess');
  if(!emailApproval&&navigator.onLine){
   try{emailApproval=(await accessRequest('/api/access-config',null,4000)).emailApproval===true;}catch{}
  }
  if(emailApproval&&new URLSearchParams(location.search).get('acces')!=='code')return unlockWithEmail(db,device);
  const target=document.querySelector('#app');
  target.innerHTML=`<main class="access-screen"><section class="access-card"><div class="brand"><span class="brand-mark">S</span>study<span class="brand-light">hub</span><span class="brand-dot">.</span></div><div class="access-heading"><span class="eyebrow">ACCÈS PERSONNEL</span><h1>Prêt à réviser ?</h1><p>Entre le code reçu pour activer cet appareil.</p></div><form id="activate"><label for="accessCode">Code d’accès · 4 caractères</label><input id="accessCode" name="code" placeholder="Ex. 7K4M" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" required><p id="accessError" class="access-error" role="alert"></p><button class="primary" type="submit">Activer mon accès</button></form>${emailApproval?'<p class="access-note"><a href="./">Demander l’accès par courriel</a></p>':''}<p class="access-note">Sur iPhone, ajoute d’abord l’app à l’écran d’accueil, puis entre ton code depuis son icône.</p><div class="access-links"><button class="text-button" data-action="help">Installer sur iPhone</button><a href="${API}/admin?tab=codes" target="_blank" rel="noopener">Gérer mes codes</a></div><p class="access-footnote">Internet est nécessaire pour l’activation. Tes révisions restent disponibles hors ligne ensuite.</p></section></main>`;
  await new Promise(resolve=>{
   const form=target.querySelector('#activate'),field=target.querySelector('#accessCode'),button=form.querySelector('button'),error=target.querySelector('#accessError');let busy=false;
   form.addEventListener('submit',async event=>{
    event.preventDefault();if(busy)return;error.textContent='';
    if(!navigator.onLine){error.textContent='Connecte-toi à Internet pour activer ton accès.';return;}
    busy=true;button.disabled=true;button.textContent='Activation…';
    try{
     const result=await accessRequest('/api/redeem',{code:field.value,deviceSecret:device});
     await saveLicense(db,result);
     resolve();
    }catch(e){error.textContent=e.name==='AbortError'?'La connexion a pris trop de temps. Réessaie avec le même code.':e instanceof TypeError?'Connexion au service impossible. Réessaie.':e.message;}
    finally{busy=false;button.disabled=false;button.textContent='Activer mon accès';}
   });
  });
 }
 return {API,unlock,remote,get authorized(){return !!grant;},get token(){return grant?.token||'';}};
})();
