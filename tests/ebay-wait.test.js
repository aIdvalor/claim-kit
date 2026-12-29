import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answer } from '../src/answer.js';
import { evaluate } from '../src/claim.js';
import { buildPlan } from '../src/plan.js';
import { buildReport } from '../src/report.js';
const table = JSON.parse(readFileSync(new URL('../data/entities.json', import.meta.url)));
const base = { entityId:'ebay', carrierId:'usps', problem:'missing', deliveredDate:'2027-01-08', dateSource:'given' };
const SELLER = 'eBay’s message to the seller';
const STEP = 'eBay’s “Ask eBay to step in” form';
const text = m => m ? m.subject + '\n\n' + m.body : '';
const A = (day, extra={}) => answer({...base,...extra}, table, day);
const C = (day, extra={}) => {
 const i={...base,...extra};
 return evaluate({...i, estimatedDeliveryDate:i.deliveredDate, looked:true},table,{asOf:day});
};
const seller = /I am writing about eBay order/;
const escalation = /step in|I reported|I contacted the seller|The seller has not resolved/i;
const unsupported = /neighbor|household|chargeback|I have checked|\btoday\b|\blate\b/i;

test('eBay A: before the estimated date, hold a truthful seller draft', () => {
 const a=A('2026-12-29');
 assert.equal(a.kind,'wait');
 assert.equal(a.h1,'Wait until Fri, Jan 8, 2027, then Message the seller on eBay');
 assert.equal(a.held,'2027-01-08'); assert.equal(a.deadline,'2027-02-07');
 assert.equal(a.message.channel,SELLER);
 assert.equal(a.message.subject,'Item not received, order [order number]');
 assert.match(a.message.body,/The estimated delivery date was January 8, 2027, and I have not received the item\./);
 assert.doesNotMatch(text(a.message),escalation); assert.doesNotMatch(text(a.message),unsupported);
 assert.doesNotMatch(text(a.message),/delivered/);
 assert.deepEqual(buildReport(base,table,'2026-12-29').answer.message,a.message);
 const c=C('2026-12-29'); assert.equal(c.outcome,'wait'); assert.equal(c.template,null);
});

test('eBay B: estimated date is never stated as a delivered scan or date', () => {
 for(const day of ['2027-01-08','2027-01-09','2027-02-07']) for(const extra of [{},{scanStatus:'delivered',deliveryScanConfirmed:false}]) {
  const a=A(day,extra), c=C(day,extra);
  assert.equal(a.h1,'Message the seller on eBay now'); assert.equal(a.message.channel,SELLER);
  assert.equal(a.deadline,'2027-02-07');
  for(const m of [a.message,c.template]){
   assert.match(m.body,seller); assert.match(m.body,/estimated delivery date was January 8, 2027, and I have not received the item/);
   assert.doesNotMatch(text(m),/delivered/); assert.doesNotMatch(text(m),escalation); assert.doesNotMatch(text(m),unsupported);
  }
 }
 const p=buildPlan({entityId:'ebay',estimatedDeliveryDate:'2027-01-08'},table,'2027-01-09');
 assert.match(p.out.template.body,/estimated delivery date was January 8, 2027/);
});

test('eBay: signature drafts escalate only after recorded contact and three business days', () => {
 for(const extra of [{signature:true},{signature:true,scanStatus:'delivered'}]){
  for(const day of ['2026-12-29','2027-01-08','2027-01-09']){
   const a=A(day,extra); assert.equal(a.message.channel,SELLER); assert.doesNotMatch(text(a.message),escalation);
   assert.match(a.message.body,/A signature is recorded/);
   if(day>='2027-01-08'){const c=C(day,extra);assert.equal(c.template.when,'seller_contact');assert.doesNotMatch(text(c.template),escalation);}
  }
  const contacted={...extra,contactedSellerOn:'2027-01-08'};
  for(const day of ['2027-01-08','2027-01-11','2027-01-12']){
   assert.equal(A(day,contacted).message.channel,SELLER);
   assert.doesNotMatch(text(C(day,contacted).template),escalation);
  }
  const a=A('2027-01-13',contacted),c=C('2027-01-13',contacted);
  assert.equal(a.h1,'Ask eBay to step in');assert.equal(a.message.channel,STEP);
  for(const m of [a.message,c.template]){
   assert.match(m.subject,/signature recorded/);assert.match(m.body,/I contacted the seller through eBay/);
   assert.match(m.body,/a signature is recorded/i);assert.doesNotMatch(m.body,/delivered on/);
   assert.equal(/Tracking shows the item as delivered/.test(m.body),!!extra.scanStatus);
  }
 }
});

