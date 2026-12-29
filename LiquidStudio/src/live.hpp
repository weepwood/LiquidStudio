#pragma once
#include "fluid.hpp"
#include <cmath>
#include <algorithm>

// Length in reference-solver units. A MAC cell is two units on each axis.
namespace liquid::live {
using namespace std;
inline constexpr int side=44,rows=26;
inline constexpr Vec origin{-44,-6,-44};
inline constexpr float scale=8.f,level=3.f,edge=24.f;
inline int bubbles=65,refine=27,budget=10000,iterations=10;
inline float flow=1,noise=0,width=1,clockS=0,advection=0,tension=.5f;
inline Vec rocks[5]{},emitter{},pull{};
inline float smooth01(float t){t=clamp(t,0.f,1.f);return t*t*(3.f-2.f*t);}
inline float dist(Vec x,Vec r){
    Vec d=x-r;
    return (.74f*d.x*d.x+1.45f*d.y*d.y+d.z*d.z)/(r.w*r.w);
}
inline bool solid(Vec x,int scene){
    if(x.y<0)return true;
    if(scene<2)for(auto r:rocks)if(dist(x,r)<1)return true;
    return false;
}
inline Vec wall(Vec x,int scene){
    if(scene<2)for(auto r:rocks){
        float d=dist(x,r);
        if(d<1.03f)x=r+(x-r)*(1.018f/sqrtf(max(.0001f,d)));
    }
    return {clamp(x.x,-35.f,35.f),clamp(x.y,.54f,35.f),clamp(x.z,-35.f,35.f)};
}
inline float riverSpeed(int scene,float mu){
    return (scene==0?.195f:.496f)*flow*(1-.53f*mu);
}
// Only external and open boundary forces differ from the offline tank.
// Interior momentum, pressure, advection and air drag use mac.cpp.
inline void boundary(Particle& p,Vec& x,Vec& v,const Step& c){
    const int s=c.scene;
    if(s==4||s==5){
        if(p.stream==3)return;
        const float phase=p.stream==2?3.14159265f:0.f;
        const float dx=x.x/scale;
        const float u=(dx+4.5f)/9.f;
        const float lag=advection-u*1.22f;
        float goal=1.13f+(.15f+.22f*tension)*sinf(2.85f*lag+phase)+.061f*sinf(6.1f*lag+phase);
        goal+=emitter.z*expf(-1.8f*(dx-emitter.x)*(dx-emitter.x));
        const float z=(p.stream==2?-.15f:.15f)+.064f*cosf(lag*2.7f+phase);
        v.x+=.23f*(1.63f*sqrtf(.1f+flow)-v.x);
        v.y+=.046f*(goal*scale-x.y)-.15f*v.y;
        v.z+=.036f*(z*scale-x.z)-.087f*v.z;
        return;
    }
    if(p.stream&&x.y>level+.52f){
        if(c.material==1)v=v*.992f;
        if(s==6&&p.stream==1&&x.y<level+5){
            const float k=.183f*smooth01((c.viscosity-.25f)*2)*smooth01((level+5-x.y)*.32f);
            v.x+=k*cosf(4.1f*(clockS-.45f));v.z+=k*sinf(4.1f*(clockS-.45f));
        }
        return;
    }
    p.stream=0;
    const float rim=smooth01((max(abs(x.x),abs(x.z))-17.f)*.16f);
    if(s<2){
        float speed=riverSpeed(s,c.viscosity),k=.057f+.31f*rim;
        v.x+=(-.22f*speed-v.x)*k;
        v.z+=(speed-v.z)*k;
        v.y+=.013f*noise*flow*sinf(.47f*x.x+.59f*x.z-(s==1?8.64f:3.39f)*advection);
    }else{
        v=v*(1.f-.42f*rim);
    }
    // Shallow recirculation layer with an absorbing rim. No oscillation
    // of the reference surface or camera is used to represent pool motion.
    v.y*=1-.63f*rim;
    if(x.y<.87f){v.x*=.94f;v.z*=.94f;}
    if(x.y>level+1.4f)v.y-=.053f*(x.y-level-1.4f);
    if(s==6&&c.material==1)v=v*.923f;
}
}
