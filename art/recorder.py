"""Render public-domain carols for the elf recorder.

The chorus from J. Pierpont, Jingle Bells, arr. G. W. Bemis,
O. Ditson & Co., 1888, p. 109. Public-domain melody transposed for soprano recorder.
https://files.hawaii.gov/dags/archives/M93/M93-17-135_o.pdf#page=112

Good King Wenceslas and The First Nowell, soprano lines from L. Edna Walter,
Christmas Carols (Macmillan, 1922), pp. 13, 20, harmonised by Lucy E. Broadwood.
https://www.gutenberg.org/files/72492/72492-h/72492-h.htm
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


# Each pair is a pitch and its duration. The upper octave is lowercase.
# Wenceslas counts quarters in G (F sharp), Nowell eighths in C.
def line(notes):
    return [(p[0], int(p[1:])) for p in notes.split()]


verse = line('G1 G1 G1 A1  G1 G1 D2  E1 D1 E1 F1')
wenceslas = (verse + line('G2 G2') + verse + line('G2 G1 -1') +
             line('d1 c1 B1 A1  B1 A1 G2  E1 D1 E1 F1  G2 G1 -1') +
             line('D1 D1 E1 F1  G1 G1 A2  d1 c1 B1 A1  G2 c2  G4'))
nowell_verse = line('E1 D1  C3 D1 E1 F1  G4 A1 B1  c2 B2 A2  G4 A1 B1  c2 B2 A2  G2 A2 B2  c2 G2 F2')
nowell = (nowell_verse + line('E2 -2') + nowell_verse + line('E4') +
          line('E1 D1  C3 D1 E1 F1  G4 c1 B1  A4 A2  G6  c2 B2 A2  G2 A2 B2  c2 G2 F2  E4'))


def perform(notes, pulse, seed, *, sharp=False, squeaks=(7, 24, 43), fingers=None, pauses=None):
    # Mistakes belong to a particular performance. Leave the original take
    # untouched so the two new pupils sound like classmates of Jingle Bells.
    fingers = fingers or {}
    pauses = pauses or {}
    rng = Random(seed)
    pitches = dict(C=0, D=2, E=4, F=6 if sharp else 5, G=7, A=9, B=11, c=12, d=14)
    samples = array('f')
    breath = phase = pressure = hiss = 0
    for i, (note, beats) in enumerate(notes):
        # A hesitant start, rushing the repeated notes, then waiting for the fingers.
        beat = pulse + .018*sin(i*1.37) + (.035 if i < 3 else 0)
        length = beats*beat*rng.uniform(.92, 1.08)
        if note == '-':
            samples.extend([0] * int(rate*length))
            continue
        if i in pauses:
            samples.extend([0] * round(rate * pauses[i]))
        gate = length - min(length*.31, rng.uniform(.035, .082))
        semitones = pitches[note]
        hz = 523.251 * 2**((semitones + rng.uniform(-.19, .19))/12)
        volume = rng.uniform(.69, .95)
        scoop = rng.uniform(-.8, .36)
        # A couple of overblown attacks crack into the second register.
        squeak = i in squeaks
        missed = fingers.get(i, 0)
        correction = min(gate * .53, .131)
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
            if missed:
                # A hole left open briefly sounds the wrong note, then the
                # finger lands. A faltering puff separates the two pitches.
                pitch += missed * min(1, max(0, (correction + .012 - t) / .024))
                body *= 1 - .69 * exp(-((t - correction) / .016)**2)
            phase += tau*hz/rate * 2**(pitch/12)
            crack = .93*exp(-((t-.06)/.049)**2) if squeak else 0
            edge = .23 + .32*exp(-t*22) + .12*sin(t*23+i)
            tone = ((1-crack)*sin(phase) + (.14+crack)*sin(2*phase+.4) +
                    edge*sin(3*phase) + .052*sin(4*phase) + .032*sin(5*phase))
            wind = (hiss-breath)*(.14 + .26*exp(-t*43))
            samples.append(volume*(air*wind + body*tone*(.91 + 2*pressure - .16*t/gate)))
    return samples


def squeak():
    # Impact dumps the whole breath through a half-covered hole. The octave
    # splits, bends sharply upwards and collapses into air as the grip slips.
    rng = Random(126)
    samples = array('f')
    phase = hiss = 0
    for j in range(round(rate*.39)):
        t = j/rate
        hiss += .47*(rng.uniform(-1, 1)-hiss)
        hz = 732 + 215*min(t/.072, 1) - 410*(t/.39)**2 + 28*sin(t*87) + 19*hiss
        phase += tau*hz/rate
        split = min(1, max(0, (t-.015)/.013), max(0, (.244-t)/.056))
        envelope = min(1, t/.008, (.39-t)/.181)
        whistle = (1-.89*split)*sin(phase) + (.15+.73*split)*sin(2*phase+.41)
        samples.append(envelope*(whistle+.19*sin(3*phase)+.26*hiss))
    return samples


def build(destination):
    render(destination / 'recorder-squeak.mp3', squeak())
    render(destination / 'recorder.mp3', perform(chorus, .293, 1888))
    render(destination / 'recorder-king.mp3', perform(
        wenceslas, .344, 1922, sharp=True, squeaks=(3, 14, 27, 43),
        fingers={6: 2, 10: -1, 22: 2, 33: -3, 47: -2, 52: 2},
        pauses={6: .16, 13: .19, 27: .13, 48: .22, 54: .12}))
    render(destination / 'recorder-nowell.mp3', perform(
        nowell, .184, 1923, squeaks=(5, 13, 28, 41, 57, 66),
        fingers={2: 2, 9: -1, 18: 2, 32: -2, 44: -2, 60: -2, 69: -1},
        pauses={6: .105, 12: .15, 22: .16, 35: .21, 51: .18, 58: .16, 62: .14}))


def render(path, samples):
    # Short, quiet room reflections leave the tongued attacks distinct.
    for delay, amount in ((.013, .092), (.027, .075), (.046, .044)):
        offset = int(rate*delay)
        for i in range(offset, len(samples)):
            samples[i] += amount*samples[i-offset]
    scale = .78/max(map(abs, samples))
    pcm = array('h', (round(sample*scale*32767) for sample in samples))
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 's16le', '-ar', str(rate),
                    '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '80k',
                    str(path)], input=pcm.tobytes(), check=True)


if __name__ == '__main__':
    build(Path(__file__).resolve().parents[1] / 'public' / 'sound')
