const isCoast=()=>scene>=9
class LiveStudio {
 constructor(){
  this.canvas=$('#liquid');this.resolution=1;this.particles=false
  this.options=names.map((_,i)=>types.map((_,m)=>livePreset(i,m)))
  this.tool='stir';this.contacts=new Map()
  this.field=null;this.draw=null;this.dirty=false;this.recorder=null
  this.replay={recording:false,playing:false,events:[],index:0,started:0,snapshot:null,lastMove:null}
  this.last=0;this.elapsed=TICK*.5;this.keyboard=[.33,.59]
  this.limits=()=>isCoast()?[5,65]:this.field.band?[5,48]:[22,77]
 }
 values(){return this.options[scene][active().mat]}
 dials(){
  if(isCoast())return beachDials(tab)
  const pct=x=>x+'%',x=v=>(v/100).toFixed(2)+'×',deg=v=>v+'°'
  return [
   [['flow',scene<2?'流速':scene===7?'落滴频率':'入流速度',0,175,v=>v?x(v):'已关闭'],
    ['wide',scene<2?'水深':scene===7?'液滴大小':[3,4,5].includes(scene)?'液层厚度':'液柱直径',45,170,x],
    ['mu','黏性',0,100,pct],['noise','湍流强度',0,100,pct],
    ['waves',this.field.band?'水带起伏':'波浪幅度',0,100,pct],['mist',this.field.band?'飞溅强度':'泡沫与飞溅',0,100,pct]],
   [['force','拨动力度',10,150,pct],['brush','作用半径',35,230,x],['drop','投放液滴大小',40,180,x],
    ['yaw','水平角度',-80,80,deg],['pitch','俯视角度',...this.limits(),deg],['scale','镜头缩放',75,190,x]],
   [['power','曝光强度',35,185,x],['light','灯光方位',-135,135,deg],['density','吸收与散射',25,250,x],
    ['gloss','反射强度',0,220,x],['focus','反射柔度',0,100,pct],['saturation','饱和度',0,175,pct]]
  ][tab]
 }
 changed(name){
  if(name==='flow')this.valveState()
  this.dirty=true
 }
 valveState(){
  const enabled=this.values().flow>0,btn=$('#valve')
  const verb=isCoast()?'涌浪':scene===7?'自动落滴':scene<2?'水流':'入流'
  btn.title=(enabled?'关闭':'恢复')+verb;btn.setAttribute('aria-label',btn.title)
  on(btn,enabled)
 }
 switchFlow(){
  const p=this.values()
  if(p.flow){p.previous=p.flow;p.flow=0}else p.flow=p.previous||100
  this.changed('flow');dials()
  if(!playing)toggle(true)
  if(isCoast())return toast(p.flow?'已恢复涌浪':'涌浪已关闭，仍可拨动近岸浅水')
  toast(p.flow?'已恢复流动':'已关闭流动，仍可拨水或投放液滴')
 }
 hint(){
  const msg=$('#hint'),f=this.field
  msg.style.color=''
  if(isCoast())return beachHint(this)
  if(this.particles){msg.textContent=this.rig?'白圈为主求解气泡，彩色标记为二级粒子。用视角工具观察入水和上浮。':'亮色粒子流速更高，白色空心点是气泡。用视角工具观察水下运动。';return}
  if(!playing&&this.rig){msg.textContent='已定格。累计至 48 次采样后可保存单帧。调整视角或材质可重新采样。';return}
  if(!playing){msg.textContent='模拟已暂停。按空格继续，也可拖动液面恢复。';return}
  msg.textContent=tab===2?(this.gpu?'光照和材质实时生效，双击滑杆恢复默认值。':'当前为软件预览，使用支持 WebGL 2 的浏览器可查看完整材质。'):tab===1?
   '拖动旋转视角，滚轮或双指缩放。双击「视角」复位。':
   this.tool==='orbit'?'拖动调整视角，滚轮缩放，双击「视角」复位。':
   this.tool==='drop'?'点按投放一滴液体，按住并拖动可连续投放。':
   this.tool==='source'?(f.river?'拖动离指针最近的石头，观察水流绕行。':f.band?'按住并移动水带，松开后会逐渐回弹。':'拖动选择新落点。点击水龙头可关闭或恢复入流。'):
   f.band?'按住水带上下牵引，松手后观察回弹。':f.river?'拖动液面拨水，抓住石头可以改变水流路径。':'在液面拖动拨水，也可以直接抓住液柱移动落点。'
 }
 tip(){
  const f=this.field
  const msg=isCoast()?(scene===10?({stir:'拨动水潭 · 观察瀑布入水波纹',source:'拖动瀑布入水区 · 观察回流',drop:'落滴冲击 · 观察雾气扩散',orbit:'调整林下镜头 · 滚轮缩放'}):({stir:'划过浅水 · 激起蓝色微光',source:'点按掀浪 · 观察水流绕礁',drop:'点按水面 · 激起一圈蓝光',orbit:'拖动转动视角 · 双指缩放'}))[this.tool]:this.tool==='drop'?'点按落滴 · 拖动连续投放':this.tool==='orbit'?'拖动旋转 · 滚轮或双指缩放':
   this.tool==='source'?(f.river?'拖动石头改变水流':f.band?'上下拖动牵引水带':'在画面中拖动落点'):
   f.river?'拖动水面拨水 · 抓住石头移动':f.band?'拖动水带 · 松手回弹':f.i===7?'拖动水面拨水 · 选择落滴可连续投放':'拖动水面拨水 · 抓住液柱移动落点'
  const el=$('#tip')
  el.textContent=msg;el.classList.remove('away')
  clearTimeout(this.tooltip)
  this.tooltip=setTimeout(()=>el.classList.add('away'),6200)
 }
 choose(id){
  this.end()
  this.tool=id
  for(const b of document.querySelectorAll('[data-tool]'))on(b,b.dataset.tool===id)
  this.canvas.dataset.tool=id
  this.tip();this.hint()
 }
 install(){
  const moreHelp=location.protocol==='file:'||location.origin==='http://127.0.0.1:53851'
    ? '如已在同一目录安装离线样片包，可打开 <a id="offline" href="离线成片工作台.html">离线成片工作台</a>。'
    : '详见 <a href="https://github.com/weepwood/LiquidStudio/tree/main/LiquidStudio" target="_blank" rel="noopener noreferrer">求解器与操作说明</a>。'
  $('#help').onclick=()=>dialog('实时交互','<p><strong>蓝眼泪海滩</strong>　按 0 进入。拖动近岸浅水唤起蓝光，按 P 查看发光分布。点击波浪图标可关闭涌浪，按 M 切换海滩预设。</p><p><strong>拨水</strong>　按住并划过液面。抓住水柱可以将它拉向一侧。在溪流里试试移动石头。</p><p><strong>落滴和视角</strong>　点按投放液滴，连续拖动可反复投放。选中视角后拖动旋转，双指或滚轮缩放。</p><p><strong>轨迹回放</strong>　点击「录制轨迹」，操作完成后再次点击停止。按钮会变成「回放轨迹」，回放会恢复开始时的场景和参数，并按固定时间顺序重放指针操作。</p><p><strong>控制</strong>　水龙头开关控制入流，圆箭头重新开始模拟。空格暂停，M 切换液体，数字 1–9 选场景。画布聚焦时，用方向键定位，回车操作。</p><p><strong>录制交互</strong>　记录实时画布，再次点击结束并下载，单次最长 60 秒。录制期间保持页面可见。</p><p><strong>三维求解</strong>　C++ FLIP / APIC 后台求解。WebGPU 对每个母粒子执行 4 或 8 倍细化，独立更新子粒子速度与位置。显示的液体数仅统计当前子粒子。兼容模式 WebGL 只统计母粒子。</p><p><strong>定格精算</strong>　WebGPU 模式下按空格暂停，当前视角逐步合并 48 次采样。可转动镜头后保存单帧。画面采用双层深度追踪和环境光照。点「查看粒子」或按 P 查看原始三维位置，亮色表示流速更高，白色空心点代表气泡。右上角显示绘制帧率，粒子视图右下角显示求解步频。视野边缘采用延展水面。</p><p>切换液体时沿用当前流场并改变材料参数。若浏览器不支持所需功能，右上角会显示简化预览状态。'+moreHelp+'环境与石材纹理来自 Poly Haven（CC0）。</p>')
  for(const b of document.querySelectorAll('[data-tool]'))b.onclick=()=>this.choose(b.dataset.tool)
  $('#orbit').ondblclick=()=>{const p=this.values(),d=livePreset(scene,active().mat);p.pitch=d.pitch;p.yaw=d.yaw;p.scale=d.scale;this.cameraChange()}
  $('#rewind').onclick=()=>this.reset(false)
  $('#valve').onclick=()=>this.switchFlow()
  $('#capture').onclick=()=>this.record()
  $('#replay').onclick=()=>this.toggleReplay()
  document.addEventListener('visibilitychange',()=>{this.last=0;if(document.hidden){this.end();this.stop()}})
  window.addEventListener('blur',()=>this.end())
  new ResizeObserver(()=>{
   this.dirty=true
   this.centerShot()
  }).observe($('#frame'))
 }
 centerShot(){
  const rail=$('#shots'),item=rail.children[scene]
  if(!item||rail.scrollWidth<=rail.clientWidth)return
  const offset=item.getBoundingClientRect().left-rail.getBoundingClientRect().left
  rail.scrollLeft+=offset-.5*(rail.clientWidth-item.offsetWidth)
 }
 startView(){
  try{
   this.draw=graphics(this.canvas);this.gpu=true
  }catch(e){
   console.warn('切换到 CPU 液面预览',e.message)
   this.useCPU()
  }
  this.canvas.addEventListener('webglcontextlost',e=>{
   e.preventDefault();if(this.rig)return
   if(isCoast()){
    const fresh=this.lastCanvas.cloneNode(false)
    this.lastCanvas=fresh;this.draw=software(fresh);this.gpu=false
    this.attachOnReturn=true;return
   }
   this.stop();this.end();this.useCPU()
   this.events();this.dirty=true;this.hint()
   this.engine?.view(false);this.engine?.badge()
  })
  this.events()
  $('#expose').onclick=()=>toggle()
  this.engine=new FlipDriver(this)
  this.loadingGPU=!!navigator.gpu
  if(this.loadingGPU)makeGPU(this).then(rig=>{
   if(!rig){this.loadingGPU=false;return}
   this.pendingRig=rig;this.dirty=true
  }).catch(e=>{console.warn('WebGPU 初始化失败',e.message);this.loadingGPU=false})
  $('#particles').onclick=()=>{
   if(!isCoast())return this.engine.view(!this.particles)
   this.field.solo=!this.field.solo;this.dirty=true;this.hint();beachBadge(this)
  }
 }
 activateGPU(){
  if(!this.pendingRig||this.contacts.size||this.recorder||this.engine.failed||!this.field.parents?.length)return
  this.fallbackState={gpu:this.gpu,canvas:this.canvas,draw:this.draw}
  this.rig=this.pendingRig;this.pendingRig=null;this.loadingGPU=false
  this.gpu=true
  this.canvas.replaceWith(this.rig.canvas);this.canvas=this.rig.canvas
  this.draw=this.rig.draw;this.events();backdrop(this.canvas,scene)
  this.choose(this.tool);this.dirty=true;this.engine.badge()
 }
 restoreGraphics(){
  if(isCoast()){
   this.end();this.stop();this.pendingRig=null;disposeBeach(this);this.loadingGPU=false
   if(this.rig){
    this.lastCanvas=this.fallbackState.canvas;this.draw=this.fallbackState.draw
    this.gpu=this.fallbackState.gpu;this.rig=null
   }
   openBeach(this);beachBadge(this);return
  }
  this.coastGPU=null
  if(!this.rig){this.pendingRig=null;this.loadingGPU=false;return}
  this.end();this.stop()
  const prior=this.fallbackState
  if(this.field){this.field.hydro=false;this.field.jetSolve=false}
  this.rig=null;this.gpu=prior.gpu;this.pendingRig=null
  this.canvas.replaceWith(prior.canvas);this.canvas=prior.canvas;this.draw=prior.draw
  this.engine.view(false);backdrop(this.canvas,scene)
  this.choose(this.tool);this.dirty=true
  toast('已切换到兼容渲染')
 }
 useCPU(){
  const fresh=this.canvas.cloneNode(false)
  this.canvas.replaceWith(fresh);this.canvas=fresh
  this.draw=software(fresh);this.gpu=false
 }
 show(){
  const i=scene,m=active().mat,source=$('#source')
  this.end()
  if(i>=9)return showBeach(this)
  if(this.lastCanvas)leaveBeach(this)
  if(!this.field||this.field.i!==i){
   this.field=new FlowField(i,m,this.values())
   this.tool='stir';this.keyboard=[.33,.59]
  }else{const {scale,yaw,pitch}=this.field.p;this.field.m=m;this.field.p=this.values();Object.assign(this.field.p,{scale,yaw,pitch})}
  backdrop(this.canvas,i)
  $('#num').textContent=two(i+1)
  $('#title').textContent=(i>5&&m!==original(i)?['液柱盘绕','双滴入池','斜向注流'][i-6]:names[i])+' · '+types[m]
  if(this.engine.field!==this.field)this.engine.switchScene(this.field)
  this.engine.badge()
  source.lastChild.textContent=this.field.river?'移石':this.field.band?'牵引':i===7?'移落点':'移喷口'
  source.title=this.field.river?'移动溪石':this.field.band?'拖动水带':'移动液体落点'
  $('#stir').lastChild.textContent=this.field.band?'拨动':'拨水'
  document.querySelectorAll('.shot').forEach((el,j)=>{
   on(el,j===i)
  })
  this.centerShot()
  this.valveState();this.choose(this.tool);dials()
  this.dirty=true;this.render()
 }
 reset(all){
  if(all)this.options[scene][active().mat]=livePreset(scene,active().mat)
  this.field=null;this.show()
  toast(all?'当前场景已恢复默认设置':'已重新开始，保留当前参数')
 }
 cameraChange(){
  if(tab===1)dials()
  this.dirty=true
 }
 recordReplay(type,data={}){
  const r=this.replay
  if(!r.recording||r.playing)return
  const now=performance.now()-r.started
  if(type==='move'&&r.lastMove){
   const dt=now-r.lastMove.t,dx=data.point[0]-r.lastMove.point[0],dy=data.point[1]-r.lastMove.point[1]
   if(dt<12&&dx*dx+dy*dy<.000018)return
  }
  const event={t:+now.toFixed(3),type,...data}
  r.events.push(event)
  if(type==='move')r.lastMove=event
 }
 toggleReplay(){
  const r=this.replay,button=$('#replay'),label=button.querySelector('.text')
  if(r.playing)return
  if(r.recording){
   r.recording=false;r.lastMove=null
   label.textContent=r.events.length?'回放轨迹':'录制轨迹'
   button.title=r.events.length?'回放上一次输入轨迹':'录制输入轨迹'
   on(button,false)
   toast(r.events.length?'轨迹已保存，可重复回放':'没有记录到有效轨迹')
   return
  }
  if(r.events.length){
   this.playReplay();return
  }
  r.recording=true;r.playing=false;r.events=[];r.started=performance.now();r.lastMove=null
  r.snapshot={scene,material:active().mat,values:{...this.values()},playing}
  label.textContent='停止录制';button.title='停止录制输入轨迹';on(button,true)
  toast('正在录制输入轨迹')
 }
 playReplay(){
  const r=this.replay
  if(!r.events.length||r.playing)return
  const snap=r.snapshot
  if(snap){
   selected[snap.scene]=snap.material
   this.options[snap.scene][snap.material]=livePreset(snap.scene,snap.material)
   Object.assign(this.options[snap.scene][snap.material],snap.values)
   scene=snap.scene;this.show()
  }
  r.playing=true;r.recording=false;r.index=0;r.started=performance.now()
  $('#replay .text').textContent='回放中';$('#replay').title='停止输入轨迹回放';on($('#replay'),true)
  if(!playing)toggle(true)
  toast('正在回放输入轨迹')
 }
 replayFrame(time){
  const r=this.replay
  if(!r.playing)return
  const elapsed=time-r.started
  while(r.index<r.events.length&&r.events[r.index].t<=elapsed){
   const e=r.events[r.index++]
   if(e.type==='begin')this.begin(e.point,e.tool)
   else if(e.type==='move')this.move(e.point)
   else if(e.type==='end')this.end()
  }
  if(r.index>=r.events.length){
   r.playing=false;r.index=0;this.end()
   $('#replay .text').textContent='回放轨迹';$('#replay').title='回放上一次输入轨迹';on($('#replay'),false)
   toast('轨迹回放完成')
  }
 }
 render(){
  const canvas=this.canvas,r=canvas.getBoundingClientRect()
  if(!r.width||!r.height)return
  if(!this.recorder){
   const width=2*Math.round(max(380,min(this.gpu?1664:900,max(420,r.width*min(devicePixelRatio,1.45)))*this.resolution)/2)
   const height=2*Math.round(width*r.height/r.width/2)
   if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
  }
  if(isCoast())return renderBeach(this)
  try{this.draw(this.field,this.field.camera(r.width/r.height),this.particles)}
  catch(e){if(!this.rig)throw e;console.warn('WebGPU 绘制失败',e.message);this.restoreGraphics();return}
  if(this.rig&&!playing)this.engine.badge()
  this.dirty=false
 }
 frame(time){
  if(!this.field)return
  const delta=this.last?min(.082,.001*(time-this.last)):0
  this.last=time
  this.replayFrame(time)
  if(isCoast())beachFrame(this,delta,time)
  else {
   const step0=this.field.tick
   if(playing){
    this.elapsed+=delta*speed()
    while(this.elapsed>=TICK-.00035){
     if(this.gesture==='drop'&&this.field.tick-this.dropped>=11)this.throwDrop()
     this.field.step();this.elapsed-=TICK;this.dirty=true
    }
   }
   if(this.pendingRig)this.activateGPU()
   if(this.rig&&!playing&&!this.particles&&this.rig.count<48)this.dirty=true
   this.engine.frame(time,this.field.tick-step0)
   if(this.dirty)this.render()
  }
  if(this.recorder){
   const sec=Math.floor((performance.now()-this.began)*.001)
   $('#capture span').textContent='结束 '+Math.floor(sec/60)+':'+two(sec%60)
   if(sec>=60)this.stop()
  }
 }
 events(){
  const canvas=this.canvas
  const uv=e=>{
   const r=canvas.getBoundingClientRect()
   return [clamp((e.clientX-r.left)/r.width,0,1),clamp((e.clientY-r.top)/r.height,0,1)]
  }
  canvas.onpointerdown=e=>{
   if(e.button===1)return
   e.preventDefault();canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId)
   const point=uv(e)
   this.contacts.set(e.pointerId,point)
   if(this.contacts.size===1)this.begin(point,e.button===2?'orbit':this.tool)
   else if(this.contacts.size===2){
    this.pinched=this.distance();this.zoom0=this.values().scale;this.field.target=null;this.gesture='pinch'
   }
  }
  canvas.onpointermove=e=>{
   if(!this.contacts.has(e.pointerId))return
   const point=uv(e);this.contacts.set(e.pointerId,point)
   if(this.gesture==='pinch'){
    if(this.contacts.size>1){
     this.values().scale=clamp(Math.round(this.zoom0*this.distance()/this.pinched),75,190)
     this.cameraChange()
    }
   }else this.move(point)
  }
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{
   if(!this.contacts.has(e.pointerId))return
   this.contacts.delete(e.pointerId)
   if(!this.contacts.size)this.end()
  }
  canvas.oncontextmenu=e=>e.preventDefault()
  canvas.addEventListener('wheel',e=>{
   if(this.tool!=='orbit'&&!e.ctrlKey&&!e.metaKey)return
   e.preventDefault()
   this.values().scale=clamp(Math.round(this.values().scale*Math.exp(-e.deltaY*.0018)),75,190)
   this.cameraChange()
  },{passive:false})
 }
 distance(){
  const [a,b]=this.contacts.values()
  return max(.015,Math.hypot((a[0]-b[0])*this.canvas.width/this.canvas.height,a[1]-b[1]))
 }
 locate(point){
  const el=$('#locator');el.hidden=false
  el.style.left=point[0]*100+'%';el.style.top=point[1]*100+'%'
  el.style.width=clamp(this.values().brush*.005*this.canvas.clientWidth*.116,22,90)+'px'
 }
 begin(point,tool){
  const p=this.values(),f=this.field,c=f.camera(this.canvas.width/this.canvas.height)
  this.start=point;this.prev=point;this.keyboard=point;this.pose=[p.yaw,p.pitch]
  this.gesture=tool;this.grab=false;this.aim0=[...f.aim]
  this.recordReplay('begin',{point:[+point[0].toFixed(5),+point[1].toFixed(5)],tool})
  $('#tip').classList.add('away')
  if(tool==='orbit')return
  if(!playing)toggle(true)
  if(isCoast()){this.move(point,true);return}
  if(f.river&&tool!=='drop'){
   let near=Infinity
   for(let j=0;j<f.rocks.length;j++){
    const [x,z,r]=f.rocks[j],[a,b]=c.project(x,.12,z)
    const d=Math.hypot(point[0]-a,(point[1]-b)/c.aspect)*2*c.half/r
    if(d<near){near=d;f.dragRock=j}
   }
   if(near<1.18)this.gesture='source'
  }else if(tool==='stir'&&!f.band&&f.i!==7){
   for(let k=0;k<44;k++){
    const [x,y,z,r]=f.section(k/44),[u,v]=c.project(x,y,z)
    if(r>.001&&Math.hypot((abs(point[0]-u)*2*c.half-r>0?abs(point[0]-u)*2*c.half-r:0),(point[1]-v)*2*c.half/c.aspect)<.075){
     this.gesture='source';this.grab=true;break
    }
   }
  }
  this.move(point,true)
 }
 move(point,first=false){
  const p=this.values(),f=this.field,c=f.camera(this.canvas.width/this.canvas.height)
  const dx=point[0]-this.start[0],dy=point[1]-this.start[1]
  this.recordReplay('move',{point:[+point[0].toFixed(5),+point[1].toFixed(5)]})
  this.keyboard=point
  if(this.gesture==='orbit'){
   const limit=isCoast()?53:80
   p.yaw=clamp(Math.round(this.pose[0]-dx*148),-limit,limit)
   p.pitch=clamp(Math.round(this.pose[1]+dy*77),...this.limits())
   this.cameraChange();return
  }
  this.locate(point)
  const [x,z]=c.plane(...point)
  if(isCoast()&&this.gesture!=='drop'){
   if(!f.disturb(f.stroke||[x,z],[x,z],this.gesture,first)&&first)toast('请在近岸浅水区拨水')
  }else if(this.gesture==='drop'){
   this.dropSite=f.band?[(point[0]-.5)*c.half*2,0]:[x,z]
   if(first)this.throwDrop()
  }else if(f.band){
   const a=clamp((point[0]-.5)*c.half*2,-3.3,3.3)
   const y=clamp((.5-point[1])*2*c.half/c.aspect,-.95,.95)
   f.target=[a,y*(this.gesture==='source'?1.05:p.force*.012)]
   if(p.mist&&(first||Math.random()<.27))f.sprayAt(a,0,3,p.mist*.014+.21,1.13+y)
  }else if(this.gesture==='source'){
   if(f.river)f.moveRocks(x,z)
   else{
    const [u,v]=c.project(this.aim0[0],0,this.aim0[1])
    const [a,b]=this.grab?c.plane(u+dx,v+dy):[x,z]
    f.aim=[clamp(a-(f.i===8&&!this.grab?.37*p.flow*.01:0),-2.22,2.22),clamp(b,-1.85,1.85)]
    if(first&&f.i===7)f.fall(...f.aim,.14*p.wide*.01)
   }
  }else{
   if(first){f.touch(x,z,0,true);f.stroke=[x,z]}
   f.target=[x,z]
  }
  this.prev=point;this.dirty=true
 }
 throwDrop(){
  const f=this.field
  f.fall(...this.dropSite,.127*f.p.drop*.01);this.dropped=f.tick
 }
 end(){
  if(this.gesture)this.recordReplay('end')
  this.contacts.clear();this.gesture=null
  if(this.field){this.field.target=null;this.field.stroke=null}
  $('#locator').hidden=true
 }
 keys(e){
  if(e.target!==this.canvas)return false
  const k=e.key
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter','Escape'].includes(k))return false
  e.preventDefault()
  if(k==='Escape')this.end()
  else if(k==='Enter'){
   if(this.tool==='orbit')$('#orbit').ondblclick()
   else{this.begin(this.keyboard,this.tool);this.end();this.locate(this.keyboard)}
  }else{
   const x=Number(k==='ArrowRight')-Number(k==='ArrowLeft'),y=Number(k==='ArrowDown')-Number(k==='ArrowUp')
   if(this.tool==='orbit'){
    const p=this.values();p.yaw=clamp(p.yaw+x*4,isCoast()?-53:-80,isCoast()?53:80);p.pitch=clamp(p.pitch+y*4,...this.limits());this.cameraChange()
   }else{
    this.keyboard=[clamp(this.keyboard[0]+x*.033,.02,.98),clamp(this.keyboard[1]+y*.05,.02,.98)]
    this.locate(this.keyboard)
   }
  }
  return true
 }
 save(){
  if(isCoast()&&!this.beachRenderer)return toast('海滩正在加载，请稍后保存')
  this.render()
  const a=document.createElement('canvas');a.width=this.canvas.width;a.height=this.canvas.height
  const ctx=a.getContext('2d');ctx.fillStyle=liveBackground(scene);ctx.fillRect(0,0,a.width,a.height);ctx.drawImage(this.canvas,0,0)
  a.toBlob(b=>this.download(b,'png'))
 }
 download(b,ext){
  if(!b||!b.size)return toast('没有捕获到画面，请重试')
  const a=document.createElement('a');a.href=URL.createObjectURL(b)
  a.download='实时交互-'+$('#title').textContent+'-'+Date.now()+'.'+ext
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
 }
 record(){
  if(isCoast()&&!this.beachRenderer)return toast('海滩正在加载，请稍后录制')
  if(this.recorder)return this.stop()
  if(!window.MediaRecorder||!this.canvas.captureStream)return toast('当前浏览器不支持录制，可使用保存单帧。')
  const type=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/mp4','video/webm'].find(s=>MediaRecorder.isTypeSupported(s))
  if(!type)return toast('当前浏览器不支持录制格式')
  let stream
  try{
   stream=this.canvas.captureStream(30)
   const r=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:8500000})
   const chunks=[]
   r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
   r.onstop=()=>{
    stream.getTracks().forEach(t=>t.stop())
    this.download(new Blob(chunks,{type}),type.includes('mp4')?'mp4':'webm')
   }
   r.onerror=()=>{this.stop();toast('录制已中断，请检查浏览器支持情况。')}
   if(!playing)toggle(true)
   r.start(500);this.recorder=r;this.began=performance.now()
   $('#capture').classList.add('recording')
   $('#capture').title='结束录制并下载';$('#capture').setAttribute('aria-label','结束录制并下载')
  }catch{
   stream?.getTracks().forEach(t=>t.stop())
   toast('未能开始录制，仍可使用保存单帧')
  }
 }
 stop(){
  if(!this.recorder)return
  if(this.recorder.state!=='inactive')this.recorder.stop()
  this.recorder=null;this.dirty=true
  $('#capture').classList.remove('recording')
  $('#capture span').textContent='录制交互'
  $('#capture').title='录制画布上的实时交互';$('#capture').setAttribute('aria-label','录制交互')
 }
}
