#include "fluid.hpp"
#include <algorithm>
#include <cmath>
#include <iostream>
#include <stdexcept>

using namespace liquid;
static void check(bool ok,const char* msg) {
    if(!ok) throw std::runtime_error(msg);
}
struct Invariants {
    double mass=0,px=0,py=0,pz=0;
    explicit Invariants(const Particles& p){
        for(const auto& q:p){
            double w=q.position.w;
            mass+=w;
            px+=w*q.velocity.x;py+=w*q.velocity.y;pz+=w*q.velocity.z;
        }
    }
    void compare(const Particles& p) const {
        Invariants b(p);
        check(mass==b.mass,"重采样体积误差");
        check(std::abs(px-b.px)+std::abs(py-b.py)+std::abs(pz-b.pz)<.0001,
              "重采样线动量误差");
    }
};

static void resampling(Step step) {
    Physics opt;
    Particles packet;
    Bubbles air;
    Stats stats;
    for(int i=0;i<10000;++i){
        Particle q{{float(i%100-50),step.level+2.f,float(i/100-50),1},{.1f,.56f,-.02f}};
        q.C[0]={.12f,.02f,0,.58f};
        q.C[1]={.03f,.02f,0,.35f};
        packet.push_back(q);
    }
    auto before=Invariants(packet);
    adapt(packet,air,stats,step,opt);
    check(stats.splits>0&&stats.massError==0&&stats.entrained>0,"细分或卷气未触发");
    before.compare(packet);
    Particles pair={{{.3f,4,0,.5f},{.02f,.06f,.01f}},{{.5f,4,0,.5f},{.04f,.03f,.21f}}};
    for(auto& q:pair){q.C[0].w=1;q.C[2].w=15;}
    step.time=5;
    auto b=Invariants(pair);
    adapt(pair,air,stats,step,opt);
    check(pair.size()==1&&stats.merges==1,"静区合并未触发");
    b.compare(pair);
    std::cout<<"split="<<stats.splits<<" merge="<<stats.merges<<" gas="<<stats.entrained
             <<" max volume delta="<<stats.massError<<"\n";
}

// At interior markers the trace of the affine matrix is the (damped)
// divergence of the reconstructed grid velocity. Test a compressing cube.
static float compression(int iterations){
    Physics settings;
    settings.iterations=iterations;
    settings.bubbles=settings.refine=settings.flip=0;
    auto mac=makeFlipCPU(settings);
    Particles block;
    for(int z=-6;z<6;++z)for(int y=-6;y<6;++y)for(int x=-6;x<6;++x){
        Vec d{x+.5f,y+.5f,z+.5f};
        block.push_back({{d.x,20.f+d.y,d.z,1.f},d*(-.05f)});
    }
    Step s{};s.scene=2;s.material=0;
    mac->advance(block,s);
    float sum=0.f;int n=0;
    for(auto& q:block) {
        auto x=q.position;
        if(std::max({std::abs(x.x),std::abs(x.y-20),std::abs(x.z)})>3)continue;
        float div=(q.C[0].x+q.C[1].y+q.C[2].z)/.88f;
        sum+=div*div;++n;
    }
    check(n>0,"没有内部粒子");
    return std::sqrt(sum/n);
}

int main(int argc,char** argv) {
    try {
        Options options;
        options.scene=2;
        Step step=Scene(options).step;
        Physics model;
        model.refine=0;
        auto cpu=makeFlipCPU(model);
        Particles one={{{0,10,0,1},{0,0,0}}};
        cpu->advance(one,step);
        check(std::abs(one[0].position.y-(10-step.gravity))<.00001f,"自由落体");
        for(int k=0;k<80;++k) cpu->advance(one,step);
        check(std::abs(one[0].position.y-.54f)<.0001f,"底板穿透");
        Particles block;
        for(int y=0;y<5;++y) for(int j=0;j<5;++j) for(int k=0;k<5;++k)
            block.push_back({{.921f*k,2.f+.921f*y,.921f*j,1},{.03f*j,-.05f*y,.01f*k}});
        Bubble bubble{{2,4,2,.65f},{0,-.6f,.1f,40}};
        cpu->gas.push_back(bubble);
        auto passive=makeFlipCPU(model);
        auto without=block;
        auto initial=block;
#ifdef LIQUID_METAL
        check(argc==2,"缺少资源目录");
        auto gpu=makeFlip(argv[1],model);
        gpu->gas=cpu->gas;
        auto deviceBlock=block;
        float worst=0;
#else
        (void)argc; (void)argv;
#endif
        for(int t=0;t<3;++t) {
            step.time=t;
            cpu->advance(block,step);
            if(!t){
                passive->advance(without,step);
                float d=0;
                for(size_t i=0;i<block.size();++i)d+=(block[i].velocity-without[i].velocity).norm2();
                check(d>1e-8f,"气泡未反馈到液体");
                check(cpu->gas.size()==1&&cpu->gas[0].velocity.y>-.6f,"气相未受浮力和拖曳影响");
            }
#ifdef LIQUID_METAL
            gpu->advance(deviceBlock,step);
            check(gpu->gas.size()==cpu->gas.size(),"GPU 与 CPU 气泡计数不同");
            check((gpu->gas[0].position-cpu->gas[0].position).norm2()<1e-5f,"气泡位置偏差过大");
#endif
            for(size_t i=0;i<block.size();++i) {
                auto& q=block[i];
                check(std::isfinite(q.position.norm2()+q.velocity.norm2()),"非有限粒子");
                check(q.position.y>=.54f,"穿过池底");
#ifdef LIQUID_METAL
                float error=std::sqrt((q.position-deviceBlock[i].position).norm2());
                check(std::isfinite(error),"GPU 粒子异常");
                worst=std::max(worst,error);
#endif
            }
        }
        check(block[0].velocity.w>0,"邻域为空");
        check((initial[0].position-block[0].position).norm2()>1e-5f,"粒子没有运动");
        check(block[62].C[0].norm2()>0,"仿射速度未更新");
#ifdef LIQUID_METAL
        std::cout<<"MAC CPU/Metal, 125 particles x 3 steps, max position difference = "<<worst<<"\n";
        check(worst<.003f,"CPU 与 Metal 偏差过大");
#endif
        resampling(step);
        const float d4=compression(4),d42=compression(42);
        std::cout<<"Interior divergence RMS at 4 and 42 iterations: "<<d4<<" / "<<d42<<"\n";
        check(d42<d4*.65f,"压力迭代未降低内部散度");
        for(int scene=0;scene<9;++scene)for(int m=0;m<4;++m) {
            options.scene=scene;options.material=m;
            Scene s(options);
            s.emit(0);
            check(!s.particles.empty(),"场景没有粒子");
            check(s.step.material==m&&s.view.material==m,"材质不同步");
            check(s.view.count==int(s.particles.size()),"粒子计数不同步");
        }
        std::cout<<"36 configurations OK\n";
        return 0;
    } catch(const std::exception& e) {
        std::cerr<<e.what()<<"\n";return 1;
    }
}
