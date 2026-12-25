# Credits and licensing

Santa Survivor builds on the supplied One Shift project. Its original elves, mill, paint field, ground marks, controls and graphics checks were retained and expanded. The Blender geometry, rigs, procedural materials, sky and snow shaders, HUD illustrations, window, animation and gameplay code for this version live in `art/` and `src/`. Blender is a build tool. The Linux GPU launcher and persistent track-field technique build on the supplied VM experiments.

The visual studies in the supplied design folder are art direction for this project. Selected studies appear alongside browser images in offline comparison sheets under `evidence/full/review/`. Neither the game nor its build loads these studies. The Christmas Eve movie uses the four browsers' own game footage and audio with two editorial title cards. See `tests/story.mjs` for the edit.

## Sound effects

All twenty effects are cached locally. The five foundation effects in `public/sound/` are original OpenAI Sound assets. They are chime, clack, mill, slap and step. The last file has eight 250 ms boot contacts from two snow Foley takes with a layer of compacting snow under ice crunch. Web Audio varies the contact, rate and envelope.

Fifteen additional original OpenAI Sound effects were generated for this game. The stereo source WAVs are in `art/sound/`. Run `pnpm art:audio` to rebuild the compact mono clips with `art/foley.py`. This trims silence, filters, sets peaks, fades transients and crossfades the wind, runners and surf loops.

| Use | Additional clips |
| --- | --- |
| Work and deadlines | bell, chop, sled, wisp, wrap |
| Wildlife and Santa | growl, howl, ominous |
| Combat | blade, boom, bow, shot, strike |
| Ambience | wind, surf |

There is no music, external reference audio, recorded microphone or runtime generator.

## Code and dependencies

The browser bundle includes Three.js, the Colyseus SDK and their dependencies. Vite emits the client dependencies' notices in `dist-game/third-party-licenses.md` on each build. Dependencies installed via pnpm retain their own license files. Server and art dependencies are listed in `package.json` and pinned in `pnpm-lock.yaml`.

Three's bundled Meshopt decoder carries the following license.

MIT License

Copyright (c) 2016-2026 Arseny Kapoulkine

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
