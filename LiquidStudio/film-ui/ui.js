const $=s=>document.querySelector(s)
const samples=STATS;
const images=THUMBS;
const names=['透底浅溪','碎浪急滩','收束水柱','薄层水帘','柔光水带','暗场水带','蜂蜜盘绕','牛奶落滴','金油斜流'];
const types=['清水','蜂蜜','牛奶','植物油'];
const defaults=[[23,9,78,8],[88,36,71,4],[39,18,56,10],[64,32,42,8],[24,50,62,10],[36,62,38,10],[6,39,52,91],[51,23,37,12],[17,33,63,36]];
const icons={
 help:'<circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 5.2 2c-1 1.1-2.2 1.2-2.2 3m0 3v.1"/>',
 camera:'<path d="M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/>',
 render:'<rect x="2" y="4" width="20" height="16" rx="3"/><path d="m10 8 6 4-6 4z" fill="currentColor" stroke-width=".5"/>',
 play:'<path d="M6 4.3a1 1 0 0 1 1.5-.85L20 11a1.14 1.14 0 0 1 0 2L7.5 20.55A1 1 0 0 1 6 19.7Z"/>',
 pause:'<rect x="5" y="4" width="4.6" height="16" rx="1"/><rect x="14.4" y="4" width="4.6" height="16" rx="1"/>',
 back:'<path d="M5 5v14m14-14L9 12l10 7Z"/>',next:'<path d="M19 5v14M5 5l10 7-10 7Z"/>',down:'<path d="m6 9 6 6 6-6"/>',
 repeat:'<path d="M3 11V9a3 3 0 0 1 3-3h14m-4-4 4 4-4 4m5 3v2a3 3 0 0 1-3 3H4m4 4-4-4 4-4"/>',
 queue:'<path d="M3 6h18M3 12h10M3 18h8m5-6 5 4-5 4z"/>',
 expand:'<path d="M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5"/>',
 reset:'<path d="M3 10a9 9 0 1 1 2.1 8M3 4v6h6"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.3"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>'};
