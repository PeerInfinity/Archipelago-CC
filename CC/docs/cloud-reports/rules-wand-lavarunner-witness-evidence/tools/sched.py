# Tick-schedule line builder (shared by the search scripts).
# plan = {'shots': [(press_t, flick_key)], 'moves': [(t0, t1, [keys])], 'end': T}
# A shot: 'primary' at press_t; the flick key is held at press_t+5 and press_t+6 (overriding the move keys there), so the
# player faces it when the wand animation ends (press_t+7, the shot spawns) while retreating the rest of the time.
# flick_key None = no flick (stand still on those two ticks).
def segs_of(plan, flick_ticks=(5, 6)):
    T = plan['end']; ticks = [set() for _ in range(T)]
    for t0, t1, keys in plan['moves']:
        for t in range(t0, min(t1, T)): ticks[t] = set(keys)
    for p, f in plan['shots']:
        for d in flick_ticks:
            if p + d < T: ticks[p + d] = set([f] if f else [])
        if p < T: ticks[p] = ticks[p] | {'primary'}
    segs = []
    for k in ticks:
        k = sorted(k)
        if segs and segs[-1][0] == k: segs[-1][1] += 1
        else: segs.append([k, 1])
    return segs
def line(plan, hold='wand-noshield', boot=(64, 64)):
    return {'hold': hold, 'boot': {'level': 74, 'x': boot[0], 'y': boot[1]}, 'chaser': 'lavarunner', 'equip': 'wand', 'segs': segs_of(plan), 'plan': plan}
