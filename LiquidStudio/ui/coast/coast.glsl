// Perspective camera. Points on the sea are in metres, with +z offshore.
// Colour is graded in display space. Values above 1 feed the bloom pass.
float sq(float x){return x*x;}
float soft(float x){return exp(-x*x);}
float value(vec2 v){
 vec2 i=floor(v);
 vec2 f=fract(v);
 vec2 p=(i+f*f*(vec2(3.0)-2.0*f)+vec2(0.5))/256.0;
 return noiseMap(p).x;
}
float cloud(vec2 p){
 return 0.51*value(p)+0.27*value(p*2.09)+0.14*value(p*4.16)+0.08*value(p*8.62);
}
vec2 area(vec2 p){return (p+vec2(6.0,1.5))/12.0;}
float shore(vec2 p){
 vec2 m=abs(area(p)-vec2(0.5));
 return 1.0-smoothstep(0.39,0.49,max(m.x,m.y));
}
float angleX(vec3 ray){return atan2(ray.x,ray.z);}
vec3 dusk(float x,float height){
 float h=max(height,0.0);
 float band=soft((x+0.22)/0.57);
 float blush=band*exp(-h*15.8);
 float cloudbank=cloud(vec2(x*4.7,h*21.0+84.0));
 float arc=cloud(vec2(x*8.0+9.0*h,6.0*h));
 vec3 col=mix(vec3(0.204,0.269,0.389),vec3(0.018,0.069,0.176),1.0-exp(-h*9.2));
 col+=band*vec3(0.011,0.032,0.054);
 col+=vec3(0.389,0.226,0.064)*blush;
 col+=vec3(0.128,0.091,0.078)*soft((x+0.214)*7.7)*exp(-h*22.0);
 col+=(cloudbank-0.49)*vec3(0.083,0.087,0.11);
 col+=vec3(0.079,0.10,0.13)*smoothstep(0.44,0.86,arc)*soft((x+h*1.4+0.06)*4.1)*0.56;
 return col*U.sky.y;
}
float island(float x){
 float bumps=0.017*soft((x+0.5)*6.5)+0.021*soft((x-0.035)*7.3)+0.026*soft((x-0.91)*6.7);
 float profile=0.002+bumps+(cloud(vec2(x*17.0,3.5))-0.4)*0.014;
 return max(0.001,profile+0.00165*(value(vec2(x*360.0,7.4))-0.5));
}
vec3 stars(vec2 uv){
 vec2 pos=uv*69.0;
 vec4 rnd=noiseMap((floor(pos)+vec2(0.5))/256.0);
 vec2 d=fract(pos)-vec2(0.16)-rnd.xy*0.68;
 float star=exp(-dot(d,d)*178.0)*smoothstep(0.913,1.0,rnd.b);
 return vec3(0.85,0.94,1.0)*star*(0.26+0.82*pow(rnd.a,9.0))*smoothstep(0.029,0.18,uv.y);
}
vec3 lamps(float x,float y,float dist,vec2 tilt,float noise){
 vec3 col=vec3(0.0);
 for(int i=0;i<6;i++){
  float cx=-0.531;
  if(i==1){cx=-0.486;}
  if(i==2){cx=-0.15;}
  if(i==3){cx=-0.125;}
  if(i==4){cx=0.087;}
  if(i==5){cx=0.435;}
  float a=x-cx;
  float strength=1.0;
  if(i==1||i==3){strength=0.54;}
  vec3 tint=vec3(1.22,1.014,0.71);
  if(i==2){tint=vec3(1.15,1.065,1.12);}
  if(dist<0.0){
   float radius=length(vec2(a,y-0.0058));
   col+=tint*strength*(1.78*soft(radius*461.0)+0.23*exp(-radius*102.0));
  }else{
   // A narrow lobe for each light, broken into glints by the actual wave slopes.
   float slope=tilt.x*cos(x)-tilt.y*sin(x);
   float width=0.0027+0.0045*min(1.0,dist*0.03);
   float delta=a+slope*(0.008+1.77*y);
   float glow=soft(delta/width);
   float lobe=smoothstep(0.14,0.86,0.46+0.48*tilt.y*23.0+noise*0.45);
   float atten=exp(-y*5.5);
   col+=tint*strength*(glow*(0.08+2.36*lobe*lobe)+0.096*soft(delta*46.0))*atten;
  }
 }
 return col*U.sky.z;
}
float seaHeight(vec2 x,float t,float range){
 vec2 q=area(x);
 float h=wave(q).x*shore(x);
 vec2 u=vec2(x.x*1.17,x.y*2.9);
 float a=value(u+vec2(t*0.24,t*1.36))-0.5;
 float b=value(vec2(u.x*2.24+u.y*0.37,u.y*1.54)+vec2(t*0.92,t*1.9))-0.5;
 float c=value(vec2(5.0*x.x-1.72*x.y,x.y*12.7)+vec2(-t*0.67,t*3.45))-0.5;
 float sw=sin(3.74*x.y+0.71*x.x+2.52*t+1.2*a);
 float wind=sw*0.012+a*0.036+b*0.016+c*0.006;
 return h+wind*U.bio.x*(0.61+0.39*smoothstep(1.5,7.0,range));
}
vec2 spin(vec2 q,vec2 rot){
 return vec2(dot(q,rot),dot(q,vec2(-rot.y,rot.x)));
}
float crag(vec3 local,float seed){
 vec3 v=abs(local);
 float variation=sin(seed+0.15);
 float base=mix(pow(dot(v*v,v*v),0.25),length(v),0.27+0.25*variation)-0.999;
 base+=0.073*max(0.0,local.y);
 float cut=dot(local,vec3(0.32*variation,0.74,0.49))-0.75;
 float facet=dot(local,vec3(-0.32*variation,0.91,-0.36))-0.77;
 vec2 uv=vec2(local.x+local.z*0.7,local.y+local.z*0.92)+vec2(seed);
 float relief=0.16*value(uv*2.31)+0.076*value(uv*5.8)+0.021*value(uv*15.0)-0.131;
 return max(base,max(cut,facet))+relief*(0.78+0.22*variation);
}
// Bounded intersections with eight individually oriented, eroded rock volumes.
// Reflected rays use a cheaper surface and receive the same waterline clip.
vec4 rocks(vec3 origin,vec3 ray,float maxT,bool mirror){
 float best=maxT;
 vec3 col=vec3(0.0);
 for(int i=0;i<8;i++){
  vec4 center=U.blocks[2*i];
  vec4 axes=U.blocks[2*i+1];
  vec3 o=origin-center.xyz;
  float k=-dot(o,ray);
  float bound=1.47*max(axes.x,axes.y);
  float b=bound*bound-dot(o+k*ray,o+k*ray);
  if(b<0.0||k+bound<0.0||k-bound>best){continue;}
  vec3 radii=vec3(axes.x,center.w,axes.y);
  vec2 lo=spin(o.xz,axes.zw);
  vec2 ld=spin(ray.xz,axes.zw);
  float slant=0.111*cos(float(i)*2.4+0.42);
  vec3 ro=vec3(lo.x,o.y+slant*lo.x,lo.y)/radii;
  vec3 rd=vec3(ld.x,ray.y+slant*ld.x,ld.y)/radii;
  float mag=length(rd);
  vec3 dir=rd/mag;
  float mid=-dot(ro,dir);
  float perp=length(ro+mid*dir);
  if(perp>1.43){continue;}
  float travel=max(0.0,mid-sqrt(max(0.0,2.01-perp*perp)));
  float seed=float(i)*8.39;
  bool hit=false;
  for(int j=0;j<19;j++){
   vec3 here=ro+travel*dir;
   float gap=crag(here,seed);
   if(gap<0.009){hit=true;break;}
   travel+=gap*0.68;
   if(travel>mid+1.28||travel>best*mag){break;}
  }
  float t=travel/mag;
  if(!hit||t>=best){continue;}
  vec3 pos=origin+t*ray;
  if(pos.y< -0.033){continue;}
  best=t;
  if(mirror){col=vec3(0.009,0.016,0.034);continue;}
  vec3 q=ro+travel*dir;
  float sd=crag(q,seed);
  vec3 eps=vec3(0.025,0.0,0.0);
  vec3 normal=normalize(vec3(crag(q+eps,seed),crag(q+eps.yxz,seed),crag(q+eps.yzx,seed))-vec3(sd)+vec3(0.00001));
  vec2 st=vec2(q.x+q.z*0.29,q.z*0.5-q.y)*0.195+vec2(seed);
  vec3 tex=stone(st).rgb;
  float bump=(stone(st+vec2(0.0028,0.0042)).g-tex.g)*1.23;
  float skyLight=clamp(dot(normal,vec3(-0.41,0.78,0.32))+bump,0.0,1.0);
  float rim=pow(1.0-clamp(-dot(normal,dir),0.0,1.0),3.0);
  float slope=smoothstep(-0.01,0.16,pos.y);
  col=(0.07+tex*vec3(0.9,0.93,0.96))*vec3(0.213,0.256,0.326)*(0.43+0.61*skyLight)*(0.51+0.49*slope);
  col+=vec3(0.06,0.086,0.126)*rim*(0.23+skyLight);
  vec2 shoreUV=area(pos.xz);
  vec2 outward=normalize(pos.xz-center.xz+vec2(0.0001));
  float glow=life(shoreUV+outward*0.005).x+0.73*life(shoreUV+outward*0.014).x+0.55*life(shoreUV+outward*0.029).x;
  float fill=0.25+0.46*skyLight+0.38*rim+0.34*tex.r+0.12*bump;
  float wetness=exp(-max(0.0,pos.y)*6.22);
  col+=vec3(0.017,0.298,0.638)*sqrt(glow)*U.bio.w*min(1.0,U.sky.x)*wetness*fill;
  col+=vec3(0.081,0.07,0.114)*pow(skyLight,7.0)*max(0.0,2.0*tex.r-0.32);
  col*=0.49+0.51*smoothstep(-0.016,0.036,pos.y+0.0045*bump);
 }
 return vec4(col,best);
}
float dots(vec2 uv,float scale,float threshold,float size){
 vec2 gridPoint=uv*scale;
 vec4 r=noiseMap((floor(gridPoint)+vec2(0.5))/256.0);
 vec2 d=fract(gridPoint)-vec2(0.13)-r.xy*0.74;
 return smoothstep(threshold,1.0,r.b)*exp(-dot(d,d)*size)*(0.16+r.a);
}
vec4 lagoon(vec3 ray,vec3 eye,float dist,float angle){
 float t=U.grid.y;
 vec2 sea=ray.xz*dist;
 float h=seaHeight(sea,t,dist);
 float weight=1.0-smoothstep(3.1,11.0,dist);
 vec2 x=sea+ray.xz*(h*weight*0.65/ray.y);
 h=seaHeight(x,t,dist);
 x=mix(x,sea+ray.xz*(h*weight*0.65/ray.y),0.55);
 vec2 q=area(x);
 float fall=shore(x);
 vec4 surf=wave(q)*fall;
 vec4 state=life(q)*fall;
 vec4 micro=tracer(q)*fall;
 float delta=clamp(0.007+0.0014*dist,0.009,0.064);
 vec2 e=vec2(delta,0.0);
 vec2 tilt=vec2(seaHeight(x-e,t,dist)-seaHeight(x+e,t,dist),seaHeight(x-e.yx,t,dist)-seaHeight(x+e.yx,t,dist))*(0.5/delta);
 float far=smoothstep(12.0,80.0,dist);
 float rip=value(vec2(x.x*4.0,x.y*9.0+t*3.2))-0.5;
 tilt=tilt*(1.0-0.59*far);
 vec3 normal=normalize(vec3(tilt.x,1.0,tilt.y));
 vec3 refl=reflect(ray,normal);
 float grazing=1.0-max(0.0,-dot(normal,ray));
 float fresnel=0.024+0.976*pow(grazing,5.0);
 float level=abs(ray.y);
 vec3 reflection=dusk(angleX(refl),abs(refl.y)*0.8)*vec3(0.89,0.939,1.0);
 float sheen=(0.73+0.27*abs(rip))*U.light.z;
 vec3 col=mix(vec3(0.025,0.058,0.117),reflection,(0.132+0.73*fresnel)*sheen);
 col+=lamps(angle,level,dist,tilt,rip)*sheen;
 if(dist<13.0){
  vec4 image=rocks(vec3(x.x,h+0.007,x.y),vec3(refl.x,max(0.03,refl.y),refl.z),14.0,true);
  if(image.w<14.0){col=mix(col,image.rgb,0.8*exp(-0.36*image.w));}
 }
 // Refracted bed, absorption, and diffuse illumination from moving colonies.
 float depth=0.069+0.052*max(0.0,x.y-0.87)+0.026*value(x*1.31);
 vec3 refr=refract(ray,normal,0.7502);
 vec2 ground=mix(sea,x,0.21)+mix(ray.xz*0.89,refr.xz/max(0.42,-refr.y),0.36)*depth;
 vec3 sand=grit(ground*1.18+vec2(0.043,0.261)).rgb;
 vec2 fineGround=vec2(ground.x*1.42+ground.y*0.28,ground.y*1.42-ground.x*0.28);
 sand=mix(sand,grit(fineGround).rgb,0.33);
 float clarity=exp(-depth*2.5/U.sky.w)*(1.0-smoothstep(1.8,4.45,dist));
 float pebble=clamp(dot(sand,vec3(0.93,1.20,0.72))-0.15,0.015,1.42);
 col=mix(col,vec3(0.048,0.093,0.142)*(0.19+pebble*0.92),clarity*(0.84-0.52*fresnel));
 col*=1.0-0.48*terrain(q).g*fall;
 // The particle field is evaluated in advected world coordinates rather
 // than screen space. Near the surface a flash lights the underlying bed.
 vec2 trace=sea-0.17*state.zw-0.004*surf.yz+0.003*tilt+0.09*(x-sea);
 vec2 warp=noiseMap(trace*0.041+vec2(0.0,t*0.002)).rg-vec2(0.5);
 vec2 cell=trace+0.116*warp;
 float fog=cloud(cell*7.0+vec2(t*0.35,0.0));
 float fine=value(cell*65.0+vec2(0.0,t*0.9));
 float spread=0.25*(life(q+vec2(0.009,0.0)).x+life(q-vec2(0.009,0.0)).x+life(q+vec2(0.0,0.009)).x+life(q-vec2(0.0,0.009)).x)*fall;
 float energyHere=life(q+warp*0.009).x*fall;
 float d=U.sky.x;
 float lum=U.bio.w*min(1.7,d)*(0.68+0.32*smoothstep(0.85,2.25,dist))*(1.0-smoothstep(6.5,10.4,dist));
 // Three optical layers. Concentration is the slow field, excitation is the
 // short flash carried by the tracer texture, and refractory is a local
 // recovery mask that keeps repeated impacts from becoming a flat blue sheet.
 float concentration=clamp(0.74*energyHere+0.26*state.x,0.0,1.0);
 float excitation=clamp(micro.z,0.0,1.0);
 float refractory=clamp(micro.w,0.0,1.0);
 float baseRadiant=(0.73*concentration)*(1.0-0.22*refractory)*lum;
 float flashRadiant=excitation*(1.0-0.35*refractory)*lum;
 float radiant=baseRadiant+0.24*flashRadiant;
 float haze=spread*lum;
 float clump=smoothstep(0.15,0.87,0.75*fog+0.25*fine);
 float core=baseRadiant*(0.025+clump*1.26)*(0.11+fine*1.43);
 float f1=dots(cell,54.0,clamp(1.0-0.4*d,0.1,0.97),33.0);
 float f2=dots(cell*1.07+vec2(113.22),95.0,clamp(1.0-0.72*d,0.02,0.97),22.0);
 float glint=(f1+f2*0.56)*0.65*U.light.x*(0.13+1.43*fine);
 vec3 blue=mix(vec3(0.006,0.249,0.615),vec3(0.012,0.57,0.75),U.look.y);
 vec3 cyan=mix(vec3(0.013,0.62,1.06),vec3(0.056,1.14,0.91),U.look.y);
 col+=blue*(haze*0.28+sqrt(haze)*0.327)*(0.05+1.41*pebble);
 col+=cyan*core*(0.23+0.86*pebble);
 col+=vec3(0.018,0.72,1.2)*flashRadiant*(0.12+0.38*clump+0.22*fine);
 col+=vec3(0.55,0.74,0.86)*sq(max(0.0,core-0.43))*0.95;
 col+=vec3(0.79,1.56,2.32)*glint*min(1.8,3.4*baseRadiant+1.41*haze+0.7*flashRadiant);
 if(U.light.w>0.5){col=col*0.105+cyan*glint*min(2.5,7.0*baseRadiant+haze+2.4*flashRadiant)+blue*core*0.42;}
 // Six short extinction samples approximate blue light trapped below the
 // surface. This is deliberately low cost and scales with local water depth.
 vec2 volumeDir=normalize(refr.xz+vec2(0.0001));
 float volume=0.0;
 float transmission=1.0;
 for(int si=0;si<6;si++){
  float u=(float(si)+0.5)/6.0;
  vec2 volumeQ=clamp(q+volumeDir*(u*depth*2.2),vec2(0.002),vec2(0.998));
  float density=life(volumeQ).x;
  volume+=density*(1.0-u)*transmission;
  transmission*=0.78;
 }
 volume*=fall*U.bio.w*(0.34+0.66*clarity);
 col+=vec3(0.012,0.19,0.48)*volume*(0.036+0.11*pebble);
 col+=vec3(0.04,0.091,0.15)*smoothstep(0.06,0.34,length(tilt))*fall;
 vec4 rock=rocks(eye,ray,min(15.3,dist+h*weight*0.65/ray.y),false);
 if(rock.w<min(15.3,dist+h*weight*0.65/ray.y)){return vec4(rock.rgb,0.0);}
 return vec4(mix(col,vec3(0.18,0.227,0.323)*U.sky.y,0.62*far),1.0);
}
// Fully procedural rainforest scene. Geometry, water, foliage, waterfall and
// underwater optics are ray-marched from analytic volumes and the live fields.
float rfNoise(vec3 p){
 return 0.52*value(p.xy*1.7+p.z*0.31)+0.31*value(p.yz*3.2+p.x*0.17)+0.17*value(p.zx*7.1-p.y*0.13);
}
float rfEllipsoid(vec3 p,vec3 c,vec3 r){
 return length((p-c)/r)-1.0;
}
float rfBox(vec3 p,vec3 c,vec3 b){
 vec3 q=abs(p-c)-b;
 return length(max(q,vec3(0.0)))+min(max(q.x,max(q.y,q.z)),0.0);
}
float rfRock(vec3 p,vec3 c,vec3 r,float seed){
 vec3 q=(p-c)/r;
 float d=length(q)-1.0;
 float n=value(p.xy*1.35+p.z*0.23+vec2(seed));
 return d+0.10*(n-0.5)*(1.0-smoothstep(0.62,1.0,abs(q.y)));
}
float rfLeaf(vec3 p,vec3 c,vec3 r,float seed){
 vec3 q=(p-c)/r;
 float d=length(q)-1.0;
 float n=value(p.xy*1.85+p.z*0.41+vec2(seed*1.7));
 return d+0.045*(n-0.5);
}
float rfCylinder(vec3 p,vec3 c,float r,float h){
 vec2 d=abs(vec2(length(p.xz-c.xz),p.y-c.y))-vec2(r,h);
 return min(max(d.x,d.y),0.0)+length(max(d,vec2(0.0)));
}
float rfTrunk(vec3 p,vec3 c,float r,float h,float seed){
 float d=rfCylinder(p,c,r,h);
 float bark=0.06*(value(vec2(p.y*2.5+p.z*0.8,p.x*2.0)+vec2(seed))-0.5);
 return d+bark;
}
float rfFallSdf(vec3 p,float t){
 float y=clamp((p.y-0.25)/4.2,0.0,1.0);
 float center=0.018*sin(p.y*5.0+t*1.4)+0.012*sin(p.y*13.0-t*2.1);
 float width=0.42+0.24*y+0.055*rfNoise(p*3.8+vec3(t*0.14));
 float edge=abs(p.x-center)-width;
 float top=max(0.25-p.y,p.y-4.45);
 float depth=abs(p.z-4.42)-0.10;
 return max(max(edge,top),depth)+0.018*(rfNoise(p*5.0)-0.5);
}
float rfWaterHeight(vec2 xz,float t){
 vec2 q=clamp((xz+vec2(5.4,0.7))/11.2,vec2(0.002),vec2(0.998));
 vec4 w=wave(q);
 float n=value(xz*vec2(2.1,3.7)+vec2(t*0.23,-t*0.14));
 return 0.12+0.055*w.x+0.018*n+0.009*sin(xz.x*3.7+xz.y*2.2+t*1.6);
}
vec4 rfWorld(vec3 p){
 vec4 best=vec4(100.0,0.0,0.0,0.0);
 float under=smoothstep(0.90,1.10,U.lens.y);
 float floorLevel=mix(0.045,-1.42,under);
 float floorD=p.y-floorLevel+0.025*rfNoise(p*0.8);
 if(floorD<best.x){best=vec4(floorD,3.0,0.0,0.0);}
 float left=rfBox(p,vec3(-2.12,2.58,6.05),vec3(0.96,2.66,4.46));
 left+=0.20*(rfNoise(p*1.18)-0.5)+0.09*sin(p.y*1.7+p.z*0.73);
 left=min(left,rfRock(p,vec3(-2.58,0.95,3.58),vec3(1.22,1.08,1.72),3.4));
 left=min(left,rfRock(p,vec3(-2.22,3.65,6.35),vec3(1.28,1.58,2.82),5.2));
 left=min(left,rfRock(p,vec3(-1.88,5.20,8.18),vec3(1.34,0.92,1.56),6.6));
 float right=rfBox(p,vec3(2.12,2.46,6.16),vec3(0.94,2.58,4.42));
 right+=0.20*(rfNoise(p*1.24+vec3(4.0))-0.5)+0.09*sin(p.y*1.55+p.z*0.77+1.2);
 right=min(right,rfRock(p,vec3(2.56,0.92,3.58),vec3(1.20,1.06,1.74),9.1));
 right=min(right,rfRock(p,vec3(2.22,3.54,6.24),vec3(1.26,1.56,2.76),11.3));
 right=min(right,rfRock(p,vec3(1.86,5.08,8.10),vec3(1.32,0.94,1.58),12.5));
 if(left<best.x){best=vec4(left,1.0,0.0,1.7);}
 if(right<best.x){best=vec4(right,1.0,0.0,7.4);}
 float back=rfBox(p,vec3(0.0,2.55,10.15),vec3(4.25,2.92,0.62));
 back+=0.16*(rfNoise(p*1.35+vec3(12.0))-0.5);
 if(back<best.x){best=vec4(back,1.0,0.0,31.0);}
 float rear=rfRock(p,vec3(0.0,2.05,9.25),vec3(2.90,2.25,0.72),29.0);
 rear+=0.18*(rfNoise(p*1.35+vec3(8.0))-0.5);
 if(rear<best.x){best=vec4(rear,1.0,0.0,29.0);}
 float trunkA=rfTrunk(p,vec3(-1.72,3.05,6.22),0.18,2.55,51.0);
 trunkA=min(trunkA,rfRock(p,vec3(-1.22,5.02,6.05),vec3(0.78,0.17,0.18),52.0));
 float trunkB=rfTrunk(p,vec3(1.72,2.92,6.55),0.21,2.45,57.0);
 trunkB=min(trunkB,rfRock(p,vec3(1.20,4.78,6.36),vec3(0.82,0.17,0.20),58.0));
 if(trunkA<best.x){best=vec4(trunkA,6.0,0.0,51.0);}
 if(trunkB<best.x){best=vec4(trunkB,6.0,0.0,57.0);}
 float bank=rfRock(p,vec3(-0.92,0.33,2.48),vec3(1.12,0.32,0.78),63.0);
 bank=min(bank,rfRock(p,vec3(1.10,0.30,2.62),vec3(1.18,0.28,0.82),64.0));
 if(bank<best.x){best=vec4(bank,3.0,0.0,63.0);}
 if(under<0.5){
 for(int i=0;i<3;i++){
  float fi=float(i);
  float sx=sin(fi*4.1)*0.58;
  float sz=4.02+0.22*cos(fi*2.7);
  vec3 c=vec3(sx,0.20+0.05*fract(fi/2.0),sz);
  vec3 r=vec3(0.26+0.14*fract(fi/3.0),0.22+0.10*fract((fi+1.0)/2.0),0.30+0.16*fract(fi/2.0));
  float d=rfRock(p,c,r,70.0+fi);
  if(d<best.x){best=vec4(d,3.0,0.0,70.0+fi);}
 }
 float foam=rfEllipsoid(p,vec3(0.0,0.19,4.38),vec3(0.72,0.12,0.36));
 if(foam<best.x){best=vec4(foam,5.0,0.0,82.0);}
 float fallBox=rfFallSdf(p,U.grid.y);
 if(fallBox<best.x){best=vec4(fallBox,5.0,0.0,1.0);}
 for(int i=0;i<3;i++){
  float fi=float(i);
  float side=1.0;
  if(i<4){side=-1.0;}
  vec3 c=vec3(side*(1.55+0.39*fi),0.28+0.84*fract(fi/3.0),2.35+0.98*fi);
  vec3 r=vec3(0.65+0.24*fract(fi/2.0),0.46+0.36*fract((fi+1.0)/3.0),0.72+0.36*fract(fi/2.0));
  float d=rfRock(p,c,r,13.0+fi);
  if(d<best.x){best=vec4(d,1.0,0.0,13.0+fi);}
 }
 }
 if(under<0.5){
 for(int i=0;i<8;i++){
  float fi=float(i);
  float side=1.0;
  if(i<6){side=-1.0;}
  vec3 c=vec3(side*(1.46+0.54*fract(fi/6.0)),1.12+3.00*fract(fi/5.0),2.28+0.54*fi);
  float lean=0.12*sin(fi*2.1);
  c.x+=lean;
  vec3 r=vec3(0.40+0.32*fract(fi/3.0),0.34+0.30*fract((fi+1.0)/2.0),0.52+0.32*fract(fi/2.0));
  float d=rfLeaf(p,c,r,21.0+fi);
  if(d<best.x){best=vec4(d,2.0,0.0,21.0+fi);}
 }
 for(int i=0;i<3;i++){
  float fi=float(i);
  vec3 c=vec3(-2.35+1.05*fi,4.62+0.54*fract(fi/2.0),3.30+3.10*fract(fi/4.0));
  vec3 r=vec3(0.82+0.34*fract(fi/2.0),0.58+0.40*fract((fi+1.0)/3.0),0.96+0.58*fract(fi/3.0));
  float d=rfLeaf(p,c,r,37.0+fi);
  if(d<best.x){best=vec4(d,2.0,0.0,37.0+fi);}
 }
 }
 return best;
}
vec3 rfSky(vec3 ray,float t){
 float sun=max(0.0,dot(ray,normalize(vec3(-0.35,0.82,0.26))));
 float shafts=pow(max(0.0,dot(ray,normalize(vec3(-0.20,0.72,0.48)))),8.0);
 float haze=cloud(vec2(ray.x*2.1+t*0.012,ray.y*3.3+4.0));
 vec3 col=mix(vec3(0.022,0.072,0.045),vec3(0.11,0.24,0.15),smoothstep(-0.05,0.65,ray.y));
 col+=vec3(0.30,0.48,0.25)*shafts*(0.44+0.56*haze);
 col+=vec3(1.0,0.82,0.54)*pow(sun,36.0)*0.72;
 return col;
}
vec3 rfNormal(vec3 p){
 float e=0.012;
 float dx=rfWorld(p+vec3(e,0.0,0.0)).x-rfWorld(p-vec3(e,0.0,0.0)).x;
 float dy=rfWorld(p+vec3(0.0,e,0.0)).x-rfWorld(p-vec3(0.0,e,0.0)).x;
 float dz=rfWorld(p+vec3(0.0,0.0,e)).x-rfWorld(p-vec3(0.0,0.0,e)).x;
 return normalize(vec3(dx,dy,dz));
}
float rfWaterfall(vec3 p,float t){
 float z=4.42+0.06*sin(t*0.8);
 float yFade=smoothstep(0.18,0.54,p.y)*(1.0-smoothstep(3.55,4.65,p.y));
 float zFade=exp(-pow((p.z-z)/0.15,2.0));
 float center=0.018*sin(p.y*5.0+t*1.4)+0.012*sin(p.y*13.0-t*2.1);
 float sheet=exp(-pow((p.x-center)/(.23+0.07*p.y),2.0));
 float strands=0.0;
 for(int i=0;i<4;i++){
  float fi=float(i);
  float x=(fi-1.5)*0.095+0.014*sin(p.y*(9.0+fi*2.0)+t*(1.3+fi*0.2));
  strands+=exp(-pow((p.x-x)/0.018,2.0))*(0.55+0.45*value(vec2(p.y*12.0+fi*8.0,t*0.08+fi)));
 }
 return yFade*zFade*(0.28*sheet+0.48*strands);
}
float rfMist(vec3 p,float t){
 vec3 c=vec3(0.0,0.20,4.36);
 float d=length((p-c)/vec3(0.82,0.24,0.48));
 float n=rfNoise(p*4.2+vec3(t*0.16));
 return exp(-d*d*2.2)*smoothstep(0.38,0.72,n)*0.34;
}
vec4 rainforestScene(vec2 uv){
 float t=U.grid.y;
 float under=smoothstep(0.90,1.10,U.lens.y);
 float aspect=U.grid.w/max(U.grid.z,0.00001);
 float yaw=U.lens.x;
 vec3 eye=vec3(0.0,1.92,-3.72);
 vec3 lookAt=vec3(0.0,1.86,4.72);
 if(under>0.5){eye=vec3(0.0,-0.42,1.56);lookAt=vec3(0.0,-1.04,4.90);}
 eye.x+=sin(yaw)*0.42;eye.z+=cos(yaw)*0.18-0.18;
 lookAt.x+=sin(yaw)*0.18;
 vec3 forward=normalize(lookAt-eye);
 vec3 right=normalize(cross(forward,vec3(0.0,1.0,0.0)));
 vec3 up=cross(right,forward);
 float fov=0.92/(0.78+0.004*U.lens.z);
 vec3 ray=normalize(forward+right*(uv.x-0.5)*aspect*fov+up*(0.5-uv.y)*fov);
 vec3 col=rfSky(ray,t);
 float trans=1.0;
 float dist=0.12;
 float hit=80.0;
 float mat=0.0;
 vec3 hitP=vec3(0.0);
 for(int i=0;i<23;i++){
  if(under>0.5&&i>18){break;}
  vec3 p=eye+ray*dist;
  float water=rfWaterHeight(p.xz,t);
  if(under<0.5&&ray.y<0.0&&p.y<=water&&p.z>1.2&&p.z<10.8&&abs(p.x)<2.55){
   hit=dist;hitP=p;mat=4.0;break;
  }
  vec4 world=rfWorld(p);
  float volume=rfWaterfall(p,t)+rfMist(p,t);
  col+=vec3(0.55,0.67,0.60)*volume*0.018*trans;
  trans*=1.0-clamp(volume*0.018,0.0,0.12);
  if(world.x<0.012){hit=dist;hitP=p;mat=world.y;break;}
  float stepLen=clamp(world.x*0.72,0.035,0.42);
  dist+=stepLen;
  if(dist>80.0){break;}
 }
 if(hit<80.0){
  if(mat==4.0){
   vec2 xz=hitP.xz;
   float wh=rfWaterHeight(xz,t);
   float e=0.018;
   float nx=rfWaterHeight(xz+vec2(e,0.0),t)-rfWaterHeight(xz-vec2(e,0.0),t);
   float nz=rfWaterHeight(xz+vec2(0.0,e),t)-rfWaterHeight(xz-vec2(0.0,e),t);
   vec3 n=normalize(vec3(-nx/(2.0*e),1.0,-nz/(2.0*e)));
   vec3 refl=rfSky(reflect(ray,n),t);
   float fresnel=0.035+0.965*pow(1.0-max(0.0,dot(n,-ray)),5.0);
   vec3 waterCol=mix(vec3(0.008,0.048,0.055),refl,0.24+0.56*fresnel);
   vec2 q=clamp((xz+vec2(5.4,0.7))/11.2,vec2(0.002),vec2(0.998));
   vec4 w=wave(q);vec4 b=life(q);vec4 tr=tracer(q);
   float caustic=pow(max(0.0,0.5+0.5*sin(xz.x*17.0+xz.y*11.0+t*1.6+w.z*18.0)),12.0);
   float splash=exp(-dot(xz-vec2(0.0,4.36),xz-vec2(0.0,4.36))*3.2)*(0.24+0.56*abs(w.y)+0.4*b.x);
   waterCol+=vec3(0.12,0.24,0.16)*caustic*(0.10+0.28*U.sky.y);
   float rings=pow(max(0.0,0.5+0.5*sin(length(xz-vec2(0.0,4.36))*28.0-t*3.2)),10.0);
   waterCol+=vec3(0.35,0.40,0.36)*splash*0.16+vec3(0.42,0.54,0.47)*rings*0.12;
   waterCol+=vec3(0.06,0.16,0.12)*length(tr.xy)*2.5;
   col=mix(col,waterCol,trans);
   if(under>0.5){col=mix(col,vec3(0.015,0.16,0.14),0.22+0.23*smoothstep(0.2,1.0,uv.y));col+=vec3(0.06,0.22,0.18)*caustic*0.35;}
  }else{
   vec3 n=rfNormal(hitP);
   vec3 light=normalize(vec3(-0.35,0.78,-0.25));
   float bump=rfNoise(hitP*7.5+vec3(t*0.02))-0.5;
   float diff=0.22+0.78*max(0.0,dot(n,light))+0.16*bump;
   float rim=pow(1.0-max(0.0,dot(n,-ray)),3.0);
   vec3 base=vec3(0.025,0.065,0.040);
   if(mat<1.5){
    float moss=smoothstep(0.34,0.73,rfNoise(hitP*2.4));
    float strata=0.5+0.5*sin(hitP.y*5.7+hitP.z*1.25+rfNoise(hitP*3.0)*2.2);
    float crack=pow(max(0.0,0.5+0.5*sin(hitP.x*18.0+hitP.z*3.1+rfNoise(hitP*8.0)*5.0)),12.0);
    float vine=pow(max(0.0,0.5+0.5*sin(hitP.z*8.0+hitP.y*2.4+rfNoise(hitP*5.5)*4.0)),7.0);
    float leaves=pow(max(0.0,0.5+0.5*sin(hitP.y*11.0+hitP.z*4.8+rfNoise(hitP*5.0)*5.0)),6.0);
    vec3 rockBase=vec3(0.13,0.15,0.12)*(0.72+0.28*rfNoise(hitP*2.7));
    rockBase*=0.72+0.28*strata;
    vec3 mossBase=vec3(0.018,0.12,0.035)*(0.72+0.44*rfNoise(hitP*4.2));
    vec3 leafBase=vec3(0.012,0.19,0.050)*(0.72+0.44*rfNoise(hitP*6.0));
    base=mix(rockBase,mossBase,clamp(moss*.48+0.16*strata,0.0,0.70));
    base=mix(base,leafBase,leaves*0.42);
    base*=0.78+0.22*strata;
    base+=vec3(0.025,0.055,0.026)*crack;
    base+=vec3(0.008,0.075,0.018)*vine;
   }
   else if(mat<2.5){
    float leafVein=0.5+0.5*sin(hitP.y*18.0+hitP.x*5.0+rfNoise(hitP*4.0)*3.0);
    base=vec3(0.014,0.24,0.050)*(0.68+0.34*rfNoise(hitP*2.2));
    base+=vec3(0.012,0.12,0.028)*pow(leafVein,5.0);
   }
   else if(mat<4.5){
    float wet=smoothstep(0.42,0.05,hitP.y);
    base=vec3(0.15,0.12,0.070)*(0.74+0.28*rfNoise(hitP*2.4));
    base=mix(base,vec3(0.035,0.14,0.055),wet*0.33);
   }
   else if(mat<6.5){
    float bark=0.5+0.5*sin(hitP.y*9.5+hitP.z*3.4+rfNoise(hitP*3.6)*3.0);
    base=vec3(0.16,0.075,0.032)*(0.70+0.34*bark);
    base+=vec3(0.04,0.16,0.045)*smoothstep(0.60,0.86,rfNoise(hitP*5.0));
   }
   else{
    float threads=0.48+0.52*pow(max(0.0,0.5+0.5*sin(hitP.y*29.0+hitP.x*18.0+t*2.1)),8.0);
    base=vec3(0.72,0.88,0.96)*(0.72+0.34*threads);
    base+=vec3(0.10,0.16,0.18)*threads;
   }
   col=mix(col,base*diff+vec3(0.14,0.24,0.20)+vec3(0.23,0.31,0.24)*rim,trans);
  }
 }
 float volume=0.0;
 for(int vi=0;vi<6;vi++){
  float s=6.0+float(vi)*1.05;
  vec3 vp=eye+ray*s;
  volume+=rfWaterfall(vp,t)*0.13+rfMist(vp,t)*0.09;
 }
 volume=clamp(volume,0.0,0.82);
 col=mix(col,vec3(0.48,0.63,0.55),volume*0.52);
 col+=vec3(0.62,0.72,0.66)*volume*0.11;
 float vignette=1.0-0.18*dot(uv-vec2(0.5),uv-vec2(0.5));
 float fogDepth=hit;
 if(hit>=80.0){fogDepth=22.0;}
 float fogAmt=smoothstep(7.0,22.0,fogDepth)*0.34;
 col=mix(col,vec3(0.035,0.090,0.065),fogAmt);
 return vec4(col*vignette,1.0);
}

