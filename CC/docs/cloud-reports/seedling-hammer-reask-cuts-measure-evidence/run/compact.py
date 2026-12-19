"""Copy the case rows into the evidence folder, the re-ask texts cut to 160 chars, gzipped. usage: compact.py <in.jsonl> <out.jsonl.gz>"""
import gzip, json, sys
with gzip.open(sys.argv[2], 'wt') as f:
    for l in open(sys.argv[1]):
        r = json.loads(l)
        for t in (r.get('reask') or {}).get('tried', []):
            if t.get('why'): t['why'] = t['why'][:160]
        f.write(json.dumps(r, separators=(',', ':')) + '\n')
