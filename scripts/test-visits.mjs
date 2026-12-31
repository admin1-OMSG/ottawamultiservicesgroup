import {readFileSync} from 'node:fs'
import ts from 'typescript'
import assert from 'node:assert/strict'
const source=readFileSync(new URL('../src/lib/marketing-consent.ts', import.meta.url),'utf8')
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText
const mk=()=>{let data=new Map();return {getItem:k=>data.get(k)??null, setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)}}
let now=Date.parse('2026-12-31T02:00:00Z'); Date.now=()=>now
let called=0,i=0;globalThis.Element=class{}
const origin='https://www.ottawamultiservicesgroup.com'
async function load(url='/',st=mk(),ss=mk(),ua='Mozilla/5.0 Safari/537.36',auto=false){
 const events=new Map()
 globalThis.document={visibilityState:'visible',cookie:'',referrer:''}
 globalThis.window={localStorage:st,sessionStorage:ss,location:new URL(url,origin),navigator:{userAgent:ua,webdriver:auto},history:{replaceState:(s,t,u)=>window.location=new URL(u,origin)},dispatchEvent(){},addEventListener:(ev,cb)=>events.set(ev,cb),removeEventListener:(ev)=>events.delete(ev)}
 window.self=window.top=window
 const lib=await import('data:text/javascript;base64,'+Buffer.from(js+'\n//'+i++).toString('base64'))
 const mode=lib.checkTrafficLink()
 lib.guardMarketingNavigation(window.location.href)
 const stop=lib.startVisitCounter(async()=>{called++;return true})
 const act=(delay=5000,trust=true)=>{now+=delay;events.get('pointerdown')?.({isTrusted:trust,target:null})}
 return {lib,mode,stop,act}
}
const st=mk()
let a=await load('/',st)
a.act();assert.equal(called,0)
a.lib.setMarketingConsent('rejected',true)
a.act(5000,false);assert.equal(called,0)
a.act();assert.equal(called,1)
a.act(80000);assert.equal(called,1)
a.stop()
let second=await load('/services',st)
second.act();assert.equal(called,1)
second.act(1800001);assert.equal(called,2)
second.stop()
for (let [u,agent,web] of [['/admin'],['/quote?utm_source=test'],['/quote?utm_source=qa'],['https://preview.example.org/'],['/','Googlebot/2.1'],['/','Mozilla/5.0 HeadlessChrome'],['/','Mozilla/5.0',true],['/','ChatGPT-User/1.0'],['/','facebookexternalhit'],['/','Bingbot/2.0'],['/','Mozilla Firefox/1.0 Lighthouse'],['/','Applebot/0.1']]){
 let t=await load(u,mk(),mk(),agent,web);t.lib.setMarketingConsent('rejected',true);t.act();assert.equal(called,2,u+': '+agent);t.stop()
}
let testSt=mk(),tabStore=mk()
let qa=await load('/?traffic=test',testSt,tabStore);qa.lib.setMarketingConsent('rejected',true);qa.act();assert.equal(called,2);assert.equal(qa.mode,'test')
qa=await load('/services',testSt,tabStore);qa.act();assert.equal(called,2)
qa=await load('/services',testSt);qa.act();assert.equal(called,3)
let admin=await load('/?traffic=internal&utm_source=facebook',testSt);assert.equal(admin.mode,'internal');assert.equal(window.location.search,'?utm_source=facebook')
admin.act(2000000);assert.equal(called,3)
let reload=await load('/services',testSt);reload.act(2000000);assert.equal(called,3)
let hold=await load('/');hold.lib.setMarketingConsent('rejected',true);hold.lib.setAdminCheckPending(true);hold.act();assert.equal(called,3)
hold.lib.setAdminCheckPending(false);document.visibilityState='hidden';hold.act();assert.equal(called,3)
document.visibilityState='visible';hold.act();assert.equal(called,4)
console.log('PASS: consent, no interaction, interaction, cross-tab dedup, inactivity, routes, QA, crawlers, automation, session opt-out, permanent opt-out, retention of campaign source, pending role and hidden document. No outbound requests.')
let social=await load('/?igsh=aa_bb_cc')
social.lib.setMarketingConsent('rejected',true)
assert.equal(social.lib.isPublicMarketingUrl(window.location.href,origin),false)
social.act()
assert.equal(called,5)
assert.equal(social.lib.isPublicVisitUrl('/?igsh=ABC&token=123',origin),false)
assert.equal(social.lib.isPublicVisitUrl('/admin?gclid=ABC',origin),false)
assert.equal(social.lib.isPublicVisitUrl('/?gclid=ABC',origin),true)
const summarySource=readFileSync(new URL('../src/lib/visit-summary.ts', import.meta.url),'utf8')
const code=ts.transpileModule(summarySource,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText
const {visitSummary}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
const row=(day,visits,limited=false)=>({day,visits,limited})
const sample=[row('2026-12-30',3),row('2026-12-31',2,true)]
const start=visitSummary(sample.slice(0,1),new Date('2026-12-31T02:00:00Z'))
assert.equal(start[0].partial,true)
assert.deepEqual(start.map(s=>s.total),[3,null,null,null])
const next=visitSummary(sample,new Date('2027-01-01T05:01:00Z'))
assert.deepEqual(next.map(s=>s.total),[0,2,5,null])
assert.equal(next[2].limited,true)
assert.equal(next[2].partial,true)
const after=visitSummary(sample,new Date('2027-01-08T06:00:00Z'))
assert.deepEqual(after.map(s=>s.total),[0,0,0,5])
assert.equal(after[2].partial,false)
assert.equal(after[3].partial,true)
assert.equal(visitSummary([]),null)
console.log('PASS: social links, privacy, Ottawa midnight, year boundary, partial periods, unavailable data and throttling warnings.')
