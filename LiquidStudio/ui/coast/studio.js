const beachLooks=['微澜','静湾','潮涌','浅滩']
const coastLooks=()=>scene===10?rainforestLooks:beachLooks
function disposeBeach(studio){
 for(const key of ['coastGPU','coastGL','coastPreview']){
  studio[key]?.destroy?.()
  studio[key]=null
 }
 studio.beachRenderer=null
}
function beachBadge(studio){
 const b=$('#quality'),f=studio.field
 if(!f||f.i<9)return
 const mode=studio.beachRenderer?.name||'正在载入海滩'
 b.classList.toggle('limited',mode==='软件预览')
 b.textContent=mode+(!playing?' · 暂停':f.fps?' · '+f.fps+' FPS':'')
 b.title=scene===10?'雨林瀑布浅水波与体积光 · 384 × 384 网格 · 固定步长 1/60 秒':'浅水波与发光输运 · 384 × 384 网格 · 固定步长 1/60 秒'
 if(mode==='软件预览')b.title='当前设备仅显示简化波面，完整效果需要 WebGPU 或 WebGL 2 浮点纹理'
 const btn=$('#particles')
 btn.hidden=mode==='软件预览'||!studio.beachRenderer
 on(btn,!!f.solo);btn.querySelector('span').textContent=f.solo?'返回海面':'发光分布'
 btn.title='单独查看正在发光的区域 (P)'
 for(const id of ['expose','phases','meter'])$('#'+id).hidden=true
}
function beachHint(studio){
 const msg=$('#hint')
 msg.textContent=!playing?'已暂停，可转动视角观察礁石周围的光点。':studio.field.solo?
  '正在单独显示发光区域。按 P 返回海面。':tab===2?(scene===10?'调节林下亮度、天窗光束和水下透光，观察瀑布雾气随曝光变化。':'调节远岸灯光和水面反射，观察蓝光照亮水下卵石。'):
  studio.tool==='orbit'?'向下拖动视角看近处浅滩。滚轮缩放，双击「视角」复位。':
  studio.tool==='source'?'点按水面掀起一小排浪，观察光带绕开礁石。':
  studio.tool==='drop'?'点按落下一滴水，按住可连续投放。':
  scene===10?'拨动瀑布入水潭，观察水面波纹、雾气和树冠间的体积光。':'划过近岸浅水，观察蓝光随波散开。关闭涌浪后，可单独观察拨水留下的余辉。'
}
function beachUI(show){
 document.body.classList.toggle('beach',show)
 const valveIcon=$('#valve svg')
 if(!valveIcon.dataset.tap)valveIcon.dataset.tap=valveIcon.innerHTML
 valveIcon.innerHTML=show?'<path d="M2 7q2.5-3 5 0t5 0 5 0 5 0M2 12q2.5-3 5 0t5 0 5 0 5 0M2 17q2.5-3 5 0t5 0 5 0 5 0"/>':valveIcon.dataset.tap
 $('aside h2').textContent=show?(scene===10?'雨林瀑布':'海滩预设'):'液体材质'
 $('.materials').setAttribute('aria-label',show?(scene===10?'雨林瀑布预设':'海滩预设'):'材质选项')
 $('#lookTab').textContent=show?(scene===10?'水潭与瀑布':'波浪与发光'):'实时流动'
 $('#solveTab').textContent=show?(scene===10?'雨林体积光':'夜景光照'):'材质光照'
 if(show){
  $('#stir').lastChild.textContent='拨水'
  $('#source').lastChild.textContent='掀浪'
  $('#source').title='在指定位置掀起一排浪'
  $('#title').textContent=(scene===10?'雨林瀑布 · ':'蓝眼泪 · ')+coastLooks()[active().mat]
  $('#num').textContent=String(scene+1).padStart(2,'0')
  document.querySelectorAll('.shot').forEach((el,j)=>on(el,j===scene))
 }else{
  const btn=$('#particles')
  btn.title='在三维粒子和液面之间切换 (P)'
  btn.querySelector('span').textContent='查看粒子';on(btn,false)
 }
}
function beachView(studio,renderer){
 if(studio.canvas!==renderer.canvas){
  studio.canvas.replaceWith(renderer.canvas)
  studio.canvas=renderer.canvas
  if(!renderer.installed){studio.events();renderer.installed=true}
 }
 studio.beachRenderer=renderer
 studio.canvas.dataset.tool=studio.tool
 studio.canvas.style.background='#08172d'
 studio.canvas.setAttribute('aria-label',scene===10?'雨林瀑布水潭，拖动水面观察瀑布入水和体积光。方向键定位，回车拨水。':'蓝眼泪海滩，拖动近岸浅水激起蓝光。方向键定位，回车拨水。')
}
function openBeach(studio){
 const ready=studio.rig||studio.pendingRig
 if(studio.coastVariant!==scene){disposeBeach(studio);studio.bed=coastBed(scene===10);studio.coastVariant=scene}
 const newCanvas=()=>studio.canvas.cloneNode(false)
 if(ready&&!studio.noBeachGPU){
  try{
   studio.coastGPU??=coastGPU(newCanvas(),ready,studio.bed)
   beachView(studio,studio.coastGPU)
  }catch(error){
   studio.noBeachGPU=true
   console.warn('海滩 WebGPU 初始化',error)
  }
 }
 if(!ready||studio.noBeachGPU){
  try{
   if(!studio.coastGL){
    const canvas=newCanvas()
    studio.coastGL=coastGL(canvas,studio.bed)
    canvas.addEventListener('webglcontextlost',e=>{
     e.preventDefault()
     studio.coastGL=null
     if(scene>=9&&studio.canvas===canvas){studio.stop();studio.end();studio.coastGL=null;openBeach(studio);beachBadge(studio)}
    })
   }
   beachView(studio,studio.coastGL)
  }catch(error){
   console.warn('海滩渲染初始化',error)
   studio.coastPreview??=coastPreview(newCanvas())
   beachView(studio,studio.coastPreview)
  }
 }
 studio.last=0
 studio.beachRenderer.reset()
 studio.field.intro=true
 studio.dirty=true
}
function showBeach(studio){
 if(!studio.lastCanvas){
  if(studio.particles)studio.engine.view(false)
  studio.lastCanvas=studio.canvas
  const eng=studio.engine
  eng.epoch++;eng.field=null;eng.jobs=[];eng.elapsed=0
  studio.tool='stir';studio.keyboard=[.39,.69];tab=0
 }
 studio.field=new BeachField(studio.values(),active().mat,scene)
 studio.resolution=scene===10?0.78:1
 studio.last=0;studio.elapsed=0
 // Wait briefly for the preferred renderer on a direct #beach launch.
 // Do not switch canvases under a gesture, a recording or a paused frame.
 if(studio.loadingGPU&&!studio.rig&&!studio.pendingRig&&!studio.beachRenderer){
  studio.waitForSea=performance.now()+1700
 }else openBeach(studio)
 beachUI(true)
 studio.centerShot();studio.valveState();studio.choose(studio.tool)
 dials();beachBadge(studio)
 studio.render()
}
function leaveBeach(studio){
 disposeBeach(studio)
 studio.canvas.replaceWith(studio.lastCanvas)
 studio.canvas=studio.lastCanvas;studio.lastCanvas=null
 studio.coastVariant=null
 if(studio.attachOnReturn){studio.events();studio.attachOnReturn=false}
 studio.waitForSea=0
 studio.last=0;studio.elapsed=TICK*.5;tab=0
 beachUI(false)
}
function renderBeach(studio){
 const f=studio.field,r=studio.beachRenderer
 if(!r)return
 const data=f.parameters(studio.canvas)
 if(f.intro){
  // Warm start from a short moment of simulated surf, also in reduced motion mode.
  f.intro=false
  for(let i=0;i<4;i++){
   for(let j=0;j<12;j++)f.step()
   data[1]=f.time;r.draw(data,f.steps);f.steps.length=0
  }
 }else r.draw(data,f.steps)
 f.steps.length=0;studio.dirty=false
}
function beachFrame(studio,delta,time){
 const f=studio.field
 if(!studio.beachRenderer){
  if(studio.loadingGPU&&!studio.pendingRig&&time<studio.waitForSea)return
  studio.end();openBeach(studio);beachBadge(studio)
  delta=0
 }
 if(playing){
  f.parameters(studio.canvas)
  studio.elapsed+=delta*speed()
  while(studio.elapsed>=TICK-.00035){
   if(studio.gesture==='drop'&&f.tick-studio.dropped>=11)studio.throwDrop()
   f.step();studio.elapsed-=TICK;studio.dirty=true
  }
 }
 if(studio.dirty){
  studio.render()
  if(!f.sample||time-f.sample>1800||!playing||time-f.lastFrame>300){f.sample=time;f.frames=0}
  f.lastFrame=time;f.frames++
  if(time-f.sample>=820){
   f.fps=Math.round(1000*f.frames/(time-f.sample));f.frames=0;f.sample=time
   if(f.fps<41)studio.resolution=max(.62,studio.resolution-.1)
   if(f.fps>55)studio.resolution=min(scene===10?.78:1,studio.resolution+.05)
   beachBadge(studio)
  }
 }
}
