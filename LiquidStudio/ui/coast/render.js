// The simulation and optical passes are identical on both backends.
// Only draw setup and the final canvas orientation differ.
const coastShader=/*COAST*/{}
const coastN=384,coastBytes=384
const coastVS=`
struct Vertex { @builtin(position) pos:vec4f, @location(0) uv:vec2f }
@vertex fn main(@builtin(vertex_index) i:u32)->Vertex{
 let p=vec2f(f32((i<<1u)&2u),f32(i&2u));
 return Vertex(vec4f(p*vec2f(2,-2)+vec2f(-1,1),0,1),p);
}`
function coastGPU(canvas,rig,bed){
 const dev=rig.dev,queue=dev.queue,ctx=canvas.getContext('webgpu')
 const fmt=navigator.gpu.getPreferredCanvasFormat(),T=GPUTextureUsage
 ctx.configure({device:dev,format:fmt,alphaMode:'opaque'})
 const clampS=dev.createSampler({magFilter:'linear',minFilter:'linear'})
 const wrapS=dev.createSampler({magFilter:'linear',minFilter:'linear',addressModeU:'repeat',addressModeV:'repeat'})
 const make=(w,h,format='rgba16float')=>dev.createTexture({size:[w,h],format,usage:T.TEXTURE_BINDING|T.RENDER_ATTACHMENT|T.COPY_SRC|T.COPY_DST})
 const map=make(coastN,coastN,'rgba8unorm')
 queue.writeTexture({texture:map},bed,{bytesPerRow:coastN*4},[coastN,coastN])
 const terrain=map.createView(),maps=rig.coastMaps
 const pair=[0,1].map(()=>[make(coastN,coastN),make(coastN,coastN),make(coastN,coastN)])
 const views=pair.map(p=>p.map(t=>t.createView()))
 const vertex=dev.createShaderModule({code:coastVS})
 const pipelines={},bindings={},uniforms={}
 for(const [name,code] of Object.entries(coastShader)){
  const module=dev.createShaderModule({label:'beach '+name,code:code[1]})
  module.getCompilationInfo().then(notes=>{
   for(const m of notes.messages)if(m.type==='error')console.warn('coast '+name+' '+m.lineNum+' '+m.message)
  })
  if(name==='sparks'){
   const blend={color:{srcFactor:'dst-alpha',dstFactor:'one'},alpha:{srcFactor:'zero',dstFactor:'one'}}
   pipelines[name]=dev.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format:'rgba16float',blend}]}})
   continue
  }
  const targets=name==='advance'?['rgba16float','rgba16float','rgba16float']:[name==='finish'?fmt:'rgba16float']
  const descriptor={layout:'auto',vertex:{module:vertex,entryPoint:'main'},fragment:{module,entryPoint:'main',targets:targets.map(format=>({format}))}}
  pipelines[name]=dev.createRenderPipeline(descriptor)
 }
 function bind(pass,key,textures){
  const u=uniforms[key]??=dev.createBuffer({size:coastBytes,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
  const entries=[{binding:0,resource:{buffer:u}},{binding:1,resource:clampS}]
  if(pass==='coast'||pass==='sparks'||pass==='advance')entries.push({binding:2,resource:wrapS})
  textures.forEach((resource,j)=>{if(resource)entries.push({binding:3+j,resource})})
  bindings[key]=dev.createBindGroup({layout:pipelines[pass].getBindGroupLayout(0),entries})
 }
 for(let i=0;i<2;i++){
  bind('coast','sea'+i,[views[i][0],views[i][1],terrain,maps[0],maps[1],maps[2],views[i][2],maps[3]])
  bind('sparks','dots'+i,[views[i][0],null,null,views[i][2],maps[2]])
  for(let j=0;j<12;j++)bind('advance','sim'+i+'-'+j,[views[i][0],views[i][1],terrain,views[i][2],maps[2]])
 }
 let scene,low,film,halo,current=0,disposed=false
 const pass=(enc,label,key,dest,data)=>{
  queue.writeBuffer(uniforms[key],0,data)
  const rp=enc.beginRenderPass({colorAttachments:dest.map(view=>({view,loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}))})
  rp.setPipeline(pipelines[label]);rp.setBindGroup(0,bindings[key]);rp.draw(3);rp.end()
 }
 return {canvas,name:'WebGPU',get state(){return pair[current]},destroy(){
  if(disposed)return
  disposed=true
  scene?.destroy();low?.destroy();map.destroy()
  for(const set of pair)for(const texture of set)texture.destroy()
  for(const buffer of Object.values(uniforms))buffer.destroy()
 },reset(){
  if(disposed)return
  const enc=dev.createCommandEncoder()
  for(const pair of views)enc.beginRenderPass({colorAttachments:pair.map(view=>({view,loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}))}).end()
  queue.submit([enc.finish()]);current=0
 },draw(data,steps){
  if(disposed)return
  const w=canvas.width,h=canvas.height
  if(!scene||scene.width!==w||scene.height!==h){
   scene?.destroy();low?.destroy()
   scene=make(w,h);low=make(Math.ceil(w/4),Math.ceil(h/4))
   film=scene.createView();halo=low.createView()
   bind('blur','blur',[film]);bind('finish','finish',[film,halo])
  }
  const enc=dev.createCommandEncoder()
  for(let j=0;j<steps.length;j++){
   pass(enc,'advance','sim'+current+'-'+j,views[current^1],steps[j])
   current^=1
  }
  pass(enc,'coast','sea'+current,[film],data)
  if(data[28]*data[20]*data[15]>0&&data[31]<2.5){
   const key='dots'+current
   queue.writeBuffer(uniforms[key],0,data)
   const points=enc.beginRenderPass({colorAttachments:[{view:film,loadOp:'load',storeOp:'store'}]})
   points.setPipeline(pipelines.sparks);points.setBindGroup(0,bindings[key])
   const count=data[31]>1.5?128*128:coastN*coastN
   points.draw(3,count);points.end()
  }
  pass(enc,'blur','blur',[halo],data)
  pass(enc,'finish','finish',[ctx.getCurrentTexture().createView()],data)
  queue.submit([enc.finish()])
 }}
}
function coastGL(canvas,bed){
 const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,preserveDrawingBuffer:true})
 if(!gl||!gl.getExtension('EXT_color_buffer_float')&&!gl.getExtension('EXT_color_buffer_half_float'))throw Error('WebGL 2 浮点纹理不可用')
 const buffer=gl.createBuffer()
 gl.bindBufferBase(gl.UNIFORM_BUFFER,0,buffer)
 gl.bufferData(gl.UNIFORM_BUFFER,coastBytes,gl.DYNAMIC_DRAW)
 function shader(kind,code){
  const s=gl.createShader(kind)
  gl.shaderSource(s,code);gl.compileShader(s)
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
  return s
 }
 const prog={}
 for(const [name,code] of Object.entries(coastShader)){
  const program=gl.createProgram()
  const vs='#version 300 es\nout vec2 uv; void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(uv*2.0-1.0,0,1);'+(name==='finish'?'uv.y=1.0-uv.y;':'')+'}'
  gl.attachShader(program,shader(gl.VERTEX_SHADER,name==='sparks'?code[0][0]:vs))
  gl.attachShader(program,shader(gl.FRAGMENT_SHADER,name==='sparks'?code[0][1]:code[0]))
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  gl.uniformBlockBinding(program,gl.getUniformBlockIndex(program,'Data'),0)
  for(let i=0;i<6;i++)gl.uniform1i(gl.getUniformLocation(program,'t'+i),i)
  prog[name]=program
 }
 const T=gl.TEXTURE_2D
 function texture(w,h,data=null,repeat=false){
  const tex=gl.createTexture()
  gl.bindTexture(T,tex)
  gl.texImage2D(T,0,data?gl.RGBA8:gl.RGBA16F,w,h,0,gl.RGBA,data?gl.UNSIGNED_BYTE:gl.HALF_FLOAT,data)
  for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(T,axis,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE)
  for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(T,key,gl.LINEAR)
  return tex
 }
 const noise=new Uint8Array(256*256*4)
 for(let i=0,r=20375;i<noise.length;i++){r=(Math.imul(r,1664525)+1013904223)>>>0;noise[i]=r>>>24}
 const map=texture(coastN,coastN,bed)
 const sources=[map,texture(1024,1024,textureBytes(2),true),texture(1024,1024,textureBytes(3),true),texture(256,256,noise,true),texture(768,864,textureBytes(4),false)]
 function target(w,h,n){
  const fbo=gl.createFramebuffer(),tex=[],slots=[]
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo)
  for(let j=0;j<n;j++){
   const slot=gl.COLOR_ATTACHMENT0+j
   slots.push(slot);tex.push(texture(w,h))
   gl.framebufferTexture2D(gl.FRAMEBUFFER,slot,T,tex[j],0)
  }
  gl.drawBuffers(slots)
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('WebGL 帧缓冲不可用')
  return {w,h,tex,fbo,free(){gl.deleteFramebuffer(fbo);for(const t of tex)gl.deleteTexture(t)}}
 }
 const grids=[target(coastN,coastN,3),target(coastN,coastN,3)]
 let scene,low,current=0,disposed=false
 function pass(label,out,inputs,data){
  gl.bindFramebuffer(gl.FRAMEBUFFER,out?.fbo||null);gl.viewport(0,0,out?.w||canvas.width,out?.h||canvas.height)
  gl.useProgram(prog[label]);gl.bufferSubData(gl.UNIFORM_BUFFER,0,data)
  inputs.forEach((t,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(T,t)})
  if(label==='sparks'){
   gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.DST_ALPHA,gl.ONE,gl.ZERO,gl.ONE)
   gl.drawArraysInstanced(gl.TRIANGLES,0,3,coastN*coastN);gl.disable(gl.BLEND)
  }else gl.drawArrays(gl.TRIANGLES,0,3)
 }
 return {canvas,name:'WebGL 2',destroy(){
  if(disposed)return
  disposed=true
  scene?.free();low?.free()
  for(const texture of sources)gl.deleteTexture(texture)
  for(const {fbo,tex} of grids){gl.deleteFramebuffer(fbo);for(const texture of tex)gl.deleteTexture(texture)}
  for(const program of Object.values(prog))gl.deleteProgram(program)
  gl.deleteBuffer(buffer)
 },reset(){
  if(disposed)return
  for(const {fbo} of grids){gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT)}
  current=0
 },draw(data,steps){
  if(disposed)return
  const w=canvas.width,h=canvas.height
  if(!scene||scene.w!==w||scene.h!==h){
   scene?.free();low?.free()
   scene=target(w,h,1);low=target(Math.ceil(w/4),Math.ceil(h/4),1)
  }
  for(const step of steps){
   pass('advance',grids[current^1],[...grids[current].tex.slice(0,2),map,grids[current].tex[2],sources[3]],step);current^=1
  }
  const state=grids[current].tex
  pass('coast',scene,[state[0],state[1],sources[0],sources[1],sources[2],sources[3],state[2],sources[4]],data)
  if(data[28]*data[20]*data[15]>0&&data[31]<2.5)pass('sparks',scene,[state[0],state[1],map,state[2],sources[3]],data)
  pass('blur',low,scene.tex,data)
  pass('finish',null,[...scene.tex,...low.tex],data)
 }}
}
