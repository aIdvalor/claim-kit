import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { serve } from './serve.mjs';
import { encodeShare, toSharePayload } from '../../src/report.js';

const ROOT=join(dirname(fileURLToPath(import.meta.url)),'../..');
const {url,close}=await serve(ROOT);
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--no-sandbox']});
let checks=0; const ok=(c,m)=>{assert.ok(c,m);checks++;};
try{
 const ctx=await browser.newContext({viewport:{width:1440,height:1000},locale:'en-US',permissions:['clipboard-read','clipboard-write'],reducedMotion:'reduce'});
 const external=[],errors=[];
 await ctx.route('**/*',r=>{const u=r.request().url();if(u.startsWith(url)||u.startsWith('blob:')||u.startsWith('data:'))return r.continue();if(!u.includes('posthog.com'))external.push(u);return r.abort('blockedbyclient');});
 const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
 const open=async(day,extra={})=>{
  const i={entityId:'ebay',sellerId:'ebay',carrierId:'usps',problem:'missing',deliveredDate:'2027-01-08',dateSource:'given',...extra};
  await p.goto('about:blank');await p.goto(url+'#r='+encodeShare(toSharePayload(i,day)),{waitUntil:'networkidle'});
  await p.waitForSelector('body[data-ready="1"]');
 };
 const copy=async()=>{await p.click('#copy');return p.evaluate(()=>navigator.clipboard.readText());};
 const enter=async(day,paste,date)=>{ 
  await p.goto('about:blank');await p.goto(url+'?asof='+day,{waitUntil:'networkidle'});await p.waitForSelector('body[data-ready="1"]');
  await p.fill('#paste',paste);
  if(date){await p.click('details.opt-more > summary');await p.click('.date-pick[data-date="pick"]');await p.fill('#when',date);}
  await p.click('#go');await p.waitForSelector('body[data-trail="done"]');await p.selectOption('#who','ebay');
 };

 for(const [day,label] of [['2026-12-29','A'],['2027-01-09','B']]){
  await enter(day,'9400111899223344556677','2027-01-08');
  const copied=await copy(), channel=await p.textContent('#msg-to');
  ok(copied.startsWith('Item not received'),label+': seller subject');
  ok(copied.includes('The estimated delivery date was January 8, 2027, and I have not received the item.'),label+': estimated date');
  ok(!/step in|delivered|reported|neighbor/i.test(copied),label+': no unsupported claims');
  ok(channel.includes('eBay’s message to the seller'),label+': seller channel');
  ok(channel.includes('You can send this from Fri, Jan 8, 2027')===(label==='A'),label+': send-from label');
  ok(await p.textContent('#h1-2')===(label==='A'?'Wait until Fri, Jan 8, 2027, then Message the seller on eBay':'Message the seller on eBay now'),label+': headline');
 }

 await enter('2026-12-27','USPS Tracking\n9400 1118 9922 3344 5566 77\nDelivered, In/At Mailbox\nYour item was delivered in or at the mailbox on December 26, 2026 in ANYTOWN, WA 98000.');
 let copied=await copy();
 ok(copied.includes('Tracking shows the item as delivered on December 26, 2026, but I have not received it.'),'pasted delivered date');
 await enter('2027-01-09','USPS Tracking\n9400 1118 9922 3344 5566 77\nYour item was delivered, signed by JANE DOE.','2027-01-08');
 copied=await copy();
 ok(copied.includes('Tracking shows the item as delivered'),'pasted delivered scan without date');
 ok(copied.includes('estimated delivery date was January 8, 2027'),'separate estimate retained');
 ok(!copied.includes('delivered on'),'estimate not used as delivered date');
 ok(copied.includes('A signature is recorded.'),'pasted signature retained');
 ok(!/step in/i.test(copied),'signature does not escalate before contact');

 for(const day of ['2026-12-29','2027-01-09']){
  await open(day,{signature:true});
  copied=await copy();
  ok(copied.includes('A signature is recorded.')&&!/step in/i.test(copied),'shared signature seller draft '+day);
  ok(!/delivered/.test(copied),'shared default scan is unknown '+day);
  await p.selectOption('#who','store');await p.selectOption('#who','ebay');
  copied=await copy();ok(!/delivered/.test(copied),'editing shared report does not invent a scan');
  await open(day,{problem:'damaged'});
  copied=await copy();ok(copied.includes('It arrived damaged.')&&!/delivered/.test(copied),'shared damage draft');
 }
 await open('2027-01-09',{dateSource:'page',scanStatus:'delivered'});
 ok((await copy()).includes('delivered on January 8, 2027'),'shared known delivered date');
 for(const extra of [{dateSource:'approx',deliveredDate:'2027-01-06'},{dateSource:'guess',deliveredDate:null}]){
  await open('2027-01-09',extra);copied=await copy();
  ok(copied.includes('I have not received the item.'),'uncertain date seller draft');
  ok(!/2027|delivered|step in/.test(copied),'uncertain date omitted');
 }
 await open('2027-02-08');ok(await p.isHidden('#msg-box'),'closed eBay case has no draft');
 ok(await p.locator('body').innerText().then(t=>t.includes('Not legal advice.')),'index disclaimer');

 async function v2(day,{signature=false,contacted=''}={}){
  await p.goto('about:blank');await p.goto(url+'v2.html',{waitUntil:'networkidle'});await p.waitForSelector('body[data-ready="1"]');
  const choose=sel=>p.locator(sel).check({force:true});
  await choose('input[name=buy][value=ebay]');await p.click('#primary');
  await choose('input[name=scan][value=delivered]');await choose('input[name=sig][value='+(signature?'yes':'no')+']');await p.click('#primary');
  await p.click('#change-today');await p.fill('#asof',day);await p.dispatchEvent('#asof','change');
  await p.fill('#date-main','2027-01-08');await p.dispatchEvent('#date-main','change');
  if(contacted){await p.fill('#contacted',contacted);await p.dispatchEvent('#contacted','change');}
  await p.click('#primary');await p.click('#primary');await p.click('#skip-checks');
  ok(await p.isVisible('#msg-ready'),'v2 draft visible '+day);
  await p.click('#primary');return p.evaluate(()=>window.__lastCopied||'');
 }
 for(const signature of [false,true]){
  for(const [day,contacted,step] of [['2027-01-09','',false],['2027-01-12','2027-01-08',false],['2027-01-13','2027-01-08',true]]){
   copied=await v2(day,{signature,contacted});
   ok(/step in/i.test(copied)===step,'v2 escalation '+day+' signature '+signature);
   ok(copied.includes('estimated delivery date was January 8, 2027'),'v2 estimated date');
   ok(copied.includes('Tracking shows the item as delivered'),'v2 confirmed delivery');
   ok(!/delivered on|neighbor/.test(copied),'v2 no invented date or checks');
   ok(/signature is recorded/.test(copied)===signature,'v2 signature');
  }
 }
 ok(external.length===0,'no external requests: '+external.join(', '));
 ok(errors.length===0,'no page errors: '+errors.join(', '));
 console.log('ebay-wait: PASS · '+checks+' checks · PostHog blocked · 0 other non-local · 0 page errors');
}finally{await browser.close();close();}
