let multi=false,others=[]
const frameBox=$('#frame')
const mainTile=document.createElement('div')
mainTile.className='tile lead'
frameBox.prepend(mainTile)
mainTile.append(film,overlays)
const tag=document.createElement('span');tag.className='tag';mainTile.append(tag)
const compare=document.createElement('button')
compare.className='outline';compare.id='compare';compare.title='四种材质同步播放';compare.innerHTML='<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg><span>四格同播</span>'
$('#save').before(compare)
function layout(){
 const s=scene,m=active().mat
 for(const o of others){o.v.pause();o.v.removeAttribute('src');o.v.load();o.tile.remove();if(o.blob)URL.revokeObjectURL(o.blob)}
 others=[]
 frameBox.classList.toggle('multi',multi);on(compare,multi)
 if(!multi){mainTile.style.order=0;return}
 mainTile.style.order=m;tag.textContent=types[m]
 for(let j=0;j<4;j++){
  if(j===m)continue
  const tile=document.createElement('div'),v=document.createElement('video'),overlay=document.createElement('div')
  tile.className='tile';tile.style.order=j
  overlay.style.cssText='position:absolute;inset:0;pointer-events:none'
  const badge=tag.cloneNode();badge.textContent=types[j]
  tile.append(v,overlay,badge);frameBox.append(tile)
  const rec=custom.get(keyFor(scene,settings[scene][j])),blob=rec?'':makeMovie(s,j)
  v.muted=true;v.playsInline=true;v.loop=loop;v.disablePictureInPicture=true
  v.src=rec?'/'+rec.file:blob
  v.currentTime=film.currentTime;v.playbackRate=speed()
  v.style.filter=film.style.filter;v.style.transform=film.style.transform;overlay.style.background=overlays.style.background
  others.push({v,tile,blob,j,overlay})
  if(playing)v.play().catch(()=>{})
 }
}
function align(hard=false){
 if(!multi)return
 for(const {v} of others){
  const t=film.currentTime,d=v.currentTime-t
  v.loop=loop
  if(hard||Math.abs(d)>.081&&!v.seeking&&v.readyState>=2)v.currentTime=t
  const rate=speed()*(Math.abs(d)<.08&&Math.abs(d)>.014?1.-d*.9:1)
  if(Math.abs(v.playbackRate-rate)>.006)v.playbackRate=Math.max(.1,rate)
  if(film.paused||!playing){if(!v.paused)v.pause()}
  else if(v.paused&&v.readyState>=2&&!v.ended)v.play().catch(()=>{})
 }
}
film.addEventListener('seeked',()=>align(true))
film.addEventListener('play',()=>align(true))
film.addEventListener('pause',()=>align(true))
compare.onclick=()=>{multi=!multi;layout();updateHint()}
const singleSave=$('#save').onclick
$('#save').onclick=()=>{
 if(!multi)return singleSave()
 if([film,...others.map(x=>x.v)].some(v=>v.readyState<2))return toast('画面还在载入')
 const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1080
 const ctx=canvas.getContext('2d'),zoom=active().zoom/100
 for(const {j,v} of [{j:active().mat,v:film},...others]){
  ctx.save();ctx.translate((j%2)*960,Math.floor(j/2)*540);ctx.beginPath();ctx.rect(0,0,960,540);ctx.clip()
  ctx.filter=filters();ctx.drawImage(v,(1-zoom)*480,(1-zoom)*270,960*zoom,540*zoom)
  ctx.filter='none';ctx.fillStyle=tint();ctx.fillRect(0,0,960,540)
  ctx.save();ctx.scale(960,540)
  const g=ctx.createRadialGradient(.5,.5,0,.5,.5,Math.SQRT1_2);g.addColorStop(.34,'transparent');g.addColorStop(1,'rgba(0,0,0,'+active().vignette*.009+')')
  ctx.fillStyle=g;ctx.fillRect(0,0,1,1);ctx.restore()
  ctx.font='20px sans-serif';ctx.fillStyle='#0b1015b8';ctx.fillRect(20,20,94,42);ctx.fillStyle='#fff';ctx.fillText(types[j],34,48);ctx.restore()
 }
 canvas.toBlob(b=>{const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=names[scene]+'-四材质.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)})
}