function svg(key){return '<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[key]+'</svg>'}
document.querySelectorAll('[data-icon]').forEach(el=>{el.insertAdjacentHTML('afterbegin',svg(el.dataset.icon));if(el.title)el.setAttribute('aria-label',el.title)})
const original=i=>i<6?0:i-5
function preset(i,m=original(i)){
 const a=defaults[i],same=m===original(i)
 return {mat:m,rate:100,rough:a[0],size:100,visc:same?a[3]:[9,91,12,36][m],basin:28,flip:-1,refine:100,bubbles:100,pressure:22,dye:same?a[1]:[18,39,23,33][m],key:a[2],ev:0,contrast:100,sat:100,zoom:100,warm:0,vignette:0}
}
const selected=names.map((_,i)=>original(i)),settings=names.map((_,i)=>types.map((_,m)=>preset(i,m))),custom=new Map();
const film=$('#film'),seek=$('#seek'),viewer=$('.viewer'),dlg=$('#dialog'),fps=24;
let scene=2,playing=!matchMedia('(prefers-reduced-motion:reduce)').matches,loop=true,tab=0,srcURL='',job=null,token='',kick=0,actual='',loading=false;
const server=location.hostname==='127.0.0.1'&&location.protocol==='http:';
const two=x=>String(x).padStart(2,'0'),active=()=>settings[scene][selected[scene]],speed=()=>Number($('#speed').value);
const fields=['mat','rate','rough','size','visc','basin','dye','key','flip','refine','bubbles','pressure'];
const physical=v=>Object.fromEntries(fields.map(k=>[k,v[k]]));
const keyFor=(i,s)=>i+':'+JSON.stringify(physical(s));
const key=()=>keyFor(scene,active());
const on=(el,ok)=>{el.classList.toggle('on',ok);el.setAttribute('aria-pressed',String(ok))};
function toast(text){clearTimeout(kick);$('#toast').textContent=text;$('#toast').hidden=false;kick=setTimeout(()=>$('#toast').hidden=true,3750)}
function dialog(title,html){$('#heading').textContent=title;$('#message').innerHTML=html;dlg.showModal()}
$('#close').onclick=()=>dlg.close()
dlg.onclick=e=>{if(e.target!==dlg)return;const b=dlg.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dlg.close()}
$('#help').onclick=()=>dialog('关于液态影棚','<p><strong>九个场景，四种材质</strong>　每种组合都有独立的三维粒子模拟和离线路径追踪。单段时长 4 秒，共 96 帧。点材质会保留播放位置。点循环图标可依次播放九景。</p><p><strong>画面调节</strong>　调色与裁切即时显示，保存单帧会包含这些效果。切换场景后保留各自的设置。双击滑杆可恢复默认值。</p><p><strong>三维流动</strong>　流体参数需要重新求解。点击渲染动画，在本机工作台进行 540p 试算或 1080p 精算。输出 MP4 保留原始镜头，便于后续调色。</p><p><strong>快捷操作</strong>　空格播放或暂停，左右方向键逐帧，数字 1–9 切换镜头。按 M 循环切换液体。</p><p><strong>求解器</strong>　FLIP 比重默认随黏性变化，降到 0 可只用 APIC 传递。细化让高应变和自由表面区域获得更多粒子。卷气控制气泡生成。提高压力迭代次数会增加求解时间。双击相应滑杆可恢复自动值。</p><p>三维交错网格、双向耦合气泡与体积路径追踪，光路上限 11 次。数据取自成片渲染日志，每 12 帧采样，并记录末帧。黏性和光学参数未经实测标定。</p><p>环境与纹理来自 Poly Haven（CC0） · '+['dry_river_pebbles','mossy_rock','monbachtal_riverbank','studio_small_03'].map(x=>'<a rel="noreferrer" target="_blank" href="https://polyhaven.com/a/'+x+'">'+x.replaceAll('_',' ')+'</a>').join(' · ')+'</p>')
const marker=el=>el.style.setProperty('--v',100*(+el.value-el.min)/(el.max-el.min)+'%')
const percent=x=>x+'%',multiple=x=>(x/100).toFixed(2)+'×';
function autoFlip(){
 const m=active().mat,v=active().visc
 const mu=m===original(scene)?[.076,.031,.13,.09,.135,.127,.79,.084,.22][scene]+(v-defaults[scene][3])*.0081:.041+v*.0082
 return Math.round(100*Math.max(.09,Math.min(.88,.81-.77*Math.max(.007,Math.min(.92,mu)))))
}
let readout=()=>{}
function dials(){
 readout=()=>{}
 const hasPool=[2,3,7,8].includes(scene);
 const controls=tab===2?[
 ['flip','FLIP 比重',0,100,x=>x===-1?'自动 · '+percent(autoFlip()):percent(x)],
 ['refine','粒子细化',0,150,x=>x===0?'关闭':multiple(x)],
 ['bubbles','卷气强度',0,200,x=>x===0?'关闭':multiple(x)],
 ['pressure','压力迭代',4,80,x=>2*Math.ceil(x/2)+' 次']
 ]:tab===1?[
 ['rate',scene===7?'落滴速度':'入流速度',65,135,multiple],
 ['size',scene<2?'水深':scene===7?'液滴直径':[3,4,5].includes(scene)?'液层厚度':'液柱直径',75,130,multiple],
 ['visc','黏性',1,95,percent],['rough','扰动强度',0,100,percent],
 hasPool?['basin','池面波动',0,100,percent]:['key','光源方位',0,100,percent],
 ['dye',active().mat===2?'散射浓度':'光线吸收',0,100,percent]
 ]:[['ev','曝光',-15,15,v=>(v>0?'+':'')+(v/10).toFixed(1)+' EV'],['contrast','对比度',60,145,percent],['sat','饱和度',0,170,percent],['warm','冷暖',-60,60,n=>(n>0?'+':'')+n],['vignette','暗角',0,100,percent],['zoom','画面放大',100,200,multiple]]
 const box=$('#parameters');box.replaceChildren()
 for(const [name,label,min,max,format] of controls){
  const item=document.createElement('div');item.className='param';
  item.innerHTML='<div class="row"><label for="p_'+name+'">'+label+'</label><output for="p_'+name+'"></output></div><input type="range" id="p_'+name+'" min="'+min+'" max="'+max+'" step="1">';
  const el=item.lastChild,output=item.querySelector('output');if(name==='pressure')el.step='2'
  function sync(){
   const value=active()[name]
   output.value=format(value)
   el.value=name==='flip'&&value===-1?autoFlip():value
   el.setAttribute('aria-valuetext',output.value)
   marker(el)
  }
  el.oninput=()=>{active()[name]=el.valueAsNumber;sync();if(tab)updateHint();else{grade();for(const {v,overlay} of others){v.style.filter=film.style.filter;v.style.transform=film.style.transform;overlay.style.background=overlays.style.background}}}
  el.ondblclick=()=>{
   if(name==='flip'){active().flip=-1;sync();updateHint();return}
   el.value=preset(scene,active().mat)[name];el.oninput()
  }
  sync();box.append(item)
 }
 if(tab===2){
  const list=custom.get(actual)?.stats||samples[scene+''+active().mat]||[]
  if(list.length){
   let last=-1
   const summary=document.createElement('section')
   summary.className='counters'
   summary.innerHTML='<div class="caption"><span></span><span>FLIP / APIC</span></div><div class="values"></div>'
   for(const title of ['液体粒子','活跃气泡','累计细分']){
    const el=document.createElement('div')
    el.innerHTML='<small>'+title+'</small><strong></strong>'
    summary.lastChild.appendChild(el)
   }
   readout=frame=>{
    const [n,liquid,gas,split,merged,born]=list.reduce((entry,next)=>next[0]<=frame?next:entry,list[0])
    if(n===last)return
    last=n
    summary.querySelector('span').textContent='渲染记录 · 第 '+n+' 帧'
    summary.querySelectorAll('strong').forEach((node,i)=>node.textContent=[liquid,gas,split][i].toLocaleString('zh-CN'))
    summary.title='第 '+n+' 帧，累计合并 '+merged+' 次，已产生 '+born+' 个气泡'
   }
   readout(1+Math.floor(film.currentTime*24+.0001))
   box.append(summary)
  }
 }
 on($('#solveTab'),tab===2);on($('#fluidTab'),tab===1);on($('#lookTab'),!tab);
 document.querySelectorAll('.swatch').forEach((el,i)=>on(el,i===active().mat))
 updateHint()
}
function updateHint(){
 const pending=actual!==key()
 $('#hint').textContent=pending?'三维参数已修改。点击「渲染动画」重算，当前画面仍为上次成片。':tab===2?'双击滑杆恢复默认值。渲染记录随进度更新。':tab?'调整后需重新渲染，才会改变液体运动。':multi?'四种材质同步播放，画面调节会应用到四格。':'切换材质保留进度，可按 M 依次切换。'
 $('#hint').style.color=pending?'#f9cd95':''
}
$('#solveTab').onclick=()=>{tab=2;dials()};$('#fluidTab').onclick=()=>{tab=1;dials()};$('#lookTab').onclick=()=>{tab=0;dials()}
types.forEach((label,i)=>{
 const b=document.createElement('button');b.className='swatch';b.innerHTML='<span aria-hidden="true" class="bead m'+i+'"></span>'+label
 b.onclick=()=>{if(selected[scene]!==i){selected[scene]=i;show(film.currentTime)}};$('.materials').append(b)
})
names.forEach((name,i)=>{
 const b=document.createElement('button');b.className='shot'
 b.innerHTML='<img alt="" src="data:image/jpeg;base64,'+images[i]+'"><span class="label"><small>'+two(i+1)+'</small>'+name+'</span>'
 b.onclick=()=>select(i);$('#shots').append(b)
})
const overlays=document.createElement('div');overlays.style.cssText='position:absolute;inset:0;pointer-events:none';film.after(overlays)
function filters(){
 const a=active()
 return 'brightness('+Math.pow(2,a.ev/10)+') contrast('+a.contrast+'%) saturate('+a.sat+'%)'
}
function tint(){const v=active().warm;return 'rgba('+(v>0?'255,155,50':'65,158,255')+','+Math.abs(v)*.004+')'}
function grade(){
 film.style.filter=filters();film.style.transform='scale('+active().zoom/100+')'
 overlays.style.background='radial-gradient(ellipse farthest-corner, transparent 34%, rgba(0,0,0,'+active().vignette*.009+')),linear-gradient('+tint()+','+tint()+')'
}
function select(i){scene=i;show(0)}
function playStatus(){
 const btn=$('#play')
 btn.innerHTML=svg(playing?'pause':'play');btn.title=playing?'暂停':'播放';btn.setAttribute('aria-label',btn.title)
}
function playback(){
 if(!playing){film.pause();return}
 film.playbackRate=speed()
 film.play().catch(e=>{if(e.name==='NotAllowedError'){playing=false;playStatus()}})
}
function toggle(state=!playing){playing=state;playback();playStatus()}
function syncTime(){
 const t=Math.min(95,Math.max(0,Math.floor(film.currentTime*24+.0001)))
 readout(t+1)
 if(+seek.value!==t){seek.value=t;marker(seek)}
 $('#time').textContent=(t/24).toFixed(2).padStart(5,'0')
 seek.setAttribute('aria-valuetext','第 '+(t+1)+' 帧')
 seek.title=(t+1)+' / 96 帧'
}
function jump(t){film.currentTime=Math.min(95/24,Math.max(0,t));syncTime()}
function nextFrame(n){toggle(false);jump((Math.floor(film.currentTime*24+.001)+n+96)%96/24)}
function makeMovie(i,m){
 const data=document.getElementById('take'+i+m).textContent
 if(!data)throw Error('缺少片段')
 const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(data):Uint8Array.from(atob(data),c=>c.charCodeAt(0))
 return URL.createObjectURL(new Blob([bytes],{type:'video/webm'}))
}
function show(at=0){
 const m=active().mat,previous=srcURL,record=custom.get(key()),isOriginal=m===original(scene)
 let url=''
 if(record)url='/'+record.file
 else{try{url=makeMovie(scene,m)}catch{return toast('载入失败')}}
 actual=record?key():keyFor(scene,preset(scene,m))
 film.pause();film.poster='data:image/jpeg;base64,'+images[scene]
 srcURL=record?'':url;film.src=url;film.load()
 if(previous)URL.revokeObjectURL(previous)
 $('#num').textContent=two(scene+1)
 $('#title').textContent=scene>5&&!isOriginal?['液柱盘绕','双滴入池','斜向注流'][scene-6]:names[scene]
 $('#quality').textContent='FLIP / APIC  ·  '+(record?(record.quality?'1080p':'540p'):isOriginal?'810p':'504p')
 document.querySelectorAll('.shot').forEach((el,i)=>{
  on(el,i===scene)
  if(i===scene&&$('#shots').scrollWidth>$('#shots').clientWidth)$('#shots').scrollLeft=el.offsetLeft-$('#shots').clientWidth/2+el.offsetWidth/2
 })
 grade();dials();jump(at);playback();layout()
}
function frame(){if(playing){syncTime();align()}requestAnimationFrame(frame)}
film.onended=()=>{if(playing&&!loop)select((scene+1)%9)}
film.onerror=()=>{toggle(false);toast('未能解码此片段，请用支持 VP9 和 H.264 的浏览器打开。')}
$('#reset').onclick=()=>{const m=active().mat;settings[scene][m]=preset(scene,m);custom.delete(key());show(film.currentTime);toast('已恢复当前材质的预设')}
$('#play').onclick=()=>toggle();$('#back').onclick=()=>nextFrame(-1);$('#next').onclick=()=>nextFrame(1)
$('#speed').onchange=()=>{film.playbackRate=speed()}
let resume=false
seek.onpointerdown=()=>{resume=playing;toggle(false)}
seek.oninput=()=>{jump(+seek.value/24)}
seek.onchange=()=>{if(resume)toggle(true);resume=false}
seek.onpointerup=()=>{if(resume)toggle(true);resume=false}
function loopState(){
 film.loop=loop
 const btn=$('#auto');btn.innerHTML=svg(loop?'repeat':'queue');btn.title=loop?'单段循环 · 点击连续播放九景':'连续播放九景 · 点击单段循环';btn.setAttribute('aria-label',btn.title);on(btn,loop)
}
$('#auto').onclick=()=>{loop=!loop;loopState();toast(loop?'当前片段循环播放':'依次播放全部九个场景')}
$('#full').onclick=async()=>{
 if(document.fullscreenElement)return document.exitFullscreen()
 if(viewer.classList.contains('big'))return viewer.classList.remove('big')
 try{await viewer.requestFullscreen()}catch{viewer.classList.add('big')}
}
$('#frame').onclick=()=>toggle()
window.addEventListener('keydown',e=>{
 if(dlg.open||e.altKey||e.metaKey||e.ctrlKey)return
 if(e.key==='Escape')viewer.classList.remove('big')
 if(e.target.tagName==='SELECT')return
 if(e.key===' '){e.preventDefault();toggle()}
 if(/^[1-9]$/.test(e.key))select(Number(e.key)-1)
 if(e.key.toLowerCase()==='m')document.querySelectorAll('.swatch')[(active().mat+1)%4].click()
 if(e.target.tagName!=='INPUT'&&['ArrowLeft','ArrowRight','.'].includes(e.key)){e.preventDefault();nextFrame(e.key==='ArrowLeft'?-1:1)}
})
document.addEventListener('visibilitychange',()=>{if(document.hidden)film.pause();else playback()})
$('#save').onclick=()=>{
 if(film.readyState<2)return toast('画面还在载入')
 const out=document.createElement('canvas'),w=out.width=film.videoWidth,h=out.height=film.videoHeight
 const ctx=out.getContext('2d'),zoom=active().zoom/100
 ctx.filter=filters();ctx.drawImage(film,(1-zoom)*w/2,(1-zoom)*h/2,w*zoom,h*zoom)
 ctx.filter='none';ctx.fillStyle=tint();ctx.fillRect(0,0,w,h);ctx.scale(w,h)
 const g=ctx.createRadialGradient(.5,.5,0,.5,.5,Math.SQRT1_2);g.addColorStop(.34,'transparent');g.addColorStop(1,'rgba(0,0,0,'+active().vignette*.009+')')
 ctx.fillStyle=g;ctx.fillRect(0,0,1,1)
 const name=names[scene]+'-'+types[active().mat]+'-'+two(Math.floor(24*film.currentTime)+1)+'.png'
 out.toBlob(b=>{const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)})
}
/*COMPARE*/
marker(seek);playStatus();loopState();select(2);requestAnimationFrame(frame)
