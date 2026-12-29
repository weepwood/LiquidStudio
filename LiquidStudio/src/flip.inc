// Metal batch steps share the same MAC layout and parameters as the C++ backend.
class Hybrid final : public Solver, private Device {
    static constexpr int cells=104*104*64;
    Physics model;
    Pipeline p2g=kernel("p2g"), normalize=kernel("normalizeGrid"), bubbles=kernel("coupleGas"),
        forces=kernel("externalForces"), div=kernel("divergence"), jacobi=kernel("pressure"),
        project=kernel("project"),g2p=kernel("g2p"),relax=kernel("relax"),finish=kernel("finishStep");
    Buffer pool=buffer(capacity*sizeof(Particle)),sum=buffer(cells*44),
        faces=buffer(cells*32),press=buffer(cells*16),air=buffer(24000*sizeof(Bubble)),
        head=buffer(cells*4),link=buffer(capacity*4),corr=buffer(capacity*16);
public:
    Hybrid(const Path& p,Physics v):Device(p/"shaders/flip.metal"),model(v) {}
    void advance(Particles& p,Step step) override {
        @autoreleasepool {
            if(p.size()>capacity||gas.size()>24000) throw length_error("粒子超出上限");
            if(p.empty()) return;
            step.count=int(p.size());step.reserved=int(gas.size());
            int ny=step.scene<2?24:64;
            auto check=[&](Vec q){
                if(!(q.x>=-98&&q.x<98&&q.z>=-98&&q.z<98&&q.y>=0&&q.y<116))
                    throw range_error("粒子超出 MAC 网格");
                if(q.y>34) ny=64;
            };
            for(auto& q:p){check(q.position);if(!q.position.w)q.position.w=1;}
            for(auto& b:gas)check(b.position);
            int num=104*104*ny;
            float blend=model.flip<0?std::clamp(.81f-.77f*step.viscosity,.09f,.88f):model.flip*.01f;
            struct Job {Step step;float flip;int rev,ny,pass;} c{step,blend,0,ny,0};
            static_assert(sizeof(Job)==64);
            memcpy(pool.contents,p.data(),p.size()*sizeof(Particle));
            if(!gas.empty())memcpy(air.contents,gas.data(),gas.size()*sizeof(Bubble));
            auto cmd=[queue commandBuffer];
            fill(cmd,sum,0);fill(cmd,head,255);
            auto dispatch=[&](Pipeline fn,int n) {
                auto e=[cmd computeCommandEncoder];
                [e setBuffer:pool offset:0 atIndex:0];[e setBuffer:sum offset:0 atIndex:1];
                [e setBuffer:faces offset:0 atIndex:2];[e setBuffer:press offset:0 atIndex:3];
                [e setBuffer:air offset:0 atIndex:4];[e setBytes:&c length:sizeof(c) atIndex:5];
                [e setBuffer:head offset:0 atIndex:6];[e setBuffer:link offset:0 atIndex:7];
                [e setBuffer:corr offset:0 atIndex:8];run(e,fn,n);
            };
            dispatch(p2g,step.count);dispatch(normalize,num);
            if(!gas.empty())dispatch(bubbles,int(gas.size()));
            dispatch(forces,num);dispatch(div,num);
            for(int j=0;j<(model.iterations+1)/2;j++) {
                c.rev=0;dispatch(jacobi,num);
                c.rev=1;dispatch(jacobi,num);
            }
            dispatch(project,num);dispatch(g2p,step.count);
            dispatch(relax,step.count);dispatch(finish,step.count);
            wait(cmd);
            memcpy(p.data(),pool.contents,p.size()*sizeof(Particle));
            if(!gas.empty())memcpy(gas.data(),air.contents,gas.size()*sizeof(Bubble));
            adapt(p,gas,stats,step,model);
        }
    }
};
