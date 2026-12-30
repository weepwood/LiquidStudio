// Browser smoke test for the deterministic input recorder and replay button.
'use strict'
const assert=require('node:assert/strict'),path=require('node:path')
const {chromium}=require('playwright')
const {pathToFileURL}=require('node:url')
const file=process.env.LIQUID_PAGE||path.resolve(__dirname,'../../水流质感实验室.html')
;(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH||undefined,args:['--enable-gpu','--disable-background-timer-throttling']})
 const p=await b.newPage({viewport:{width:1200,height:800}}),errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 try{
  await p.goto(pathToFileURL(file).href+'#rainforest')
  await p.waitForFunction(()=>live.beachRenderer?.name&&live.field?.i===10,{timeout:15000})
  await p.click('#replay')
  const rect=await p.locator('#liquid').boundingBox()
  await p.mouse.move(rect.x+rect.width*.30,rect.y+rect.height*.65)
  await p.mouse.down()
  for(let i=1;i<18;i++)await p.mouse.move(rect.x+rect.width*(.30+i*.012),rect.y+rect.height*(.65-.1*Math.sin(i/4)))
  await p.mouse.up()
  await p.click('#replay')
  const recorded=await p.evaluate(()=>({events:live.replay.events.length,label:$('#replay .text').textContent}))
  assert.ok(recorded.events>=3)
  assert.equal(recorded.label,'回放轨迹')
  await p.click('#replay')
  await p.waitForFunction(()=>live.replay.playing,{timeout:5000})
  await p.waitForFunction(()=>!live.replay.playing,{timeout:15000})
  const done=await p.evaluate(()=>({label:$('#replay .text').textContent,tick:live.field.tick}))
  assert.equal(done.label,'回放轨迹')
  assert.ok(done.tick>48)
  assert.deepEqual(errors,[])
  console.log('PASS input recording and deterministic replay',recorded.events,'events')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
