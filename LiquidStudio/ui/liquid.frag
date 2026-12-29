#version 300 es
precision highp float;
in vec3 P,N;
in float amount;
in vec2 current;
flat in int kind;
out vec4 color;
uniform sampler2D environment,bed,stone,grain;
uniform vec3 axis;
uniform vec4 movement,optics,shade;
uniform int sceneID,liquid;
uniform vec3 contact;
uniform float breadth;
uniform vec2 flux;
uniform vec3 rocks[5];
const vec3 cool=vec3(.746,.895,1.);
const vec3 silk=vec3(1.,.925,.791);
float sq(float x){return x*x;}
float strip(float a,float w){return exp(-sq(a/w));}
float fog(vec2 p){return texture(grain,p/256.).x;}
vec2 bump(vec2 p){return texture(grain,p/256.).yz-.5;}
vec3 sky(vec3 ray){
 float a=optics.y;
 vec3 d=vec3(cos(a)*ray.x+sin(a)*ray.z,ray.y,cos(a)*ray.z-sin(a)*ray.x);
 vec2 uv=vec2(.431+atan(d.x,-d.z)/6.283185,.5-asin(clamp(d.y,-1.,1.))*.31831);
 vec3 hdr=(exp2(textureLod(environment,uv,shade.y).rgb*12.75)-1.)/12.;
 if(sceneID<2){
  return min(hdr,vec3(6.5))*vec3(.87,1.,1.13)+.48*cool*smoothstep(.05,.74,d.y)
   +vec3(35.,30.,23.)*exp(-1020.*max(0.,1.-dot(d,normalize(vec3(.42,.77,-.84)))));
 }
 vec3 lamp=vec3(.002,.007,.013)+hdr/(1.+.071*hdr)*.57;
 float x=d.x,y=d.y,z=d.z;
 lamp+=cool*(5.8*strip(x+.65-.26*y,.084)+2.6*strip(y+.14*x-.84,.097));
 lamp+=silk*(4.7*strip(x-.78+.16*y,.039)+1.8*strip(y-.31+.46*x,.059));
 lamp+=smoothstep(-.45,.85,-z)*(cool*1.9*strip(x+.18-.38*y,.21)+silk*4.1*strip(x-.45+.29*y,.047));
 if(sceneID==4)lamp+=vec3(.55,.78,.91)*(.55+.45*d.y);
 return lamp;
}
vec3 gradeColor(vec3 L){
 vec3 c=max(vec3(0),L*optics.z);
 c=pow(clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.),vec3(.45455));
 return clamp(mix(vec3(dot(vec3(.2126,.7152,.0722),c)),c,shade.x),0.,1.);
}
void main(){
 if(kind==4){
  float spot=exp(-sq(P.x-.43+.37*P.y)*1.36-sq(P.y-.08)*.69);
  vec3 plate=sceneID==4?mix(vec3(.31,.51,.59),vec3(.874,.948,.95),spot):mix(vec3(.015,.032,.057),vec3(.104,.2,.269),spot);
  color=vec4(plate*pow(optics.z,.47),1.);return;
 }
 float t=movement.x,rough=movement.y,mu=movement.z,rate=movement.w;
 bool river=sceneID<2,band=sceneID==4||sceneID==5;
 vec3 view=normalize(axis+(.06*P.y*vec3(0,1,0)-P)*.094);
 vec3 n=normalize(N);
 vec3 L=normalize(vec3(.48+optics.y,.86,-.73));
 vec2 advection=vec2(.22,-1.)*flux.x*(sceneID==1?1.:.46);
 vec2 flowShift=.15*current;
 float churn=clamp(length(current)*1.67,0.,1.);
 if(kind==2){
  vec2 uv=(P.xz+P.y*vec2(.37,-.45))*.56+amount*.148;
  vec3 tex=texture(stone,uv).rgb;
  vec3 nr=normalize(n+vec3(bump(uv*64.),fog(uv*90.)-.5)*.22);
  float light=.26+.65*max(dot(nr,L),0.);
  vec3 rock=pow(tex,vec3(2.22))*light*.89;
  vec3 r=sky(reflect(-view,nr));
  float wet=1.-smoothstep(.01,.29,P.y);
  rock+=r*(.009+.04*pow(1.-abs(dot(nr,view)),4.))*(.32+.68*wet);
  color=vec4(gradeColor(rock*(.51+.5*smoothstep(-.01,.086,P.y))),1.);
  return;
 }
 float spray=0.;
 vec2 hit=P.xz-contact.xy;
 float radius=length(hit);
 if(kind==0){
  vec2 uv=P.xz;
  if(river){
   vec2 a=uv+advection-flowShift;
   vec2 b=uv+.6*advection+.63*flowShift;
   float f=sin(a.x*7.+a.y*4.)*.17;
   vec2 g=bump(a*4.+f)+.52*bump(12.*b+f*1.7)+.22*bump(31.*a);
   float eddy=0.;
   for(int j=0;j<5;j++){
    vec2 delta=uv-rocks[j].xy;
    float r=rocks[j].z;
    float lee=strip(delta.x/(r+.012),1.14)*smoothstep(.1,.84,delta.y/r)*exp(-1.6*abs(delta.y));
    eddy+=lee+.56*strip(length(delta)-r,.114);
   }
   vec2 ripple=g*(.076+.33*rough+.26*eddy+.083*churn)*(.09+.91*rate)*(1.-.77*mu);
   n=normalize(n+vec3(ripple.x,0,ripple.y));
   spray=(.05+.55*rough)*eddy*rate;
  }else{
   float strength=rough*(1.-mu*.76)*flux.y;
   vec2 q=(uv-flowShift)*vec2(5.,7.);
   vec2 ripple=.44*bump(q+.31*t)+.22*bump(2.3*q-.53*t)+.15*bump(4.7*q+.7*t);
   float disturbance=smoothstep(.018,.46,length(n.xz));
   ripple*=strength*(.39+1.06*disturbance);
   if(sceneID!=7&&contact.z>.004){
    vec2 path=vec2(sceneID==3?max(abs(hit.x)-contact.z,0.):hit.x,hit.y);
    float range=length(path);
    float energy=flux.y*exp(-range*(sceneID==3?3.4:3.9));
    float a=range*31.-t*10.;
    ripple+=normalize(path+.0001)*(.31*energy*sin(a)+.034*exp(-range)*sin(a*.67))*(.18+strength)*(1.-mu*.69);
    ripple+=energy*strength*3.1*bump(uv*19.+vec2(1.4,-2.7)*t);spray=energy*.81;
   }
   n=normalize(n+vec3(ripple.x,0,ripple.y));
  }
 }else if(kind==1){
  vec2 q=band?vec2(P.x-flux.x*2.9,P.y+.6*P.z):vec2(P.x+P.z*.81,P.y+2.53*t);
  if(sceneID==3)q=vec2(P.x+.048*sin(4.2*t+P.y*3.+P.x*9.),P.y+3.24*t);
  vec2 g=bump(q*vec2(7.,3.4))+.48*bump(q*vec2(12.,5.7))+.28*bump(q*vec2(19.,8.));
  float amp=(.085+rough*.56)*(1.-mu*.88);
  if(band){
   g+=.66*bump(q.yx*vec2(14.,3.2))+.31*bump(q*vec2(6.,19.));
   amp*=1.16;
  }
  if(sceneID==3)g+=bump(q*vec2(6.,1.8))*.93;
  n=normalize(n+amp*vec3(g.x,.67*g.y,g.y));
 }
 if(dot(view,n)<0.)n=-n;
 float NoV=max(.0001,dot(n,view)), key=max(dot(n,L),0.);
 vec3 refl=reflect(-view,n);
 float eta=liquid==0?1.333:liquid==1?1.49:liquid==2?1.355:1.467;
 float F0=sq((eta-1.)/(eta+1.));
 float fres=F0+(1.-F0)*pow(1.-NoV,5.);
 vec3 light=sky(refl);
 vec3 trans=refract(-view,n,1./eta);
 vec3 absorb=liquid==0?vec3(.82,.23,.119):liquid==1?vec3(.55,4.25,12.6):vec3(.104,.61,5.56);
 if(liquid==2)absorb=vec3(1.2);
 absorb*=optics.x;
 float depth=kind==0?(river?.34*breadth:.47)+P.y*.63:kind==3?.091:kind==5?.155:clamp(shade.w*1.56,.043,.58);
 depth=max(.026,depth);
 if(kind==1){
  float radial=sqrt(max(.04,1.-sq(dot(n,view))));
  depth*=1.-.31*radial;
  if(sceneID==3)depth*=.66+.68*fog(P.xy*vec2(9.,2.)+vec2(.3,t*4.));
 }
 float len=depth/max(.23,abs(kind==0?trans.y:dot(trans,n)));
 vec3 atten=exp(-len*absorb);
 vec3 body;
 if(kind==0){
  vec2 bottom=P.xz+trans.xz*len;
  if(river){
   vec3 tex=texture(bed,bottom*.32+vec2(.33,.46)).rgb;
   // Differential area change of the refracted ray footprint on the bed.
   vec2 a=dFdx(bottom),b=dFdy(bottom);
   vec2 da=dFdx(P.xz),db=dFdy(P.xz);
   float jac=abs(a.x*b.y-a.y*b.x)/max(1e-8,abs(da.x*db.y-da.y*db.x));
   float ca=clamp(1./(.21+jac)-.39,0.,2.1);
   ca*=.41+.35*fog(bottom*13.-flowShift);
   float dapple=.57+.32*sin(bottom.x*3.1+.44*cos(bottom.y*2.6))+.19*sin(bottom.y*5.2+bottom.x);
   float shadeR=1.;
   for(int j=0;j<5;j++){
    float r=rocks[j].z;
    shadeR*=.25+.75*smoothstep(.63*r,1.41*r,length(bottom-rocks[j].xy+L.xz*r*.67));
   }
   body=pow(tex,vec3(2.22))*shadeR*(.23+.76*dapple+ca*.66)*vec3(.82,1.17,1.21);
   // Test the refracted ray against submerged ellipsoids near the shoreline.
   float nearest=len;
   for(int j=0;j<5;j++){
    float r=rocks[j].z;
    vec3 q=P-vec3(rocks[j].x,-r*.23,rocks[j].y);
    vec3 k=vec3(.85,1.2,1.);
    vec3 v=trans*k,o=q*k;
    float A=dot(v,v),B=dot(o,v),C=dot(o,o)-r*r;
    float disc=B*B-A*C;
    if(disc>0.){
     float d=max(.001,(-B-sqrt(disc))/A);
     if(d<nearest&&B<0.){
      vec3 p=P+d*trans;
      nearest=d;
      vec2 st=(p.xz+p.y*vec2(.37,-.45))*.56+float(j)*.148;
      body=pow(textureLod(stone,st,1.).rgb,vec3(2.2))*.31;
     }
    }
   }
   atten=exp(-absorb*nearest);
  }else{
   float spot=strip(bottom.x+.58*bottom.y+.77,.78);
   body=liquid==0?vec3(.012,.024,.032)*(.3+1.32*spot):liquid==1?vec3(.12,.035,.006):vec3(.235,.156,.043);
   body*=.55+.83*spot;
   if(sceneID==6&&liquid==1){
    float dist=length(hit*vec2(.94,1.));
    float edge=smoothstep(.65,.77,dist+.028*sin(8.*P.x+7.*P.z));
    body=mix(body,vec3(.045,.018,.007)*(.41+.55*spot),edge);fres*=1.-.66*edge;
    body*=.43+.57*smoothstep(.2,.76,dist);
    if(liquid==1)light*=.61;
   }
   if(sceneID!=7&&contact.z>.001){
    float radial=length(vec2(sceneID==3?max(abs(hit.x)-contact.z,0.):hit.x,hit.y));
    float refY=max(.035,refl.y);
    vec2 towards=hit-refl.xz*dot(hit,refl.xz)/max(.006,dot(refl.xz,refl.xz));
    float bounce=strip(length(towards),sceneID==3?.41:.156)*smoothstep(0.,.34,-dot(hit,refl.xz));
    light+=flux.y*cool*1.29*bounce*(.44+.56*refY)*exp(-.83*radial);
   }
  }
 }else{
  // A second dielectric interface approximates a local cylinder or droplet.
  vec3 across=normalize(kind==3?n:band?vec3(n.x*.26,n.y,n.z):vec3(n.x,.18*n.y,n.z));
  vec3 exitN=normalize(-reflect(across,trans));
  vec3 transmitted=refract(trans,exitN,eta);
  if(dot(transmitted,transmitted)<.09)transmitted=reflect(trans,exitN);
  float shadow=.24+.76*smoothstep(-.93,.52,transmitted.y);
  float bar=strip(transmitted.x+.47*transmitted.y+.17,.27);
  vec3 through=sky(transmitted);
  vec3 inner=sky(reflect(trans,exitN));
  body=(through*.29+inner*.065)*shadow;
  if(sceneID==3&&kind==1){
   // The two faces of a thin film are approximately parallel, with
   // decorrelated capillary slopes. Vary the back-face normal independently.
   vec2 streak=bump(vec2(6.4*P.x+.77*sin(P.x*2.8+t),1.43*P.y+4.8*t));
   vec3 back=normalize(n*.65+vec3(streak.x*.27,streak.y*.38,sign(n.z)*.39));
   vec3 film=refract(trans,back,eta);
   if(dot(film,film)<.001)film=reflect(trans,back);
   vec3 behind=sky(film);
   float stripLight=strip(film.x-.23*film.y+.16,.084);
   vec3 plate=mix(vec3(.018,.048,.074),vec3(.19,.31,.37),smoothstep(-.7,.39,film.y));
   body=mix(plate,behind,.114)+.085*stripLight+.021*inner;
   body*=.42+.64*fog(vec2(P.x*7.+.98*sin(P.y*3.+t),P.y*.8+2.27*t));
  }
  body*=1.-(sceneID==3?.27:.69)*bar;
  if(liquid==0&&kind==1){
    float slash=strip(transmitted.x-.36*transmitted.y+.12,.096);
    body+=cool*(.146*slash+.027*through.r);
  }
  if(liquid==0)body*=vec3(.59,.82,.98);
  if(liquid==1){
   body+=vec3(.43,.138,.005)*(.46+.54*key);
   if(kind==5)body*=.64+.49*smoothstep(.06,.41,P.y);
  }
  body+=liquid==0?vec3(.004,.011,.022):vec3(.19,.077,.008);
  if(band&&sceneID==4)body+=vec3(.086,.17,.203);
 }
 vec3 scatter=liquid==0?vec3(.016,.075,.104):liquid==1?vec3(.173,.038,.002):vec3(.34,.183,.009);
 vec3 lit=body*atten+(1.-atten)*scatter;
 if(liquid==2){
  float wrap=clamp(.34+.66*dot(n,L),0.,1.);
  float diff=.115+.77*pow(wrap,1.85);
  float soft=exp(-.24*sq(P.x+.72*P.z+.83)-.11*sq(P.z));
  diff*=.54+.62*soft;
  float rim=pow(1.-NoV,2.);
  diff+=.083*rim+.043*max(0.,dot(-L,n))*exp(-2.1*len);
  float ao=kind==0?.71+.29*smoothstep(-.084,.053,P.y):1.;
  if(kind==0&&sceneID==7)ao*=.77+.23*smoothstep(.02,.66,length(hit));
  if(river)for(int j=0;j<5;j++)ao*=.46+.54*smoothstep(.82,1.72,length(P.xz-rocks[j].xy+L.xz*.19)/rocks[j].z);
  lit=vec3(1.,.932,.824)*diff*ao*(.51+.49*optics.x)+cool*.052;
  light*=.71;
 }
 if(liquid==1&&kind==0&&sceneID==6){
  float baseAO=.42+.58*smoothstep(.07,.71,length(hit));
  lit*=baseAO;light*=baseAO;
 }
 if(liquid==1&&kind==5){
  float contactShade=.45+.55*smoothstep(.07,.4,P.y);
  lit*=contactShade;light*=contactShade;
 }
 vec3 result=lit*(1.-fres)+light*(fres*optics.w);
 if(kind!=0)result+=.45*optics.w*vec3(1.,.949,.9)*pow(max(0.,dot(refl,L)),165.);
 if(kind==0){
  vec2 uv=(P.xz+(river?advection:vec2(.013,-.04)*flux.x)-flowShift*.47)*48.;
  float activeAir=clamp((amount*.89+spray*.68)*shade.z,0.,1.);
  float cluster=.68*fog(uv*.58)+.32*fog(uv*.18);
  float grainy=.54*fog(uv*1.9)+.46*fog(uv*4.);
  float bubbles=smoothstep(.55,1.08,activeAir*(.57+.93*cluster+.84*grainy));
  bubbles*=.39+.61*smoothstep(.22,.73,grainy);
  bubbles+=.13*smoothstep(.075,.41,activeAir)*cluster;
  if(liquid==2)bubbles*=.28;
  result=mix(result,vec3(.66,.779,.805)*(.56+.54*key),.86*bubbles);
 }
 color=vec4(gradeColor(result),1.);
}
