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
float leafNoise(vec2 p){
 vec2 g=p*14.0;
 vec2 id=floor(g);
 vec2 f=fract(g)-vec2(0.5);
 vec4 r=noiseMap((id+vec2(0.5))/256.0);
 f+=(r.xy-vec2(0.5))*0.22;
 float shape=exp(-dot(f*vec2(1.0,1.8),f*vec2(1.0,1.8))*8.5);
 return shape*smoothstep(0.46,0.92,r.b);
}
vec3 rainforestUnderwater(vec2 uv,float t){
 vec3 plate=rainforestMap(vec2(clamp(uv.x,0.002,0.998),0.5+0.5*clamp(uv.y,0.002,0.998))).rgb;
 vec2 q=clamp(vec2(0.50+(uv.x-0.5)*0.78,0.50+uv.y*0.82),vec2(0.002),vec2(0.998));
 vec4 sw=wave(q);
 vec4 bio=life(q);
 vec4 tr=tracer(q);
 float caustic=0.5+0.5*sin(uv.x*38.0+uv.y*17.0+t*1.6+sw.z*20.0);
 caustic*=0.65+0.35*value(uv*vec2(7.0,11.0)+vec2(t*0.04,-t*0.02));
 vec3 col=plate*(0.78+0.22*U.sky.y);
 vec2 reflectionUv=clamp(uv+vec2(0.018*sw.y+0.012*tr.x,0.028*sw.z+0.014*tr.y),vec2(0.002),vec2(0.998));
 vec3 reflectedCanopy=rainforestMap(vec2(reflectionUv.x,0.5*reflectionUv.y)).rgb;
 float fresnel=smoothstep(0.02,0.52,1.0-uv.y)*(0.21+0.28*abs(sw.x));
 col=mix(col,reflectedCanopy,fresnel*(0.22+0.12*U.sky.z));
 col+=vec3(0.10,0.31,0.24)*pow(max(0.0,caustic),8.0)*(0.18+0.45*U.sky.z);
 vec3 bed=grit(uv*vec2(1.8,1.35)+vec2(0.31,0.22)).rgb;
 float bottom=smoothstep(0.63,0.98,uv.y);
 col=mix(col,vec3(0.025,0.12,0.095)*(0.55+0.65*bed.g),bottom*0.30);
 float ray=exp(-pow(abs((uv.x-0.56)/0.24),2.0))*smoothstep(0.05,0.75,uv.y);
 col+=vec3(0.18,0.40,0.34)*ray*(0.12+0.22*U.sky.y);
 float bubbles=pow(max(0.0,noiseMap(uv*vec2(25.0,19.0)+vec2(t*0.03)).b-0.74)*3.2,2.0);
 col+=vec3(0.26,0.62,0.58)*bubbles*(0.16+0.28*bio.x);
 float drifting=clamp(length(tr.xy)*5.0+tr.z*0.75,0.0,1.0);
 col+=vec3(0.08,0.26,0.22)*drifting*(0.07+0.16*smoothstep(0.1,0.82,uv.y));
 return col;
}
vec3 rainforestAbove(vec2 uv,float t){
 float dolly=0.07+0.11*smoothstep(0.0,12.0,fract(t/12.0)*12.0);
 vec2 p=(uv-vec2(0.5))/(1.0+dolly)+vec2(0.5);
 vec3 plate=rainforestMap(vec2(clamp(p.x,0.002,0.998),0.5*clamp(p.y,0.002,0.998))).rgb;
 vec3 col=plate*(0.86+0.14*U.sky.y);
 float horizon=0.595;
 float pool=smoothstep(horizon-0.02,horizon+0.045,p.y);
 vec2 q=clamp(vec2(0.50+(p.x-0.5)*0.75,0.50+(p.y-horizon)*1.20),vec2(0.002),vec2(0.998));
 vec4 sw=wave(q);
 vec4 impactState=wave(vec2(0.47,0.505));
 vec4 impactLife=life(vec2(0.47,0.505));
 vec4 impactTracer=tracer(vec2(0.47,0.505));
 vec4 flowTrace=tracer(clamp(vec2(0.47,0.39+0.20*p.y),vec2(0.002),vec2(0.998)));
 vec3 bed=grit(p*vec2(1.7,1.25)+vec2(0.22,0.16)).rgb;
 float local=0.5+0.5*sin(p.x*31.0+p.y*15.0+t*2.1+sw.z*17.0);
 float waterNoise=value(p*vec2(16.0,23.0)+vec2(t*0.17,-t*0.08));
 vec3 water=mix(vec3(0.012,0.065,0.045),vec3(0.035,0.18,0.11),0.35+0.48*waterNoise);
 water*=0.76+0.24*bed.g;
 water+=vec3(0.09,0.22,0.12)*pow(max(0.0,local),14.0)*(0.10+0.42*U.light.z);
 water+=vec3(0.015,0.11,0.08)*clamp(sw.x,0.0,1.0)*(0.12+0.34*U.bio.w);
 col=mix(col,water,0.34*pool);
 float impactPower=clamp(0.18+1.55*abs(impactState.y)+1.10*abs(impactState.z)+0.42*impactLife.x+2.0*length(impactTracer.xy),0.0,0.72);
 vec2 splashD=(q-vec2(0.47,0.505))*vec2(1.0,1.42);
 float splashRadius=length(splashD);
 float pulse=fract(t*0.34+0.17*value(vec2(t*0.13,0.4)));
 float ring=exp(-pow((splashRadius-(0.024+0.072*pulse))/0.0095,2.0))*smoothstep(0.0,0.12,pulse);
 float ring2=exp(-pow((splashRadius-(0.052+0.065*pulse))/0.013,2.0))*smoothstep(0.08,0.24,pulse);
 float crown=exp(-pow((splashRadius-0.025)/0.035,2.0))*exp(-pow((q.y-0.505)/0.075,2.0));
 col+=vec3(0.06,0.08,0.07)*(ring*0.74+ring2*0.42)*impactPower;
 col+=vec3(0.25,0.29,0.26)*crown*(0.06+0.20*impactPower);
 float centerX=0.505+0.006*sin(t*0.75);
 float fallX=abs(p.x-centerX-0.009*sin(p.y*16.0+t*1.3));
 float width=0.026+0.010*value(vec2(p.y*8.0+t*0.1));
 float sheet=exp(-pow(abs((fallX+0.004*flowTrace.x)/width),2.0))*smoothstep(0.16,0.24,p.y)*(1.0-smoothstep(0.565,0.628,p.y));
 float strands=0.0;
 for(int si=0;si<3;si++){
  float sf=float(si);
  float offset=(sf-1.0)*0.013*(0.32+0.92*smoothstep(0.17,0.58,p.y));
  float sway=0.006*sin(p.y*(29.0+sf*5.0)+t*(1.2+sf*0.27)+flowTrace.y*13.0+sf*2.1);
  float threadWidth=0.0032+0.0025*smoothstep(0.18,0.60,p.y);
  float line=exp(-pow(abs((p.x-centerX-offset-sway-0.003*flowTrace.x)/threadWidth),2.0));
  float knots=0.58+0.42*value(vec2(p.y*(18.0+sf*4.0)+t*(0.16+sf*0.03),sf*13.7+p.x*9.0));
  strands+=line*knots;
 }
 strands*=smoothstep(0.16,0.24,p.y)*(1.0-smoothstep(0.565,0.628,p.y));
 float thread=exp(-pow(abs((p.x-centerX-0.010*sin(p.y*42.0+t*2.0+flowTrace.y*11.0))/0.007),2.0))*sheet;
 float specular=pow(max(0.0,0.5+0.5*sin(p.y*76.0-t*5.1+flowTrace.x*18.0)),18.0)*strands;
 float mist=exp(-pow(abs((p.y-0.605)/0.047),2.0))*exp(-pow(abs((p.x-centerX)/0.20),2.0));
 col+=vec3(0.25,0.32,0.28)*sheet*(0.10+0.08*waterNoise);
 col+=vec3(0.56,0.61,0.57)*strands*(0.075+0.07*waterNoise);
 col+=vec3(0.82,0.86,0.82)*thread*(0.075+0.11*U.light.z);
 col+=vec3(0.92,0.95,0.92)*specular*(0.04+0.08*U.light.z);
 col+=vec3(0.16,0.22,0.18)*mist*(0.08+0.10*waterNoise);
 float reflection=exp(-pow(abs((p.x-centerX)/0.19),2.0))*smoothstep(horizon+0.01,0.74,p.y);
 reflection*=0.40+0.60*sin(p.y*58.0-t*2.6+waterNoise*4.0)*sin(p.y*21.0+t*0.7);
 col+=vec3(0.05,0.17,0.10)*max(0.0,reflection)*pool;
 float splashPower=clamp(0.16+1.45*abs(impactState.y)+1.0*abs(impactState.z)+0.38*impactLife.x,0.0,0.58);
 vec2 splash=(q-vec2(0.47,0.505))*vec2(1.0,1.38);
 float splashR=length(splash);
 float phase=fract(t*0.31+value(vec2(t*0.11,2.7)));
 float impactRing=exp(-pow((splashR-(0.022+0.073*phase))/0.010,2.0))*smoothstep(0.0,0.14,phase);
 float impactRing2=exp(-pow((splashR-(0.054+0.059*phase))/0.014,2.0))*smoothstep(0.08,0.25,phase);
 float crown2=exp(-pow((splashR-0.027)/0.036,2.0))*exp(-pow((q.y-0.505)/0.083,2.0));
 col+=vec3(0.05,0.07,0.06)*(impactRing*0.82+impactRing2*0.5)*splashPower;
 col+=vec3(0.28,0.33,0.29)*crown2*(0.07+0.22*splashPower);
 return col;
}
vec4 rainforestScene(vec2 uv){
 float t=U.grid.y;
 float underwater=smoothstep(0.90,1.10,U.lens.y);
 vec2 p=(uv-vec2(0.5))/(1.0+0.06*underwater)+vec2(0.5);
 vec3 col=vec3(0.0);
 if(underwater>0.5){col=rainforestUnderwater(p,t);}else{col=rainforestAbove(p,t);}
 float vignette=1.0-0.20*dot(uv-vec2(0.5),uv-vec2(0.5));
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
