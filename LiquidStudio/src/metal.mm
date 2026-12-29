#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#include "fluid.hpp"
#include <algorithm>
#include <cstring>
#include <fstream>
#include <stdexcept>

namespace liquid {
namespace {
using namespace std;
using Path=filesystem::path;
using Buffer=id<MTLBuffer>;
using Texture=id<MTLTexture>;
using Pipeline=id<MTLComputePipelineState>;
using Encoder=id<MTLComputeCommandEncoder>;
using Command=id<MTLCommandBuffer>;

struct Device {
    id<MTLDevice> device=MTLCreateSystemDefaultDevice();
    id<MTLCommandQueue> queue=[device newCommandQueue];
    id<MTLLibrary> library;

    explicit Device(const Path& file) {
        @autoreleasepool {
            if(!device||!queue) throw runtime_error("Metal 设备不可用");
            NSError* error=nil;
            NSString* source=[NSString stringWithContentsOfFile:@(file.c_str())
                encoding:NSUTF8StringEncoding error:&error];
            if(!source) throw runtime_error("无法读取 "+file.string());
            library=[device newLibraryWithSource:source options:nil error:&error];
            if(!library) throw runtime_error(error.localizedDescription.UTF8String);
        }
    }
    Pipeline kernel(const char* name) {
        @autoreleasepool {
            NSError* error=nil;
            id<MTLFunction> fn=[library newFunctionWithName:@(name)];
            if(!fn) throw runtime_error(string("缺少内核 ")+name);
            auto pipe=[device newComputePipelineStateWithFunction:fn error:&error];
            if(!pipe) throw runtime_error(error.localizedDescription.UTF8String);
            return pipe;
        }
    }
    Buffer buffer(size_t bytes) {
        Buffer b=[device newBufferWithLength:bytes options:MTLResourceStorageModeShared];
        if(!b) throw bad_alloc();
        return b;
    }
    void fill(Command command, Buffer buffer, unsigned char value) {
        auto e=[command blitCommandEncoder];
        [e fillBuffer:buffer range:NSMakeRange(0,buffer.length) value:value];
        [e endEncoding];
    }
    void run(Encoder e,Pipeline pipe,size_t count) {
        [e setComputePipelineState:pipe];
        [e dispatchThreads:MTLSizeMake(count,1,1)
            threadsPerThreadgroup:MTLSizeMake(128,1,1)];
        [e endEncoding];
    }
    void wait(Command command) {
        [command commit];
        [command waitUntilCompleted];
        if(command.error) throw runtime_error(command.error.localizedDescription.UTF8String);
    }
};

#include "flip.inc"

class MetalTracer final:public Renderer,private Device {
    static constexpr int cells=256*144*256, coarse=64*36*64;
    Pipeline splat=kernel("splat"), field=kernel("field"), reduce=kernel("reduceField");
    Pipeline dilate=kernel("dilate"), trace=kernel("render"), clean=kernel("clean"),finish=kernel("finishImage");
    Buffer pool=buffer(capacity*sizeof(Particle)), mass=buffer(cells*4), image=nil, result=nil;
    Texture volume, gridA, gridB, forest, studio, bed, rock, lightMap;
    Pipeline gasSplat=kernel("gasSplat"), photons=kernel("photons"), lightResolve=kernel("resolvePhotons");
    Buffer gasData=buffer(24000*sizeof(Bubble)), foam=buffer(cells*4), rays=buffer(768*768*4);
    Texture makeVolume(int scale) {
        MTLTextureDescriptor* d=[MTLTextureDescriptor new];
        d.textureType=MTLTextureType3D;
        d.pixelFormat=scale==1?MTLPixelFormatRG16Float:MTLPixelFormatR16Float;
        d.width=256/scale; d.height=144/scale; d.depth=256/scale;
        d.usage=MTLTextureUsageShaderRead|MTLTextureUsageShaderWrite;
        d.storageMode=MTLStorageModePrivate;
        Texture t=[device newTextureWithDescriptor:d];
        if(!t) throw bad_alloc();
        return t;
    }
    Texture load(const Path& path,int height) {
        constexpr int width=1024;
        int count=height*width;
        int channels=height==512?3:4;
        vector<unsigned char> data(count*4);
        ifstream input(path,ios::binary);
        if(!input.read(reinterpret_cast<char*>(data.data()),count*channels))
            throw runtime_error("纹理缺失或不完整 "+path.string());
        if(channels==3) for(int i=count-1;i>=0;--i) {
            for(int j=2;j>=0;--j) data[i*4+j]=data[i*3+j];
            data[i*4+3]=255;
        }
        auto d=[MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatRGBA8Unorm
            width:width height:height mipmapped:NO];
        Texture t=[device newTextureWithDescriptor:d];
        if(!t) throw bad_alloc();
        [t replaceRegion:MTLRegionMake2D(0,0,width,height) mipmapLevel:0
            withBytes:data.data() bytesPerRow:width*4];
        return t;
    }
public:
    explicit MetalTracer(const Path& root):Device(root/"shaders/path.metal") {
        @autoreleasepool {
            auto tex=[MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatR16Float width:768 height:768 mipmapped:NO];
            tex.usage=MTLTextureUsageShaderRead|MTLTextureUsageShaderWrite;
            lightMap=[device newTextureWithDescriptor:tex];
            volume=makeVolume(1); gridA=makeVolume(4); gridB=makeVolume(4);
            forest=load(root/"assets/monbachtal_riverbank.rgb",512);
            studio=load(root/"assets/studio_small_03.rgb",512);
            bed=load(root/"assets/dry_river_pebblesDiffuse.rgba",1024);
            rock=load(root/"assets/mossy_rockDiffuse.rgba",1024);
        }
    }
    const unsigned char* render(const Particles& particles,View v,const Bubbles& gas) override {
        @autoreleasepool {
            if(particles.empty()||particles.size()>capacity) throw length_error("粒子数量异常");
            v.count=int(particles.size());
            size_t pixels=size_t(v.width)*v.height;
            if(!image||image.length!=pixels*4) {
                image=buffer(pixels*4); result=buffer(pixels*4);
            }
            memcpy(pool.contents,particles.data(),particles.size()*sizeof(Particle));
            Command command=[queue commandBuffer];
            fill(command,mass,0); fill(command,foam,0);
            if(gas.size()>24000)throw length_error("气泡缓冲区溢出");
            v.reserved=int(gas.size());
            if(!gas.empty())memcpy(gasData.contents,gas.data(),gas.size()*sizeof(Bubble));
            auto dispatch=[&](Pipeline fn,int count,Texture a,Texture b,unsigned int firstPixel=0) {
                auto e=[command computeCommandEncoder];
                [e setBuffer:pool offset:0 atIndex:0];
                [e setBuffer:mass offset:0 atIndex:1];
                [e setBytes:&v length:sizeof(v) atIndex:2];
                [e setBuffer:image offset:0 atIndex:3];
                [e setBuffer:result offset:0 atIndex:4];
                [e setBuffer:gasData offset:0 atIndex:5];[e setBuffer:foam offset:0 atIndex:6];
                [e setBytes:&firstPixel length:sizeof(firstPixel) atIndex:8];
                [e setBuffer:rays offset:0 atIndex:7];[e setTexture:lightMap atIndex:5];
                [e setTexture:a atIndex:0]; [e setTexture:b atIndex:1];
                [e setTexture:(v.scene<2?forest:studio) atIndex:2];
                [e setTexture:bed atIndex:3]; [e setTexture:rock atIndex:4];
                run(e,fn,count);
            };
            // 粒子到密度场，再以低分辨率空域网格跳过没有液体的区段。
            dispatch(splat,v.count,volume,gridA);
            if(!gas.empty())dispatch(gasSplat,int(gas.size()),volume,gridA);
            dispatch(field,cells,volume,gridA);
            if(v.scene<2){
                fill(command,rays,0);
                dispatch(photons,1536*1536,volume,gridA);
                dispatch(lightResolve,768*768,volume,gridA);
            }
            dispatch(reduce,coarse,volume,gridA);
            for(int i=0;i<10;++i) dispatch(dilate,coarse,i%2?gridB:gridA,i%2?gridA:gridB);
            // Limit paths per command buffer. The global pixel id determines
            // the ray and its seed, so strips share a lens and a sample pattern.
            // Filtering runs once on the complete frame, across strip edges.
            int rows=std::max(1,33554432/(v.samples*v.width));
            for(int y=0;y<v.height;y+=rows){
                if(y!=0){wait(command);command=[queue commandBuffer];}
                dispatch(trace,std::min(rows,v.height-y)*v.width,volume,gridA,y*v.width);
            }
            dispatch(clean,int(pixels),volume,gridA);
            dispatch(finish,int(pixels),volume,gridA);
            wait(command);
            return static_cast<const unsigned char*>(image.contents);
        }
    }
};
} // namespace
std::unique_ptr<Solver> makeFlip(const std::filesystem::path& p,Physics settings) {return std::make_unique<Hybrid>(p,settings);}
std::unique_ptr<Renderer> makeTracer(const std::filesystem::path& p) {
    return std::make_unique<MetalTracer>(p);
}
} // namespace liquid
