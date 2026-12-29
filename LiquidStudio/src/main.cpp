#include "fluid.hpp"
#include <algorithm>
#include <charconv>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <type_traits>
#include <iomanip>
#include <iostream>
#include <stdexcept>

#ifdef LIQUID_METAL
#include <cerrno>
#include <csignal>
#include <spawn.h>
#include <sys/wait.h>
#include <unistd.h>
extern char** environ;
#endif

namespace fs=std::filesystem;
using namespace liquid;
using namespace std;

namespace {
void help() {
    cout << R"(Liquid Studio · 三维液体
  liquid --scene jet --material water --out jet.mp4
  liquid --scene drops --material milk --start 28 --out crown.png
  liquid --scene coil --cpu --out honey.ply

  --scene     stream rapids jet curtain soft dark coil drops pour
  --material  water honey milk oil
  --rate      65..135    入流速度百分比
  --size      75..130    液层、半径或水深百分比
  --viscosity 1..95      相对黏性
  --rough     0..100     扰动强度
  --basin     0..100     落水场景的池面扰动
  --dye       0..100     吸收或散射
  --key       0..100     光源位置
  --start     0..95      预热后的起始帧，从 0 开始
  --frames    1..96      MP4 的帧数，帧率固定为 24
  --width     320..3840  视频取 32 的倍数，图片取 16 的倍数，默认 960
  --spp       1..64      每像素采样数，默认 8
  --flip      0..100     FLIP 增量权重，0 为 APIC
  --refine    0..150     细分强度，0 关闭
  --bubbles   0..200     卷气强度，0 关闭
  --pressure  4..80      压力求解迭代次数
  --cpu                  选择标准 C++ 求解器
  --resources DIR        包含 shaders 和 assets 的目录
  --report FILE.csv      逐帧输出粒子数、体积、气泡与细化统计
  --air-out FILE.ply     另存末帧气泡点云和半径
  --out FILE             MP4 动画、PNG 单帧或 PLY 粒子点云
)";
}

int number(string name,const string& raw,int minimum,int maximum) {
    int v=0;
    auto [last,ec]=from_chars(raw.data(),raw.data()+raw.size(),v);
    if(ec!=errc()||last!=raw.data()+raw.size()||v<minimum||v>maximum)
        throw invalid_argument(name+" 参数超出范围或格式错误");
    return v;
}

template<size_t N> int indexOf(const array<const char*,N>& choices,const string& name) {
    auto it=find(choices.begin(),choices.end(),name);
    if(it==choices.end()) throw invalid_argument("未知选项 "+name);
    return int(it-choices.begin());
}

Options parse(int argc,char** argv) {
    Options c;
#ifdef LIQUID_ROOT
    c.resources=LIQUID_ROOT;
#else
    c.resources=fs::current_path();
#endif
#ifndef LIQUID_METAL
    c.cpu=true;
    c.output="liquid.ply";
#endif
    for(int i=1;i<argc;i++) {
        string k=argv[i];
        if(k=="--cpu") {c.cpu=true;continue;}
        if(i+1==argc) throw invalid_argument(k+" 需要一个值");
        string v=argv[++i];
        if(k=="--scene") c.scene=indexOf(scenes,v);
        else if(k=="--material") c.material=indexOf(materials,v);
        else if(k=="--resources") c.resources=v;
        else if(k=="--report") c.report=v;
        else if(k=="--air-out") c.gasOutput=v;
        else if(k=="--out") c.output=v;
        else if(k=="--start") c.start=number(k,v,0,95);
        else if(k=="--frames") c.frames=number(k,v,1,96);
        else if(k=="--width") c.width=number(k,v,320,3840);
        else if(k=="--spp") c.samples=number(k,v,1,64);
        else if(k=="--viscosity") c.viscosity=number(k,v,1,95);
        else if(k=="--size") c.size=number(k,v,75,130);
        else if(k=="--flip") c.physics.flip=number(k,v,0,100);
        else if(k=="--refine") c.physics.refine=number(k,v,0,150);
        else if(k=="--bubbles") c.physics.bubbles=number(k,v,0,200);
        else if(k=="--pressure") c.physics.iterations=number(k,v,4,80);
        else if(k=="--rate") c.rate=number(k,v,65,135);
        else if(k=="--rough") c.rough=number(k,v,0,100);
        else if(k=="--basin") c.basin=number(k,v,0,100);
        else if(k=="--dye") c.dye=number(k,v,0,100);
        else if(k=="--key") c.key=number(k,v,0,100);
        else throw invalid_argument("未知参数 "+k);
    }
    if(c.width%16!=0) throw invalid_argument("宽度必须是 16 的倍数");
    auto ext=c.output.extension();
    if(ext==".mp4"&&c.width%32) throw invalid_argument("H.264 视频宽度须为 32 的倍数");
    if(ext!=".mp4"&&ext!=".png"&&ext!=".ply") throw invalid_argument("文件后缀须为 .mp4、.png 或 .ply");
    if(ext!=".mp4") c.frames=1;
    if(c.frames+c.start>96) throw invalid_argument("起始帧与输出帧数之和不能超过 96");
    if(!c.report.empty() && c.report.extension()!=".csv") throw invalid_argument("统计文件需要 .csv 后缀");
    if(!c.gasOutput.empty() && c.gasOutput.extension()!=".ply") throw invalid_argument("气泡点云需要 .ply 后缀");
    for(auto& path:{c.output,c.report,c.gasOutput}) {
        if(path.empty())continue;
        if(fs::exists(path)) throw invalid_argument("目标文件已存在，请换一个文件名");
        if(path.has_parent_path())fs::create_directories(path.parent_path());
    }
    if(!c.gasOutput.empty() && fs::weakly_canonical(fs::absolute(c.output))==
                               fs::weakly_canonical(fs::absolute(c.gasOutput)))
        throw invalid_argument("气泡点云与主输出需要不同的文件名");
    return c;
}

