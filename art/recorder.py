"""Render the chorus from J. Pierpont, Jingle Bells, arr. G. W. Bemis,
O. Ditson & Co., 1888, p. 109. Public-domain melody transposed for soprano recorder.
https://files.hawaii.gov/dags/archives/M93/M93-17-135_o.pdf#page=112
"""
from array import array
from math import exp, sin, tau
from pathlib import Path
from random import Random
import subprocess

rate = 24000
# Durations in eighths. The pauses let the player catch their breath.
opening = [('E', 1), ('E', 1), ('E', 2)] * 2 + [
    ('E', 1), ('G', 1), ('C', 1.5), ('D', .5), ('E', 3), ('-', 1)]
reply = [('F', 1), ('F', 1), ('F', 1.5), ('F', .5), ('F', 1),
         ('E', 1), ('E', 1), ('E', .5), ('E', .5)]
chorus = (opening + reply + [('E', 1), ('D', 1), ('D', 1), ('C', 1), ('D', 1), ('G', 3)] +
          opening + reply + [('G', 1), ('G', 1), ('F', 1), ('D', 1), ('C', 3), ('-', 1)])


def perform():
    rng = Random(1888)
    samples = array('f')
    breath = phase = pressure = hiss = 0
    for i, (note, beats) in enumerate(chorus):
        # A hesitant start, rushing the repeated notes, then waiting for the fingers.
        beat = .293 + .018*sin(i*1.37) + (.035 if i < 3 else 0)
        length = beats*beat*rng.uniform(.92, 1.08)
        if note == '-':
            samples.extend([0] * int(rate*length))
            continue
        gate = length - min(length*.31, rng.uniform(.035, .082))
        semitones = dict(C=0, D=2, E=4, F=5, G=7)[note]
        hz = 523.251 * 2**((semitones + rng.uniform(-.19, .19))/12)
        volume = rng.uniform(.69, .95)
        scoop = rng.uniform(-.8, .36)
        # A couple of overblown attacks crack into the second register.
        squeak = i in (7, 24, 43)
        for j in range(round(rate*length)):
            t = j / rate
            noise = rng.uniform(-1, 1)
            hiss += .42*(noise-hiss)
            breath += .11*(hiss-breath)
            pressure += .003*(breath-pressure)
            air = min(1, t/.009, max(0, (gate+.029-t)/.051))
            body = min(1, max(0, (t-.007)/.019), max(0, (gate-t)/.029))
            wobble = .092*sin(31*t+i) + .043*sin(49*t) + 1.8*pressure
            pitch = scoop*exp(-t*36) + wobble - .31*(t/gate)**3
            phase += tau*hz/rate * 2**(pitch/12)
            crack = .93*exp(-((t-.06)/.049)**2) if squeak else 0
            edge = .23 + .32*exp(-t*22) + .12*sin(t*23+i)
            tone = ((1-crack)*sin(phase) + (.14+crack)*sin(2*phase+.4) +
                    edge*sin(3*phase) + .052*sin(4*phase) + .032*sin(5*phase))
            wind = (hiss-breath)*(.14 + .26*exp(-t*43))
            samples.append(volume*(air*wind + body*tone*(.91 + 2*pressure - .16*t/gate)))
    return samples


def build(destination):
    samples = perform()
    # Short, quiet room reflections leave the tongued attacks distinct.
    for delay, amount in ((.013, .092), (.027, .075), (.046, .044)):
        offset = int(rate*delay)
        for i in range(offset, len(samples)):
            samples[i] += amount*samples[i-offset]
    scale = .78/max(map(abs, samples))
    pcm = array('h', (round(sample*scale*32767) for sample in samples))
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 's16le', '-ar', str(rate),
                    '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '80k',
                    str(destination / 'recorder.mp3')], input=pcm.tobytes(), check=True)


if __name__ == '__main__':
    build(Path(__file__).resolve().parents[1] / 'public' / 'sound')
