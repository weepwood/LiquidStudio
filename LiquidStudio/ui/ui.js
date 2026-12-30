const $=s=>document.querySelector(s)
const images=THUMBS;
const names=['透底浅溪','碎浪急滩','收束水柱','薄层水帘','柔光水带','暗场水带','蜂蜜盘绕','牛奶落滴','金油斜流','蓝眼泪海滩','雨林瀑布'];
const types=['清水','蜂蜜','牛奶','植物油'];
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
const original=i=>i<6||i>=9?0:i-5
const selected=names.map((_,i)=>original(i))
const viewer=$('.viewer'),dlg=$('#dialog')
const two=x=>String(x).padStart(2,'0'),active=()=>({mat:selected[scene]}),speed=()=>Number($('#speed').value)
let scene=location.hash==="#beach"?9:location.hash==="#rainforest"?10:2,tab=0,playing=!matchMedia('(prefers-reduced-motion:reduce)').matches,kick
const on=(el,ok)=>{el.classList.toggle('on',ok);el.setAttribute('aria-pressed',String(ok))};
function toast(text){clearTimeout(kick);$('#toast').textContent=text;$('#toast').hidden=false;kick=setTimeout(()=>$('#toast').hidden=true,3750)}
function dialog(title,html){$('#heading').textContent=title;$('#message').innerHTML=html;dlg.showModal()}
$('#close').onclick=()=>dlg.close()
dlg.onclick=e=>{if(e.target!==dlg)return;const b=dlg.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dlg.close()}
const marker=el=>el.style.setProperty('--v',100*(+el.value-el.min)/(el.max-el.min)+'%')
function dials(){
 const controls=live.dials()
 const box=$('#parameters');box.replaceChildren()
 for(const [name,label,min,max,format] of controls){
  const item=document.createElement('div');item.className='param';
  item.innerHTML='<div class="row"><label for="p_'+name+'">'+label+'</label><output for="p_'+name+'"></output></div><input type="range" id="p_'+name+'" min="'+min+'" max="'+max+'" step="1">';
  const el=item.lastChild,output=item.querySelector('output'),group=live.values()
  function sync(){
   const value=group[name]
   output.value=format(value)
   el.value=value
   el.setAttribute('aria-valuetext',output.value)
   marker(el)
  }
  el.oninput=()=>{group[name]=el.valueAsNumber;sync();live.changed(name)}
  el.ondblclick=()=>{el.value=livePreset(scene,active().mat)[name];el.oninput()}
  sync();box.append(item)
 }
 on($('#solveTab'),tab===2);on($('#fluidTab'),tab===1);on($('#lookTab'),!tab);
 document.querySelectorAll('.swatch').forEach((el,i)=>{
  el.lastChild.textContent=scene===9?beachLooks[i]:scene===10?rainforestLooks[i]:types[i]
  on(el,i===active().mat)
 })
 live.hint()
}
$('#solveTab').onclick=()=>{tab=2;dials()};$('#fluidTab').onclick=()=>{tab=1;dials()};$('#lookTab').onclick=()=>{tab=0;dials()}
types.forEach((label,i)=>{
 const b=document.createElement('button');b.className='swatch';b.innerHTML='<span aria-hidden="true" class="bead m'+i+'"></span>'+label
 b.style.setProperty('--seascape','url("data:image/jpeg;base64,'+images[names.length+i]+'")')
 b.onclick=()=>{if(selected[scene]!==i){selected[scene]=i;live.show()}};$('.materials').append(b)
})
names.forEach((name,i)=>{
 const b=document.createElement('button');b.className='shot'
 b.innerHTML='<img alt="" src="data:image/jpeg;base64,'+images[i]+'"><span class="label"><small>'+two(i+1)+'</small>'+name+'</span>'
 b.onclick=()=>select(i);$('#shots').append(b)
})
function select(i){
 if(scene!==i&&live.recorder&&(scene>=9||i>=9))live.stop()
 scene=i;live.show()
 if(location.protocol!=='file:'){const hash=i===9?'#beach':i===10?'#rainforest':'';history.replaceState(null,'',location.pathname+location.search+hash)}
}
window.addEventListener('hashchange',()=>{if(location.hash==='#beach')select(9);else if(location.hash==='#rainforest')select(10)})
function playStatus(){
 const btn=$('#play')
 btn.innerHTML=svg(playing?'pause':'play');btn.title=playing?'暂停模拟':'继续模拟';btn.setAttribute('aria-label',btn.title)
}
function toggle(state=!playing){playing=state;live.last=0;live.dirty=true;live.engine?.badge();playStatus();live.hint()}
function frame(time){
 if(!document.hidden)live.frame(time)
 requestAnimationFrame(frame)
}
$('#play').onclick=()=>toggle()
$('#reset').onclick=()=>live.reset(true)
$('#save').onclick=()=>live.save()
$('#full').onclick=async()=>{
 if(document.fullscreenElement)return document.exitFullscreen()
 if(viewer.classList.contains('big'))return viewer.classList.remove('big')
 try{await viewer.requestFullscreen()}catch{viewer.classList.add('big')}
}
window.addEventListener('keydown',e=>{
 if(dlg.open||e.altKey||e.metaKey||e.ctrlKey)return
 if(e.key==='Escape')viewer.classList.remove('big')
 if(e.target.tagName==='SELECT'||(e.target.tagName==='BUTTON'&&e.key===' '))return
 if(live.keys(e))return
 if(e.key===' '){e.preventDefault();toggle()}
 if(e.key==='0')select(9)
 if(/^[1-9]$/.test(e.key))select(Number(e.key)-1)
 if(e.key.toLowerCase()==='p'&&!$('#particles').hidden)$('#particles').click()
 if(e.key.toLowerCase()==='m')document.querySelectorAll('.swatch')[(active().mat+1)%4].click()
})
/*LIVE*/
const live=new LiveStudio()
live.install()
live.startView()
playStatus()
live.show()
requestAnimationFrame(frame)
