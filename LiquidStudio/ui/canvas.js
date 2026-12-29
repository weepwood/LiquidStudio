// When WebGL is unavailable the same height, spray and emitter state is
// displayed with a reduced-resolution software surface shader.
function software(canvas){
 const ctx=canvas.getContext('2d')
 const surface=document.createElement('canvas'),g=surface.getContext('2d')
 surface.width=400;surface.height=226
 const buf=g.createImageData(400,226)
 const palette=[[16,61,78],[161,65,10],[225,218,197],[187,139,23]]
 return (f,c)=>{
  const W=canvas.width,H=canvas.height,base=palette[f.m],p=f.p
  const point=(x,y,z)=>{const [a,b]=c.project(x,y,z);return [a*W,b*H]}
  const unit=W/(2*c.half)
  ctx.clearRect(0,0,W,H)
  if(!f.band) {
   const [a,b]=c.plane(0,0),[ax,bx]=c.plane(1,0),[ay,by]=c.plane(0,1)
   for(let j=0,q=0;j<226;j++)for(let i=0;i<400;i++){
    const x=a+(ax-a)*i/400+(ay-a)*j/226,z=b+(bx-b)*i/400+(by-b)*j/226
    const dx=(f.height(x+.05,z)-f.height(x-.05,z))*9
    const dz=(f.height(x,z+.05)-f.height(x,z-.05))*9
    const u=x*.4+z*.13+dx+dz*.74+.02*sin(31*x+14*z-f.clock)
    const light=(.64+.32*cos(6*u)+.19*sin(14*u))*p.power*.01
    const spec=(exp(-110*(u-.61)**2)+exp(-201*(u+.76)**2)+exp(-35*(u-.35)**2)*.45)*p.gloss*.01
    for(let ch=0;ch<3;ch++)buf.data[q++]=base[ch]*(f.m===2?.7+.31*light:light)+spec*155
    buf.data[q++]=255
   }
   g.putImageData(buf,0,0);ctx.drawImage(surface,0,0,W,H)
  }
  function circle(x,y,r,rock){
   const s=max(1,r),a=ctx.createRadialGradient(x-.32*s,y-.52*s,.06*s,x,y,s)
   a.addColorStop(0,rock?'#72715d':'#ecffff')
   a.addColorStop(.36,rock?'#535344':'rgb('+base.join(',')+')')
   a.addColorStop(1,rock?'#151b1b':'#92b0bb')
   ctx.fillStyle=a;ctx.beginPath();ctx.arc(x,y,s,0,TAU);ctx.fill()
  }
  for(const [x,z,r] of f.rocks)circle(...point(x,0,z),r*unit,true)
  if(!f.river&&f.i!==7){
   for(let side=0;side<=(f.band?1:0);side++){
    const gradient=ctx.createLinearGradient(0,0,W,0)
    const tint='rgb('+base.join(',')+')'
    for(let k=0;k<=10;k++)gradient.addColorStop(k/10,k%3===0?'#d2e8e8':tint)
    for(let k=0;k<100;k++){
     const [x,y,z,r,h]=f.section(k/100,side),[X,Y,Z,R]=f.section((k+1)/100,side)
     if(r===0||R===0)continue
     const [u,v]=point(x,y,z),[a,b]=point(X,Y,Z)
     const rad=unit*(f.band?h:r)
     ctx.lineWidth=rad*2;ctx.lineCap='round'
     const tube=ctx.createLinearGradient(u-(f.band?0:rad),v-(f.band?rad:0),u+(f.band?0:rad),v+(f.band?rad:0))
     for(const [k,col] of [[0,'#edfdfd'],[.07,tint],[.16,'#d5e6e5'],[.24,tint],[.82,tint],[.94,'#fff'],[1,tint]])tube.addColorStop(k,col)
     ctx.strokeStyle=f.i===3?gradient:tube
     ctx.beginPath();ctx.moveTo(u,v);ctx.lineTo(a,b);ctx.stroke()
    }
   }
  }
  for(const a of f.spray)circle(...point(a.x,a.y,a.z),unit*a.r,false)
 }
}
