# Licensing notice

This repository is released under the MIT licence in [`LICENSE`](LICENSE), with the
exceptions below. Parts with their own licence files (for example some directories under
`worlds/`, and the git submodules) are covered by those files instead.

The copyright lines in `LICENSE` are upstream Archipelago's, and `LICENSE` is kept as
upstream has it. This fork's own changes and additions are:

    Copyright (c) 2025-2026 PeerInfinity

and are released under the same MIT licence.

## Journey to Ascension

[Journey to Ascension](https://meneth.github.io/journey-to-ascension/) is a game by
Meneth. It has no open-source licence. Files in this repository that are derived from
it are **not** covered by the MIT licence. That includes the `journey-to-ascension`
submodule (a fork of the game), the `jta*` modules, presets and world, and the content
pack `frontend/packs/jta/`, which contain code, formulas, texts and data taken from the
game. The pack `frontend/packs/street-musician/` holds other names and six numbers for the game, written for
this repository (MIT), and five descriptions adapted from it and 17 symbols kept from it,
which are under the conditions below.

They are used with the author's permission, on these conditions:

- **Non-commercial use only.**
- **Credit:** Meneth is credited as the original author, with the original game linked:
  https://meneth.github.io/journey-to-ascension/
- **No endorsement:** no endorsement of this project or its uses by Meneth is implied
  beyond "this is allowed."

The fork's [README](https://github.com/PeerInfinity/journey-to-ascension#permission--terms)
records the same terms.

## Idle Loops (omsi-loops)

The `omsi-loops` submodule is a fork of
[dmchurch/omsi-loops](https://github.com/dmchurch/omsi-loops), in the Idle Loops lineage.
No single licence covers it, so it is **not** covered by this repository's MIT licence,
and neither are the files here derived from it: the `omsi*` modules and presets, which
contain its action names and data.

- **Idle Loops**, the original game by StopSign, is under the
  [MIT licence](https://github.com/StopSign/stopsign.github.io/blob/master/LICENSE.md).
- **omsi6's version** and **lloyd-delacroix's fork** have no licence.
- **cirne (dmchurch)** said publicly on the Idle Loops Discord on 2024-03-11: *"I have no
  problem with anyone using any of my code for any purpose!"*
- **Other contributors** whose changes were merged along the way did not add a licence.

See the fork's [LICENSE.md](https://github.com/PeerInfinity/omsi-loops/blob/substrate/LICENSE.md).

## Cavernous II

The `cavernous-ii` submodule is a fork of [Cavernous II](https://github.com/Nucaranlaeg/Nucaranlaeg.github.io/tree/master/incremental/CavernousII),
an incremental game by Sam Benner. It keeps the upstream licence unchanged, so it is
**not** covered by this repository's MIT licence. That licence is BSD-style, Copyright (c)
2022 Sam Benner, with a fourth clause:

> 4. Any commercial use of this source code must first be authorized by
>    Sam Benner or follow a good-faith attempt to obtain permission.

Source: [`LICENSE.md`](https://github.com/Nucaranlaeg/Nucaranlaeg.github.io/blob/master/LICENSE.md)
in the upstream repository, the same text as the fork's
[LICENSE.md](https://github.com/PeerInfinity/cavernous-ii/blob/substrate/LICENSE.md). This
project is non-commercial.

## Cloudberry Kingdom

The `cloudberry` substrate (`frontend/modules/cloudberryDemo/`) plays levels of
**Cloudberry Kingdom**, © Pwnee Studios
([PwneeStudios/Cloudberry-Kingdom](https://github.com/PwneeStudios/Cloudberry-Kingdom)),
whose repository carries **no licence**. No Cloudberry Kingdom code, build output or game
data is committed to this repository:

- The game page and its level generator are a build the USER makes from their own copy of
  Pwnee Studios' source, with `scripts/build_wasm_zip.sh` in
  [PeerInfinity/cloudberry-kingdom-fna-revival](https://github.com/PeerInfinity/cloudberry-kingdom-fna-revival)
  (branch `browser`), and drops on the Cloudberry panel; the browser stores it and this
  frontend's own service worker serves it (`frontend/modules/cloudberryDemo/zipBuild/`). The
  panel can also play a build served elsewhere, such as
  [PeerInfinity/cloudberry-kingdom-wasm](https://github.com/PeerInfinity/cloudberry-kingdom-wasm)'s
  GitHub Pages site, but nothing here requires it. That repository's
  [LICENSE.md](https://github.com/PeerInfinity/cloudberry-kingdom-wasm/blob/main/LICENSE.md)
  sets out the terms: no licence is granted for Pwnee Studios' code and data; fera89's FNA
  revival patches are MIT; PeerInfinity's additions are MIT. Its
  [NOTICE.md](https://github.com/PeerInfinity/cloudberry-kingdom-wasm/blob/main/NOTICE.md)
  lists the third-party components of a built page (FNA under the Ms-PL, and others).
- `frontend/modules/cloudberryDemo/zipBuild/zip.js`, `sw.js`, `buildLayout.js` and
  `buildStore.js` are adapted from the fork's own loader (`loader/`, PeerInfinity's code, not
  Pwnee's or FNA's).
- For local runs, `scripts/setup/fetch-cloudberry-site.mjs` can unpack a build ZIP (or crawl a
  served build) into `frontend/external/cloudberry/`, which is gitignored.

What is committed here is this repository's own substrate code, and region payloads
holding level requests (seed, tileset, length) and the facts the rules read off the
documents the game's generator returns.
