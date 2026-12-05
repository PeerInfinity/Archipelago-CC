# family B, stage 2: shot 1 west at once (t1); then retreat (right | down | down+right) and a second pre-pressed shot whose
# flick faces the LR (left | up), pressed at p2.
import json, sys, itertools
sys.path.insert(0, sys.argv[0].rsplit('/', 1)[0]); from sched import line
out = {}
for mv, fl, p2 in itertools.product(['right', 'down', 'down+right'], ['left', 'up'], [24, 26, 28, 30, 32]):
    plan = {'shots': [(1, None), (p2, fl)], 'moves': [(0, 1, ['left']), (8, 200, mv.split('+'))], 'end': 110}
    out[f'b2.{mv}.{fl}.p{p2}'] = line(plan)
json.dump(out, open(sys.argv[1], 'w'))