template<class T>
void points(const vector<T>& p,const fs::path& path) {
    ofstream out(path);
    out.exceptions(ios::failbit|ios::badbit);
    out<<"ply\nformat ascii 1.0\nelement vertex "<<p.size()<<"\n";
    for(auto k:{"x","y","z","vx","vy","vz"}) out<<"property float "<<k<<"\n";
    if constexpr (std::is_same_v<T,Bubble>) out<<"property float radius\nproperty float life\n";
    else out<<"property float volume\n";
    out<<"end_header\n";
    for(auto& q:p) {
        auto x=q.position,v=q.velocity;
        out<<x.x<<' '<<x.y<<' '<<x.z<<' '<<v.x<<' '<<v.y<<' '<<v.z<<' '<<x.w;
        if constexpr(std::is_same_v<T,Bubble>)out<<' '<<v.w;
        out<<'\n';
    }
    out.close();
}

#ifdef LIQUID_METAL
// 直接把帧写给 FFmpeg。参数逐项传给 posix_spawnp，无需解释 shell 字符。
class Encoder {
    pid_t pid=-1;
    int fd=-1;
    int closeAndWait() {
        if(fd!=-1) {close(fd); fd=-1;}
        if(pid<=0) return 0;
        int status=0;
        pid_t waited;
        do {waited=waitpid(pid,&status,0);} while(waited<0&&errno==EINTR);
        pid=-1;
        return waited>0&&WIFEXITED(status)?WEXITSTATUS(status):-1;
    }
public:
    explicit Encoder(const Options& c) {
        int s=c.scene;
        string filter="hqdn3d=2.6:1.9:2.4:1.8";
        if(c.material==2&&(s==2||s==3||s==8))
            filter+=",curves=all='0/0 0.23/0.21 0.48/0.398 0.7/0.575 0.9/0.89 1/1'";
        if(c.material==1&&(s==0||s==1||s==2||s==3||s==7)) {
            filter+=(s==2||s==3)?",colorchannelmixer=gr=0.23:gg=0.87":",colorchannelmixer=gr=0.34:gg=0.76";
            filter+=":gb=-0.1:br=-0.16:bg=0.05:bb=1.11";
        }
        vector<string> args={"ffmpeg","-nostdin","-loglevel","error","-n","-f","rawvideo",
             "-pix_fmt","rgba","-video_size",to_string(c.width)+"x"+to_string(c.width*9/16),
             "-framerate","24","-i","pipe:0","-an","-vf"};
        if(c.output.extension()==".mp4") {
            args.insert(args.end(),{filter+",scale=out_color_matrix=bt709,format=yuv420p",
                "-c:v","libx264","-preset","fast","-crf","16","-threads","4","-g","24",
                "-color_primaries","bt709","-color_trc","bt709","-colorspace","bt709","-movflags","+faststart"});
        } else {
            args.insert(args.end(),{filter+",format=rgb24","-frames:v","1","-update","1"});
        }
        args.push_back(fs::absolute(c.output).string());
        vector<char*> argv;
        for(auto& arg:args) argv.push_back(arg.data());
        argv.push_back(nullptr);
        int ends[2];
        if(pipe(ends)) throw runtime_error("创建编码管道失败");
        posix_spawn_file_actions_t actions;
        int error=posix_spawn_file_actions_init(&actions);
        if(!error) {
            error=posix_spawn_file_actions_adddup2(&actions,ends[0],STDIN_FILENO);
            if(!error) error=posix_spawn_file_actions_addclose(&actions,ends[0]);
            if(!error) error=posix_spawn_file_actions_addclose(&actions,ends[1]);
            if(!error) error=posix_spawnp(&pid,"ffmpeg",&actions,nullptr,argv.data(),environ);
            posix_spawn_file_actions_destroy(&actions);
        }
        close(ends[0]);
        if(error) {close(ends[1]);throw runtime_error("无法启动 FFmpeg，请检查 PATH");}
        fd=ends[1];
    }
    void send(const unsigned char* data,size_t count) {
        while(count) {
            auto n=write(fd,data,count);
            if(n<0&&errno==EINTR) continue;
            if(n<=0) throw runtime_error("写入 FFmpeg 失败");
            data+=n; count-=size_t(n);
        }
    }
    void finish() { if(closeAndWait()!=0) throw runtime_error("编码失败"); }
    ~Encoder() {closeAndWait();}
    Encoder(const Encoder&)=delete;
    Encoder& operator=(const Encoder&)=delete;
};
#endif

