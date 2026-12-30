// Run with a WebGPU-capable Chromium build and Playwright.
// BEACHPAGE may point to a published page. Nothing is sent to a server by the test.
const assert=require('node:assert/strict'),path=require('node:path')
const {chromium}=require('playwright')
const url=(process.env.BEACHPAGE||require('node:url').pathToFileURL(path.resolve(__dirname,'../../水流质感实验室.html')).href)+'#beach'
;(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH||undefined,args:['--enable-gpu','--disable-background-timer-throttling']})
 const p=await b.newPage({viewport:{width:1440,height:900}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 try{
  await p.goto(url,{timeout:90000})
  await p.waitForFunction(()=>live.beachRenderer?.name==='WebGPU'&&live.field.tick>48,null,{timeout:12500})
  await p.evaluate(()=>{
   toggle(false)
   live.values().flow=0
   live.reset(false)
   const advance=n=>{
    const f=live.field
    for(let j=0;j<n;j++){f.step();if(f.steps.length===12)live.render()}
    live.render()
   }
   window.measure=async n=>{
    advance(n)
    const r=live.beachRenderer,dev=(live.rig||live.pendingRig).dev
    const size=coastN*coastN*8
    const buffer=dev.createBuffer({size:size*3,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
    const enc=dev.createCommandEncoder()
    r.state.forEach((texture,i)=>enc.copyTextureToBuffer({texture},{buffer,offset:i*size,bytesPerRow:8*coastN},[coastN,coastN]))
    dev.queue.submit([enc.finish()])
    await buffer.mapAsync(GPUMapMode.READ)
    const src=new DataView(buffer.getMappedRange())
    let light=0,peak=0,flash=0,motion=0,rockLight=0,energy=0
    for(let off=0;off<size*3;off+=2)if((src.getUint16(off,true)&0x7c00)===0x7c00)throw Error('nonfinite state')
    for(let off=0;off<size;off+=8){
     const h=src.getFloat16(off,true),l=src.getFloat16(off+size,true)
     const power=src.getFloat16(off+size*2+4,true),shift=src.getFloat16(off+size*2,true)
     light+=l;peak=Math.max(l,peak);energy+=h*h
     if(power>.05)flash++
     if(Math.abs(shift)>.0005)motion++
     if(!live.bed[off/2])rockLight+=l
    }
    buffer.unmap();buffer.destroy()
    return {light,peak,flash,motion,rockLight,energy}
   }
  })
  const sample=async n=>p.evaluate(n=>window.measure(n),n)
  const idle=await sample(12)
  assert.equal(idle.light,0);assert.equal(idle.flash,0)
  const rect=await p.locator('#liquid').boundingBox()
  const move=(x,y)=>p.mouse.move(rect.x+rect.width*x,rect.y+rect.height*y)
  await move(.28,.72);await p.mouse.down()
  for(let i=0;i<24;i++)await move(.28+i*.016,.72-.095*Math.sin(i/8))
  await p.mouse.up()
  await p.evaluate(()=>toggle(false))
  const trail=await sample(9),after=await sample(62),decay=await sample(225)
  console.log({idle,trail,after,decay})
  assert.ok(trail.light>10&&trail.flash>10&&trail.motion>10&&trail.energy>0)
  assert.equal(trail.rockLight,0)
  assert.ok(decay.light<trail.light*.06&&after.light>decay.light&&decay.energy<trail.energy*.04)
  await p.click('#particles')
  assert.ok(await p.evaluate(()=>live.field.solo))
  await p.click('#particles')
  for(let i=0;i<4;i++){
   await p.locator('.swatch').nth(i).click()
   await p.evaluate(()=>{live.reset(true);live.field.fall(-.25,1.86)})
   const check=await sample(7)
   assert.ok(check.light>0&&check.flash>0&&check.rockLight===0)
  }
  await p.evaluate(()=>{Object.assign(live.values(),{flow:150,force:150,sense:200,grain:180,density:175,power:185});live.render()})
  const high=await sample(240)
  assert.ok(high.peak<=1&&high.light>1&&high.rockLight===0)
  await p.evaluate(()=>{toggle(true);select(2)})
  await p.waitForFunction(()=>live.rig?.steps>4&&live.field.i===2&&live.engine.ticks>20)
  await p.keyboard.press('0')
  await p.waitForFunction(()=>live.beachRenderer?.name==='WebGPU'&&live.field.tick>49)
  await p.evaluate(()=>live.rig.dev.destroy())
  await p.waitForFunction(()=>live.beachRenderer?.name==='WebGL 2'&&live.field.tick>60)
  await p.keyboard.press('4')
  await p.waitForFunction(()=>live.field.i===3&&live.engine.ticks>35)
  assert.deepEqual(errors,[])
  console.log('PASS dark water, excited and recovering plankton, rock mask, presets, high load, scene switches and WebGPU loss')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
