"""Build the game's local sound library with Python and FFmpeg (libmp3lame).

Short effects use 24 kHz mono PCM. The longer field and music recordings
keep their original channels. An optional argument overrides art/sound.
No network, microphone or generator is needed to rebuild the game.
"""
from array import array
from math import cos, pi, sin
from pathlib import Path
import subprocess
import sys
import wave
import cabin_foley
import recorder

project = Path(__file__).resolve().parents[1]
folder = Path(sys.argv[1]) if len(sys.argv) > 1 else project / 'art' / 'sound'
field = project / 'art' / 'field'
music = project / 'art' / 'music'
destination = project / 'public' / 'sound'
destination.mkdir(exist_ok=True, parents=True)

# Pre-roll (seconds), peak, optional head/tail overlap for loops.
clips = {
    'bell': (.01, .78, 0),
    'clockwork': (.04, .81, .85),
    'flywheel': (0, .62, .84),
    'wallop': (.272, .94, 0),
    'horse-crash': (.172, .93, 0),
    'caw': (.086, .73, 0),
    'caw-rough': (3.554, .73, 0),
    'wings': (.205, .79, 0),
    'wrap': (.06, .82, 0),
    'paper': (.025, .83, .32),
    'strike': (.305, .87, 0),
    'chop': (.44, .90, 0),
    'timber-split': (.974, .91, 0),
    'timber-strain': (.048, .80, 0),
    'timber-rush': (.232, .88, 0),
    'timber-crash': (.294, .96, 0),
    'timber-snow': (.005, .91, 0),
    'boom': (.314, .92, 0),
    'surf': (0, .68, .9),
    'growl': (.21, .50, 0),
    'wisp': (.04, .68, 0),
    'shot': (0, .83, 0),
    'shotgun': (.047, .91, 0),
    'rack': (.348, .93, 0),
    'bow': (.096, .85, 0),
    'arrow-hit': (.215, .92, 0),
    'blade': (.012, .74, 0),
    'axe-swing': (.18, .34, 0),
    'sled': (0, .75, .5),
    'ski-pole': (.204, .72, 0),
    'ski-glide': (.63, .76, .68),
    'ice-creak': (.56, .73, 0),
    'ice-break': (.83, .92, 0),
    'ominous': (.02, .79, 0),
    'wolf-bite': (.195, .90, 0),
    'bear-bite': (.171, .89, 0),
    'snarl': (.223, .75, 0),
    'wolf-fall': (.131, .78, 0),
    'wolf-whine': (.222, .68, 0),
    'elf-cry': (.028, .84, 0),
    'elf-haul': (0, .76, 0),
    'elf-yell': (.028, .73, 0),
    'elf-wilhelm': (.01, .62, 0),
    'elf-wail': (.154, .70, 0),
    'elf-whoop': (.19, .78, 0),
    'wick': (.045, .94, 0),
    'glitter': (.221, .81, 0),
    'flake': (.02, .55, 0),
    'stomp': (.088, .92, 0),
    'cowbells': (.458, .76, 0),
    'pitch': (.272, .79, 0),
    'cinder': (.039, .93, 0),
}

# Trim silence so it doesn't count towards the limit on simultaneous voices.
ends = {
    'ski-glide': 6.04,
    'axe-swing': .382,
    'horse-crash': 2.18,
    'ice-creak': 2.78,
    'ice-break': 2.05,
    'timber-split': 2.172, 'timber-strain': 2.52, 'timber-rush': 1.62,
    'timber-crash': 2.101, 'timber-snow': 1.38,
    'wolf-fall': .94, 'wolf-whine': 2.16, 'elf-cry': 1.02,
    'elf-wilhelm': 1.38, 'elf-wail': 1.18, 'elf-whoop': 1.31,
    'caw': .69, 'caw-rough': 4.26, 'wings': .738,
    'wallop': 1.27, 'bear-bite': 1.42, 'wick': 2.31, 'glitter': 1.78,
    'arrow-hit': .64, 'shotgun': 1.5, 'rack': 1.42,
}


