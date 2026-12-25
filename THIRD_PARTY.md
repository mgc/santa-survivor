# Credits and licensing

The scene, character and toy geometry, paint field, SVG icons, and animation source were made for One Shift. Blender and Cycles are build tools. The reference images from the workspace are visual targets. Only the comparison sheet includes the original raised reference. The game has no dependency on it.

The five effects in `public/sound/` use original recordings generated with OpenAI Sound for this build. `step.wav` packs eight 250 ms boot contacts edited from two snow Foley takes, with a layer of compacting snow under the ice crunch. The browser's Web Audio API varies which contact plays and how it fades. No external reference audio is included. There is no music.

The browser bundle uses Three.js, the Colyseus SDK, and their dependencies. Vite emits the client dependencies' license notices in `dist/third-party-licenses.md` on each build. The dependencies installed by pnpm retain their license files. The Linux graphics launcher and the persistent track-field technique are adapted from the supplied VM experiments.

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
