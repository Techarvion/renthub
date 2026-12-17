#!/usr/bin/env python3
"""Generate four original, royalty-free ambient loops for Rent Hub listing soundtracks.
Pure stdlib synthesis -> WAV -> ffmpeg mp3. No third-party samples."""
import math, os, struct, subprocess, wave

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'music')
os.makedirs(OUT, exist_ok=True)

def osc(kind, phase):
    s = math.sin(2*math.pi*phase)
    if kind == 'tri':  return 2/math.pi*math.asin(max(-1,min(1,s*0.999)))
    if kind == 'saw':  return 2*(phase%1.0)-1
    if kind == 'soft': return s - (s**3)/6          # rounded sine
    return s

NOTE = {'C':0,'C#':1,'D':2,'D#':3,'E':4,'F':5,'F#':6,'G':7,'G#':8,'A':9,'A#':10,'B':11}
def hz(name):
    # e.g. 'F#3'
    n, o = name[:-1], int(name[-1])
    midi = 12*(o+1) + NOTE[n]
    return 440.0 * 2**((midi-69)/12)

def render(track, bpm, bars, chords, melody, pad_gain=0.22, mel_gain=0.16):
    beat = 60.0/bpm
    bar = beat*4
    dur = bar*bars
    n = int(SR*dur)
    buf = [0.0]*n
    # pad chords (two octaves, slow attack/release)
    for bi, chord in enumerate(chords):
        t0 = bi*bar
        for note in chord:
            for octv, g in ((0,1.0),(1,0.45),(2,0.18)):
                f = hz(note)*2**octv
                ph = 0.0
                for i in range(int(t0*SR), min(n, int((t0+bar*1.05)*SR))):
                    t = i/SR - t0
                    env = min(1.0, t/1.2) * min(1.0, max(0.0,(bar*1.05-t))/1.5)
                    buf[i] += pad_gain*g*env*osc('soft', (f*t + 0.13*octv) % 1.0)
    # melody: plucked notes (decaying) on a pentatonic lane
    for (start, name, length) in melody:
        f = hz(name)
        t0 = start*beat
        ln = length*beat
        for i in range(int(t0*SR), min(n, int((t0+ln)*SR))):
            t = i/SR - t0
            env = math.exp(-t*3.2) * min(1.0, t/0.01)
            buf[i] += mel_gain*env*osc('tri', (f*t) % 1.0)
    # slow tremolo + simple stereo-ish delay
    out = [0.0]*n
    delay = int(0.28*SR)
    for i in range(n):
        v = buf[i] * (0.88 + 0.12*math.sin(2*math.pi*0.13*i/SR))
        out[i] = v + (0.18*out[i-delay] if i >= delay else 0.0)
    # one-pole lowpass to soften
    a = 0.35
    y = 0.0
    for i in range(n):
        y = a*out[i] + (1-a)*y
        out[i] = y
    peak = max(1e-9, max(abs(v) for v in out))
    scale = 0.82/peak
    path = os.path.join(OUT, track + '.wav')
    with wave.open(path, 'w') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(b''.join(struct.pack('<h', int(max(-1,min(1,v*scale))*32767)) for v in out))
    mp3 = os.path.join(OUT, track + '.mp3')
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',path,'-codec:a','libmp3lame','-b:a','128k',mp3], check=True)
    os.remove(path)
    print(track, round(dur,1), 's', os.path.getsize(mp3)//1024, 'KB')

# Golden Hour — warm, lazy afternoon (Fmaj7 -> Cmaj7 -> Am7 -> G)
render('golden-hour', 72, 8,
  [ ['F3','A3','C4','E4'], ['C3','E3','G3','B3'], ['A2','C3','E3','G3'], ['G2','B2','D3','F3'],
    ['F3','A3','C4','E4'], ['C3','E3','G3','B3'], ['A2','C3','E3','G3'], ['G2','B2','D3','F3'] ],
  [(0,'C5',2),(2,'A4',2),(4,'E4',1),(5,'G4',1),(6,'A4',2),
   (8,'E5',2),(10,'C5',2),(12,'G4',1),(13,'A4',1),(14,'C5',2),
   (16,'A4',2),(18,'C5',2),(20,'E5',2),(22,'D5',2),
   (24,'G4',2),(26,'B4',2),(28,'D5',2),(30,'E5',2)])

# City Lights — mellow minor, evening (Am9 -> Fmaj7 -> Cmaj7 -> G6)
render('city-lights', 82, 8,
  [ ['A2','C3','E3','B3'], ['F2','A2','C3','E3'], ['C3','E3','G3','B3'], ['G2','B2','D3','E3'] ]*2,
  [(0,'E5',1.5),(1.5,'C5',1.5),(3,'A4',2),(5,'B4',2),
   (7,'C5',1.5),(8.5,'E5',1.5),(10,'D5',2),(12,'C5',2),(14,'B4',2),
   (16,'A4',1.5),(17.5,'C5',1.5),(19,'E5',2),(21,'G5',2),
   (23,'E5',1.5),(24.5,'D5',1.5),(26,'B4',2),(28,'A4',2)])

# Sunday Morning — bright, easy (C -> G -> Am -> F)
render('sunday-morning', 88, 8,
  [ ['C3','E3','G3','B3'], ['G2','B2','D3','F#3'], ['A2','C3','E3','G3'], ['F2','A2','C3','E3'] ]*2,
  [(0,'G4',1),(1,'E4',1),(2,'C5',2),(4,'B4',1),(5,'D5',1),(6,'G4',2),
   (8,'A4',1),(9,'C5',1),(10,'E5',2),(12,'D5',1),(13,'C5',1),(14,'A4',2),
   (16,'E4',1),(17,'G4',1),(18,'C5',2),(20,'B4',1),(21,'D5',1),(22,'G5',2),
   (24,'F5',1),(25,'E5',1),(26,'D5',2),(28,'C5',2)])

# Coastal Drive — airy, open (D -> A -> Bm -> G)
render('coastal-drive', 76, 8,
  [ ['D3','F#3','A3','C#4'], ['A2','C#3','E3','G#3'], ['B2','D3','F#3','A3'], ['G2','B2','D3','F#3'] ]*2,
  [(0,'D5',2),(2,'A4',2),(4,'F#5',2),(6,'E5',2),
   (8,'C#5',2),(10,'E5',2),(12,'A5',2),(14,'G5',2),
   (16,'F#5',2),(18,'D5',2),(20,'B4',2),(22,'D5',2),
   (24,'G5',2),(26,'B4',2),(28,'D5',2),(30,'F#5',2)])
