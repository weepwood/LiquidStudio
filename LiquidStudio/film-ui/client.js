const renderBtn=$('#renderBtn'),port=53851;
const buttonLabel=()=>renderBtn.innerHTML=svg('render')+'渲染动画'
async function api(){const d=await (await fetch('/api',{cache:'no-store'})).json();token=d.token;return d}
function offer(file,i,m){
 const link=$('#download');link.href='/'+file;link.download=names[i]+'-'+types[m]+'-三维渲染.mp4';link.hidden=false;link.textContent='下载「'+names[i]+' · '+types[m]+'」'
 $('#keys').hidden=true
}
async function poll(){
 try{
  const state=await api()
  if(state.phase==='run'){
   renderBtn.disabled=true;renderBtn.textContent='渲染中 '+state.progress+'%';return setTimeout(poll,950)
  }
  renderBtn.disabled=false;buttonLabel()
  if(state.phase==='done'){
   offer(state.file,state.params.scene,state.params.mat)
   const id=keyFor(state.params.scene,state.params)
   if(!job&&location.hash.length===0){
    scene=state.params.scene;selected[scene]=state.params.mat
    Object.assign(active(),physical(state.params))
   }
   if(film.canPlayType('video/mp4; codecs="avc1.64001f"')){
    custom.set(id,{file:state.file,quality:state.params.quality,stats:state.stats})
    if(key()===id){show(0);toggle(true)}
   }else if(job)dialog('渲染已完成','<p>这个浏览器不支持 H.264 播放。请在场景栏下载本机渲染的 MP4。</p>')
   if(job)toast('已渲染 96 帧，可在场景栏下载 MP4')
  }
  if(state.phase==='error')toast(state.message)
  job=null
 }catch{job=null;renderBtn.disabled=false;buttonLabel();toast('请检查本机渲染器是否仍在运行')}
}
async function launch(quality){
 const s=physical(active()),i=scene
 dlg.close();renderBtn.disabled=true;renderBtn.textContent='准备渲染'
 try{
  await api()
  const r=await fetch('/render',{method:'POST',headers:{'Content-Type':'application/json','X-Studio':token},body:JSON.stringify({...s,scene:i,quality})})
  if(r.ok)job={scene:i,id:keyFor(i,s)}
  else if(r.status!==409)throw Error()
  poll()
 }catch{renderBtn.disabled=false;buttonLabel();toast('无法连接渲染器，请重新启动本机工作台。')}
}
function saveOption(){
 const current=document.createElement('a')
 const m=active().mat,name=$('#title').textContent
 const ext=srcURL?'webm':'mp4'
 current.href=film.src
 current.download=name+'-'+types[m]+'.'+ext
 current.id='exportClip'
 current.textContent='下载当前片段 · '+types[m]+' · '+ext.toUpperCase()
 current.title='导出选中材质的原始画面，不含预览调色和未渲染的改动'
 $('#message').appendChild(current)
}
renderBtn.onclick=()=>{
 if(!server){
  const hash=encodeURIComponent(JSON.stringify({scene,params:active()}))
  dialog('在 Mac 上重新渲染','<p>当前场景为<strong>「'+names[scene]+' · '+types[active().mat]+'」</strong>。本机工作台将调用 C++ 和 Metal 重新计算流体运动、气泡和体积光传输。</p><p>只需保留片段时，可直接下载下方的原始预览。重新渲染时，双击同目录下的<strong>「打开三维工作台.command」</strong>，保持终端开启。工作台启动后，点击下方按钮即可带入当前设置。</p><div class="choices"><a class="button primary" rel="noreferrer" target="_blank" href="http://127.0.0.1:'+port+'/离线成片工作台.html#'+hash+'">带入参数并打开工作台</a></div>')
  saveOption();return
 }
 dialog('渲染动画 · '+types[active().mat],'<p>使用当前液体、流动和求解器设置重算 96 帧。试渲染每像素采样 8 次，精渲染采样 32 次。画面调色和放大只用于预览与单帧。计算时可切换场景继续浏览。</p><p>请保持终端开启。完成后，在场景栏下载 MP4。关闭工作台前请保存成片。</p><div class="choices"><button class="outline" id="quick">试渲染 540p</button><button class="primary" id="final">精渲染 1080p</button></div>')
 saveOption()
 $('#quick').onclick=()=>launch(0);$('#final').onclick=()=>launch(1)
}
if(server){
 $('.brand small').textContent='METAL · 本机工作台'
 if(location.hash){
  try{
    const value=JSON.parse(decodeURIComponent(location.hash.slice(1))),s=value.scene
    if(!Number.isInteger(s)||s<0||s>8)throw Error()
    const a=preset(s)
    for(const [k,[min,max]] of Object.entries({mat:[0,3],rate:[65,135],size:[75,130],rough:[0,100],visc:[1,95],key:[0,100],dye:[0,100],basin:[0,100],flip:[-1,100],refine:[0,150],bubbles:[0,200],pressure:[4,80],ev:[-15,15],contrast:[60,145],sat:[0,170],zoom:[100,200],warm:[-60,60],vignette:[0,100]})){
     const v=value.params[k];if(!Number.isInteger(v)||v<min||v>max)throw Error()
     a[k]=v
    }
    selected[s]=a.mat;settings[s][a.mat]=a;tab=1;select(s);toast('已导入参数，点击渲染动画开始计算')
   }catch{toast('未能读入参数，已加载默认场景')}
 }
 poll()
}
