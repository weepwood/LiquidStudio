const liquidSources=/*GLSL_SOURCE*/{}
const liveTextures=/*LIVE_TEXTURES*/{}
function textureBytes(index){
 const data=liveTextures[index]
 return Uint8Array.fromBase64?Uint8Array.fromBase64(data):Uint8Array.from(atob(data),x=>x.charCodeAt(0))
}
function endWidth(f){return f.section(.52)[4]}
function graphics(canvas){
 const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'})
 if(!gl)throw Error('WebGL 2 unavailable')
 const geom=new Geometry(),points=particleShader(gl)
 function shader(kind,src){
  const s=gl.createShader(kind);gl.shaderSource(s,src);gl.compileShader(s)
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
  return s
 }
 const program=gl.createProgram()
 gl.attachShader(program,shader(gl.VERTEX_SHADER,liquidSources.vert))
 gl.attachShader(program,shader(gl.FRAGMENT_SHADER,liquidSources.frag))
 gl.linkProgram(program)
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
 gl.useProgram(program)
 const uni={}
 for(const key of ['map3d','resolved','lens','rightV','upV','axis','shade','breadth','flux','movement','optics','liquid','sceneID','rocks[0]','contact','environment','stone','bed','grain'])
  uni[key]=gl.getUniformLocation(program,key)
 const textures=[]
 function texture(i,w,h,format,data){
  const tex=gl.createTexture();textures.push(tex)
  gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,tex)
  gl.texImage2D(gl.TEXTURE_2D,0,format,w,h,0,format,gl.UNSIGNED_BYTE,data)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
  gl.generateMipmap(gl.TEXTURE_2D)
 }
 texture(0,1024,512,gl.RGB,textureBytes(0))
 texture(1,1024,512,gl.RGB,textureBytes(1))
 texture(2,1024,1024,gl.RGBA,textureBytes(2))
 texture(3,1024,1024,gl.RGBA,textureBytes(3))
 const noise=new Uint8Array(256*256*3)
 for(let i=0,a=1201;i<noise.length;i++){a=(Math.imul(a,1664525)+1013904223)>>>0;noise[i]=a>>>24}
 texture(4,256,256,gl.RGB,noise)
 gl.uniform1i(uni.bed,2);gl.uniform1i(uni.stone,3);gl.uniform1i(uni.grain,4)
 const vbo=gl.createBuffer()
 gl.bindBuffer(gl.ARRAY_BUFFER,vbo)
 gl.bufferData(gl.ARRAY_BUFFER,geom.data.byteLength,gl.DYNAMIC_DRAW)
 for(let i=0;i<3;i++){
  gl.enableVertexAttribArray(i)
  gl.vertexAttribPointer(i,i===2?2:3,gl.FLOAT,false,32,i*12)
 }
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer())
 gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,geom.ids.byteLength,gl.DYNAMIC_DRAW)
 gl.enable(gl.DEPTH_TEST)
 gl.clearColor(0,0,0,0)
 const map=new Uint8Array(65*65*4)
 texture(5,65,65,gl.RGBA,map)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
 gl.uniform1i(uni.map3d,5)
 const rockData=new Float32Array(15)
 return (f,c,particles)=>{
  const p=f.p
  gl.viewport(0,0,canvas.width,canvas.height)
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  if(particles&&f.markers){points(f,c,canvas.width,vbo);gl.useProgram(program);return}
  if(f.flip&&!f.band){
   const r=f.flip
   for(let j=0;j<map.length;j+=4){
    map[j]=clamp(128+r[16+j]*392,0,255)
    map[j+1]=clamp(r[17+j]*255,0,255)
    map[j+2]=clamp(128+r[18+j]*105,0,255)
    map[j+3]=clamp(128+r[19+j]*105,0,255)
   }
   gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,65,65,gl.RGBA,gl.UNSIGNED_BYTE,map)
  }
  gl.uniform1f(uni.resolved,f.flip&&!f.band?(.20+p.waves*.007)*(f.river?.68:.55)*f.activity:0)
  gl.uniform3fv(uni.axis,c.axis);gl.uniform3fv(uni.rightV,c.right);gl.uniform3fv(uni.upV,c.up)
  gl.uniform3f(uni.lens,c.half,c.aspect,c.center)
  gl.uniform1i(uni.sceneID,f.i);gl.uniform1i(uni.liquid,f.m);gl.uniform1i(uni.environment,f.river?1:0)
  gl.uniform1f(uni.breadth,p.wide*.01)
  gl.uniform4f(uni.movement,f.clock,p.noise*.01,p.mu*.01,f.rate)
  gl.uniform2f(uni.flux,f.phase,f.energy)
  gl.uniform4f(uni.optics,p.density*.01,p.light*.01745,p.power*.01,p.gloss*.01)
  gl.uniform4f(uni.shade,p.saturation*.01,p.focus*.035,p.mist*.014,endWidth(f))
  const end=f.impact
  gl.uniform3f(uni.contact,end[0],end[2],f.energy>.001?end[3]:0)
  for(let j=0;j<f.rocks.length;j++)rockData.set(f.rocks[j],j*3)
  gl.uniform3fv(uni['rocks[0]'],rockData)
  geom.update(f)
  gl.bufferSubData(gl.ARRAY_BUFFER,0,geom.data,0,geom.count*8)
  gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER,0,geom.ids,0,geom.total)
  gl.drawElements(gl.TRIANGLES,geom.total,gl.UNSIGNED_INT,0)
 }
}
const liveBackground=i=>i===4?'#a4c7d3':i===5?'#0c1720':'#0b1b24'
function backdrop(canvas,i){
 const bg=i===4?'linear-gradient(103deg,#548397,#dce9ec 54%,#739eb2)':i===5?'radial-gradient(ellipse at 73% 38%,#223746,#080f16 72%)':liveBackground(i)
 canvas.style.background=bg
}
