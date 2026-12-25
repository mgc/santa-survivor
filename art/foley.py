"""Create locally cached game effects from the original Sound WAVs.
Run with the included art/sound sources, or pass a source folder.
Only the compact PCM clips go in the shipped game. No generator runs at play time.
"""
from pathlib import Path
from array import array
from math import sin,cos,pi
import wave,sys

project=Path(__file__).resolve().parents[1]
folder=Path(sys.argv[1]) if len(sys.argv)>1 else project / 'art' / 'sound'
# Trim pre-roll, target peak, optional head/tail crossfade for loops.
clips={
    'bell':(.01,.78,0), 'howl':(0,.65,0), 'wrap':(.06,.82,0),
    'strike':(.305,.87,0), 'chop':(.44,.9,0), 'boom':(.314,.92,0),
    'surf':(0,.68,.9), 'growl':(.21,.5,0), 'wisp':(.04,.68,0),
    'wind':(0,.73,1.1),'shot':(0,.83,0),'bow':(.096,.85,0),
    'blade':(.012,.74,0),'sled':(0,.75,.5),'ominous':(.02,.79,0),
}
for name,(start,level,loop) in clips.items():
    with wave.open(str(folder / (name+'.wav')),'rb') as w:
        assert (w.getnchannels(),w.getsampwidth(),w.getframerate())==(2,2,48000)
        samples=array('h', w.readframes(w.getnframes()))
    # 48 kHz stereo to 24 kHz mono with a mild low pass.
    rate=24000
    mono=[samples[i]+samples[i+1] for i in range(int(2*48000*start),len(samples),2)]
    raw=[sum(mono[i-2:i+3]) + 2*mono[i] + mono[i+1]+mono[i-1] for i in range(2,len(mono)-2,2)]
    if loop:
        n=int(rate*loop)
        for j in range(n):
            t=j/n *pi/2
            raw[-n+j]=raw[-n+j]*cos(t)+raw[j]*sin(t)
        raw=raw[n:]
    else:
        for j in range(68):
            raw[j]*=j/68
        for j in range(900):
            raw[-1-j]*=j/900
    factor=32767*level/max(abs(n) for n in raw)
    pcm=array('h',(int(v*factor) for v in raw))
    with wave.open(str(project / 'public' / 'sound' / (name+'.wav')), 'wb') as out:
        out.setparams((1,2,rate,0,'NONE','not compressed'))
        out.writeframes(pcm.tobytes())
    print(name, round(len(pcm)/rate,2), 's')
