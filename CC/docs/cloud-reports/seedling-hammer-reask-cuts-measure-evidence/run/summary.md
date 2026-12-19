# reask-cuts measure: computed tables

## Level 75, 60 arrival moments (k = extra idle ticks)

Cases 60, rows 180, errors 0, cases missing an arm 0.
Live digest matches (off, k = 0 only): {True: 1, None: 59}.

**off: how each ask ended** (end, first ask end): declined / room-refusal: 9, failed / cut: 20, solved / ok: 31

**Stuck under off: 29.** By first-ask end: cut: 20, room-refusal: 9
- room refusals 9: a schedule opened under on in 1; closed by the cap or hit stop in 8; no schedule row at all in 0 (a schedule already spent, or the refusal was not the ask's last word).
- cuts 20: a schedule opened under on+cuts in 5; closed by the cap or hit stop in 15; no schedule row in 0. Under on, a cut opened a schedule in 0.
- closed schedules, by what closed them (arm, reason): {('cuts', 'cap'): 23, ('on', 'cap'): 8}

**Gains, on: 1 asks, 1 routes.**
- L75 k=6 [57812a22134a k=6]: off declined (room-refusal) → on solved +8, 433 t, model 0 h, replay 0 h 0 d; 1 re-ask(s), re-ask work 642, 1.9 s
**Harm, on: 0.**

**Gains, cuts: 6 asks, 6 routes.**
- L75 k=0 [57812a22134a k=0]: off failed (cut) → cuts solved +16, 431 t, model 0 h, replay 0 h 0 d; 2 re-ask(s), re-ask work 3849, 11.7 s
- L75 k=1 [57812a22134a k=1]: off failed (cut) → cuts solved +8, 438 t, model 0 h, replay 0 h 0 d; 1 re-ask(s), re-ask work 642, 2.2 s
- L75 k=2 [57812a22134a k=2]: off failed (cut) → cuts solved +8, 437 t, model 0 h, replay 0 h 0 d; 1 re-ask(s), re-ask work 642, 1.8 s
- L75 k=3 [57812a22134a k=3]: off failed (cut) → cuts solved +8, 436 t, model 0 h, replay 0 h 0 d; 1 re-ask(s), re-ask work 642, 2.4 s
- L75 k=6 [57812a22134a k=6]: off declined (room-refusal) → cuts solved +8, 433 t, model 0 h, replay 0 h 0 d; 1 re-ask(s), re-ask work 642, 2.1 s
- L75 k=8 [57812a22134a k=8]: off failed (cut) → cuts solved +8, 431 t, model 0 h, replay 0 h 0 d; 1 re-ask(s), re-ask work 642, 2.8 s
**Harm, cuts: 0.**

**Cost, on, schedules that shipped nothing (0):** work none; idle ticks none; re-asks none; solve seconds none.
  Schedules that shipped (1): work n 1, median 642, worst 642, total 642; seconds n 1, median 1.9, worst 1.9, total 1.9.
  Total work over the 60 moments, on minus off: 642.
**Cost, cuts, schedules that shipped nothing (0):** work none; idle ticks none; re-asks none; solve seconds none.
  Schedules that shipped (6): work n 6, median 642, worst 3849, total 7059; seconds n 6, median 2.3, worst 11.7, total 23.
  Total work over the 60 moments, cuts minus off: 7059.

**Own replay of every shipped plan (100, all arms):** 100 agree with the model (same end, same hits).

| k range | off solved | on solved | on+cuts solved |
|---|---|---|---|
| 0–24 (25) | 19 | 20 | 25 |
| 25–59 (35) | 12 | 12 | 12 |
| 0–59 (60) | 31 | 32 | 37 |

| k | off | on | on+cuts |
|---|---|---|---|
| 0 | failed (cut) | failed (cut) | solved +16, 431 t, 0 h |
| 1 | failed (cut) | failed (cut) | solved +8, 438 t, 0 h |
| 2 | failed (cut) | failed (cut) | solved +8, 437 t, 0 h |
| 3 | failed (cut) | failed (cut) | solved +8, 436 t, 0 h |
| 4 | solved +0, 303 t, 0 h | solved +0, 303 t, 0 h | solved +0, 303 t, 0 h |
| 5 | solved +0, 300 t, 0 h | solved +0, 300 t, 0 h | solved +0, 300 t, 0 h |
| 6 | declined (room-refusal) | solved +8, 433 t, 0 h | solved +8, 433 t, 0 h |
| 7 | solved +0, 307 t, 0 h | solved +0, 307 t, 0 h | solved +0, 307 t, 0 h |
| 8 | failed (cut) | failed (cut) | solved +8, 431 t, 0 h |
| 9 | solved +0, 438 t, 0 h | solved +0, 438 t, 0 h | solved +0, 438 t, 0 h |
| 10 | solved +0, 437 t, 0 h | solved +0, 437 t, 0 h | solved +0, 437 t, 0 h |
| 11 | solved +0, 436 t, 0 h | solved +0, 436 t, 0 h | solved +0, 436 t, 0 h |
| 12 | solved +0, 435 t, 0 h | solved +0, 435 t, 0 h | solved +0, 435 t, 0 h |
| 13 | solved +0, 434 t, 0 h | solved +0, 434 t, 0 h | solved +0, 434 t, 0 h |
| 14 | solved +0, 433 t, 0 h | solved +0, 433 t, 0 h | solved +0, 433 t, 0 h |
| 15 | solved +0, 432 t, 0 h | solved +0, 432 t, 0 h | solved +0, 432 t, 0 h |
| 16 | solved +0, 431 t, 0 h | solved +0, 431 t, 0 h | solved +0, 431 t, 0 h |
| 17 | solved +0, 430 t, 0 h | solved +0, 430 t, 0 h | solved +0, 430 t, 0 h |
| 18 | solved +0, 429 t, 0 h | solved +0, 429 t, 0 h | solved +0, 429 t, 0 h |
| 19 | solved +0, 428 t, 0 h | solved +0, 428 t, 0 h | solved +0, 428 t, 0 h |
| 20 | solved +0, 427 t, 0 h | solved +0, 427 t, 0 h | solved +0, 427 t, 0 h |
| 21 | solved +0, 426 t, 0 h | solved +0, 426 t, 0 h | solved +0, 426 t, 0 h |
| 22 | solved +0, 425 t, 0 h | solved +0, 425 t, 0 h | solved +0, 425 t, 0 h |
| 23 | solved +0, 424 t, 0 h | solved +0, 424 t, 0 h | solved +0, 424 t, 0 h |
| 24 | solved +0, 423 t, 0 h | solved +0, 423 t, 0 h | solved +0, 423 t, 0 h |
| 25 | failed (cut) | failed (cut) | failed (cut) |
| 26 | solved +0, 421 t, 0 h | solved +0, 421 t, 0 h | solved +0, 421 t, 0 h |
| 27 | solved +0, 420 t, 0 h | solved +0, 420 t, 0 h | solved +0, 420 t, 0 h |
| 28 | solved +0, 419 t, 0 h | solved +0, 419 t, 0 h | solved +0, 419 t, 0 h |
| 29 | solved +0, 418 t, 0 h | solved +0, 418 t, 0 h | solved +0, 418 t, 0 h |
| 30 | failed (cut) | failed (cut) | failed (cut) |
| 31 | failed (cut) | failed (cut) | failed (cut) |
| 32 | failed (cut) | failed (cut) | failed (cut) |
| 33 | failed (cut) | failed (cut) | failed (cut) |
| 34 | failed (cut) | failed (cut) | failed (cut) |
| 35 | failed (cut) | failed (cut) | failed (cut) |
| 36 | failed (cut) | failed (cut) | failed (cut) |
| 37 | failed (cut) | failed (cut) | failed (cut) |
| 38 | failed (cut) | failed (cut) | failed (cut) |
| 39 | failed (cut) | failed (cut) | failed (cut) |
| 40 | failed (cut) | failed (cut) | failed (cut) |
| 41 | failed (cut) | failed (cut) | failed (cut) |
| 42 | solved +0, 399 t, 0 h | solved +0, 399 t, 0 h | solved +0, 399 t, 0 h |
| 43 | solved +0, 398 t, 0 h | solved +0, 398 t, 0 h | solved +0, 398 t, 0 h |
| 44 | solved +0, 397 t, 0 h | solved +0, 397 t, 0 h | solved +0, 397 t, 0 h |
| 45 | solved +0, 396 t, 0 h | solved +0, 396 t, 0 h | solved +0, 396 t, 0 h |
| 46 | failed (cut) | failed (cut) | failed (cut) |
| 47 | failed (cut) | failed (cut) | failed (cut) |
| 48 | solved +0, 393 t, 0 h | solved +0, 393 t, 0 h | solved +0, 393 t, 0 h |
| 49 | solved +0, 392 t, 0 h | solved +0, 392 t, 0 h | solved +0, 392 t, 0 h |
| 50 | solved +0, 391 t, 0 h | solved +0, 391 t, 0 h | solved +0, 391 t, 0 h |
| 51 | solved +0, 390 t, 0 h | solved +0, 390 t, 0 h | solved +0, 390 t, 0 h |
| 52 | declined (room-refusal) | declined (room-refusal) | declined (room-refusal) |
| 53 | declined (room-refusal) | declined (room-refusal) | declined (room-refusal) |
| 54 | declined (room-refusal) | declined (room-refusal) | declined (room-refusal) |
| 55 | declined (room-refusal) | declined (room-refusal) | declined (room-refusal) |
| 56 | declined (room-refusal) | declined (room-refusal) | declined (room-refusal) |
| 57 | declined (room-refusal) | declined (room-refusal) | declined (room-refusal) |
| 58 | declined (room-refusal) | declined (room-refusal) | declined (room-refusal) |
| 59 | declined (room-refusal) | declined (room-refusal) | declined (room-refusal) |

## The 202 game asks

Cases 202, rows 606, errors 0, cases missing an arm 0.
Live digest matches (off, k = 0 only): {True: 202}.

**off: how each ask ended** (end, first ask end): declined / room-refusal: 1, failed / cut: 1, re-arrival / cut: 4, re-arrival / room-refusal: 61, solved / ok: 135

**Stuck under off: 67.** By first-ask end: room-refusal: 62, cut: 5
- room refusals 62: a schedule opened under on in 52; closed by the cap or hit stop in 10; no schedule row at all in 0 (a schedule already spent, or the refusal was not the ask's last word).
- cuts 5: a schedule opened under on+cuts in 5; closed by the cap or hit stop in 0; no schedule row in 0. Under on, a cut opened a schedule in 0.
- closed schedules, by what closed them (arm, reason): {('on', 'cap'): 10, ('cuts', 'cap'): 10}

**Gains, on: 5 asks, 1 routes.**
- L40 collect-placement {"x":64,"y":144} [64abc03b4ddb k=0]: off re-arrival (room-refusal) → on solved +32, 478 t, model 0 h, replay 0 h 0 d; 4 re-ask(s), re-ask work 1269, 36.4 s
- L40 collect-placement {"x":64,"y":144} [88ce8733988e k=0]: off re-arrival (room-refusal) → on solved +24, 478 t, model 0 h, replay 0 h 0 d; 3 re-ask(s), re-ask work 1061, 31.7 s
- L40 collect-placement {"x":64,"y":144} [c0db8eb583f6 k=0]: off re-arrival (room-refusal) → on solved +16, 478 t, model 0 h, replay 0 h 0 d; 2 re-ask(s), re-ask work 853, 26.4 s
- L40 collect-placement {"x":64,"y":144} [488f05ab4f36 k=0]: off re-arrival (room-refusal) → on solved +8, 478 t, model 0 h, replay 0 h 0 d; 1 re-ask(s), re-ask work 641, 19.2 s
- L40 collect-placement {"x":64,"y":144} [30b0cef07dea k=0]: off re-arrival (room-refusal) → on solved +8, 767 t, model 0 h, replay 0 h 0 d; 1 re-ask(s), re-ask work 642, 34.5 s
**Harm, on: 0.**

**Gains, cuts: 6 asks, 2 routes.**
- L40 collect-placement {"x":64,"y":144} [64abc03b4ddb k=0]: off re-arrival (room-refusal) → cuts solved +32, 478 t, model 0 h, replay 0 h 0 d; 4 re-ask(s), re-ask work 1269, 36.7 s
- L40 collect-placement {"x":64,"y":144} [88ce8733988e k=0]: off re-arrival (room-refusal) → cuts solved +24, 478 t, model 0 h, replay 0 h 0 d; 3 re-ask(s), re-ask work 1061, 30.2 s
- L40 collect-placement {"x":64,"y":144} [c0db8eb583f6 k=0]: off re-arrival (room-refusal) → cuts solved +16, 478 t, model 0 h, replay 0 h 0 d; 2 re-ask(s), re-ask work 853, 26.6 s
- L40 collect-placement {"x":64,"y":144} [488f05ab4f36 k=0]: off re-arrival (room-refusal) → cuts solved +8, 478 t, model 0 h, replay 0 h 0 d; 1 re-ask(s), re-ask work 641, 20.2 s
- L40 collect-placement {"x":64,"y":144} [30b0cef07dea k=0]: off re-arrival (room-refusal) → cuts solved +8, 767 t, model 0 h, replay 0 h 0 d; 1 re-ask(s), re-ask work 642, 36.2 s
- L75 reach-exit {"x":64,"y":224} [57812a22134a k=0]: off failed (cut) → cuts solved +16, 431 t, model 0 h, replay 0 h 0 d; 2 re-ask(s), re-ask work 3849, 9.6 s
**Harm, cuts: 0.**

**Cost, on, schedules that shipped nothing (47):** work n 47, median 138, worst 1232, total 9958; idle ticks n 47, median 24, worst 32, total 1000; re-asks n 47, median 3, worst 4, total 125; solve seconds n 47, median 0.4, worst 11.6, total 62.4.
  Schedules that shipped (5): work n 5, median 853, worst 1269, total 4466; seconds n 5, median 31.7, worst 36.4, total 148.2.
  Total work over the 202, on minus off: 14424.
**Cost, cuts, schedules that shipped nothing (51):** work n 51, median 212, worst 9612, total 48406; idle ticks n 51, median 24, worst 32, total 1096; re-asks n 51, median 3, worst 4, total 137; solve seconds n 51, median 0.3, worst 163.5, total 631.2.
  Schedules that shipped (6): work n 6, median 957, worst 3849, total 8315; seconds n 6, median 28.4, worst 36.7, total 159.5.
  Total work over the 202, cuts minus off: 56721.

**Own replay of every shipped plan (416, all arms):** 416 agree with the model (same end, same hits).

| route | asks | off solved | on solved | on+cuts solved |
|---|---|---|---|---|
| L20 reach-exit {"x":16,"y":48} | 10 | 0 | 0 | 0 |
| L22 reach-exit {"x":0,"y":128} | 4 | 4 | 4 | 4 |
| L28 reach-exit {"x":96,"y":0} | 4 | 4 | 4 | 4 |
| L38 reach-exit {"x":144,"y":304} | 12 | 0 | 0 | 0 |
| L39 reach-exit {"x":144,"y":0} | 17 | 17 | 17 | 17 |
| L40 clear-tag {"level":40,"tag":12} | 4 | 4 | 4 | 4 |
| L40 clear-tag {"level":40,"tag":7} | 5 | 5 | 5 | 5 |
| L40 collect-placement {"x":160,"y":640} | 10 | 4 | 4 | 4 |
| L40 collect-placement {"x":64,"y":144} | 10 | 5 | 10 | 10 |
| L40 collect-placement {"x":656,"y":528} | 8 | 4 | 4 | 4 |
| L40 collect-placement {"x":880,"y":816} | 4 | 4 | 4 | 4 |
| L40 reach-exit {"x":320,"y":576} | 3 | 3 | 3 | 3 |
| L40 reach-exit {"x":848,"y":0} | 1 | 1 | 1 | 1 |
| L40 reach-exit {"x":944,"y":96} | 2 | 2 | 2 | 2 |
| L43 reach-exit {"x":144,"y":64} | 16 | 0 | 0 | 0 |
| L48 reach-pit {"tx":11,"ty":3,"x":176,"y":48} | 4 | 4 | 4 | 4 |
| L53 reach-exit {"x":144,"y":240} | 4 | 4 | 4 | 4 |
| L58 reach-exit {"x":80,"y":16} | 12 | 0 | 0 | 0 |
| L61 reach-exit {"x":0,"y":160} | 5 | 5 | 5 | 5 |
| L61 reach-exit {"x":224,"y":96} | 9 | 9 | 9 | 9 |
| L63 clear-tag {"level":62,"tag":0} | 4 | 4 | 4 | 4 |
| L63 reach-exit {"x":0,"y":96} | 2 | 2 | 2 | 2 |
| L63 reach-exit {"x":128,"y":304} | 5 | 5 | 5 | 5 |
| L63 reach-exit {"x":16,"y":0} | 4 | 4 | 4 | 4 |
| L63 reach-exit {"x":32,"y":304} | 2 | 2 | 2 | 2 |
| L71 collect-placement {"x":160,"y":256} | 6 | 6 | 6 | 6 |
| L71 reach-exit {"x":304,"y":96} | 1 | 1 | 1 | 1 |
| L72 reach-exit {"x":176,"y":0} | 20 | 20 | 20 | 20 |
| L73 reach-exit {"x":64,"y":0} | 2 | 2 | 2 | 2 |
| L74 collect-placement {"x":48,"y":32} | 2 | 2 | 2 | 2 |
| L74 reach-exit {"x":16,"y":144} | 6 | 5 | 5 | 5 |
| L75 reach-exit {"x":64,"y":224} | 1 | 0 | 0 | 1 |
| L84 reach-pit {"tx":3,"ty":1,"x":48,"y":16} | 1 | 1 | 1 | 1 |
| L91 reach-exit {"x":16,"y":144} | 2 | 2 | 2 | 2 |

Totals solved of 202: off 135, on 140, on+cuts 141.

## The 114 recorded requests of the earlier measure

Cases 114, rows 342, errors 0, cases missing an arm 0.
Live digest matches (off, k = 0 only): {True: 107, False: 5, None: 2}.

**off: how each ask ended** (end, first ask end): declined / room-refusal: 5, failed / cut: 3, failed / room-refusal: 3, re-arrival / room-refusal: 3, solved / ok: 100

**Stuck under off: 14.** By first-ask end: cut: 3, room-refusal: 11
- room refusals 11: a schedule opened under on in 11; closed by the cap or hit stop in 0; no schedule row at all in 0 (a schedule already spent, or the refusal was not the ask's last word).
- cuts 3: a schedule opened under on+cuts in 3; closed by the cap or hit stop in 0; no schedule row in 0. Under on, a cut opened a schedule in 0.
- closed schedules, by what closed them (arm, reason): {}

**Gains, on: 4 asks, 4 routes.**
- hammer-l103-axe/l103-leg-request.json.gz/request [efe24be3fc46 k=0]: off declined (room-refusal) → on solved +16, 606 t, model 0 h, replay 0 h 0 d; 2 re-ask(s), re-ask work 1982, 12.4 s
- whole-game-wasm-remeasure-10-evidence/S1.stop-requests-32-33-37.jsonl.gzL0/requests/10/request [ea806c67e4e6 k=0]: off re-arrival (room-refusal) → on solved +8, 643 t, model 0 h, replay 0 h 0 d; 1 re-ask(s), re-ask work 641, 28.1 s
- l40-totem-asks.json totem-cont [totem-cont k=0]: off re-arrival (room-refusal) → on solved +32, 625 t, model 0 h, replay 0 h 0 d; 4 re-ask(s), re-ask work 1183, 38.7 s
- l40-totem-asks.json totem-rearr [totem-rearr k=0]: off failed (room-refusal) → on solved +24, 1889 t, model 0 h, replay 0 h 0 d; 3 re-ask(s), re-ask work 9609, 145.7 s
**Harm, on: 0.**

**Gains, cuts: 5 asks, 5 routes.**
- apitem-start-wait/L1-32-12.request.json/request [dbd3ed4a2fb8 k=0]: off failed (cut) → cuts solved +8, 2305 t, model 0 h, replay 0 h 0 d; 1 re-ask(s), re-ask work 3203, 69.9 s
- hammer-l103-axe/l103-leg-request.json.gz/request [efe24be3fc46 k=0]: off declined (room-refusal) → cuts solved +16, 606 t, model 0 h, replay 0 h 0 d; 2 re-ask(s), re-ask work 1982, 12.6 s
- whole-game-wasm-remeasure-10-evidence/S1.stop-requests-32-33-37.jsonl.gzL0/requests/10/request [ea806c67e4e6 k=0]: off re-arrival (room-refusal) → cuts solved +8, 643 t, model 0 h, replay 0 h 0 d; 1 re-ask(s), re-ask work 641, 27.8 s
- l40-totem-asks.json totem-cont [totem-cont k=0]: off re-arrival (room-refusal) → cuts solved +32, 625 t, model 0 h, replay 0 h 0 d; 4 re-ask(s), re-ask work 1183, 37.7 s
- l40-totem-asks.json totem-rearr [totem-rearr k=0]: off failed (room-refusal) → cuts solved +24, 1889 t, model 0 h, replay 0 h 0 d; 3 re-ask(s), re-ask work 9609, 145.0 s
**Harm, cuts: 0.**

**Cost, on, schedules that shipped nothing (7):** work n 7, median 9651, worst 12824, total 55200; idle ticks n 7, median 32, worst 32, total 224; re-asks n 7, median 4, worst 4, total 28; solve seconds n 7, median 29.3, worst 40.2, total 201.1.
  Schedules that shipped (4): work n 4, median 1582.5, worst 9609, total 13415; seconds n 4, median 33.4, worst 145.7, total 224.9.
  Total work over the 114, on minus off: 68615.
**Cost, cuts, schedules that shipped nothing (9):** work n 9, median 10383, worst 12824, total 80848; idle ticks n 9, median 32, worst 32, total 288; re-asks n 9, median 4, worst 4, total 36; solve seconds n 9, median 29.4, worst 299.9, total 786.
  Schedules that shipped (5): work n 5, median 1982, worst 9609, total 16618; seconds n 5, median 37.7, worst 145, total 293.
  Total work over the 114, cuts minus off: 97466.

**Own replay of every shipped plan (309, all arms):** 309 agree with the model (same end, same hits).

**off now against the earlier "neither" (b-neither.jsonl): 18 of 114 moved.**
- beamlane-witness/cap785.jsonl.gz/requests/0/request [f6803efe58ef]: 334 t 0 h → 316 t 0 h
- contact-witness/589.json/request [271be71c5816]: 286 t 0 h → 284 t 0 h
- hammer-axe-l75/a1-40-2-request.json.gz/request [e480cef562ba]: failed → solved
- hammer-cleartag-stand/leg127-l35-l12-request.json.gz/requests/0/request [e872fd7269c8]: 494 t 0 h → 393 t 0 h
- hammer-l102-clock/l102-arrival-leg-request.json.gz/request [ba762d9ed58a]: failed → declined
- hammer-l103-axe/l102-arrival-leg-request.json.gz/request [9853141c23d0]: failed → declined
- hammer-l12-dash/leg101-l12-request.json.gz/requests/0/request [954335d7a1dd]: 475 t 0 h → 328 t 0 h
- hammer-l12-dash/leg130-l12-request.json.gz/requests/0/request [34bc4304501b]: 371 t 0 h → 316 t 0 h
- hammer-l12-door/leg152-l12-request.json.gz/requests/0/request [f4dd10b584e9]: 451 t 0 h → 281 t 0 h
- hammer-pit-west/leg403-l40-l43-request.json.gz/requests/0/request [08d157592177]: 527 t 0 h → 479 t 0 h
- js-l107-evidence/d2/cap785.jsonl.gz/requests/0/request [a6c111f6e86c]: 378 t 0 h → 361 t 0 h
- l67bk4-witness/cap898.jsonl.gz/requests/0/request [fcbeaac342b1]: 801 t 0 h → 638 t 0 h
- lapsecost-evidence/d1/leg-403-requests.jsonl.gz/requests/0/request [9f37bfa443f1]: 642 t 0 h → 455 t 0 h
- whole-game-wasm-remeasure-10-evidence/S1.stop-requests-32-33-37.jsonl.gzL0/requests/0/request [fa8259c29c6d]: 314 t 0 h → 259 t 0 h
- whole-game-wasm-remeasure-10-evidence/S1.stop-requests-32-33-37.jsonl.gzL1/requests/1/request [e80eef066590]: 291 t 0 h → 274 t 0 h
- whole-game-wasm-remeasure-10-evidence/S1.stop-requests-32-33-37.jsonl.gzL1/requests/8/request [18a65f6781cb]: 249 t 0 h → 241 t 0 h
- whole-game-wasm-remeasure-10-evidence/S1.stop-requests-32-33-37.jsonl.gzL2/requests/0/request [9f913daee40c]: 428 t 0 h → 282 t 0 h
- whole-game-wasm-remeasure-14-evidence/A5.request-39-4.jsonl.gz/requests/0/request [52c069aae2d5]: failed → solved

