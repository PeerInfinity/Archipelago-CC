import sys,time,collections,logging
logging.disable(logging.CRITICAL)
from worlds import AutoWorldRegister as A
from test.general import setup_multiworld, gen_steps
from Fill import distribute_items_restrictive, FillError
from worlds.seedling_playthrough import _entrance_shuffle as ES
import json
a,b,on=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3]
kw=json.loads(sys.argv[4]) if len(sys.argv)>4 else {}
games=['Seedling Playthrough']+(sys.argv[5].split(',') if len(sys.argv)>5 else [])
steps=("generate_early","create_regions","create_items","set_rules","connect_entrances","generate_basic","pre_fill")
if on=='nocheck': ES.refusal=lambda w,o:None
for s in range(a,b):
    t=time.time(); why=''
    try:
        opts=[dict(kw,shuffle_staircases=on!='off')]+[{} for _ in games[1:]]
        mw=setup_multiworld([A.world_types[g] for g in games],steps,s,opts)
        d=getattr(mw.worlds[1],'_entrance_shuffle_draws',{})
        t1=time.time()
        distribute_items_restrictive(mw)
        acc=mw.can_beat_game() and (kw.get('accessibility')=='minimal' or mw.fulfills_accessibility())
        res='OK' if acc else 'UNREACH'
    except Exception as e:
        res=type(e).__name__; why=str(e).replace('\n',' ')[:300]; t1=time.time()
    print(s,res,sum(d.values()) if d else 0,dict(d) if d else {},f'{t1-t:.2f}',f'{time.time()-t1:.2f}',why,flush=True)