test('eBay: delivered scans are stated without assigning an estimated date', () => {
 for(const [day,extra] of [['2026-12-29',{}],['2027-01-09',{}],['2027-01-13',{contactedSellerOn:'2027-01-08'}]]){
  const marked={...extra,scanStatus:'delivered'};
  for(const m of [A(day,marked).message,day>='2027-01-08'?C(day,marked).template:null].filter(Boolean)){
   assert.match(m.body,/The estimated delivery date was January 8, 2027/);
   assert.match(m.body,/Tracking shows the item as delivered, but I have not received it/);
   assert.doesNotMatch(m.body,/delivered on/);
  }
  const page={...marked,dateSource:'page'};
  for(const m of [A(day,page).message,day>='2027-01-08'?C(day,page).template:null].filter(Boolean)){
   assert.match(m.body,/Tracking shows the item as delivered on January 8, 2027, but I have not received it/);
   assert.doesNotMatch(m.body,/estimated delivery date/);
  }
 }
 for(const scanStatus of ['in_transit','out_for_delivery','pickup_hold']){
  assert.equal(A('2027-01-09',{scanStatus}).message,null);
  assert.equal(C('2027-01-09',{scanStatus}).template,null);
 }
});

test('eBay: step in only after recorded seller contact and three business days', () => {
 const contacted={contactedSellerOn:'2027-01-08'};
 for(const day of ['2027-01-08','2027-01-09','2027-01-11','2027-01-12','2027-01-13','2027-01-14']){
  const ready=day>='2027-01-13';
  const a=A(day,contacted),c=C(day,contacted);
  assert.equal(a.h1,ready?'Ask eBay to step in':'Message the seller on eBay now');
  assert.equal(a.message.channel,ready?STEP:SELLER);
  for(const m of [a.message,c.template]){
   assert.equal(/step in/i.test(text(m)),ready);
   assert.doesNotMatch(text(m),/delivered/);assert.doesNotMatch(text(m),unsupported);
   if(ready)assert.match(m.body,/I contacted the seller through eBay about order .* and at least 3 business days have passed/);
  }
  assert.equal(A(day).message.channel,SELLER);assert.equal(C(day).template.when,'seller_contact');
 }
 for(const extra of [{},contacted,{...contacted,signature:true}]){
  assert.equal(A('2027-02-08',extra).kind,'closed');assert.equal(A('2027-02-08',extra).message,null);
  assert.equal(C('2027-02-08',extra).template,null);
 }
});

test('eBay: approximate and unknown dates never become exact dates in drafts', () => {
 const variants=[
  {dateSource:'approx'},{dateSource:'approx',scanStatus:'delivered'},
  {dateSource:'guess'},{dateSource:'guess',scanStatus:'delivered'},
  {deliveredDate:undefined,dateSource:'guess'},{deliveredDate:'invalid',dateSource:'approx'}
 ];
 for(const extra of variants) for(const signature of [false,true]) for(const contactedSellerOn of [undefined,'2027-01-08']){
  const a=A('2027-01-14',{...extra,signature,contactedSellerOn});
  assert.ok(a.message);assert.doesNotMatch(text(a.message),/January|February|2027|\[estimated delivery date\]|\[delivered date\]|undefined|null/);
  assert.match(a.message.body,/I have not received the item|I have not received it/);
  assert.equal(/Tracking shows the item as delivered/.test(a.message.body),extra.scanStatus==='delivered');
  assert.doesNotMatch(text(a.message),unsupported);
 }
 for(const dateSource of ['approx','guess']){
  for(const contactedSellerOn of [undefined,'2027-01-08']){
   const c=C('2027-01-14',{dateSource,contactedSellerOn});
   assert.doesNotMatch(text(c.template),/January|2027|\[estimated delivery date\]/);
   assert.match(c.template.body,/I have not received the item\./);
  }
 }
});

test('eBay damage draft does not turn an estimated date into a delivered date', () => {
 const a=A('2027-01-09',{problem:'damaged'});
 assert.match(a.message.body,/It arrived damaged\./);assert.doesNotMatch(a.message.body,/delivered|kept the item/);
 const marked=A('2027-01-09',{problem:'damaged',scanStatus:'delivered'});
 assert.match(marked.message.body,/Tracking shows the item as delivered, but it arrived damaged/);
 const page=A('2027-01-09',{problem:'damaged',scanStatus:'delivered',dateSource:'page'});
 assert.match(page.message.body,/delivered on January 8, 2027, but it arrived damaged/);
});
