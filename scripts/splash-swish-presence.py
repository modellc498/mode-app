import numpy as np, soundfile as sf
from scipy import signal
SR=48000
def proc(x, loop):
    n=len(x); y=np.vstack([x,x,x]) if loop else np.vstack([np.zeros((SR//2,2)),x,np.zeros((SR//2,2))])
    hp=signal.butter(2,220,'hp',fs=SR,output='sos'); body=signal.sosfiltfilt(hp,y,axis=0)
    band=signal.sosfiltfilt(signal.butter(2,[250,900],'bp',fs=SR,output='sos'),y,axis=0)
    rms=np.sqrt(np.mean(band**2))+1e-9
    ex=np.tanh(band/rms*1.6)  # harmonics of the slosh itself
    ex=signal.sosfiltfilt(signal.butter(3,[900,3200],'bp',fs=SR,output='sos'),ex,axis=0)
    ex=ex/ (np.sqrt(np.mean(ex**2))+1e-9) * np.sqrt(np.mean(body**2)) * 10**(-6/20)
    out=body+ex*np.sqrt(np.mean(band**2,axis=1,keepdims=True)/rms**2)**0.5  # follow the slosh's own envelope
    # presence peak +3 dB @ 1.2 kHz is folded in via the exciter; gentle shelf down above 4 kHz
    out=signal.sosfiltfilt(signal.butter(2,4500,'lp',fs=SR,output='sos'),out,axis=0)
    # gentle peak leveling (lower the crest factor so it reads louder on a phone without pushing the bus limiter)
    pk=np.max(np.abs(out),1); env=np.zeros_like(pk); v=0.0; ka=1-np.exp(-1/(0.003*SR)); kr=1-np.exp(-1/(0.12*SR))
    for i,p in enumerate(pk): v+=(p-v)*(ka if p>v else kr); env[i]=v
    thr=np.percentile(env,35); g=np.where(env>thr,(env/thr)**(-0.75),1.0)
    out=out*g[:,None]
    out=out[n:2*n] if loop else out[SR//2:SR//2+n]
    return out
src='public/'  # run from the repo root on the ORIGINAL build 31 files (git show 326e0b4:public/splash-swish.wav)
for f,loop in [('splash-swish.wav',True),('splash-swish-tails.wav',False)]:
    x,sr=sf.read(src+f,always_2d=True); assert sr==SR
    y=proc(x,loop)
    pk=np.max(np.abs(signal.resample_poly(y,4,1,axis=0)))
    y=y*10**(-1.5/20)/pk
    sf.write(f'enh-{f}',y,SR,subtype='PCM_24')
    fr,P=signal.welch(y.mean(1),SR,nperseg=8192); tot=P.sum()
    print(f, 'tp', round(20*np.log10(np.max(np.abs(signal.resample_poly(y,4,1,axis=0)))),2), ['%d-%d:%.1f%%'%(a,b,100*P[(fr>=a)&(fr<b)].sum()/tot) for a,b in [(0,150),(150,300),(300,700),(700,1400),(1400,3000),(3000,6000),(6000,24000)]])
    if loop: print(' seam jump', np.abs(y[0]-y[-1]).max(), 'typical step', np.abs(np.diff(y,axis=0)).mean())
