| k | neither | P1 | re-ask (cap: unheld) | re-ask (cap: plan) | both (cap: unheld) | both (cap: plan) |
|---|---|---|---|---|---|---|
| 0 | 497 t, 0 h [2981 w, 0 re-asks] | 497 t, 0 h [2981 w, 0 re-asks] | 497 t, 0 h [2981 w, 0 re-asks] | = unheld | 497 t, 0 h [2981 w, 0 re-asks] | = unheld |
| 14 | stuck: failed (ladder-exhausted) [3207 w, 0 re-asks; first: 640 cut] | stuck: failed (deadline) [3208 w, 0 re-asks; first: 640 cut] | 690 t, 0 h at +8 [3850 w, 1 re-asks] | 690 t, 0 h at +8 [3850 w, 1 re-asks] | stuck: failed (deadline) [3208 w, 0 re-asks; first: 640 cut] | stuck: re-arrival () [3208 w, 0 re-asks; first: 640 cut] |
| 15 | stuck: failed (ladder-exhausted) [3205 w, 0 re-asks; first: 640 cut] | stuck: failed (deadline) [3207 w, 0 re-asks; first: 640 cut] | 690 t, 0 h at +8 [3848 w, 1 re-asks] | 690 t, 0 h at +8 [3848 w, 1 re-asks] | stuck: failed (deadline) [3207 w, 0 re-asks; first: 640 cut] | stuck: re-arrival () [3207 w, 0 re-asks; first: 640 cut] |
| 16 | stuck: failed (ladder-exhausted) [3205 w, 0 re-asks; first: 640 cut] | stuck: failed (deadline) [3207 w, 0 re-asks; first: 640 cut] | 690 t, 0 h at +8 [3848 w, 1 re-asks] | 690 t, 0 h at +8 [3848 w, 1 re-asks] | stuck: failed (deadline) [3207 w, 0 re-asks; first: 640 cut] | stuck: re-arrival () [3207 w, 0 re-asks; first: 640 cut] |
| 42 | stuck: failed (deadline) [3207 w, 0 re-asks; first: 640 cut] | stuck: failed (ladder-exhausted) [3205 w, 0 re-asks; first: 640 cut] | stuck: failed (deadline) [3207 w, 0 re-asks; first: 640 cut] | stuck: re-arrival () [3207 w, 0 re-asks; first: 640 cut] | stuck: failed (ladder-exhausted) [3205 w, 0 re-asks; first: 640 cut] | 497 t, 0 h at +16 [9616 w, 2 re-asks] |
| 48 | stuck: failed (deadline) [3207 w, 0 re-asks; first: 640 cut] | stuck: failed (ladder-exhausted) [3205 w, 0 re-asks; first: 640 cut] | stuck: failed (deadline) [3207 w, 0 re-asks; first: 640 cut] | stuck: re-arrival () [3207 w, 0 re-asks; first: 640 cut] | stuck: failed (ladder-exhausted) [3205 w, 0 re-asks; first: 640 cut] | 497 t, 0 h at +8 [6411 w, 1 re-asks] |
| 54 | stuck: failed (deadline) [3207 w, 0 re-asks; first: 640 cut] | 497 t, 0 h [3206 w, 0 re-asks] | stuck: failed (deadline) [3207 w, 0 re-asks; first: 640 cut] | stuck: re-arrival () [3207 w, 0 re-asks; first: 640 cut] | 497 t, 0 h [3206 w, 0 re-asks] | 497 t, 0 h [3206 w, 0 re-asks] |
| 60 | stuck: failed (deadline) [3205 w, 0 re-asks; first: 640 cut] | 497 t, 0 h [3206 w, 0 re-asks] | stuck: failed (deadline) [3205 w, 0 re-asks; first: 640 cut] | stuck: re-arrival () [3205 w, 0 re-asks; first: 640 cut] | 497 t, 0 h [3206 w, 0 re-asks] | 497 t, 0 h [3206 w, 0 re-asks] |
| 66 | stuck: failed (deadline) [3205 w, 0 re-asks; first: 640 cut] | 497 t, 0 h [3206 w, 0 re-asks] | stuck: failed (deadline) [3205 w, 0 re-asks; first: 640 cut] | stuck: re-arrival () [3205 w, 0 re-asks; first: 640 cut] | 497 t, 0 h [3206 w, 0 re-asks] | 497 t, 0 h [3206 w, 0 re-asks] |