vec4 coast(vec2 uv){
 if(U.light.w>1.0){return rainforestScene(uv);}
 float pitch=U.lens.y;
 float yaw=U.lens.x;
 vec2 dir=vec2(sin(yaw),cos(yaw));
 vec3 front=vec3(dir.x*cos(pitch),-sin(pitch),dir.y*cos(pitch));
 vec3 right=vec3(dir.y,0.0,-dir.x);
 vec3 up=cross(front,right);
 vec3 ray=normalize(front+U.lens.z*((uv.x-0.5)*U.lens.w*right+(0.5-uv.y)*up));
 vec3 eye=vec3(0.0,U.look.z,0.0);
 float angle=angleX(ray);
 float elev=ray.y;
 vec3 rgb=vec3(0.0);
 if(elev> -0.0001){
  float ridge=island(angle);
  vec3 sky=dusk(angle,elev)+stars(vec2(angle,elev));
  vec3 hills=vec3(0.079,0.077,0.115)*U.sky.y+vec3(0.127,0.082,0.079)*soft((angle+0.21)*2.45);
  rgb=mix(hills,sky,smoothstep(ridge-0.001,ridge+0.001,elev));
  rgb+=lamps(angle,elev,-1.0,vec2(0.0),0.0);
 }else{
  return lagoon(ray,eye,-eye.y/ray.y,angle);
 }
 return vec4(rgb,0.0);
}
