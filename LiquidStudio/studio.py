"""Local-only Metal studio. Every job runs a particle solver, path tracer and encoder."""
import os, sys, threading, re, shutil, subprocess as sp, json, time, tempfile, secrets, contextlib, webbrowser
from pathlib import Path
from urllib.parse import unquote
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
HERE=Path(__file__).resolve().parent
PAGE=HERE.parent/'水流质感实验室.html'
RANGES={'scene':(0,8),'mat':(0,3),'rate':(65,135),'size':(75,130),'rough':(0,100),'visc':(1,95),'basin':(0,100),'dye':(0,100),'key':(0,100),'quality':(0,1)}
state={'phase':'idle'}
last=time.time()
lock=threading.Lock()
secret=secrets.token_hex(20)
SCENES='stream rapids jet curtain soft dark coil drops pour'.split()
LIQUIDS='water honey milk oil'.split()
RANGES.update(flip=(-1,100),refine=(0,150),bubbles=(0,200),pressure=(4,80))
def prepare():
    sp.run(['cmake','-S',str(HERE),'-B',str(folder),'-DCMAKE_BUILD_TYPE=Release',
            '-DBUILD_TESTING=OFF'],check=True,stdin=sp.DEVNULL)
    sp.run(['cmake','--build',str(folder),'--parallel','4'],check=True,stdin=sp.DEVNULL)

def render(params,token):
    global state,last
    movie=folder/(token+'.mp4')
    stats=[]
    try:
        if not (folder/'liquid').exists():prepare()
        width,spp=(1920,32) if params['quality'] else (960,8)
        args=[str(folder/'liquid'),'--scene',SCENES[params['scene']],
              '--material',LIQUIDS[params['mat']],'--width',str(width),
              '--spp',str(spp),'--out',str(movie)]
        for field in ['rate','size','rough','visc','basin','dye','key','flip','refine','bubbles','pressure']:
            if field=='flip' and params[field]<0:continue
            args+=['--'+('viscosity' if field=='visc' else field),str(params[field])]
        state=dict(phase='run',progress=2)
        with sp.Popen(args,cwd=folder,stdin=sp.DEVNULL,stdout=sp.DEVNULL,
                      stderr=sp.PIPE,text=True,errors='replace') as proc:
            for line in proc.stderr:
                print(line.rstrip(),flush=True)
                m=re.match(r'(\d+)/96\s+(\d+) liquid (\d+) gas, split=(\d+) merged=(\d+) born=(\d+)',line)
                if m:
                    record=list(map(int,m.groups()))
                    stats.append(record)
                    state=dict(phase='run',progress=5+record[0]*93//96,stats=stats[:])
            if proc.wait()!=0 or not movie.is_file():raise RuntimeError('渲染进程退出')
        last=time.time()
        state=dict(phase='done',file=movie.name,progress=100,params=params,stats=stats)
    except Exception as err:
        print(err,flush=True)
        movie.unlink(missing_ok=True)
        state=dict(phase='error',message='请检查终端中的 CMake、Metal、FFmpeg 或磁盘空间提示。')
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def ok(self):
        global last
        if self.headers.get('Host')!=address:return False
        last=time.time()
        return True
    def reply(self,obj,status=200):
        data=json.dumps(obj).encode()
        self.send_response(status)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(data)
    def do_GET(self):
        if not self.ok():return self.send_error(403)
        name=self.path.split('?')[0]
        if name=='/api':return self.reply(dict(state,token=secret))
        if name=='/favicon.ico':
            self.send_response(204)
            self.end_headers()
            return
        offline=unquote(name)=='/离线成片工作台.html'
        page=name=='/' or offline
        if not page and not re.fullmatch(r'/[a-f0-9]{24}\.mp4',name):return self.send_error(404)
        path=(PAGE.with_name('离线成片工作台.html') if offline else PAGE) if page else folder/name[1:]
        if not path.is_file():return self.send_error(404)
        size=path.stat().st_size
        first,end=0,size-1
        m=re.fullmatch(r'bytes=(\d+)-(\d*)',self.headers.get('Range',''))
        if m:
            first=int(m[1]);end=min(end,int(m[2] or end))
            if first>end:return self.send_error(416)
        self.send_response(206 if m else 200)
        if m:self.send_header('Content-Range',f'bytes {first}-{end}/{size}')
        self.send_header('Content-Type','text/html; charset=utf-8' if page else 'video/mp4')
        self.send_header('Accept-Ranges','bytes')
        self.send_header('Content-Length',str(end+1-first))
        self.send_header('X-Frame-Options','DENY')
        self.send_header('Cross-Origin-Resource-Policy','same-origin')
        self.end_headers()
        with path.open('rb') as f, contextlib.suppress(BrokenPipeError, ConnectionResetError):
            f.seek(first)
            while first<=end:
                buf=f.read(min(end+1-first,262144))
                if not buf:break
                self.wfile.write(buf)
                first+=len(buf)
    def do_POST(self):
        global state
        if not self.ok() or self.path!='/render' or self.headers.get('Origin')!='http://'+address or self.headers.get('X-Studio')!=secret:return self.send_error(403)
        try:
            length=int(self.headers.get('Content-Length','0'))
            if not 1<=length<=2048:raise ValueError()
            args=json.loads(self.rfile.read(length))
            if not isinstance(args,dict) or set(args)!=set(RANGES):raise ValueError()
            for k,(lo,hi) in RANGES.items():
                if type(args[k])!=int or not lo<=args[k]<=hi:raise ValueError()
        except Exception:return self.reply({'error':'参数越界'},400)
        with lock:
            if state['phase']=='run':return self.reply(state,409)
            state=dict(phase='run',progress=0)
            threading.Thread(target=render,args=(args,secrets.token_hex(12)),daemon=False).start()
        return self.reply(state)
if __name__=='__main__':
    if not PAGE.exists():sys.exit('请将 LiquidStudio 文件夹放在水流质感实验室.html 旁边。')
    if not all(shutil.which(x) for x in ['ffmpeg','clang++','cmake']):sys.exit('本机需要 CMake、FFmpeg 和 Xcode 命令行工具。')
    try: server=ThreadingHTTPServer(('127.0.0.1',53851),Handler)
    except OSError:
        sys.exit('本机 53851 端口已在使用。若已启动工作台，请切换回原窗口。')
    with tempfile.TemporaryDirectory(prefix='LiquidStudio-') as tmp,server:
        folder=Path(tmp)
        server.timeout=2
        address='127.0.0.1:'+str(server.server_port)
        print('http://'+address+'/',flush=True)
        print('请保持终端开启。请在关闭前下载成片。服务空闲 60 分钟后自动结束。',flush=True)
        if '--test' not in sys.argv and '--headless' not in sys.argv:webbrowser.open('http://'+address+'/')
        try:
            while time.time()-last<3600 or state['phase']=='run':server.handle_request()
        except KeyboardInterrupt:
            if state['phase']=='run':print('正在完成当前计算。')
            while state['phase']=='run':time.sleep(.5)
