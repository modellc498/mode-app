import numpy as np, soundfile as sf
from scipy import signal
from chain import *
def sos(*a,**k): return signal.butter(*a,fs=SR,output='sos',**k)
rng=np.random.default_rng(404)
def ir(L=1.6,rt=1.0,pre=0.02,cut=3000):
    n=int(L*SR); t=np.arange(n)/SR; h=np.zeros((n,2))
    for c in range(2):
        w=rng.standard_normal(n); w=signal.sosfiltfilt(sos(2,cut,'low'),w); w=signal.sosfiltfilt(sos(2,120,'high'),w)
        h[:,c]=w*np.exp(-6.9*t/rt)*np.clip((t-pre)/0.015,0,1)
    return h/np.sqrt((h**2).sum()/2)
H=ir()
def addrev(x,wet_db=-23,circular=False):
    n=len(x); y=np.zeros_like(x)
    for c in range(2):
        if circular:
            hc=np.zeros(n); k=min(n,len(H)); hc[:k]=H[:k,c]; y[:,c]=np.fft.irfft(np.fft.rfft(x[:,c])*np.fft.rfft(hc),n)
        else: y[:,c]=signal.fftconvolve(x[:,c],H[:,c])[:n]
    y*=np.sqrt((x**2).sum())/np.sqrt((y**2).sum())*10**(wet_db/20); return x+y
D='HW4/'; seg=int(1.6*SR)
tap=rd(D+'splash-water-wtc.wav'); pk0=np.abs(tap).max()
parts=[]
for k in range(4):
    z=addrev(tap[k*seg:(k+1)*seg]); fo=int(0.3*SR); z[-fo:]*=(0.5+0.5*np.cos(np.linspace(0,np.pi,fo)))[:,None]; parts.append(z)
tap=np.concatenate(parts); tap*=pk0/np.abs(tap).max()
lp=rd(D+'splash-move-soft.wav'); n=len(lp); pk1=np.abs(lp).max()
lpr=addrev(lp,circular=True)
# cosmic air bed: soft band-limited noise 120-500 Hz, slow swell (integer cycles -> seamless), -21 dB under the loop
fr=np.fft.rfftfreq(n,1/SR); air=np.zeros_like(lp)
for c in range(2):
    W=np.fft.rfft(rng.standard_normal(n)); W*=1/np.sqrt(1+(120/np.maximum(fr,1))**4)/np.sqrt(1+(fr/500)**4); air[:,c]=np.fft.irfft(W,n)
t=np.arange(n)/SR; air*=(0.75+0.25*np.sin(2*np.pi*t/(n/SR)))[:,None]
air*=np.sqrt((lpr**2).mean())/np.sqrt((air**2).mean())*10**(-29/20)
lpf=lpr+air; lpf*=pk1/np.abs(lpf).max()
tl=rd(D+'splash-move-tails.wav'); pk2=np.abs(tl).max(); sg=int(2.4*SR); tp_=[]
for k in range(4):
    z=addrev(tl[k*sg:(k+1)*sg]); z[-int(0.4*SR):]*=np.linspace(1,0,int(0.4*SR))[:,None]; tp_.append(z)
tl=np.concatenate(tp_); tl*=pk2/np.abs(tl).max()
for nm,x in [('splash-water-wtc.wav',tap),('splash-move-soft.wav',lpf),('splash-move-dense.wav',lpf),('splash-move-tails.wav',tl)]:
    sf.write('HW4F2/'+nm,x,SR,subtype='PCM_24')
open('HW4F2/MX','w').write(open(D+'MX').read())
print('ok', [round(tp(x),2) for x in (tap,lpf,tl)])
