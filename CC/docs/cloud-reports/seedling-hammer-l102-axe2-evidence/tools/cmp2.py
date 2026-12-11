# usage: cmp2.py <ref.jsonl> <new.jsonl> — per phase: solved/hitless vs ref; gained, lost, answers same/different
import json,sys
ref={x['d']:x for x in map(json.loads,open(sys.argv[1]))}; new={x['d']:x for x in map(json.loads,open(sys.argv[2]))}
ds=sorted(set(ref)&set(new))
ok=lambda x: x['ok'] and not x.get('hits') and not x.get('deaths')
gain=[d for d in ds if ok(new[d]) and not ok(ref[d])]; lost=[d for d in ds if ok(ref[d]) and not ok(new[d])]
same=sum(1 for d in ds if new[d]['ok'] and ref[d]['ok'] and new[d].get('answer')==ref[d].get('answer'))
diff=[d for d in ds if new[d]['ok'] and ref[d]['ok'] and new[d].get('answer')!=ref[d].get('answer')]
hit=[d for d in ds if new[d]['ok'] and (new[d].get('hits') or new[d].get('deaths'))]
print(f"n={len(ds)} ref hitless {sum(ok(ref[d]) for d in ds)} new hitless {sum(ok(new[d]) for d in ds)} gain {len(gain)} {gain} lost {len(lost)} {lost} same-answer {same} diff-answer {len(diff)} {diff} hits {hit}")
