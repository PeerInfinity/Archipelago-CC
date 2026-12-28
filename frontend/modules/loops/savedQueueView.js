/**
 * How a block of the Loops panel shows its saved queues (⚖ the maintainer 2026-12-25, 619abbdd): where the one it plays
 * comes in and leaves, what it changes, its actions; and "Change queue…", the list to pick another from.
 *
 * Which queue plays, and what a pick does to the plan, is loopState's (`savedQueuesOf`, `useSavedQueue`). A substrate draws
 * its own actions (`savedQueue.draw` in its registry entry); without that they are the words of its `describeAction`.
 * A finger can't point, so a tap on a box writes the box's own hint (its title) under the row, and a second tap takes
 * it away (⚖ the maintainer 2026-12-27, 2fc3d92e).
 */
import loopState from './loopStateSingleton.js';
import { itemOfKey } from './blockAnnotations.js';
import { measuredMana, shortOf } from './expectedAmounts.js';
import { blockKeyOf, exitKeyOf } from './blockIdentity.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { poolOfWorld } from '../resourceChannels/poolName.js';

/** An element with a class and children (text or elements; null is left out). */
function h(tag, className, ...children) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.append(...children.filter((c) => c !== null && c !== undefined));
  return el;
}

function button(text, className, title, onClick) {
  const el = h('button', className, text);
  el.type = 'button';
  if (title) el.title = title;
  el.addEventListener('click', onClick);
  return el;
}

export const round = (n) => Math.round(n * 10) / 10;
export const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** `needs`: what it has to begin with, only where the change does not say so already. */
function change(name, net, lowest) {
  const [n, low] = [round(net), round(lowest)];
  return { name, net: n, needs: low < Math.min(0, n) ? -low : null };
}

/**
 * What a saved queue changes: `[{owner, values: [{name, net, needs}]}]`, the shared pool first (`values` null = the
 * substrate does not measure it), then the items of each substrate. The mana is the newest visit's; a recording not played
 * to its end since those are kept has what the maze wrote into it.
 */
export function queueChanges(queue, { poolName = 'Mana', labelOf = (id) => id } = {}) {
  const mana = measuredMana(queue);
  const groups = [{ owner: null, name: poolName, values: mana ? [change(poolName, mana.net, mana.min)] : null }];
  for (const [key, { net = 0, min = 0 } = {}] of Object.entries(queue.annotations?.items ?? {})) {
    if (!net && !min) continue;
    const item = itemOfKey(key);
    const owner = labelOf(item.owner ?? '') || null;
    let group = groups.find((g) => g.owner === owner && g.owner !== null);
    if (!group) groups.push(group = { owner, values: [] });
    group.values.push(change(item.name, net, item.canOwe ? 0 : min));
  }
  return groups;
}

/** The name of a game, as the substrate registry has it. */
export const gameLabel = (id) => substrateRegistry.get(id)?.label ?? id;

/** A block's one state word, as its rows would have it; null for a block with no entry. */
export function blockStateWord(actions, planned, { currentIndex, isProcessing, unfitEntries }) {
  if (isProcessing && actions.some((a) => a.index === currentIndex && !a.pathEntry.completed)) return 'active';
  const last = planned ?? actions.at(-1);
  if (!last) return null;
  return last.pathEntry.completed ? 'completed' : unfitEntries?.get(last.index) ?? 'pending';
}

/**
 * What a block says when no recording of its room starts from the entrance it is come in by. `atPlay`: the queue stands there, and
 * `room` is the room's name; without it the block itself says so, while the queue is planned.
 */
export function noRecordingFromHereText({ atPlay = false, room = '' } = {}) {
  return atPlay
    ? `No recording starts from the entrance you came in by. Play ${room} yourself; the queue goes on when you leave.`
    : '⚠ No recording starts from this entrance. The queue will wait here for you to play the room.';
}

export class SavedQueueView {
  /** `builder`: the LoopBlockBuilder, for names as the player may read them. */
  constructor(builder) {
    this.builder = builder;
    this.open = null; // the block whose list is open: `{key, exit, flipped, asking, neverAsk, short}`. A redraw loses nothing of it.
    this.told = null; // the box whose hint stands under its row: `{key, id, at}` (block, recording, place). A redraw keeps it.
    this.toldEl = null;
  }

  isOpen(region, instance) { return this.open?.key === blockKeyOf(region, instance); }

