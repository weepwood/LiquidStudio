const path=require('path'),fs=require('fs'),assert=require('node:assert/strict')
const {chromium}=require('playwright')
const url=require('node:url').pathToFileURL(path.resolve(__dirname,'../../水流质感实验室.html')).href
;(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH||undefined,args:['--enable-gpu']})
 const p=await b.newPage({viewport:{width:1240,height:790}})
 p.setDefaultTimeout(18000)
 const errors=[];p.on('pageerror',e=>errors.push(e.message))
 try{
  await p.goto(url)
  await p.waitForFunction(()=>live.rig?.steps>12)
  await p.evaluate(()=>{
    window.scan=async()=>{
      const rig=live.rig,dev=rig.dev,h=rig.hydro
      const buffers=[h.surf,h.loads,h.traces,h.events,h.currents,h.potential]
      const buf=dev.createBuffer({size:buffers.reduce((s,v)=>s+v.size,0),usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
      const enc=dev.createCommandEncoder()
      let k=0;for(const v of buffers){enc.copyBufferToBuffer(v,0,buf,k,v.size);k+=v.size}
      dev.queue.submit([enc.finish()]);await buf.mapAsync(GPUMapMode.READ)
      let offset=0
      const contents=buf.getMappedRange()
      const [F,L,P,D,C,A]=buffers.map((v,j)=>{let d=new (j===3?Uint32Array:Float32Array)(contents,offset,v.size/4);offset+=v.size;return d})
      if(![F,L,P,C,A].every(a=>a.every(Number.isFinite)))throw Error('nonfinite')
      let counts=[0,0,0,0],impulse=0,maxSpray=0,peak=0,low=0,clips=0,power=0,meanX=0,meanZ=0,w=0,far=0,foam=0
      let rings=Array.from({length:13},()=>Array(10).fill(0)),cover=0
      for(let j=0;j<F.length/4;j++){
        let t=P[12*j+8],value=F[4*j]
        const x=(j%128-64)*.05,z=(Math.floor(j/128)-64)*.05,r=Math.hypot(x,z)
        counts[t]++;if(t===1)maxSpray=Math.max(maxSpray,P[12*j+1])
        if(t&&Math.hypot(P[j*12],P[j*12+2])>1.6)far++
        if(D[j*4+3])impulse+=D[j*4+3]
        let m=L[8*j+3];w+=m;meanX+=x*m;meanZ+=z*m
        peak=Math.max(peak,value);low=Math.min(low,value);clips+=Math.abs(value)>.1799?1:0
        power+=value*value;foam+=F[4*j+3];cover+=F[4*j+3]>.2?1:0
        let row=rings[Math.floor(r*10)]
        if(!row)continue
        const v=[1,value,Math.abs(F[4*j+2]),m,Math.abs(L[j*8+1]),C[4*j+2],L[8*j+5],F[4*j+3],D[j*4+2]/1024,Math.hypot(C[j*4],C[j*4+1])]
        for(let k=0;k<v.length;k++)row[k]+=v[k]
      }
      for(let row of rings)for(let j=1;j<row.length;j++)row[j]=+(row[j]/row[0]).toFixed(4)
      buf.unmap();buf.destroy()
      return {i:live.field.i,tick:live.engine.ticks,counts,impulse,maxSpray,peak,low,clips,power,meanX:meanX/(w||1),meanZ:meanZ/(w||1),load:w,far,foam,cover,rings}
    }
  })
  let ids=process.argv.slice(2).map(Number)
  assert.ok(ids.every(i=>i===2||i===3))
  for(let i of ids.length?ids:[2,3]){
   await p.evaluate(i=>select(i),i)
   await p.waitForFunction(()=>live.engine.ticks>74)
   const get=async(label)=>{
    const r=await p.evaluate(()=>scan());delete r.rings
    console.log(label,JSON.stringify(r))
    return r
   }
   assert.ok(await p.evaluate(()=>live.field.hydro&&live.rig&&live.field.spray.every(q=>q.big)))
   const idle=await get('steady')
   let impacts=0,sprays=0,rising=0,surface=0
   for(let j=0;j<14;j++){
    await p.waitForTimeout(45)
    const r=await p.evaluate(()=>scan())
    assert.equal(r.clips,0)
    impacts+=r.impulse;sprays+=r.counts[1];rising+=r.counts[2];surface+=r.counts[3]
   }
   console.log('cumulative',i,impacts,sprays,rising,surface)
   assert.ok(impacts>0&&sprays>0&&rising>0&&surface>0)
   await p.evaluate(()=>{live.field.aim=[1.21,-.22]})
   await p.waitForTimeout(180)
   const flight=await get('flight')
   await p.waitForTimeout(990)
   const moved=await get('drag')
   await p.click('#valve')
   await p.waitForTimeout(920)
   const off=await get('decay')
   await p.waitForTimeout(3100)
   const rest=await get('rest')
   await p.evaluate(()=>{live.field.touch(-.83,.56,0,true)})
   await p.waitForTimeout(164)
   const touch=await get('touch')
   assert.ok(Math.abs(flight.meanX-idle.meanX)<.18)
   assert.ok(Math.abs(moved.meanX-1.21)<.12&&Math.abs(moved.meanZ+.22)<.12)
   assert.ok(off.power>rest.power&&rest.power<idle.power*.03)
   assert.ok(rest.counts[1]===0&&rest.counts[2]+rest.counts[3]<4)
   assert.ok(touch.power>rest.power&&Math.max(touch.peak,-touch.low)>.001)
   await p.click('#valve')
   await p.waitForTimeout(1000)
   await p.click('#particles')
   await p.waitForFunction(()=>live.field.census?.[2]>0)
   await p.waitForTimeout(380)
   console.log('active',await p.locator('#phases').innerText())
   assert.equal(await p.locator('#phases').isVisible(),true)
   await p.click('#particles')
   await p.evaluate(()=>Object.assign(live.field.p,{flow:175,wide:170,mu:0,noise:100,mist:100,waves:100}))
   await p.waitForTimeout(1250)
   const stress=await get('stress')
   assert.equal(stress.clips,0)
   for(let j=0;j<16;j++){await p.waitForTimeout(42);assert.equal((await p.evaluate(()=>scan())).clips,0)}
   await p.evaluate(()=>live.field.p.mist=0)
   await p.waitForTimeout(2000)
   const zero=await get('quiet')
   assert.equal(zero.counts[0],16384)

  }
  assert.deepEqual(errors,[])
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
