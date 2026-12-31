# Credits and licensing

Thank you to dustypalz for game design and play testing.

The Blender geometry, rigs, procedural materials, sky and snow shaders, HUD illustrations, window, animation and gameplay code for this version live in `art/` and `src/`. Blender is a build tool. The Linux GPU launcher and persistent track-field technique build on the supplied VM experiments.

The [art direction guide](docs/README.md#art-direction) collects the visual studies for this project. Neither the game nor its build loads these studies. The Christmas Eve movie uses the four browsers' own game footage and audio with two editorial title cards. See `tests/story.mjs` for the edit.

The separate gameplay trailer uses recordings of the built game, the game’s effects and instrumental masters, and original [title artwork](tests/trailer/plates.mjs). C059 and DejaVu Sans render the trailer lettering. The project does not distribute the fonts. The [edit plan](tests/trailer/plan.mjs) lists the cue timings.

The bear and crown are a Potzer original creation. The banded horns, long tongue and fangs of Santa’s carved mask draw on the Alpine tradition documented by the [Second Face Museum of Cultural Masks](https://www.maskmuseum.org/mask/austria-krampus-7/). The meshes and paint are original to this game. See [art/krampus.py](art/krampus.py) and [art/beasts.py](art/beasts.py).

## Sound and music

All game clips are local. Five original OpenAI Sound effects come from the supplied project. They are chime, clack, mill, slap and step. The last file has eight 250 ms boot contacts. Web Audio varies the contact, playback speed and envelope.

[The recorder](art/recorder.py) synthesizes the chorus of J. Pierpont’s [Jingle Bells, arranged by G. W. Bemis](https://files.hawaii.gov/dags/archives/M93/M93-17-135_o.pdf#page=112) from the 1888 O. Ditson & Co. edition, page 109. It also plays the soprano melodies of **Good King Wenceslas** and **The First Nowell** from [L. Edna Walter, *Christmas Carols*](https://www.gutenberg.org/files/72492/72492-h/72492-h.htm), harmonised by Lucy E. Broadwood (Macmillan, 1922), pages 13 and 20. The game renders these public-domain scores locally with its own recorder synthesis.

OpenAI Sound supplied the recordings for 54 more effects and six original instrumental cues. The source WAVs live in `art/sound/` and `art/music/`. The cannon crew uses short, staggered breaths from elf-haul, an original eight-second Sound recording.

| Use | Additional OpenAI Sound clips in the game |
| --- | --- |
| Work, weather and magic | clockwork, flywheel, bell, axe-swing, chop, sled, wisp, wrap, paper, flake, glitter, surf, ice-creak, ice-break |
| Cabin | door, floor |
| Horse | horse-crash |
| Cross-country skis | ski-pole, ski-glide |
| Wildlife and the crew | growl, snarl, wolf-bite, bear-bite, wolf-fall, wolf-whine, caw, caw-rough, wings, elf-cry, elf-yell, elf-wail, elf-whoop, elf-haul |
| Timber | timber-split, timber-strain, timber-rush, timber-crash, timber-snow |
| Combat and Santa | wallop, blade, boom, bow, arrow-hit, shot, shotgun, rack, strike, wick, powder, ominous, cowbells, stomp, pitch, cinder |
| Music | daybreak, blue-hour, dreams, last-stand, victory, loss |

The cabin uses three original OpenAI Sound recordings of a latch, a hinge and six small wooden footsteps. [art/cabin_foley.py](art/cabin_foley.py) layers the door with the timber creak and adds short room reflections to each boot contact.

Five new original OpenAI Sound recordings cover splitting wood, creaking fibres, rushing pine branches, the heavy trunk impact and snow crunch. The game mixes these local effects according to each tree's flight time and point of contact.

The first and second alarm calls in `art/sound/crow.wav` are separate playable effects. `art/sound/wings.wav` supplies the brush of feathers at takeoff and on a close pass. The forest’s distant raven remains a separate ambient recording.

The knockdown rotation also includes the [Wilhelm scream](https://commons.wikimedia.org/wiki/File:Wilhelm_Scream.ogg) from the Sunset Editorial collection, released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The WAV master is a stereo conversion of the archived Ogg recording. The game trims and levels it and plays it at its original pitch.

### Field recordings

The other nine clips come from seven field recordings under `art/field/`. The Freesound sources are the high-quality MP3 previews provided by the recordists under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The National Park Service identifies the recordings in its [Yellowstone Sound Library](https://www.nps.gov/yell/learn/photosmultimedia/soundlibrary.htm) as public domain.

| Source | Recordist and recording | Use in the game |
| --- | --- | --- |
| banff.mp3 | lwdickens, [light wind and birds in the conifers at Banff](https://freesound.org/people/lwdickens/sounds/260634/) | forest |
| vaud.mp3 | xkeril, [a winter morning near Blonay, Switzerland](https://freesound.org/people/xkeril/sounds/673266/) | birds |
| milan.mp3 | Barbamiz, [snow falling from trees in Milan](https://freesound.org/people/Barbamiz/sounds/116136/) | snowfall, snowdrift |
| geyser.mp3 | NPS / Peter Comley, [high wind, Lower Geyser Basin](https://www.nps.gov/yell/learn/photosmultimedia/sounds-soundscapes.htm) | gust |
| raven.mp3 | NPS / David Restivo, [common raven](https://www.nps.gov/yell/learn/photosmultimedia/sounds-raven.htm) | raven |
| pack.mp3 | NPS and MSU Acoustic Atlas / Jennifer Jerrett, [wolves near Soda Butte](https://www.nps.gov/yell/learn/photosmultimedia/sounds-wolves.htm) | howl, chorus |
| december.mp3 | NPS and MSU Acoustic Atlas / Jennifer Jerrett, [wolves outside Officer's Row on Christmas morning, 2013](https://www.nps.gov/yell/learn/photosmultimedia/sounds-wolves.htm) | december |

Run `pnpm art:audio` with Python 3 and FFmpeg with libmp3lame installed. [art/foley.py](art/foley.py) contains the trims, filters, levels and loop overlaps. It creates 52 mono effects and 17 MP3 files alongside the five supplied PCM effects. The browser fetches these assets from the static site. The playtest movies use the game pages' own final audio mix.

## Code and dependencies

The browser uses Three.js for rendering and Automerge with Subduction for multiplayer. The build writes dependency notices to `dist-game/third-party-licenses.md` and `dist-game/worker-licenses.md`. Packages installed via pnpm retain their own license files. Dependencies for the game, local relay, tests and art tools are listed in `package.json` and pinned in `pnpm-lock.yaml`.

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