  _redraw() { this.builder.loopUI.renderLoopPanel?.(); }

  _room(region) { return this.builder.blockName(loopState.blockNameOf(region)).displayName; }

  /** ` by exit` where two of the `ways` lead to the room of `exit`, else ''. */
  _by(ways, exit) {
    const same = ways.filter((w) => loopState.blockNameOf(w.to) === loopState.blockNameOf(exit.to));
    return same.length > 1 && exit.name ? ` by ${this.builder.exitName(exit.sourceRegion, exit.name)}` : '';
  }

  /** `to Room`, with the exit's name where two ways lead from `ways` to that room. */
  _place(room, ways, exit) { return [h('b', '', room), this._by(ways, exit) || null]; }

  /** Where an exit of a block leads, as plain text. */
  exitText(region, exit) { return this._room(exit.to) + this._by(loopState.exitsOfBlock(region), exit); }

  _exitPlace(region, exit) { return this._place(this._room(exit.to), loopState.exitsOfBlock(region), exit); }

  _entrancePlace(region, entrance) {
    if (!entrance?.sourceRegion) return [h('b', '', 'the start')];
    const from = loopState.blockNameOf(entrance.sourceRegion);
    const ways = loopState.exitsOfBlock(from);
    return this._place(this._room(from), ways, { sourceRegion: entrance.sourceRegion, name: entrance.exitUsed, to: region });
  }

  /** The plan's way out, `{sourceRegion, name, to}`, as an exit of the block. */
  _plannedExit({ sourceRegion, exitUsed, destinationRegion }) { return { sourceRegion, name: exitUsed, to: destinationRegion }; }

  /** Whether the plan leaves by `exit`; a queued move without an exit's name: whether it leads there. */
  _isPlanned(move, exit) {
    if (!move) return false;
    if (!move.exitUsed) return move.destinationRegion === exit.to;
    return move.sourceRegion === exit.sourceRegion && exitKeyOf(move.sourceRegion, move.exitUsed) === exitKeyOf(move.sourceRegion, exit.name);
  }

  /** `from Room → to Room`, and the state word. The way out is the queue's own, with the plan's behind it when that is another. */
  _wayLine(region, { played, planned, entrance }, state) {
    const move = planned?.pathEntry;
    const exit = played?.exit ?? null;
    const out = exit ? ['to ', ...this._exitPlace(region, exit)] : [move ? 'ends in this room' : 'no exit planned'];
    if (exit && move && !this._isPlanned(move, exit)) out.push(h('span', 'saved-queue-dim', ' (planned: ', ...this._exitPlace(region, this._plannedExit(move)), ')'));
    return h('div', 'saved-queue-line',
      h('span', 'saved-queue-way', 'from ', ...this._entrancePlace(region, entrance), ' → ', ...out),
      state && h('span', `saved-queue-state state-${state === 'completed' || state === 'active' ? state : 'other'}`, state));
  }

  _changesLine(queue) {
    const groups = queueChanges(queue, { poolName: poolOfWorld().name, labelOf: gameLabel });
    const line = h('div', 'saved-queue-line saved-queue-changes');
    for (const { owner, name, values } of groups) {
      line.append(h('span', 'saved-queue-group',
        owner && h('span', 'saved-queue-dim', `${owner}:`),
        ...(values ?? []).map((v) => h('span', '', `${v.name} `, h('span', v.net < 0 ? 'saved-queue-loss' : 'saved-queue-gain', signed(v.net)),
          v.needs === null ? null : h('span', 'saved-queue-dim', ` needs ${v.needs}`))),
        values ? null : h('span', 'saved-queue-dim', `${name}: not measured`)));
    }
    return line;
  }

  _actions(key, queue) {
    const el = h('div', 'saved-queue-actions');
    const entry = substrateRegistry.get(queue.substrate);
    if (entry?.savedQueue?.draw) entry.savedQueue.draw(el, { recording: queue });
    else {
      for (const a of queue.actions) {
        el.append(h('span', 'loop-queue-action', (entry?.describeAction?.(a) ?? a.actionId ?? '?') + (a.loops > 1 ? ` ×${a.loops}` : '')));
      }
    }
    const boxes = [...el.children], id = queue.recordedAt;
    const stands = () => this.told?.key === key && this.told.id === id;
    el.addEventListener('click', (e) => {
      const at = boxes.findIndex((box) => box.contains(e.target));
      if (!boxes[at]?.title) return;
      const again = stands() && this.told.at === at;
      this.told = again ? null : { key, id, at };
      this._tell(el, again ? null : boxes[at].title);
    });
    if (stands()) this._tell(el, boxes[this.told.at]?.title);
    return el;
  }

