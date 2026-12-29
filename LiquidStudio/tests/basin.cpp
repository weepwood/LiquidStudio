#include "fluid.hpp"
#include <algorithm>
#include <cmath>
#include <iostream>
#include <stdexcept>

// Run the same warm-up and output horizon as each 4-second take. Inspect
// the floor and far pool, excluding the emitter and the impact crown.
using namespace liquid;
static void test(int s,const std::filesystem::path& path){
    Options options; options.scene=s;
    Scene sc(options);
    auto solver=makeFlip(path,options.physics);
    double vmax=0,xmax=0,minY=100,lo=100,hi=0,maxTilt=0;
    for(int t=0;t<sc.warmup+96;++t) {
        sc.emit(t);solver->advance(sc.particles,sc.step);
        if(t<sc.warmup) continue;
        double vy=0,vx=0,vz=0,left=0,right=0,ml=0,mr=0;
        for(auto& p:sc.particles){
            Vec x=p.position,v=p.velocity;
            if(!std::isfinite(x.norm2()+v.norm2()))throw std::runtime_error("nonfinite");
            minY=std::min(minY,double(x.y));
            float a=std::max(std::abs(x.x),std::abs(x.z));
            if(a<72||a>86) continue;
            if(x.x<0){left+=x.y*x.w;ml+=x.w;}
            else {right+=x.y*x.w;mr+=x.w;}
            vy+=v.y*x.w;vx+=v.x*x.w;vz+=v.z*x.w;
        }
        if(!ml||!mr)throw std::runtime_error("empty perimeter");
        double height=(left+right)/(ml+mr);
        lo=std::min(lo,height);hi=std::max(hi,height);
        maxTilt=std::max(maxTilt,std::abs(left/ml-right/mr));
        vmax=std::max(vmax,std::abs(vy)/(ml+mr));
        xmax=std::max(xmax,std::hypot(vx,vz)/(ml+mr));
    }
    std::cout<<scenes[s]<<" 96 frames, min particle y "<<minY
             <<", outer centroid y ["<<lo<<", "<<hi<<"], max left/right delta "<<maxTilt
             <<", max mean vertical speed "<<vmax<<", horizontal speed "<<xmax<<"\n";
    if(minY<.539f||maxTilt>.4||vmax>.04||xmax>.05||solver->stats.massError!=0)
        throw std::runtime_error("perimeter or volume check failed");
}
int main(int argc,char** argv){
    if(argc!=2)return 1;
    try {test(2,argv[1]);test(3,argv[1]);return 0;}
    catch(const std::exception& e){std::cerr<<e.what()<<"\n";return 1;}
}
