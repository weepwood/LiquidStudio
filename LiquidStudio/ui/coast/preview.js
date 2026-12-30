// Reduced interactive surface preview for software-only browsers. This path
// has no 3-D rock intersections, HDR optics or individual GPU tracers.
function coastPreview(canvas){
 const ctx=canvas.getContext('2d')
 const n=112,heights=new Float32Array(n*n),vel=new Float32Array(n*n),light=new Float32Array(n*n)
 const foam=new Uint8Array(n*n)
 for(let i=0;i<foam.length;i++)foam[i]=(Math.imul(i,1597334677)>>>24)
 function advance(u){
  const dx=u[6]-u[4],dz=u[7]-u[5],len=max(1e-5,dx*dx+dz*dz),r2=u[8]*u[8]
  for(let j=1;j<n-1;j++)for(let i=1;i<n-1;i++){
   const k=j*n+i,x=i*8/n-4,z=j*8/n
   const lap=heights[k+1]+heights[k-1]+heights[k+n]+heights[k-n]-4*heights[k]
   const d=clamp(((x-u[4])*dx+(z-u[5])*dz)/len,0,1)
   const brush=u[9]*exp(-((x-u[4]-d*dx)**2+(z-u[5]-d*dz)**2)/r2)
   const sea=u[12]*max(0,sin(2.8*z+u[1]*2.2-x+.62))**12*exp(-x*x-4*(z-2)**2)
   vel[k]=vel[k]*.956+lap*.09+brush*.2+sea*.005
   light[k]=min(1,light[k]*u[14]+(abs(lap)*.25+brush+sea*.073)*u[13])
  }
  for(let k=0;k<vel.length;k++)heights[k]+=vel[k]
 }
 return {canvas,name:'软件预览',reset(){heights.fill(0);vel.fill(0);light.fill(0)},draw(u,steps){
  for(const step of steps)advance(step)
  const w=canvas.width,h=canvas.height,c=live.field.camera(w/h)
  const horizon=clamp(.5-Math.tan(c.pitch)/c.fov,0,.5)
  const bg=ctx.createLinearGradient(0,0,0,h)
  bg.addColorStop(0,'#0c1931');bg.addColorStop(horizon,'#81788e')
  bg.addColorStop(horizon+.007,'#203756');bg.addColorStop(1,'#07111e')
  ctx.fillStyle=bg;ctx.fillRect(0,0,w,h)
  for(let y=Math.ceil(horizon*h);y<h;y+=4){
   for(let x=0;x<w;x+=4){
    const [a,b]=c.plane(x/w,y/h)
    const i=Math.floor((a+4)*n/8),j=Math.floor(b*n/8)
    if(i<0||j<0||i>=n||j>=n)continue
    const k=j*n+i
    const g=light[k]*u[15]*u[20]*(.47+u[28]*foam[k]/280)
    ctx.fillStyle='rgba(12,176,255,'+min(.96,g)+')';ctx.fillRect(x,y,4,4)
    if(g>.19&&foam[k]>185){ctx.fillStyle='#affaff';ctx.fillRect(x+1,y,1,1)}
   }
  }
 }}
}
