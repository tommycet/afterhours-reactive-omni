/** Continuous Chromium compositor capture. No injected application state.
 * First run narrate-demo.py, build, then serve web/dist on DEMO_URL.
 * Run: node web/scripts/record-narrated-demo.mjs
 */
import { chromium, expect } from '@playwright/test';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../..',import.meta.url));
const work=process.env.DEMO_WORK_DIR||'/root/.hermes/cache/scratch/afterhours-narrated';
const url=process.env.DEMO_URL||'http://127.0.0.1:4173';
const narration=JSON.parse(await readFile(path.join(root,'evidence/demo/narrated/narration.json'),'utf8'));
// Fail before capturing if a requested spoken cue is absent (hyphenated numbers
// are single speech tokens, for example eighty-two).
const recorderSource=await readFile(fileURLToPath(import.meta.url),'utf8');
const cuePhrases=[...recorderSource.matchAll(/await cue\((['"])(.*?)\1/g)].map(match=>match[2]);
const speechTokens=narration.scenes.flatMap(s=>s.words.map(w=>w.text.toLowerCase().replace(/[^a-z0-9]/g,''))).join(' ');
for(const phrase of cuePhrases){
 const normalized=phrase.toLowerCase().split(' ').map(w=>w.replace(/[^a-z0-9]/g,'')).join(' ');
 if(!speechTokens.includes(normalized))throw Error(`Absent narration cue: ${phrase}`);
}
await mkdir(path.join(work,'frames'),{recursive:true});
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1600,height:900},deviceScaleFactor:1,reducedMotion:'no-preference'});
const page=await context.newPage();
const errors=[]; page.on('pageerror',error=>errors.push(String(error)));
await page.goto(url,{waitUntil:'networkidle'});
await page.getByTestId('failure-lab-ready').waitFor();
await page.getByTestId('recorded-proof-ready').waitFor();
await page.evaluate(()=>document.fonts.ready);
// A visible pointer follows actual Playwright mouse events; only the pointer is added.
await page.evaluate(()=>{
 const style=document.createElement('style');style.textContent='*{cursor:none!important}#demo-pointer{position:fixed;left:0;top:0;width:23px;height:29px;pointer-events:none;z-index:2147483647;filter:drop-shadow(0 1px 2px #0006)}#demo-pointer svg{width:100%;height:100%}.demo-click{position:fixed;width:34px;height:34px;border:2px solid #f35e36;border-radius:50%;pointer-events:none;z-index:2147483646;animation:demo-ring .45s ease-out forwards}@keyframes demo-ring{from{transform:scale(.5);opacity:.9}to{transform:scale(1.6);opacity:0}}';document.head.append(style);
 const pointer=document.createElement('div');pointer.id='demo-pointer';pointer.innerHTML='<svg viewBox="0 0 24 30"><path d="M2 2 3 24 9 18 14 28 18 26 13 17 22 16Z" fill="white" stroke="#202620" stroke-width="1.6" stroke-linejoin="round"/></svg>';document.body.append(pointer);
 addEventListener('mousemove',e=>pointer.style.transform=`translate(${e.clientX}px,${e.clientY}px)`);
 addEventListener('mousedown',e=>{const ring=document.createElement('div');ring.className='demo-click';ring.style.left=`${e.clientX-17}px`;ring.style.top=`${e.clientY-17}px`;document.body.append(ring);setTimeout(()=>ring.remove(),500)});
});
await page.mouse.move(740,690);
const cdp=await context.newCDPSession(page);
let firstTimestamp; const frames=[]; const writes=[];
let firstResolve;const firstFrame=new Promise(resolve=>firstResolve=resolve);
cdp.on('Page.screencastFrame',event=>{
 const index=frames.length;
 if(firstTimestamp===undefined){firstTimestamp=event.metadata.timestamp; firstResolve();}
 const file=path.join(work,'frames',String(index).padStart(6,'0')+'.jpg');
 frames.push({file,timestamp:event.metadata.timestamp,elapsed:event.metadata.timestamp-firstTimestamp});
 writes.push(writeFile(file,Buffer.from(event.data,'base64')));
 void cdp.send('Page.screencastFrameAck',{sessionId:event.sessionId});
});
await cdp.send('Page.startScreencast',{format:'jpeg',quality:92,maxWidth:1600,maxHeight:900,everyNthFrame:1});
await firstFrame;
const now=()=>Date.now()/1000-firstTimestamp;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,Math.max(0,ms)));
const until=async seconds=>delay((seconds-now())*1000);
const scenes=[];const actions=[];let mouse={x:740,y:690};
async function moveTo(locator,duration=550){
 const box=await locator.boundingBox();if(!box)throw Error('Invisible pointer target');
 const dest={x:box.x+box.width*.55,y:box.y+box.height*.52};
 const start={...mouse};const steps=24;
 for(let n=1;n<=steps;n++){const u=n/steps;const eased=u*u*(3-2*u);await page.mouse.move(start.x+(dest.x-start.x)*eased,start.y+(dest.y-start.y)*eased);await delay(duration/steps)}
 mouse=dest;
}
async function click(locator,label){await expect(locator).toBeVisible();await moveTo(locator);await page.mouse.down();await delay(80);await page.mouse.up();actions.push({time:now(),type:'click',label});}
async function scrollTo(locator,offset=105,duration=1100){
 const top=typeof locator==='number'?locator:await locator.evaluate((el,offset)=>el.getBoundingClientRect().top+scrollY-offset,offset);
 const start=now();await page.evaluate(async({top,duration})=>{
  const from=scrollY;const target=Math.max(0,Math.min(top,document.documentElement.scrollHeight-innerHeight));
  await new Promise(resolve=>{const begin=performance.now();const tick=t=>{const u=Math.min(1,(t-begin)/duration);const e=u<.5?4*u*u*u:1-Math.pow(-2*u+2,3)/2;scrollTo({top:from+(target-from)*e,behavior:'instant'});if(u<1)requestAnimationFrame(tick);else resolve()};requestAnimationFrame(tick)});
 },{top,duration});actions.push({time:now(),type:'scroll',from:start,to:await page.evaluate(()=>scrollY)});
}
const guide=page.getByTestId('recovery-guide');
async function checkpoint(label,phase,debt){
 await click(guide.getByRole('button',{name:label,exact:true}),label);
 await expect(page.getByTestId('failure-lab-phase')).toHaveText(phase);
 await expect(page.getByTestId('failure-lab-deficit')).toHaveText(`${debt} MockUSD`);
 await expect(guide.locator('.recovery-verdict')).toContainText(`${debt} MockUSD`);
 const state=await guide.locator('.recovery-verdict').innerText();
 actions.push({time:now(),type:'verified-state',label,phase,debt,state});
}
function wordCue(scene,phrase){
 const words=scene.words.map(w=>w.text.toLowerCase().replace(/[^a-z0-9]/g,''));
 const needle=phrase.toLowerCase().split(' ').map(w=>w.replace(/[^a-z0-9]/g,''));
 const index=words.findIndex((_,i)=>needle.every((word,j)=>words[i+j]===word));
 if(index<0)throw Error(`Missing audio cue ${phrase}`);
 return scene.words[index].start;
}
async function scene(id,perform=async()=>{}){
 const data=narration.scenes.find(s=>s.id===id); const start=now()+.55;
 const item={...data,start,end:start+data.duration};scenes.push(item);
 console.log('scene',id,start.toFixed(2),data.duration);
 await perform(item,async(phrase,fn,lead=0)=>{await until(start+wordCue(data,phrase)-lead);actions.push({time:now(),type:'speech-cue',scene:id,phrase});await fn()});
 await until(item.end+.65);
}
try {
 await scene('overview');
 await scene('networks',async(s,cue)=>{
  await cue('Base',()=>moveTo(page.getByTestId('hero-close-4')), .1);
  await cue('Reactive',()=>moveTo(page.getByTestId('diagram-reactive')), .35);
  await cue('Unichain',()=>moveTo(page.getByTestId('hero-open-5')), .35);
  await cue('The next round',()=>moveTo(page.locator('.acknowledgement-gate')), .25);
 });
 await scene('local-test',async(s,cue)=>{
  await cue('Let me',()=>click(page.getByRole('link',{name:'See how it recovers',exact:false}),'See how it recovers'));
  await delay(950);
  await scrollTo(guide);
  await click(guide.getByRole('button',{name:'View the recovery proof',exact:true}),'View the recovery proof');
  await expect(page.getByTestId('failure-lab-deficit')).toHaveText('5 MockUSD');
 });
 await scene('missing-money',async(s,cue)=>{
  await cue('five test dollars',()=>moveTo(guide.locator('.recovery-verdict dd').nth(0)),.3);
  await cue('Trading pauses',()=>moveTo(guide.locator('.recovery-verdict dd').nth(3)),.2);
 });
 await scene('partial-payment',async(s,cue)=>{
  await cue('Now we pay',()=>checkpoint('2 · Partial payment','PAUSED_INSOLVENT',2),.15);
  await cue('two are',()=>moveTo(guide.locator('.recovery-verdict dd').nth(0)),.25);
 });
 await scene('debt-cleared',async(s,cue)=>{
  await cue("Let's pay",()=>checkpoint('3 · Debt cleared','CLOSED',0),.15);
  await cue('trading is still closed',()=>moveTo(guide.locator('.recovery-verdict dd').nth(3)),.3);
  await cue('One trader',()=>checkpoint('4 · Open rejected','CLOSED',0),.15);
 });
 await scene('request',async(s,cue)=>{
  await cue('We add',()=>checkpoint('5 · Funds added','CLOSED',0),.1);
  await cue('and asks to open',()=>checkpoint('6 · Open requested','CLOSED',0),.8);
  await cue('An opening request',()=>moveTo(guide.locator('.recovery-verdict dd').nth(3)),.2);
 });
 await scene('trading-resumes',async(s,cue)=>{
  await cue('This time',()=>checkpoint('7 · Trading resumes','ACTIVE',0),.5);
  await cue('the next round opens',()=>moveTo(guide.locator('.recovery-verdict dd').nth(3)),.25);
 });
 // Navigate using the application's actual navigation, then frame the public proof.
 await click(page.locator('#site-navigation a[href="#paired-scheduled-proof"]'),'Evidence navigation');
 await delay(900);
 await scrollTo(page.locator('#paired-scheduled-proof'));
 await scene('public-proof',async(s,cue)=>{
  await cue('These six',()=>click(page.locator('#paired-scheduled-proof details > summary'),'See all six transactions and balances'),.6);
  await scrollTo(page.locator('[data-testid="paired-scheduled-stage-1"]'),110,900);
  await expect(page.locator('#paired-scheduled-proof .lifecycle-list li')).toHaveCount(6);
  await cue('round five opening',()=>moveTo(page.getByTestId('paired-scheduled-stage-5')),.3);
  await cue('Each link',()=>moveTo(page.getByTestId('paired-scheduled-stage-6').locator('a')),.2);
 });
 await scrollTo(page.locator('#paired-scheduled-proof .loop-note'),155,1000);
 await expect(page.locator('#paired-scheduled-proof .loop-note')).toContainText('382s');
 await expect(page.locator('#paired-scheduled-proof .loop-note')).toContainText('+376s');
 await scene('honest-timing',async(s,cue)=>{
  await cue('That run took',()=>moveTo(page.locator('#paired-scheduled-proof .loop-note strong').first()),.15);
  await cue('manual work',()=>moveTo(page.locator('#paired-scheduled-proof .loop-note p')),.3);
 });
 await scene('closing',async(s,cue)=>{
  await cue('The idea is simple',async()=>{await click(page.locator('#site-navigation .nav__link[href="#top"]'),'Overview navigation');await delay(700);await scrollTo(0,0,900)},3.0);
 });
 await delay(1000);
 const duration=now();
 await cdp.send('Page.stopScreencast');await Promise.all(writes);
 if(errors.length)throw Error('Browser errors: '+errors.join(';'));
 if(duration>=180)throw Error(`Recording exceeds limit: ${duration}`);
 if(frames.length<100)throw Error('Continuous motion capture missing');
 const concat=frames.map((frame,i)=>`file '${frame.file}'\nduration ${Math.max(.001,(frames[i+1]?.elapsed??duration)-frame.elapsed).toFixed(6)}`).join('\n')+`\nfile '${frames.at(-1).file}'\n`;
 await writeFile(path.join(work,'frames.ffconcat'),concat);
 const sources={};
 const distAssets=(await readdir(path.join(root,'web/dist/assets'))).map(file=>`web/dist/assets/${file}`);
 const sourceFiles=['web/dist/index.html',...distAssets,'web/src/App.tsx','web/src/styles.css','web/src/components/FailureLab.tsx','web/public/traces/golden-traces.json','web/public/traces/source.json','web/public/evidence/public-testnet.json','web/scripts/record-narrated-demo.mjs','web/scripts/render-narrated-demo.py','evidence/demo/narrated/storyboard.json','evidence/demo/narrated/narration.json',...narration.scenes.map(item=>item.audio)];
 for(const file of sourceFiles)sources[file]=createHash('sha256').update(await readFile(path.join(root,file))).digest('hex');
 const manifest={schemaVersion:1,recordingType:'Continuous Chromium compositor capture with actual app interactions; no injected application state; AI narration',viewport:{width:1600,height:900},duration,scenes,actions,frames:frames.map(({file,...rest})=>({...rest,file:path.basename(file)})),browser:browser.version(),errors,sources,voice:narration.voice};
 await writeFile(path.join(root,'evidence/demo/narrated/capture.json'),JSON.stringify(manifest,null,2)+'\n');
 console.log('CAPTURE COMPLETE',duration,frames.length);
}finally{await browser.close()}
