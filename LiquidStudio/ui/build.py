"""Build the self-contained real-time page. No media player, browser server or network needed."""
import argparse
import base64
import json
from pathlib import Path
from embed import live_source

here = Path(__file__).resolve().parent
def read(file):
    return (here/file).read_text(encoding='utf8')

parser = argparse.ArgumentParser()
parser.add_argument('--out', type=Path, required=True)
args = parser.parse_args()
if args.out.exists():
    parser.error('输出文件已存在')
thumbs = [base64.b64encode((here/'thumbs'/f'thumb{i}.jpg').read_bytes()).decode('ascii') for i in range(11)]
thumbs.extend(base64.b64encode((here/'thumbs'/f'mode{i}.jpg').read_bytes()).decode('ascii') for i in range(4))
ui = read('ui.js').replace('THUMBS', json.dumps(thumbs),1)
ui = ui.replace('/*LIVE*/',live_source()+'\n'+read('live.js'))
page = read('shell.html').replace('/*CSS*/',read('style.css')+'\n'+read('direct.css')).replace('/*APP*/',ui)
args.out.write_text(page,encoding='utf8')
