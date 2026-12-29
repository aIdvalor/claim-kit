import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { serve } from './serve.mjs';

const ROOT=join(dirname(fileURLToPath(import.meta.url)),'../..');
const local=process.env.LIVE_URL?null:await serve(ROOT);
const url=process.env.LIVE_URL||local.url;
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--no-sandbox','--host-resolver-rules=MAP *posthog.com ~NOTFOUND']});
let checks=0,cases=0;
const ok=(c,m)=>{assert.ok(c,m);checks++;};
const ids=['usps','ups','fedex','amazon','walmart','store','etsy','ebay'];
const carriers=['usps','ups','fedex'];
const claim=/Tracking shows[^.]*\bdelivered\b|shows as delivered|shows it delivered|was delivered|delivered on|shows a delivery|completed delivery/i;
const day='2026-12-20',asOf='2026-12-30';
const external=[],errors=[];

try{
 const ctx=await browser.newContext({viewport:{width:1280,height:1000},locale:'en-US',reducedMotion:'reduce'});
 await ctx.route('**/*',r=>{
   const u=r.request().url();
   if(new URL(u).hostname.includes('posthog'))return r.abort('blockedbyclient');
   if(u.startsWith(url)||u.startsWith('blob:')||u.startsWith('data:'))return r.continue();
   external.push(u);return r.abort('blockedbyclient');
 });
 const page=async()=>{const p=await ctx.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errors.push(e.message));return p;};
 const goto=async(p,u)=>{await p.goto('about:blank');await p.goto(u,{waitUntil:'domcontentloaded'});await p.waitForSelector('body[data-ready="1"]');};
 const draft=async p=>await p.isHidden('#msg-box')?null:await p.inputValue('#msg');

 async function enter(p,{id,problem='missing',variant='none',signature=false}){
   await goto(p,url+'?asof='+asOf);
   const carriersInput={
     usps:['USPS','9400111899223344556677'],
     ups:['UPS','1Z999AA10123456784'],
     fedex:['FedEx','123456789012'],
     amazon:['Amazon','TBA123456789012']
   };
   const [carrierName,number]=carriersInput[id]||carriersInput.usps;
   let paste=number;
   if(variant==='scan'||variant==='page'||signature||id==='fedex'){
     paste=carrierName+' Tracking\n'+number+'\nThis is the tracking information for my package';
     if(variant==='scan')paste+='\nDelivered';
     if(variant==='page')paste+='\nDelivered on December 20, 2026';
     if(signature)paste+='\nSignature received';
   }
   await p.fill('#paste',paste);
   if(['initial','approx-initial'].includes(variant)||problem==='damaged'){
     await p.click('details.opt-more > summary');
     if(problem==='damaged')await p.check('input[name=prob][value=damaged]',{force:true});
     if(variant==='initial'){
       await p.click('.date-pick[data-date="pick"]');await p.fill('#when',day);await p.dispatchEvent('#when','change');
     }
     if(variant==='approx-initial')await p.click('.date-pick[data-date="approx"]');
   }
   await p.click('#go');await p.waitForSelector('body[data-screen="2"][data-trail="done"]');
   if(!carriers.includes(id))await p.selectOption('#who',id);
   if(['usps','fedex'].includes(id)||await p.isVisible('#shipped-wrap')){
     if(await p.isVisible('#shipped'))await p.fill('#shipped','2026-12-01');
   }
   if(variant==='manual'){
     if(await p.isVisible('#said')){
       await p.selectOption('#said','pick');await p.fill('#said-date',day);await p.dispatchEvent('#said-date','change');
     }else{
       // USPS and FedEx show no delivered-date field here; their manual date is on the first screen.
       await p.click('#back');
       if(!(await p.locator('details.opt-more').evaluate(d=>d.open)))await p.click('details.opt-more > summary');
       await p.click('.date-pick[data-date="pick"]');await p.fill('#when',day);await p.dispatchEvent('#when','change');
       await p.click('#go');await p.waitForSelector('body[data-screen="2"][data-trail="done"]');
       // Returning resets selection from the pasted number.
       if(!carriers.includes(id))await p.selectOption('#who',id);
     }
   }
   if(variant==='approx'){
     if(await p.isVisible('#said'))await p.selectOption('#said','approx');
     else{
       await p.click('#back');
       if(!(await p.locator('details.opt-more').evaluate(d=>d.open)))await p.click('details.opt-more > summary');
       await p.click('.date-pick[data-date="approx"]');
       await p.click('#go');await p.waitForSelector('body[data-screen="2"][data-trail="done"]');
       if(!carriers.includes(id))await p.selectOption('#who',id);
     }
   }
 }
 const expectDelivered=(id,variant)=>['scan','page'].includes(variant)||(variant==='manual'&&!['usps','fedex','ups','etsy','ebay'].includes(id));

 function check(t,{id,variant,signature,problem,etsyReady=false},where){
   const label=[where,id,variant,problem,signature?'signature':'no signature'].join(' ')+'\n'+t;
   ok(t!==null,label+' draft missing');
   if(id==='ebay')return;
   let expected=expectDelivered(id,variant);
   if(variant==='manual'&&problem==='damaged'&&['usps','fedex'].includes(id)){
     expected=id==='usps'; // damaged USPS shows "Marked delivered"; FedEx does not
   }
   if(id==='etsy'&&problem==='missing'){
     if(etsyReady)ok(claim.test(t)===expected,label);
     else if(/Tracking shows/.test(t))ok(expected,label);
   }else ok(claim.test(t)===expected,label);
   const dated=variant==='page'||(variant==='manual'&&expected);
   if(!(id==='etsy'&&problem==='missing'))ok(/delivered on December 20, 2026|shows a delivery on December 20, 2026/.test(t)===dated,label+' date');
   if(problem==='damaged')ok(!/kept the item|can send photos/.test(t),label);
   else if(!(id==='etsy'&&!etsyReady)&&!(['walmart','store'].includes(id)&&signature))ok(/signature(?: or release)? is recorded|with a signature recorded/.test(t)===signature,label+' signature');
   ok(!/undefined|item with[,.]| on \.| ,/.test(t),label+' grammar');
 }

 const jobs=[];
 for(const id of ids)for(const problem of ['missing','damaged'])for(const signature of [false,true])
   for(const variant of ['none','scan','page','manual','approx'])jobs.push({id,problem,signature,variant});
 let next=0;
 const worker=async()=>{
   const p=await page();
   try{
    while(next<jobs.length){
     const j=jobs[next++];
     await enter(p,j);
     const t=await draft(p);
     check(t,j,'main');
     if(j.problem==='damaged')ok((await p.textContent('#tip')).includes('Keep the item and the box'),'damage tip');
     await p.reload({waitUntil:'domcontentloaded'});await p.waitForSelector('body[data-ready="1"]');
     const reloaded=await draft(p);
     ok(reloaded!==null,'reload draft '+JSON.stringify(j));
     if(j.id!=='ebay'){
       // A reload drops tracking and order numbers, but must keep the same delivery evidence.
       ok(claim.test(reloaded)===claim.test(t),'reload changed delivery claim '+JSON.stringify(j)+'\n'+t+'\n---\n'+reloaded);
       if(j.problem==='damaged')ok(!/kept the item|can send photos/.test(reloaded),'reload damage');
     }
     cases++;
    }
   }catch(e){next=jobs.length;throw e;}
   finally{await p.close();}
 };
 await Promise.all(Array.from({length:4},worker));

 const p=await page();
 // Older 13-field links still open. Their default delivered scan proves nothing.
 for(const id of ids)for(const problem of ['missing','damaged'])for(const source of ['guess','given','page','approx']){
   const date=source==='guess'?null:day;
   const arr=[1,id,carriers.includes(id)?id:'usps',carriers.includes(id)?null:id,problem,source,'guess',date,'2026-12-01',null,asOf,'delivered',0];
   const code=Buffer.from(JSON.stringify(arr)).toString('base64url');
   await goto(p,url+'#r='+code);
   const t=await draft(p),label='legacy '+id+' '+problem+' '+source+' '+t;
   ok(t!==null,label);
   if(id!=='ebay'&&!(id==='etsy'&&problem==='missing'))ok(claim.test(t)===(source==='page'),label);
   if(source!=='page'&&['usps','ups','fedex','amazon','walmart','store'].includes(id)){
     await p.click('#details-edit > summary');
     await p.selectOption('#prob2',problem==='damaged'?'missing':'damaged');
     await p.selectOption('#prob2',problem);
     ok(!claim.test(await draft(p)),label+' after edit');
   }
 }

 // First-screen dates are generic for every store, including Amazon and Walmart.
 for(const id of ['amazon','walmart','store','ups']){
   await enter(p,{id,variant:'initial'});
   ok(!claim.test(await draft(p)),id+' generic first-screen date');
 }
 await goto(p,url+'?demo=amazon&asof='+asOf);
 await p.waitForSelector('body[data-screen="2"][data-trail="done"]');
 ok(!claim.test(await draft(p)),'default demo date does not claim delivery');

 // Switching stores keeps the meaning of the date when it was entered.
 await enter(p,{id:'etsy',variant:'manual',problem:'damaged'});
 await p.selectOption('#who','amazon');
 ok(!claim.test(await draft(p)),'estimated date does not become delivered after switching');
 await enter(p,{id:'amazon',variant:'manual',problem:'damaged'});
 await p.selectOption('#who','etsy');
 ok((await draft(p)).includes('It was delivered on December 20, 2026'),'explicit delivered date survives switching');
 ok((await p.textContent('body')).includes('Not legal advice.'),'disclaimer');

 // v2: the user explicitly chooses whether tracking says delivered.
 for(const id of ['usps','ups','fedex','amazon','ebay','etsy'])for(const signature of [false,true]){
   await goto(p,url+'v2.html');
   const choose=s=>p.locator(s).check({force:true});
   if(carriers.includes(id)){await choose('input[name=buy][value=self]');await choose('input[name=carrier][value='+id+']');}
   else await choose('input[name=buy][value='+id+']');
   await p.click('#primary');
   await choose('input[name=scan][value=delivered]');
   await choose('input[name=sig][value='+(signature?'yes':'no')+']');
   if(id==='ups')await p.locator('input[name=dest]').first().check({force:true});
   await p.click('#primary');
   await p.click('#change-today');await p.fill('#asof',asOf);await p.dispatchEvent('#asof','change');
   await p.fill('#date-main',carriers.includes(id)&&id!=='ups'?'2026-12-01':day);await p.dispatchEvent('#date-main','change');
   if(['ebay','etsy'].includes(id)){await p.fill('#contacted',day);await p.dispatchEvent('#contacted','change');}
   await p.click('#primary');await p.click('#primary');await p.click('#skip-checks');
   ok(await p.isVisible('#msg-ready'),'v2 ready '+id);
   const t=(await p.textContent('#msg-subject'))+'\n'+(await p.locator('#msg-text').innerText());
   ok(/delivered|shows a delivery/.test(t),'v2 confirmed '+id+' '+t);
   ok(/signature(?: or release)? is recorded|with a signature recorded/.test(t)===signature,'v2 signature '+id+' '+t);
   if(id==='ups')ok(!/(?:delivered|shows a delivery) on December 20, 2026/.test(t),'v2 UPS due date '+t);
   if(id==='amazon')ok(t.includes('December 20, 2026'),'v2 Amazon delivered date');

   // v2 requires a scan choice. Exercise the unknown and alternate inputs through the same v2 engine in the browser.
   const results=await p.evaluate(async ({id,signature})=>{
     const {evaluate}=await import('./src/claim.js');
     const table=await (await fetch('./data/entities.json')).json();
     const base={entityId:id,looked:true,signature,shippedDate:'2026-12-01',contactedSellerOn:'2026-12-20'};
     if(['ebay','etsy'].includes(id))base.estimatedDeliveryDate='2026-12-20';
     else if(id==='ups')base.deliveredDate='2026-12-20';
     const out=[];
     for(const d of [
       {},{dateSource:'page',deliveredDate:'2026-12-20',scanStatus:'delivered'},
       {scanStatus:'delivered'},{dateSource:'approx',deliveredDate:'2026-12-27'},
       {scanStatus:'in_transit'},{deliveredDate:'2026-12-20',dateSource:'given',dateMeaning:'unknown'}
     ]){
       const i={...base,...d};
       if(id==='amazon'&&!i.deliveredDate)i.deliveredDate='2026-12-20';
       const o=evaluate(i,table,{asOf:'2026-12-30'});
       out.push({i:d,t:o.template?o.template.subject+'\n'+o.template.body:null});
     }
     return out;
   },{id,signature});
   for(const r of results){
     if(r.i.scanStatus==='in_transit'&&id!=='etsy'){ok(r.t===null,'v2 in transit '+id);continue;}
     if(!r.t||id==='ebay')continue;
     const confirmed=r.i.scanStatus==='delivered'||r.i.dateSource==='page'||(id==='amazon'&&!r.i.dateSource);
     if(id==='amazon'&&r.i.dateSource==='approx') {ok(!claim.test(r.t),'v2 amazon approx '+r.t);continue;}
     if(id!=='etsy'||signature)ok(claim.test(r.t)===confirmed,'v2 '+JSON.stringify({id,signature,r}));
   }
 }
 ok(external.length===0,'no external requests: '+external.join(', '));
 ok(errors.length===0,'no page errors: '+errors.join(', '));
 console.log('delivery-claims: PASS · '+checks+' checks · '+cases+' main cases · PostHog blocked · 0 page errors');
}finally{await browser.close();if(local)local.close();}