  /** One hint at a time in the panel, also where two blocks play the same recording. */
  _tell(el, hint) {
    this.toldEl?.remove();
    this.toldEl = hint ? h('div', 'saved-queue-told', hint) : null;
    if (this.toldEl) el.append(this.toldEl);
  }

  /** What stands in a Playback block in place of its rows. With the list open, only the first line. */
  blockLines(region, instance, saved, state, isExpanded) {
    const el = h('div', `saved-queue-block${state === 'skipped' || state === "doesn't fit" ? ' state-unfit' : ''}`, this._wayLine(region, saved, state));
    if (isExpanded && this.isOpen(region, instance)) return el;
    const key = blockKeyOf(region, instance);
    if (this.told?.key === key && this.told.id !== saved.played.recordedAt) this.told = null; // the block plays another one now
    el.append(this._changesLine(saved.played));
    if (isExpanded) el.append(this._actions(key, saved.played));
    return el;
  }

  /** The buttons of an open block. `plays`: its rows are replaced, so the ✕ of its move stands here. */
  buttons(region, instance, saved, plays) {
    const move = saved.planned;
    return h('div', 'saved-queue-line',
      button('Change queue…', 'saved-queue-button', null, () => {
        this.open = { key: blockKeyOf(region, instance), exit: '', flipped: new Set(), asking: null };
        this._redraw();
      }),
      plays && move ? button('✕ Remove', 'saved-queue-button plain', 'Take this move out of the plan. The saved queue is kept.',
        () => this.builder.removeActionAtIndex(move.index)) : null);
  }

  _noneLine(region, exit) {
    return h('div', 'saved-queue-line', h('span', 'saved-queue-dim', 'No saved queue from here leaves to ', ...this._exitPlace(region, exit), '.'));
  }

  /** Why a queue may not finish, a line for each reason. */
  _reasons(short) {
    return short.map(({ key, needs, expected, less }) => {
      const name = key === null ? poolOfWorld().name.toLowerCase() : itemOfKey(key).name;
      return h('div', 'saved-queue-line saved-queue-reason', `needs ${round(needs)} ${name}, ${less ? 'less than ' : ''}${round(expected)} expected`);
    });
  }

  /** The reasons by queue. While a loop runs they stay as they were, so that nothing moves in the open list, until the plan changes. */
  _shortNow(queues, expectedNow) {
    if (!expectedNow) return new Map(queues.map((q) => [q.recordedAt, []]));
    const plan = loopState.planText(), kept = this.open.short;
    const stays = kept?.plan === plan && loopState.isLoopRunning() ? kept.of : null;
    if (stays && queues.every((q) => stays.has(q.recordedAt))) return stays;
    const expected = expectedNow();
    const of = new Map(queues.map((q) => [q.recordedAt, stays?.get(q.recordedAt) ?? shortOf(q, expected)]));
    this.open.short = { plan, of };
    return of;
  }

