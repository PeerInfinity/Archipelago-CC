/**
 * tests/labStubPage — the opening a panel-shaped STUB of a lab page reports, for the in-app rows that publish the page's
 * side themselves. ⛓ The stub leaves a room only by CLOSE, so "no room open" is `held` before the room was open and
 * `closed` after it. `sent` is the row's own record of the last load: `{beside: {opening}, state}`, `state` set to
 * `'held'` by the stub's `load`.
 */
export function stubOpening(sent, room) {
    if (room !== null) sent.state = 'open';
    else if (sent.state === 'open') sent.state = 'closed';
    return { id: sent.beside.opening.id, state: sent.state };
}