void run(const Options& config) {
    Scene scene(config);
    const Options& c=scene.options;
    bool ply=c.output.extension()==".ply";
    unique_ptr<Solver> solver;
#ifdef LIQUID_METAL
    signal(SIGPIPE,SIG_IGN);
    solver=c.cpu?makeFlipCPU(c.physics):makeFlip(c.resources,c.physics);
    unique_ptr<Renderer> tracer;
    unique_ptr<Encoder> output;
    if(!ply) {
        tracer=makeTracer(c.resources);
        output=make_unique<Encoder>(c);
    }
#else
    if(!ply) throw runtime_error("标准 C++ 构建仅导出 PLY。图像输出需要 Mac Metal 构建。");
    solver=makeFlipCPU(c.physics);
#endif
    ofstream report;
    if(!c.report.empty()) {
        report.exceptions(ios::badbit|ios::failbit);
        report.open(c.report);
        report<<"frame,step,liquid_count,liquid_volume,gas_count,gas_volume,split_total,merge_total,entrained_total,max_resample_volume_error\n";
        report<<setprecision(12);
    }
    const int first=scene.warmup+c.start;
    cerr<<scenes[c.scene]<<" / "<<materials[c.material]<<" / "<<(c.cpu?"CPU":"Metal")
        <<"  预计算 "<<first<<" 步\n";
    for(int t=0;t<first+c.frames;++t) {
        scene.emit(t);
        solver->advance(scene.particles,scene.step);
        if(t<first) continue;
        int frame=t-first;
        if(ply) points(scene.particles,c.output);
#ifdef LIQUID_METAL
        else {
            scene.view.frame=frame+c.start;
            const auto* rgba=tracer->render(scene.particles,scene.view,solver->gas);
            output->send(rgba,size_t(scene.view.width)*scene.view.height*4);
        }
#endif
        if(report.is_open()) {
            double liquidVolume=0,gasVolume=0;
            for(auto& q:scene.particles)liquidVolume+=q.position.w;
            for(auto& b:solver->gas){
                double r=b.position.w;
                gasVolume+=4.18879020478639*r*r*r;
            }
            report<<frame+c.start+1<<','<<t<<','<<scene.particles.size()<<','<<liquidVolume
                  <<','<<solver->gas.size()<<','<<gasVolume<<','<<solver->stats.splits
                  <<','<<solver->stats.merges<<','<<solver->stats.entrained<<','<<solver->stats.massError<<'\n';
        }
        if(frame%12==0||frame+1==c.frames)
            cerr<<frame+1<<"/"<<c.frames<<"  "<<scene.particles.size()<<" liquid "<<solver->gas.size()<<" gas, split="<<solver->stats.splits
                <<" merged="<<solver->stats.merges<<" born="<<solver->stats.entrained
                <<" massError="<<solver->stats.massError<<"\n";
    }
#ifdef LIQUID_METAL
    if(output) output->finish();
#endif
    if(report.is_open())report.close();
    if(!c.gasOutput.empty()) points(solver->gas,c.gasOutput);
    cout<<fs::absolute(c.output).string()<<'\n';
}
} // namespace

int main(int argc,char** argv) {
    if(argc==1||string(argv[1])=="--help") {help();return 0;}
    try {run(parse(argc,argv));return 0;}
    catch(const exception& error) {cerr<<error.what()<<'\n';return 1;}
}