def effect(name, start, level, loop):
    # Two isolated calls by the same crow, with several seconds between.
    source = 'crow' if name in ('caw', 'caw-rough') else name
    with wave.open(str(folder / (source + '.wav')), 'rb') as w:
        assert (w.getnchannels(), w.getsampwidth(), w.getframerate()) == (2, 2, 48000)
        count = int(ends[name] * 48000) if name in ends else w.getnframes()
        samples = array('h', w.readframes(count))
        if sys.byteorder == 'big':
            samples.byteswap()

    # 48 kHz stereo to 24 kHz mono with a mild low pass.
    rate = 24000
    mono = [samples[i] + samples[i + 1] for i in range(int(2 * 48000 * start), len(samples), 2)]
    raw = [
        sum(mono[i-2:i+3]) + 2 * mono[i] + mono[i+1] + mono[i-1]
        for i in range(2, len(mono) - 2, 2)
    ]
    if name == 'ski-pole':
        # Alternate two soft presses into loose snow. Cut the low thump
        # and fade each tail separately so the pole can lift cleanly.
        take = rate // 4
        contacts = []
        for offset in (0, int((2.84 - start) * rate)):
            low = 0.
            for j, sample in enumerate(raw[offset:offset+take]):
                low += .045 * (sample - low)
                fade = min(1, j / 100, (take - 1 - j) / 1400)
                contacts.append((sample - low) * fade)
        raw = contacts
    if name == 'horse-crash':
        # The impact lands on contact. Crossfade out the pause so the
        # whinny begins as Horse rocks back, about 210 ms later.
        hit, neigh, fade = int(.168 * rate), int(.506 * rate), int(.04 * rate)
        for j in range(fade):
            t = j / fade
            raw[hit+j] = raw[hit+j] * (1 - t) + raw[neigh+j] * t
        del raw[hit+fade:neigh+fade]
    if name == 'axe-swing':
        # Roll off microphone rumble below the airy pass before normalizing.
        for _ in range(2):
            low = 0.
            for i, sample in enumerate(raw):
                low += .04 * (sample - low)
                raw[i] -= low
    if loop:
        n = int(rate * loop)
        for j in range(n):
            t = j / n * pi / 2
            raw[-n+j] = raw[-n+j] * cos(t) + raw[j] * sin(t)
        raw = raw[n:]
    else:
        for j in range(68):
            raw[j] *= j / 68
        for j in range(900):
            raw[-1-j] *= j / 900
    factor = 32767 * level / max(abs(n) for n in raw)
    pcm = array('h', (int(v * factor) for v in raw))
    if sys.byteorder == 'big':
        pcm.byteswap()
    with wave.open(str(destination / (name + '.wav')), 'wb') as out:
        out.setparams((1, 2, rate, 0, 'NONE', 'not compressed'))
        out.writeframes(pcm.tobytes())
    print(name, round(len(pcm) / rate, 2), 's')


def encode(path, name, db, filters='', loop=None, rate=44100):
    """Bake a gain change, trim and optional equal-power loop into an MP3."""
    chain = f'[0:a]aresample={rate},aformat=sample_fmts=fltp,volume={db}dB'
    if filters:
        chain += ',' + filters
    if loop:
        seconds, overlap = loop
        # The first phrase fades up under the last, leaving the middle intact.
        chain += (
            f',asplit=3[head][main][tail];'
            f'[head]atrim=end={overlap},asetpts=PTS-STARTPTS,afade=in:d={overlap}:curve=qsin[a];'
            f'[main]atrim=start={overlap}:end={seconds},asetpts=PTS-STARTPTS[b];'
            f'[tail]atrim=start={seconds}:end={seconds+overlap},asetpts=PTS-STARTPTS,'
            f'afade=out:st=0:d={overlap}:curve=qsin[c];'
            f'[c][a]amix=inputs=2:normalize=0:duration=shortest[seam];'
            f'[seam][b]concat=n=2:v=0:a=1'
        )
    target = str(destination / (name + '.mp3'))
    subprocess.run([
        'ffmpeg', '-y', '-nostdin', '-v', 'error', '-i', str(path),
        '-filter_complex', chain + '[out]', '-map', '[out]', '-map_metadata', '-1',
        '-ar', str(rate), '-c:a', 'libmp3lame', '-b:a', '160k' if rate == 44100 else '112k',
        target,
    ], check=True)
    if loop:
        # Including encoder delay or padding would open a gap in the loop.
        data = subprocess.check_output([
            'ffmpeg', '-nostdin', '-v', 'error', '-i', target,
            '-f', 's16le', '-ac', '1', '-ar', str(rate), '-',
        ])
        assert abs(len(data) / 2 - rate * seconds) < 3, (name, len(data) / 2, rate * seconds)
    print(name, 'mono' if name == 'raven' else 'stereo')


cabin_foley.build(folder, destination)
recorder.build(destination)
for name, params in clips.items():
    effect(name, *params)

# The wind and forest drift in and out of sync on successive circuits.
encode(field / 'banff.mp3', 'forest', 29,
       'highpass=f=65,atrim=start=2,asetpts=PTS-STARTPTS', (83.7, 6.4), 32000)
encode(field / 'geyser.mp3', 'gust', 5,
       'highpass=f=64,atrim=start=84,asetpts=PTS-STARTPTS', (61.1, 9.5), 32000)
encode(folder / 'powder.wav', 'powder', 2,
       'atrim=start=0.342,asetpts=PTS-STARTPTS,afade=in:d=0.004,afade=out:st=3.55:d=0.65')

# Individual calls, snowfall and rustles are one-shots. Only the raven is mono.
for name, source, offset, duration, db, fade in [
    ('howl', 'pack', 63, 10.8, 4, 1.04),
    ('chorus', 'pack', 20, 10, 5, 1.13),
    ('december', 'december', 15.7, 10.55, 4, 1.18),
    ('raven', 'raven', 3.75, 3.4, 10, .47),
    ('birds', 'vaud', 17, 10.7, 9, 1.55),
    ('snowfall', 'milan', 1, 11, 20, 1.46),
    ('snowdrift', 'milan', 17.5, 7.1, 21, 1.21),
]:
    encode(
        field / (source + '.mp3'), name, db,
        f'atrim=start={offset}:duration={duration},asetpts=PTS-STARTPTS,highpass=f=110,'
        f'afade=in:d={fade},afade=out:st={duration-fade}:d={fade}', rate=32000,
    )

# Match the six instrumental cues near -19 LUFS without flattening the
# dynamics. The two dusk passages keep their quiet and urgent contrast.
for name, db in {
    'daybreak': 19, 'blue-hour': 2, 'dreams': 16, 'last-stand': -3, 'victory': -3, 'loss': 7,
}.items():
    seam = (75.224, 1.26) if name == 'last-stand' else None
    encode(music / (name + '.wav'), name, db, loop=seam)
