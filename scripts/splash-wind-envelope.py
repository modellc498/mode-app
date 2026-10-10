# Wind32: GH5-B wind envelope table for src/lib/splash-wind.ts (prints the table; writes env.json + env.b64 here).
# python3 scripts/splash-wind-envelope.py   (needs numpy, scipy, soundfile)
import numpy as np, soundfile as sf, scipy.signal as ss, json
x, sr = sf.read('public/splash-hum.wav')
m = x.mean(1); N = len(m); L = N/sr
sos = ss.butter(4, [300, 4000], 'bandpass', fs=sr, output='sos')
# circular filtering: tile 3x, take middle
y = ss.sosfiltfilt(sos, np.tile(m, 3))[N:2*N]
RATE = 40; n = int(round(L*RATE))
p = y*y
# circular gaussian smoothing of power (sigma 60 ms) then sample
sig = int(0.06*sr); k = np.exp(-0.5*(np.arange(-4*sig, 4*sig+1)/sig)**2); k/=k.sum()
pt = np.convolve(np.tile(p,3), k, 'same')[N:2*N]
idx = (np.arange(n)/n*N).astype(int)
db = 10*np.log10(pt[idx]+1e-12)
lo, hi = np.percentile(db, 5), np.percentile(db, 97)
e = np.clip((db-lo)/(hi-lo), 0, 1)
# second circular smoothing in table domain (sigma ~2 samples = 50ms)
kk = np.exp(-0.5*(np.arange(-6,7)/2.0)**2); kk/=kk.sum()
e = np.convolve(np.tile(e,3), kk, 'same')[n:2*n]
e = np.clip(e,0,1)**1.3
print('len', L, 'n', n, 'db range', db.min(), db.max(), 'p5', lo, 'p97', hi)
print(' '.join(f'{v:.2f}' for v in e))
json.dump({'rate': RATE, 'loop': L, 'n': n, 'env': [round(float(v),3) for v in e], 'db':[round(float(v),2) for v in db]}, open('env.json','w'))
# byte table
q = np.round(e*255).astype(int)
open('env.b64','w').write(__import__('base64').b64encode(bytes(q.tolist())).decode())
