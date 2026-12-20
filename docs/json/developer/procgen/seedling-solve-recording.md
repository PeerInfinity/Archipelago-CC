# Recording a Seedling Solve

How to save everything one Seedling solve did to a file, look at it on a page, and ask questions about it. Use it to find out why a solve is slow. It never changes a solve: the recorder only observes, and no solver file is edited for it.

## 1. Record

`scripts/procgen/record-seedling-solve.mjs` runs a solve in node, in the order the game page runs it: the first ask, the longer retry, and asking again after a short wait. It starts from a captured solve request (a JSONL file, gzipped or not).

| To | Run |
|---|---|
| Replay a captured request | `node scripts/procgen/record-seedling-solve.mjs --requests=<file> --id=<request id>` |
| Set up a solve | add `--set-up --level=22 --from=29 --goal=exit:25`: the player has just come from level 29 and wants the door to level 25. The request supplies the items and flags. |
| Ask "what if" | add `--strip=<enemy>` to remove every enemy of one kind |
| Prove the recording changed nothing | add `--check`: the solve runs again without the recorder and the answers are compared |

The file goes to `.cache/solve-recordings/` (not tracked) unless `--out=` says otherwise. Never commit a real recording. `--help` lists every option.

⚠ A set-up solve is asked a fixed number of ticks after arriving (`--arrival-ticks`, default 3). A real visit may ask at another moment, and enemies that move would then be elsewhere.

## 2. Look

Open `frontend/modules/seedlingDemo/solveRecording.html` from any dev server and choose the file, or name a file on the same site with `?recording=/.cache/solve-recordings/<file>`. The page shows:

- a timeline of the solver's steps, with every tested route in the last row;
- the room, with the routes and enemies played back, or all routes, all positions, all actions, or a heat map of a movement search at once;
- the tree of attempts with the reason each one ended (selecting one zooms the timeline and limits the room to it);
- the time by kind of step, the enemies that ended routes, the repeated work and every dash tried;
- the asks compared, and a second recording beside the first.

Nothing in the app loads this page. Text from a file is only ever shown as text.

## 3. Ask

`node scripts/procgen/ask-seedling-recording.mjs --file=<recording>` prints one page: the asks, the tree with step ids, the time by step, the blocking enemies, the repeats. One question at a time:

| Question | Option |
|---|---|
| What took longest? | `--slowest` |
| What was asked twice? | `--repeats` |
| Which enemy blocked this? | `--blocked-by`, or `--blocked-by=<enemy>` for the steps it blocked |
| Why did this step end? | `--why=<step>` |
| What does the work allowance not see? | `--units-vs-seconds` |
| How did the tested routes end? | `--routes` |
| What differs from another recording? | `--diff=<other>` |

`--in=<step>` limits a question to one step, and `--json` prints data.

## 4. Reading it correctly

- **Times depend on how busy the computer is.** Compare work units and counts between runs, and times only within one run. The recorder's own time is taken out.
- **A repeat is not proof of waste.** It means that an earlier question was asked again and got the same answer. Whether the answer could have been reused depends on state the recording does not hold.
- **An enemy marked "probably" is a guess** from the nearest enemy. The others are the solver's own forecast of a hit.
- **"Not recorded in detail"** is time inside a step that no recorded inner step accounts for.

## 5. How it works

`scripts/procgen/seedlingSolveRecorder.mjs` registers a node load hook that appends wrappers to the solver's modules as they load. `WRAPPED` in that file names every wrapped function. A solver function that is renamed makes the recorder stop with an error that names it, and turns `seedlingSolveRecorder.test.js` red: update `WRAPPED`. The steps themselves come from the points of [the progress stream](./seedling-solve-progress.md). The file format is in the header of that file, and `frontend/modules/seedlingDemo/solveRecordingModel.js` is the one reader, shared by the page and the question tool.

`scripts/procgen/check-solve-recording-page.mjs` drives the page in a browser. Run it by hand when the page changes.
