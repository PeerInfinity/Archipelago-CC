import json,glob,sys
S='/tmp/claude-0/s/331591565529/scratchpad/w'
base={x['d']:x for x in map(json.loads,open(sys.argv[1]))}
r=[json.loads(l) for f in glob.glob(sys.argv[2]) for l in open(f)]
gain=sorted(x['d'] for x in r if x['ok'] and not base[x['d']]['ok']); lost=sorted(x['d'] for x in r if not x['ok'] and base[x['d']]['ok'])
same=sum(1 for x in r if x['ok'] and base[x['d']]['ok'] and x['answer']==base[x['d']]['answer'])
diff=sum(1 for x in r if x['ok'] and base[x['d']]['ok'] and x['answer']!=base[x['d']]['answer'])
hit=[x['d'] for x in r if x['ok'] and (x['hits'] or x['deaths'])]
print(len(r),'ON ok',sum(x['ok'] for x in r),'OFF ok',sum(base[x['d']]['ok'] for x in r),'gain',len(gain),gain,'lost',len(lost),lost,'same',same,'diff',diff,'hit',hit)
