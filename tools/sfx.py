"""Cuts, cleans and joins the sound effects into public/sfx/road.mp3 and prints where each one lies.
usage: python sfx.py <folder with the recordings> <out.mp3>. Sources and licences: src/assets/CREDITS.md"""
import subprocess, sys, numpy as np
from scipy.signal import butter, sosfilt, sosfiltfilt, iirpeak, lfilter
R = 32000; D, OUT = sys.argv[1:3]; rnd = np.random.default_rng(7)
def load(f, a=0, b=None): x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{D}/{f}', '-ac', '1', '-ar', str(R), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).astype(float); return x[int(a * R):None if b is None else int(b * R)]
def band(x, lo=None, hi=None, n=4):
    if lo: x = sosfilt(butter(n, lo, 'highpass', fs=R, output='sos'), x)
    if hi: x = sosfilt(butter(n, hi, 'lowpass', fs=R, output='sos'), x)
    return x
def fade(x, a, b): x = x.copy(); n, m = int(a * R), int(b * R); x[:n] *= np.sin(np.linspace(0, np.pi / 2, n)) ** 2; x[len(x) - m:] *= np.cos(np.linspace(0, np.pi / 2, m)) ** 2; return x
def peak(x, v): return x / np.abs(x).max() * v
def rms(x, db): return np.tanh(x / np.sqrt(np.mean(x ** 2)) * 10 ** (db / 20) * 1.02)
def rate(x, k): n = int(len(x) / k); return np.interp(np.arange(n) * k, np.arange(len(x)), x)
def loop(x, secs, cross=.35): n, c = int(secs * R), int(cross * R); y = x[:n].copy(); w = np.linspace(0, np.pi / 2, c); y[:c] = y[:c] * np.sin(w) + x[n:n + c] * np.cos(w); return y
def noise(s): return rnd.standard_normal(int(s * R))
def t_(s): return np.arange(int(s * R)) / R
def mix(*l): n = max(len(x) for x in l); return sum(np.pad(x, (0, n - len(x))) for x in l)
def smooth(s, hz): k = max(2, int(s * hz) + 2); return np.interp(np.arange(int(s * R)) / R * hz, np.arange(k), rnd.random(k))
O = {}  # name: (sound, loops?, mark)
G = 'gatve_Varniu_2.ogg'
for name, a, b in (('pass1', 15.6, 19.4), ('pass2', 9, 13.4), ('pass3', 28, 32.5)):
    x = band(load(G), 55, 9000); e = np.sqrt(np.convolve(x[int(a * R):int(b * R)] ** 2, np.ones(R // 4) / (R // 4), 'same')); m = a + e.argmax() / R; O[name] = (peak(np.tanh(fade(x[int((m - 1.9) * R):int((m + 1.9) * R)], 1.1, 1.3) * 1.6), .85), False, 1.9)
O['street'] = (rms(loop(band(load(G, 35.5, 45), 90, 6000), 6, .8), -21), True, 0)
O['engine'] = (rms(loop(band(load('x_car_sound_effects_pack/Car_Engine_Loop.ogg'), 45, 5000), 2.5), -17), True, 0)
h = band(load('x_car_sound_effects_pack/Car_Horn.ogg'), 180, 9000); h = peak(h, 1); on, A = int(.066 * R), int(.092 * R)
e = np.sqrt(np.convolve(h ** 2, np.ones(500) / 500, 'same')); z = int(.19 * R); g = np.where(np.arange(len(h)) < z, np.median(e[A:z]) / np.maximum(e, e.max() * .05), np.median(e[A:z]) / e[z]); h = np.tanh(h * g * 1.2) # level: only the tone, not its beat
lag = max(range(int(.045 * R), int(.075 * R)), key=lambda k: np.corrcoef(h[A:A + 1400], h[A + k:A + k + 1400])[0, 1]) # a whole number of waves
def honk(k, long): # the steady part repeats wave on wave, so the tone holds without a wobble
    c = 420; w = np.linspace(0, 1, c); seg = h[A:A + lag].copy(); seg[:c] = seg[:c] * w + h[A + lag:A + lag + c] * (1 - w); n = max(0, round((long * R - (A - on)) / lag))
    return rate(fade(np.concatenate([h[on:A + (lag if n else 0)], *[seg] * n, h[A + lag if n else A:int(.45 * R)]]), .006, .06), k)
def at(s, x): return np.concatenate([np.zeros(int(s * R)), x])
O['horn'] = (peak(np.tanh(mix(honk(1, .12), at(.30, honk(1, .52))) * 1.3), .8), False, 0)
O['truckhorn'] = (peak(np.tanh(mix(honk(.52, .42), honk(.655, .53) * .8, honk(.78, .62) * .45) * 1.2), .85), False, 0)
O['beep'] = (peak(mix(honk(1.42, .10), at(.21, honk(1.42, .10)), at(.42, honk(1.42, .24))), .7), False, 0)
def ding(f, s=1.3): t = t_(s); return sum(v * np.sin(2 * np.pi * f * k * t + k) * np.exp(-t * q) for k, v, q in ((1, .7, 3.2), (2.02, .5, 5), (2.76, .42, 7), (4.1, .3, 11), (5.4, .2, 16), (8.2, .12, 30))) * np.minimum(1, t * 900)
O['bell'] = (peak(mix(ding(1180), at(.17, ding(1180)), at(.62, ding(1180)), at(.79, ding(1180))), .7), False, 0)
# Wheels on asphalt: a rolling ball for the rumble, hard wheels and tyres for the roar, and the grain of the road.
b1 = np.tanh(band(load('x_qubodup-bowling-roll/qubodup-bowling-roll/qubodup-bowling_roll-nofadeout.ogg', .75, 3.45), 60, 2600) * 1.1); b2 = band(np.tile(load('x_sfx_loops/rolling.ogg'), 3), 120, 4000)[:len(b1)]; g = band(noise(len(b1) / R), 1200, 6500) * (.6 + .8 * smooth(len(b1) / R, 34)[:len(b1)])
own = np.random.default_rng(11)
def grains(x, a, b, s, size=.17): # a few steady moments of a recording, overlapped at random into as much as is needed
    n = int(size * R); w = np.sin(np.linspace(0, np.pi, n)) ** 2; out = np.zeros(int(s * R) + n)
    for i in range(0, len(out) - n, n // 4):
        k = int(own.uniform(a * R, b * R - n)); g = x[k:k + n]; out[i:i + n] += g / (g.std() + 1e-9) * w
    return out[n // 2:n // 2 + int(s * R)]
def even(x): return x / x.std()
S = 4.4; hard = even(band(grains(band(load('office-chair-roll.wav'), 150), .9, 1.85, S), 300, 9000)); tyre = even(band(grains(band(load(G), 200), 9.6, 12, S), 450, 8000)) # hard wheels on a floor, tyres on asphalt
n = own.standard_normal(int(S * R)); u = own.random(len(n)); stones = even(band(np.where(u < 260 / R, own.standard_normal(len(n)) * 30, 0) + n * .25, 900, 7000)) # the grain of the road
low = np.tile(loop(b1 / b1.std() * .75 + b2 / b2.std() * .55 + g / g.std() * .34, 2.3), 2)[:len(n)]
O['roll'] = (rms(loop(hard * .8 + tyre * .75 + stones * .5 + even(low) * .55, 4, .35), -15), True, 0)
def knock(): # a wheel over a seam: urethane, truck and deck
    t = t_(.16); return sum(v * np.sin(2 * np.pi * f * t + f) * np.exp(-t * q) for f, q, v in ((205, 34, .8), (430, 48, .9), (910, 70, .7), (1730, 95, .5), (2950, 130, .3))) * np.minimum(1, t * 4000) + band(own.standard_normal(int(.16 * R)), 1500, 8000)[:len(t)] * np.exp(-t * 210) * .5
O['seam'] = (peak(fade(knock(), .0005, .03), .8), False, 0)
# Urethane sliding sideways: a few wandering resonances that stick and slip.
def slide(s):
    out = np.zeros(int(s * R)); n = noise(s); B = 256
    for f0, wob, q, v in ((610, 70, 9, 1), (1040, 130, 12, .8), (1720, 240, 9, .55), (2900, 500, 5, .4)):
        f = f0 + (smooth(s, 16) - .5) * 2 * wob; zi = np.zeros(2)
        for i in range(0, len(n), B): b_, a_ = iirpeak(f[i], q, fs=R); y, zi = lfilter(b_, a_, n[i:i + B], zi=zi); out[i:i + B] += y * v * q ** .5
    return out * (.55 + .75 * smooth(s, 27)[:len(out)]) + band(n, 2600, 9000) * .22
O['skid'] = (rms(loop(slide(2.1), 1.6), -17), True, 0)
def scuff(): t = t_(.34); return band(noise(.34), 260, 3800) * np.minimum(1, t / .035) * np.exp(-np.maximum(0, t - .05) * 15) * (.5 + smooth(.34, 90)[:len(t)])
O['push'] = (peak(scuff() + band(noise(.34), 70, 240) * np.exp(-t_(.34) * 26) * 1.5, .75), False, 0)
# Nitro: a rocket motor. Ignition with a deep thump and escaping gas, then the steady burn.
L = 'x_launch/launch/launch.wav'; burn = band(load(L, 2.6, 5.4), 90, 9000); rock = load('rocket_engine.001.wav', .5, 3.3); n = len(burn); air = band(noise(n / R), 1500, 5200) * (.7 + .5 * smooth(n / R, 12)[:n])
O['nitro'] = (rms(loop(burn / burn.std() * .8 + rock[:n] / rock.std() * .62 + air / air.std() * .42, 2.2), -14), True, 0)
s0 = load(L, 1.72, 3.6); k = np.cumsum(np.linspace(.72, 1.5, int(1.35 * R))); s0 = np.interp(k, np.arange(len(s0)), s0); t = t_(1.35); s0 = band(s0, 70, 9500) * np.minimum(1, t / .006) * np.exp(-t * 2.1); boom = np.sin(2 * np.pi * np.cumsum(46 + 95 * np.exp(-t * 11)) / R) * np.exp(-t * 5.2); gas = band(noise(1.35), 3200, 11000) * np.exp(-t * 7) * np.minimum(1, t / .004)
O['ignite'] = (fade(peak(np.tanh(s0 / np.abs(s0).max() * 1.5 + boom * 1.0 + gas * .30), .95), .002, .3), False, 0)
t = t_(.8); O['vent'] = (fade(peak(sum(band(noise(.8), a, b) * np.exp(-t * q) * v for a, b, q, v in ((2500, 9000, 7, .7), (700, 2600, 5, .8), (160, 700, 8, .8))) * np.minimum(1, t / .01), .6), .004, .3), False, 0)
O['gull1'] = (peak(fade(band(load('Seagull_Ambient_1.wav'), 900, 9000, 6), .05, .3), .6), False, 0)
O['gull2'] = (peak(fade(band(load('Seagull_Ambient_5.wav'), 1100, 9000, 6), .05, .25), .6), False, 0)
O['gull3'] = (peak(fade(band(load('Seagull_Ambient_2.wav'), 900, 9000, 6), .05, .25), .6), False, 0)
e = fade(band(load('x_pla1554alaska-ccby-gpl-eagle/pla1554alaska-ccby-gpl-eagle/eagle2.flac'), 900, 8000), .02, .1); e = np.pad(e, (0, int(1.7 * R))); y = e.copy()
for d, v in ((.31, .30), (.67, .19), (1.12, .11)): i = int(d * R); y[i:] += band(e, None, 3200, 2)[:-i] * v
O['eagle'] = (peak(fade(y, .01, .5), .6), False, 0)
def wings(): # five birds leaving at once
    s = 1.7; t = t_(s); y = np.zeros(len(t))
    for i in range(6):
        hz, dly = 8.5 + rnd.random() * 4, rnd.random() * .3; ph = (t - dly) * hz; y += band(noise(s), 380 + i * 60, 3400) * np.where(t > dly, np.exp(-((ph % 1) - .18) ** 2 / .012), 0) * np.exp(-np.maximum(0, t - dly) * (1.7 + rnd.random()))
    return y
O['wings'] = (fade(peak(wings(), .7), .01, .4), False, 0)
P, out, pos, table = .16, [], 0., []
for name, (x, loops, mark) in O.items():
    pre, post = int(P * R), int(P * R); body = np.concatenate([x[-pre:], x, x[:post]]) if loops else np.concatenate([np.zeros(pre), x, np.zeros(post)])
    table.append(f"{name}: [{pos + P:.4f}, {len(x) / R:.4f}{f', {mark}' if mark else ''}]"); out.append(body); pos += len(body) / R
y = np.concatenate(out); assert np.abs(y).max() <= 1.001, np.abs(y).max()
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(R), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '80k', OUT], input=np.clip(y, -1, 1).astype(np.float32).tobytes(), check=True)
print(f'{pos:.1f} s'); print(',\n'.join(table))
