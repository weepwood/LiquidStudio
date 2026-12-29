const assert=require('assert/strict'),fs=require('fs'),path=require('path')
const {chromium}=require('playwright')
const url=require('node:url').pathToFileURL(path.resolve(__dirname,'../../水流质感实验室.html')).href
;(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH||undefined,args:['--enable-gpu']})
 const p=await b.newPage({viewport:{width:1440,height:900}})
 try{
  const errs=[]
  p.on('pageerror',e=>errs.push(e.message))
  await p.goto(url)
  await p.waitForFunction(()=>live.rig?.steps>=24,undefined,{timeout:12000})
  await p.click('#expose')
  await p.waitForFunction(()=>live.rig.count>=48,undefined,{timeout:9000})
  console.log('paused',await p.locator('#quality').innerText())
  const stats=await p.evaluate(async()=>{
   const g=live.rig,dev=g.dev,n=live.field.markers[1],k=g.factor
   const bytes=n*k*80,buf=dev.createBuffer({size:bytes,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
   const enc=dev.createCommandEncoder()
   enc.copyBufferToBuffer(g.fine,0,buf,0,bytes)
   dev.queue.submit([enc.finish()]);await buf.mapAsync(GPUMapMode.READ)
   const a=new Float32Array(buf.getMappedRange())
   let mass=0,ref=0,error=0,maxDelta=0,spread=0,maxAffine=0,count=0
   for(let i=0;i<n;i++){
    let sum=0
    for(let j=0;j<k;j++){
     let t=(i*k+j)*20
     sum+=a[t+3]
     maxDelta=Math.max(maxDelta,a[t+7])
     if(a[t+7]>.00001)count++
     maxAffine=Math.max(maxAffine,Math.abs(a[t+8]))
     if(j&&Math.abs(a[t+4]-a[t-16])+Math.abs(a[t+5]-a[t-15])+Math.abs(a[t+6]-a[t-14])>1e-5)spread++
    }
    const vol=live.field.parents[i*8+3]
    ref+=vol;mass+=sum;error=Math.max(error,Math.abs(sum-vol))
   }
   const ok=a.every(Number.isFinite)
   buf.unmap();buf.destroy()
   return {n,k,fine:k*n,mass,ref,error,maxDelta,spread,maxAffine,count,ok}
  })
  console.log('GPU values',stats)
  assert.ok(stats.ok&&stats.error===0&&stats.maxDelta>.0001&&stats.maxAffine>.001&&stats.spread>stats.n)
  const now=await p.evaluate(()=>live.field.tick)
  const [img]=await Promise.all([p.waitForEvent('download'),p.click('#save')])
  assert.ok(fs.statSync(await img.path()).size>60000)
  await p.click('#particles');await p.waitForTimeout(200)
  console.log('meter',await p.locator('#meter').innerText())
  assert.equal(await p.evaluate(()=>live.field.tick),now)
  await p.click('#particles')
  await p.waitForFunction(()=>live.rig.count>=48)
  await p.click('#solveTab');await p.locator('#p_light').fill('52')
  await p.waitForFunction(()=>live.values().light===52&&live.rig.count<48,undefined,{timeout:1800})
  await p.click('#expose')
  await p.waitForFunction(t=>live.field.tick>=t+10,now)
  await p.click('#valve')
  await p.waitForFunction(()=>live.field.rest>.91)
  assert.equal(await p.evaluate(()=>live.field.markers[MAP_END+83]),0)
  console.log('stable pause, save, reset on light change, resume, shutoff OK')
  await p.evaluate(()=>{for(let i=0;i<15;i++)select((i*7+1)%9);select(3)})
  await p.waitForFunction(()=>live.rig&&live.field.i===3&&live.field.markers?.[1]>6700)
  await p.setViewportSize({width:390,height:812})
  await p.waitForTimeout(300)
  await p.evaluate(()=>{live.rig.dev.destroy()})
  await p.waitForFunction(()=>!live.rig&&live.gpu&&live.field.tick>110)
  assert.equal(await p.evaluate(()=>!!live.canvas.getContext('webgl2')),true)
  console.log('rapid switching, device loss fallback OK')
  assert.deepEqual(errs,[])
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
