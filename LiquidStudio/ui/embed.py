"""Inline renderer resources for offline file:// use."""
import base64
import json
from pathlib import Path
from coast.shaders import programs
HERE=Path(__file__).resolve().parent

def live_source():
    files=['coast/render.js','coast/preview.js','coast/beach.js','coast/studio.js','bridge.js','flow.js','shapes.js','dots.js','draw.js','canvas.js','gpu.js']
    payload='\n'.join((HERE/f).read_text(encoding='utf8') for f in files)
    payload=payload.replace('/*COAST*/{}',json.dumps(programs()))
    shaders={k:(HERE/('liquid.'+k)).read_text(encoding='utf8') for k in ['vert','frag']}
    names=['studio_small_03.rgb','monbachtal_riverbank.rgb','dry_river_pebblesDiffuse.rgba','mossy_rockDiffuse.rgba','rainforest_atlas.rgba']
    tex=[base64.b64encode((HERE.parent/'assets'/file).read_bytes()).decode('ascii') for file in names]
    core=base64.b64encode((HERE/'flip.wasm').read_bytes()).decode('ascii')
    payload=payload.replace("/*WASM_SOURCE*/''",json.dumps(core)).replace("/*SOLVER_WORKER*/''",json.dumps((HERE/'worker.js').read_text()))
    wgsl={k:(HERE/(k+'.wgsl')).read_text(encoding='utf8') for k in ['frame','refine','light','lens','interface']}
    payload=payload.replace('/*WGSL*/{}',json.dumps(wgsl))
    return payload.replace('/*GLSL_SOURCE*/{}',json.dumps(shaders)).replace('/*LIVE_TEXTURES*/{}',json.dumps(tex))