- k=0 reask cap=unheld: asks +0@640:644w deadline cut1, +0@2560:2337w ok 497t 0h 
- k=0 both cap=unheld: asks +0@640:644w deadline cut1, +0@2560:2337w ok 497t 0h 
- k=14 reask cap=unheld: asks +0@640:644w deadline cut1, +0@2560:2563w ladder-exhausted , +8@640:643w ok 690t 0h 
- k=14 reask cap=plan: asks +0@640:644w deadline cut1, +0@2560:2563w ladder-exhausted , +8@640:643w ok 690t 0h 
- k=14 both cap=unheld: asks +0@640:644w deadline cut1, +0@2560:2564w deadline cut1
- k=14 both cap=plan: asks +0@640:644w deadline cut1, +0@2560:2564w deadline cut1
- k=15 reask cap=unheld: asks +0@640:643w deadline cut1, +0@2560:2562w ladder-exhausted , +8@640:643w ok 690t 0h 
- k=15 reask cap=plan: asks +0@640:643w deadline cut1, +0@2560:2562w ladder-exhausted , +8@640:643w ok 690t 0h 
- k=15 both cap=unheld: asks +0@640:643w deadline cut1, +0@2560:2564w deadline cut1
- k=15 both cap=plan: asks +0@640:643w deadline cut1, +0@2560:2564w deadline cut1
- k=16 reask cap=unheld: asks +0@640:643w deadline cut1, +0@2560:2562w ladder-exhausted , +8@640:643w ok 690t 0h 
- k=16 reask cap=plan: asks +0@640:643w deadline cut1, +0@2560:2562w ladder-exhausted , +8@640:643w ok 690t 0h 
- k=16 both cap=unheld: asks +0@640:643w deadline cut1, +0@2560:2564w deadline cut1
- k=16 both cap=plan: asks +0@640:643w deadline cut1, +0@2560:2564w deadline cut1
- k=42 reask cap=unheld: asks +0@640:643w deadline cut1, +0@2560:2564w deadline cut1
- k=42 reask cap=plan: asks +0@640:643w deadline cut1, +0@2560:2564w deadline cut1
- k=42 both cap=unheld: asks +0@640:643w deadline cut1, +0@2560:2562w ladder-exhausted 
- k=42 both cap=plan: asks +0@640:643w deadline cut1, +0@2560:2562w ladder-exhausted , +8@640:643w deadline cut1, +8@2560:2562w ladder-exhausted , +16@640:643w deadline cut1, +16@2560:2563w ok 497t 0h 
- k=48 reask cap=unheld: asks +0@640:643w deadline cut1, +0@2560:2564w deadline cut1
- k=48 reask cap=plan: asks +0@640:643w deadline cut1, +0@2560:2564w deadline cut1
- k=48 both cap=unheld: asks +0@640:643w deadline cut1, +0@2560:2562w ladder-exhausted 
- k=48 both cap=plan: asks +0@640:643w deadline cut1, +0@2560:2562w ladder-exhausted , +8@640:643w deadline cut1, +8@2560:2563w ok 497t 0h 
- k=54 reask cap=unheld: asks +0@640:643w deadline cut1, +0@2560:2564w deadline cut1
- k=54 reask cap=plan: asks +0@640:643w deadline cut1, +0@2560:2564w deadline cut1
- k=54 both cap=unheld: asks +0@640:643w deadline cut1, +0@2560:2563w ok 497t 0h 
- k=54 both cap=plan: asks +0@640:643w deadline cut1, +0@2560:2563w ok 497t 0h 
- k=60 reask cap=unheld: asks +0@640:643w deadline cut1, +0@2560:2562w deadline cut1
- k=60 reask cap=plan: asks +0@640:643w deadline cut1, +0@2560:2562w deadline cut1
- k=60 both cap=unheld: asks +0@640:643w deadline cut1, +0@2560:2563w ok 497t 0h 
- k=60 both cap=plan: asks +0@640:643w deadline cut1, +0@2560:2563w ok 497t 0h 
- k=66 reask cap=unheld: asks +0@640:643w deadline cut1, +0@2560:2562w deadline cut1
- k=66 reask cap=plan: asks +0@640:643w deadline cut1, +0@2560:2562w deadline cut1
- k=66 both cap=unheld: asks +0@640:643w deadline cut1, +0@2560:2563w ok 497t 0h 
- k=66 both cap=plan: asks +0@640:643w deadline cut1, +0@2560:2563w ok 497t 0h 
