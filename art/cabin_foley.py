"""Build the cabin latch, hinge and six boot contacts. All sources are local."""
from array import array
from math import exp, pi
from pathlib import Path
import sys
import wave

rate = 24000
stride = .45


def read(path):
    with wave.open(str(path), 'rb') as w:
        assert (w.getnchannels(), w.getsampwidth(), w.getframerate()) == (2, 2, 48000)
        pcm = array('h', w.readframes(w.getnframes()))
    if sys.byteorder == 'big':
        pcm.byteswap()
    return [sum(pcm[i:i + 4]) for i in range(0, len(pcm), 4)]


def track(seconds):
    return [0.] * round(rate * seconds)


def mix(dest, source, start, length, gain=1, offset=0, pitch=1, highpass=57, tail=.061):
    at = round(rate * offset)
    width = min(round(length * rate), len(dest) - at)
    cut = 1 - exp(-2 * pi * highpass / rate)
    low = 0.
    clip = []
    for i in range(width):
        t = rate * start + i * pitch
        j = int(t)
        sample = source[j] + (source[j + 1] - source[j]) * (t - j)
        low += cut * (sample - low)
        clip.append((sample - low) * min(1, i / 110, (width - i - 1) / (tail * rate)))
    scale = gain / max(map(abs, clip))
    for i, s in enumerate(clip):
        dest[at + i] += s * scale


def room(samples):
    # Short, progressively softer reflections from timber and quilts.
    low = 0.
    for i in reversed(range(len(samples))):
        low += .36 * (samples[i] - low)
        for delay, gain in ((.026, .23), (.043, .152), (.071, -.126), (.099, .098),
                            (.127, .068), (.164, -.052), (.198, .033)):
            j = i + round(delay * rate)
            if j < len(samples):
                samples[j] += low * gain
    for j in range(810):
        samples[-1 - j] *= j / 810
    return samples


def save(path, samples, level):
    factor = 32767 * level / max(map(abs, samples))
    pcm = array('h', (int(v * factor) for v in samples))
    if sys.byteorder == 'big':
        pcm.byteswap()
    with wave.open(str(path), 'wb') as out:
        out.setparams((1, 2, rate, 0, 'NONE', 'not compressed'))
        out.writeframes(pcm.tobytes())


def build(folder, destination):
    steps = read(folder / 'cabin-steps.wav')
    floor = []
    for start, gain in ((.46, 1), (1.337, .72), (2.294, 1), (3.196, 1),
                        (4.151, 1), (5.071, 1)):
        step = track(stride)
        mix(step, steps, start, .338, gain, pitch=1.08, highpass=119)
        floor.extend(room(step))
    save(destination / 'floor.wav', floor, .77)

    # The latch clicks before the hinge starts to swing. A muffled knock
    # marks the end of its travel as the picture comes back up.
    door = track(1.68)
    latch = read(folder / 'cabin-latch.wav')
    hinge = read(folder / 'cabin-hinge.wav')
    oak = read(folder / 'timber-strain.wav')
    mix(door, latch, .592, .491, .83, 0, .89)
    mix(door, hinge, .27, 1.039, .302, .2, 1.164, 145, .227)
    mix(door, oak, .531, 1.128, .237, .243, 1.33, 98, .201)
    mix(door, steps, 2.268, .35, .492, 1.213, .72)
    mix(door, latch, .779, .296, .233, 1.232, .63)
    save(destination / 'door.wav', room(door), .88)


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[1]
    build(root / 'art' / 'sound', root / 'public' / 'sound')
