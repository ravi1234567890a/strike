import sys, time, json
sys.path.insert(0, '/home/claude/voxstrike/tools/test')
from harness import Game
OUT = '/tmp/claude-0/s/501615931260/scratchpad/shots'
import os; os.makedirs(OUT, exist_ok=True)
with Game('/home/claude/voxstrike/voxstrike-lan', size=(800, 450)) as g:
    t0 = time.time()
    g.boot()
    print('menu ready', round(time.time()-t0,1), 's; defuseError:', g.js('window.__defuseError'))
    g.start_solo()
    print('playing', round(time.time()-t0,1))
    time.sleep(3)
    print(g.js(f"JSON.stringify({{mode:{g.room}.rules.mode, dm:!!{g.room}.dm, phase:{g.room}.dm&&{g.room}.dm.phase, round:{g.room}.dm&&{g.room}.dm.round}})"))
    g.shot(f'{OUT}/smoke.png')
    print('errors', g.errors[:5])
    print([l for l in g.logs if l[0] in ('error','warning')][:10])