  /**
   * The list: every queue saved from the entrance the plan comes in by. Those that may not finish stand below, each with the
   * reason; the one in the plan keeps its place. `expectedNow()`: what the block begins with (`shortOf`), null when not known.
   */
  selector(region, instance, saved, expectedNow = null) {
    const { queues, played, entrance } = saved;
    const plays = played && loopState.getBlockMode(region, instance) === 'playback' ? played : null;
    const keyOf = (exit) => (exit ? `${exit.sourceRegion}/${exitKeyOf(exit.sourceRegion, exit.name)}` : 'here');
    const exits = loopState.exitsOfBlock(region)
      .filter((e) => this.builder.isExitShown(e.sourceRegion, e.name) || queues.some((q) => keyOf(q.exit) === keyOf(e)));

    const select = h('select', 'saved-queue-exit');
    const option = (value, ...label) => { const o = h('option', '', label.map((l) => l?.textContent ?? l ?? '').join('')); o.value = value; select.append(o); };
    option('', 'any exit');
    for (const e of exits) option(keyOf(e), ...this._exitPlace(region, e));
    if (queues.some((q) => !q.exit)) option('here', 'ends in this room');
    const wanted = exits.find((e) => keyOf(e) === this.open.exit) ?? null;
    if (!wanted && this.open.exit !== 'here') this.open.exit = '';
    select.value = this.open.exit;
    select.addEventListener('change', () => { this.open.exit = select.value; this._redraw(); });

    const el = h('div', 'saved-queue-list', h('div', 'saved-queue-line',
      h('span', 'saved-queue-way', 'Saved queues that start from ', ...this._entrancePlace(region, entrance)),
      h('label', 'saved-queue-dim', 'Leaves to ', select),
      button('Close', 'saved-queue-button plain saved-queue-close', null, () => { this.open = null; this._redraw(); })));
    const listed = queues.filter((q) => !this.open.exit || keyOf(q.exit) === this.open.exit);
    const short = this._shortNow(queues, expectedNow);
    const below = listed.filter((q) => q !== plays && short.get(q.recordedAt).length > 0);
    const add = (q) => el.append(this._row(region, instance, saved, q, q === plays, short.get(q.recordedAt)));
    listed.filter((q) => !below.includes(q)).forEach(add);
    if (below.length > 0) el.append(h('div', 'saved-queue-line saved-queue-short', `May not finish (${below.length})`));
    below.forEach(add);
    if (listed.length === 0 && wanted) el.append(this._noneLine(region, wanted));
    return el;
  }

  _row(region, instance, { planned }, queue, plays, short) {
    const id = queue.recordedAt;
    const { flipped } = this.open;
    const shown = plays !== flipped.has(id); // the one in the plan shows its actions, the others don't, until asked
    const left = h('div', 'saved-queue-row-text',
      h('div', 'saved-queue-line',
        h('span', 'saved-queue-way', ...(queue.exit ? ['to ', ...this._exitPlace(region, queue.exit)] : ['ends in this room'])),
        plays ? h('span', 'saved-queue-tag', 'in the plan') : null),
      this._changesLine(queue), ...this._reasons(short), shown ? this._actions(blockKeyOf(region, instance), queue) : null);
    const row = h('div', `saved-queue-row${plays ? ' in-plan' : ''}`, left);
    row.dataset.queueId = String(id);
    if (this.open.asking === id) {
      left.append(this._question(region, id));
      return row;
    }
    const move = planned?.pathEntry;
    const sameExit = !queue.exit || this._isPlanned(move, queue.exit);
    const changed = () => (queue.exit ? loopState.movesChangedBy(region, instance, queue.exit.name) : []);
    row.append(h('div', 'saved-queue-row-buttons',
      plays ? null : button('Use', 'saved-queue-button',
        sameExit ? null : `Use this queue. The plan then leaves to ${this._room(queue.exit.to)}, and later entries that no longer fit turn grey.`,
        () => loopState.askNewLoop(changed(), { changes: true }, ([asked]) => {
          if (changed()[0] !== asked) return; // the queue was edited: this is another visit's block now
          this.open = null;
          loopState.useSavedQueue(region, instance, id);
          this._redraw();
        })),
      button(shown ? '▾' : '▸', 'saved-queue-button plain', shown ? 'Hide its actions' : 'Show its actions', () => {
        if (!flipped.delete(id)) flipped.add(id);
        this._redraw();
      }),
      button('✕', 'saved-queue-button plain saved-queue-delete', 'Delete this saved queue', () => {
        if (this.builder.loopUI.displaySettings?.getSetting('askBeforeDeletingQueue') === false) this._delete(region, id);
        else { Object.assign(this.open, { asking: id, neverAsk: false }); this._redraw(); }
      })));
    return row;
  }

  _question(region, id) {
    const box = h('input', '');
    box.type = 'checkbox';
    box.checked = this.open.neverAsk;
    box.addEventListener('change', () => { this.open.neverAsk = box.checked; });
    return h('div', 'saved-queue-line saved-queue-question', 'Delete this saved queue?',
      button('Delete', 'saved-queue-button', null, () => {
        if (this.open.neverAsk) this.builder.loopUI.displaySettings?.setSetting('askBeforeDeletingQueue', false, true);
        this._delete(region, id);
      }),
      button('Cancel', 'saved-queue-button plain', null, () => { this.open.asking = null; this._redraw(); }),
      h('label', 'saved-queue-dim', box, " Don't ask again"));
  }

  _delete(region, id) {
    this.open.asking = null;
    loopState.deleteSavedQueue(region, id);
    this._redraw();
  }
}
