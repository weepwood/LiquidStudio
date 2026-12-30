// Dedicated WebGPU renderer. The WebGL/CPU path stays available if adapter
// acquisition, pipeline compilation or presentation fails.
const kernels=/*WGSL*/{}
async function makeGPU(studio){
 if(!navigator.gpu)return null
 const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'})
 if(!adapter||adapter.info?.isFallbackAdapter)return null
 const dev=await adapter.requestDevice()
 let usable=false
 const fail=error=>{
  console.warn('WebGPU',String(error?.message||error))
  if(usable){usable=false;studio.restoreGraphics();dev.destroy()}
 }
 dev.addEventListener('uncapturederror',e=>{e.preventDefault();fail(e.error)})
 dev.lost.then(fail)
 const canvas=studio.canvas.cloneNode(false),ctx=canvas.getContext('webgpu')
 if(!ctx){dev.destroy();return null}
 const fmt=navigator.gpu.getPreferredCanvasFormat()
 ctx.configure({device:dev,format:fmt,alphaMode:'opaque'})
 dev.pushErrorScope('validation')
 const queue=dev.queue,geom=new Geometry()
 const B=GPUBufferUsage,T=GPUTextureUsage
 const alloc=(size,usage=B.STORAGE)=>dev.createBuffer({size,usage})
 const ubo=alloc(320,B.UNIFORM|B.COPY_DST),params=new Float32Array(80)
 const vertex=alloc(geom.data.byteLength,B.VERTEX|B.COPY_DST)
 const element=alloc(geom.ids.byteLength,B.INDEX|B.COPY_DST)
 const cells=72*40*72,capacity=14500*8
 const parents=alloc(14500*32,B.STORAGE|B.COPY_DST|B.COPY_SRC)
 const gas=alloc(14500*20,B.STORAGE|B.COPY_DST)
 const state=[0,1].map(()=>alloc(capacity*80,B.STORAGE|B.COPY_SRC))
 const sums=alloc(cells*16,B.STORAGE|B.COPY_DST)
 const grid=alloc(cells*32),pa=alloc(cells*4),pb=alloc(cells*4),rhs=alloc(cells*4)
 const volume=[0,1].map(()=>dev.createTexture({dimension:'3d',size:[112,40,72],format:'rgba8unorm',usage:T.STORAGE_BINDING|T.TEXTURE_BINDING}).createView())
 const count=128*128
 const dynamics=bytes=>alloc(bytes,B.STORAGE|B.COPY_DST|B.COPY_SRC)
 const surf=dynamics(count*16),loads=dynamics(count*32),pot=[dynamics(count*32),dynamics(count*32)]
 const totals=dynamics(16)
 const readCounts=alloc(16,B.COPY_DST|B.MAP_READ)
 let pendingCounts=false,stamp=-999,showing=false
 const runoff=[dynamics(count*8),dynamics(count*8)]
 const traces=dynamics(count*48),events=dynamics(count*16),currents=dynamics(count*16)
 const maps=[0,1].map(()=>dev.createTexture({size:[128,128],format:'rgba16float',usage:T.STORAGE_BINDING|T.TEXTURE_BINDING}).createView())
 const linear=dev.createSampler({magFilter:'linear',minFilter:'linear'})
 const repeat=dev.createSampler({magFilter:'linear',minFilter:'linear',mipmapFilter:'linear',addressModeU:'repeat',addressModeV:'repeat'})
 const photo=(w,h,bytes,dynamic=false)=>{
  let pixels=bytes
  if(bytes?.length===w*h*3){
   pixels=new Uint8Array(w*h*4)
   for(let i=0,j=0;i<bytes.length;i+=3,j+=4){
    pixels[j]=bytes[i];pixels[j+1]=bytes[i+1];pixels[j+2]=bytes[i+2];pixels[j+3]=255
   }
  }
  const levels=dynamic?1:7
  const tex=dev.createTexture({size:[w,h],format:'rgba8unorm',mipLevelCount:levels,usage:T.TEXTURE_BINDING|T.COPY_DST})
  for(let level=0;level<levels&&!dynamic;level++){
   queue.writeTexture({texture:tex,mipLevel:level},pixels,{bytesPerRow:w*4},[w,h])
   if(level+1===levels)break
   const small=new Uint8Array(w*h)
   for(let y=0,j=0;y<h;y+=2)for(let x=0;x<w;x+=2){
    const p=4*(y*w+x)
    for(let k=p;k<p+4;k++)small[j++]=(pixels[k]+pixels[k+4]+pixels[k+w*4]+pixels[k+w*4+4]+2)>>2
   }
   pixels=small;w/=2;h/=2
  }
  return tex
 }
 const tex=[photo(1024,512,textureBytes(0)),photo(1024,512,textureBytes(1)),photo(1024,1024,textureBytes(2)),photo(1024,1024,textureBytes(3)),photo(768,864,textureBytes(4))].map(t=>t.createView())
 const rand=new Uint8Array(256*256*4)
 for(let i=0,r=20375;i<rand.length;i++){r=(Math.imul(r,1664525)+1013904223)>>>0;rand[i]=r>>>24}
 const grain=photo(256,256,rand).createView()
 const surface=photo(65,65,null,true),coarse=new Uint8Array(65*65*4)
 const heightView=surface.createView()
 const baseMap=photo(GRID,GRID,null,true),surfaceNormals=new Uint8Array(GRID*GRID*4)
 const support=baseMap.createView()
 const lib={}
 for(const name of ['refine','light','lens','interface']){
  lib[name]=dev.createShaderModule({code:kernels.frame+kernels[name],label:name})
  const notes=await lib[name].getCompilationInfo()
  const errors=notes.messages.filter(m=>m.type==='error')
  if(errors.length)throw Error(name+' '+errors.map(m=>m.lineNum+' '+m.message).join(' | '))
 }
 const pipelines={},jobs=[]
 for(const name of ['scatter','normalizeGrid','divergence','poisson','projectGrid','gather','resolve']){
  jobs.push(dev.createComputePipelineAsync({label:name,layout:'auto',compute:{module:lib.refine,entryPoint:name}}).then(p=>pipelines[name]=p))
 }
 for(const name of ['vent','sampleLoad','runoff','forceSurface','extend','transport','integrate','publish','shed','census']){
  jobs.push(dev.createComputePipelineAsync({label:name,layout:'auto',compute:{module:lib.interface,entryPoint:name}}).then(p=>pipelines[name]=p))
 }
 const attrib=[{arrayStride:32,attributes:[{shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x3'},{shaderLocation:2,offset:24,format:'float32x2'}]}]
 function raster(key,module,vert,frag,format,depth,blend){
  const desc={layout:'auto',label:key,vertex:{module,entryPoint:vert,buffers:vert==='surfaceVertex'?attrib:[]},fragment:{module,entryPoint:frag,targets:[{format,blend}]}}
  if(depth)desc.depthStencil={format:'depth24plus',depthWriteEnabled:true,depthCompare:depth}
  jobs.push(dev.createRenderPipelineAsync(desc).then(p=>pipelines[key]=p))
 }
 const comp={srcFactor:'constant',dstFactor:'one-minus-constant'}
 raster('exit',lib.light,'surfaceVertex','exitFragment','rgba16float','greater')
 raster('color',lib.light,'surfaceVertex','lightFragment','rgba16float','less')
 raster('markers',lib.lens,'particleVertex','particleFragment',fmt,'less')
 const add={operation:'add',srcFactor:'one',dstFactor:'one'}
 raster('bubbles',lib.light,'bubbleVertex','bubbleFragment','rgba16float',null,{color:add,alpha:add})
 raster('mist',lib.light,'mistVertex','mistFragment','rgba16float','less')
 raster('lens',lib.lens,'screenVertex','lensFragment','rgba16float',null,{color:comp,alpha:comp})
 raster('display',lib.lens,'screenVertex','displayFragment',fmt)
 await Promise.all(jobs)
 function group(name,items){
  return dev.createBindGroup({label:name,layout:pipelines[name].getBindGroupLayout(0),
   entries:Object.entries(items).map(([binding,res])=>({binding:Number(binding),resource:res instanceof GPUBuffer?{buffer:res}:res}))})
 }
 const steps=state.map((m,j)=>({
  census:group('census',{7:traces,15:totals}),
  shed:group('shed',{0:ubo,7:traces,13:parents,14:m}),
  vent:group('vent',{0:ubo,2:gas,3:surf,8:events}),
  sampleLoad:group('sampleLoad',{0:ubo,1:grid,4:loads,8:events}),
  runoff:group('runoff',{0:ubo,4:loads,11:runoff[1-j],12:runoff[j]}),
  forceSurface:group('forceSurface',{0:ubo,3:surf,4:loads,6:pot[1],10:currents,12:runoff[j]}),
  extend:[0,1].map(l=>group('extend',{5:pot[1-l],6:pot[l]})),
  transport:group('transport',{0:ubo,1:grid,3:surf,4:loads,5:pot[1],7:traces,8:events,10:currents}),
  integrate:group('integrate',{0:ubo,3:surf,4:loads,5:pot[1],8:events}),
  publish:group('publish',{3:surf,9:maps[j]}),
  scatter:group('scatter',{0:ubo,1:parents,2:state[1-j],3:m,4:sums}),
  normalizeGrid:group('normalizeGrid',{0:ubo,4:sums,5:grid,6:pa}),
  divergence:group('divergence',{0:ubo,5:grid,8:rhs}),
  poisson:[group('poisson',{0:ubo,6:pa,7:pb,8:rhs}),group('poisson',{0:ubo,6:pb,7:pa,8:rhs})],
  projectGrid:group('projectGrid',{0:ubo,5:grid,6:pa}),
  gather:group('gather',{0:ubo,1:parents,3:m,5:grid}),
  resolve:group('resolve',{0:ubo,5:grid,6:pa,9:volume[j],10:volume[1-j]}),
  markers:group('markers',{0:ubo,3:parents,4:m,5:gas,6:traces})
 }))
 const common={0:ubo,1:linear,2:heightView,4:repeat,5:grain}
 const micro=dev.createTexture({size:[640,640],format:'rgba16float',usage:T.TEXTURE_BINDING|T.RENDER_ATTACHMENT}).createView()
 const wave=j=>({11:maps[j],12:maps[1-j]})
 const bubbles=maps.map((_,j)=>group('bubbles',{0:ubo,1:linear,...wave(j),13:traces}))
 const exit=volume.map((v,j)=>group('exit',{...common,3:v,8:tex[3],...wave(j)}))
 const mist=maps.map((_,j)=>[0,1].map(k=>group('mist',{0:ubo,1:linear,4:repeat,6:tex[k],...wave(j),13:traces})))
 let targets=[],W=0,H=0,back,front,acc,depth,color,lens,display
 const resize=(w,h)=>{
  for(const t of targets)t.destroy()
  targets=[];W=w;H=h
  function image(format='rgba16float'){
   const t=dev.createTexture({size:[w,h],format,usage:T.RENDER_ATTACHMENT|T.TEXTURE_BINDING})
   targets.push(t);return t.createView()
  }
  depth=image('depth24plus');back=image();front=image();acc=image()
  color=volume.map((v,j)=>[0,1].map(k=>group('color',{...common,...wave(j),3:v,6:tex[k],7:tex[2],8:tex[3],9:back,10:support,14:micro})))
  lens=group('lens',{0:ubo,1:linear,2:front});display=group('display',{0:ubo,1:linear,2:acc})
 }
 const err=await dev.popErrorScope()
 if(err)throw Error(err.message)
 let which=0,lastField=null,lastTick=0,prevFactor=0,seq=0,sample=0,lastKey=''
 let lastUpdate=0,lastMat=-1,runIndex=0
 const rig={coastMaps:[tex[2],tex[3],grain,tex[4]],hydro:{surf,loads,traces,events,currents,potential:pot[1]},canvas,dev,capacity,steps:0,factor:8,complete:0,get count(){return sample},get fine(){return state[which]},get guide(){return parents}}
 rig.draw=(f,c,points)=>{
  const p=f.p,d=f.markers,active=!!(d&&f.parents?.length)
  const changed=f!==lastField,advance=!!d&&(changed||f.revision!==seq)
  const hydro=active&&!f.band
  const reset=changed
  if(advance)lastUpdate=f.tick
  f.jetSolve=active
  if(hydro!==!!f.hydro){
   f.hydro=hydro
   if(hydro){
    f.spray=f.spray.filter(x=>x.big);f.foam.fill(0);f.head.fill(0);f.headVelocity.fill(0)
    f.h.fill(0);f.v.fill(0)
   }
  }
  const factor=advance?(studio.resolution<.73?4:studio.resolution>.87?8:rig.factor):rig.factor
  const n=active?d[1]*factor:0,air=active?d[2]:0
  const settled=!playing&&!points
  const key=[f.tick,scene,f.m,studio.engine.epoch,f.revision,canvas.width,canvas.height,points,playing,...Object.values(p)].join(',')
  if(key!==lastKey||!settled)sample=0
  lastKey=key
  if(W!==canvas.width||H!==canvas.height)resize(canvas.width,canvas.height)
  const blend=settled?(sample>=48?0:1/(sample+1)):1
  const hit=f.impact
  const gain=f.flip&&!f.band?(.20+p.waves*.007)*(f.river?.68:.55)*f.activity:0
  const valid=!changed&&seq+1===f.revision&&factor===prevFactor
  const volumeSize=f.band?[112,40,32,.083]:[72,40,72,.095]
  const aperture=([.33,.31,1.36,1.02,.24,.24,1.78,1.05,1.27][f.i])*(.55+p.focus*.028)
  const plane=f.band?0:dotView(c.axis,hit[0],.08-c.center,hit[2])
  params.set([...c.right,c.half,...c.up,c.aspect,...c.axis,c.center,
   f.i,f.m,f.clock,sample,p.mu*.01,p.noise*.01,f.rate,p.waves*.01,
   p.density*.01,p.light*.0174533,p.power*.01,p.gloss*.01,p.saturation*.01,p.focus*.025,p.mist*.01,p.wide*.01,
   hit[0],hit[2],f.energy>.001?hit[3]:0,gain,...volumeSize,W,H,n,factor,air,+valid,valid?d[0]-lastTick:1,+settled,
   plane,aperture,p.scatter*.01||1,1])
  params.set([f.phase,f.energy,f.front,f.activity],68)
  params.set([active?d[0]:0,+hydro,reset?1:min(1,.43+.56*(f.tick-lastUpdate)),f.m],72)
  f.rocks.forEach((r,i)=>params.set([...r,0],48+4*i))
  queue.writeBuffer(ubo,0,params)
  const enc=dev.createCommandEncoder()
  if(active&&advance&&lastMat!==f.m)enc.clearBuffer(traces)
  if(active&&reset){
   for(const buffer of [surf,loads,...pot,...runoff,traces,currents])enc.clearBuffer(buffer)
  }
  if(advance){
   which=1-which;rig.factor=factor
   const g=steps[which],nc=volumeSize[0]*volumeSize[1]*volumeSize[2]
   if(n)queue.writeBuffer(parents,0,f.parents)
   if(air)queue.writeBuffer(gas,0,d.subarray(POINTS+d[1]*5))
   enc.clearBuffer(sums,0,nc*16)
   const pass=enc.beginComputePass()
   const go=(k,N=nc,bg=g[k])=>{
    pass.setPipeline(pipelines[k]);pass.setBindGroup(0,bg);pass.dispatchWorkgroups(Math.ceil(N/128))
   }
   if(n)go('scatter',n)
   go('normalizeGrid');go('divergence')
   const it=factor===8?8:4
   for(let i=0;i<it;i++)go('poisson',nc,g.poisson[i%2])
   go('projectGrid')
   if(n)go('gather',n)
   go('resolve')
   if(f.band)go('shed',count)
   pass.end()
   if(hydro){
    const cycles=valid?clamp(d[0]-lastTick,1,3):1
    for(let j=0;j<cycles;j++){
     enc.clearBuffer(events)
     const surface=enc.beginComputePass({label:'Free surface and entrained phases'})
     const run=(k,N=count,bg=g[k])=>{
      surface.setPipeline(pipelines[k]);surface.setBindGroup(0,bg);surface.dispatchWorkgroups(Math.ceil(N/128))
     }
     if(air)run('vent',air)
     run('sampleLoad')
     const jx=runIndex=1-runIndex
     run('runoff',count,steps[jx].runoff);run('forceSurface',count,steps[jx].forceSurface)
     for(let l=0;l<(factor===8?10:6);l++)run('extend',count*8,g.extend[l%2])
     run('transport');run('integrate')
     if(j===cycles-1){
      run('publish')
      if(reset)run('publish',count,steps[1-which].publish)
     }
     surface.end()
    }
   }
   lastMat=f.m;rig.steps++;rig.iterations=it;lastTick=d[0];seq=f.revision;lastField=f;prevFactor=factor
  }
  const requestCounts=points&&active&&!pendingCounts&&(!showing||reset||Math.abs(stamp-f.tick)>19||settled||!playing&&stamp!==f.tick)
  showing=points
  if(requestCounts){
   stamp=f.tick;enc.clearBuffer(totals)
   const pass=enc.beginComputePass()
   pass.setPipeline(pipelines.census);pass.setBindGroup(0,steps[which].census)
   pass.dispatchWorkgroups(count/128);pass.end()
   enc.copyBufferToBuffer(totals,0,readCounts,0,16)
  }
  const output=ctx.getCurrentTexture().createView()
  const begin=(name,target,bg,clear,depthValue,keep=false)=>{
   const desc={label:name,colorAttachments:[{view:target,clearValue:clear,loadOp:keep?'load':'clear',storeOp:'store'}]}
   if(depthValue!==null)desc.depthStencilAttachment={view:depth,depthClearValue:depthValue,depthLoadOp:'clear',depthStoreOp:'discard'}
   const pass=enc.beginRenderPass(desc)
   pass.setPipeline(pipelines[name]);pass.setBindGroup(0,bg);return pass
  }
  if(points&&d){
   const pass=begin('markers',output,steps[which].markers,[.009,.024,.038,1],1)
   pass.draw(6,n+air+(active?count:0));pass.end()
  }else{
   if(f.flip&&!f.band){
    const r=f.flip
    for(let j=0;j<coarse.length;j+=4){
     coarse[j]=clamp(128+r[16+j]*392,0,255)
     coarse[j+1]=clamp(r[17+j]*255,0,255)
     coarse[j+2]=clamp(128+r[18+j]*105,0,255)
     coarse[j+3]=clamp(128+r[19+j]*105,0,255)
    }
    queue.writeTexture({texture:surface},coarse,{bytesPerRow:65*4},[65,65])
   }
   if(!sample){
    geom.update(f)
    if(!f.band){
     // Encode the current surface for secondary world-space ray intersections.
     const v=geom.data
     for(let j=0,k=0;j<surfaceNormals.length;j+=4,k+=8){
      surfaceNormals[j]=clamp(128+v[k+1]*240,0,255)
      surfaceNormals[j+1]=clamp(128+v[k+3]*56,0,255)
      surfaceNormals[j+2]=clamp(128+v[k+5]*56,0,255)
      surfaceNormals[j+3]=clamp(v[k+7]*255,0,255)
     }
     queue.writeTexture({texture:baseMap},surfaceNormals,{bytesPerRow:GRID*4},[GRID,GRID])
    }
    queue.writeBuffer(vertex,0,geom.data,0,geom.count*8)
    queue.writeBuffer(element,0,geom.ids,0,geom.total)
   }
   function mesh(pass,offset){
    pass.setVertexBuffer(0,vertex);pass.setIndexBuffer(element,'uint32')
    if(geom.total>offset)pass.drawIndexed(geom.total-offset,1,offset)
    if(offset===0&&active&&p.mist){
     pass.setPipeline(pipelines.mist);pass.setBindGroup(0,mist[which][+f.river]);pass.draw(6,count)
    }
    pass.end()
   }
   const bubblesPass=begin('bubbles',micro,bubbles[which],[0,0,0,0],null)
   if(hydro&&p.mist)bubblesPass.draw(6,count)
   bubblesPass.end()
   mesh(begin('exit',back,exit[which],[0,0,0,-30],0),geom.filmOffset)
   mesh(begin('color',front,color[which][+f.river],[.003,.012,.02,0],1),0)
   const film=begin('lens',acc,lens,[0,0,0,1],null,blend<1)
   film.setBlendConstant([blend,blend,blend,blend]);film.draw(3);film.end()
   const out=begin('display',output,display,[0,0,0,1],null)
   out.draw(3);out.end()
   sample=settled?min(48,sample+1):0
  }
  queue.submit([enc.finish()]);rig.complete++
  if(requestCounts){
   pendingCounts=true
   readCounts.mapAsync(GPUMapMode.READ).then(()=>{
    const counts=new Uint32Array(readCounts.getMappedRange()).slice()
    readCounts.unmap()
    if(studio.field!==f||studio.rig!==rig)return
    f.census=Array.from(counts)
    for(let k=1;k<4;k++)$('#phase'+k).textContent=String(counts[k])
   }).catch(()=>{}).finally(()=>{pendingCounts=false})
  }
  if(rig.factor!==rig.lastFactor){rig.lastFactor=rig.factor;studio.engine.badge()}
 }
 usable=true
 return rig
}
function dotView(a,x,y,z){return a[0]*x+a[1]*y+a[2]*z}
