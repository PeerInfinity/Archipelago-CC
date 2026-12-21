# archipelago.js 2.1.0, vendored with one local change

`archipelago.js` is `dist/index.js` from the npm package **archipelago.js 2.1.0**
([source](https://github.com/ThePhar/archipelago.js)). `LICENSE` is the package's own (MIT).

**The local change** is in `SocketManager.connect`, marked `LOCAL CHANGE` in the file:

- A port that was typed is used, also 443 with `wss://` and 80 with `ws://`. 2.1.0 replaces those two with 38281
  (upstream issue #242; pull request #250 proposes a fix).
- An IPv6 address in brackets with a scheme, such as `ws://[::1]:38281`, goes to that host. 2.1.0 adds a second scheme to it.

To change the version, copy the new `dist/index.js` in, make this change again if that version still needs it, and update
this page. `frontend/modules/client/core/apClient.address.test.js` fails when the change is missing.
