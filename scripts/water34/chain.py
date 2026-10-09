import numpy as np, soundfile as sf, pyloudnorm as pyln
from scipy import signal
from scipy.ndimage import maximum_filter1d
SR=48000; P='/workspace/mode-ship-33/public/'
def rd(f):
    x,sr=sf.read(f,always_2d=True); assert sr==SR; return x if x.shape[1]==2 else np.repeat(x,2,1)
def rbj(kind,f,q,gdb=0):
    w=2*np.pi*f/SR; a=np.sin(w)/(2*q); c=np.cos(w); A=10**(gdb/40)
    if kind=='lp': b=[(1-c)/2,1-c,(1-c)/2]; aa=[1+a,-2*c,1-a]
    if kind=='ls':
        sA=2*np.sqrt(A)*a
        b=[A*((A+1)-(A-1)*c+sA),2*A*((A-1)-(A+1)*c),A*((A+1)-(A-1)*c-sA)]; aa=[(A+1)+(A-1)*c+sA,-2*((A-1)+(A+1)*c),(A+1)+(A-1)*c-sA]
    return np.array(b)/aa[0], np.array(aa)/aa[0]
def limiter(x, ceil_db=-1.5, la=0.005, rel=0.16):
    ceil=10**(ceil_db/20); n=int(la*SR); pk=np.max(np.abs(x),1)
    mx=maximum_filter1d(pk,n+1,origin=-(n//2))
    tgt=np.minimum(1,ceil/np.maximum(mx,1e-9)); g=np.empty_like(tgt); v=1.0; att=np.exp(-1/(n/4)); r=np.exp(-1/(rel*SR))
    for i,t in enumerate(tgt): v = t+(v-t)*(att if t<v else r); g[i]=v
    d=np.vstack([np.zeros((n,2)),x[:-n]]); return np.clip(d*g[:,None],-0.98,0.98), g
def pre(x):
    x=x*0.5; x=signal.sosfilt(signal.butter(4,90,'hp',fs=SR,output='sos'),x,axis=0)
    b,a=rbj('lp',7500,0.5); x=signal.lfilter(b,a,x,axis=0); return x*2.0
def bus(x): return limiter(pre(x))
def hum(n):
    h=rd(P+'splash-hum.wav'); h=np.tile(h,(n//len(h)+2,1))[int(1.3*SR):int(1.3*SR)+n]
    b,a=rbj('ls',220,0.707,-9); return signal.lfilter(b,a,h,axis=0)*1.78
def duckenv(n,taps,hold=0.45):
    g=np.ones(n); t=np.arange(n)/SR; v=1.0
    tg=np.ones(n)
    for t0 in taps: tg[(t>=t0)&(t<t0+hold)]=0.5
    out=np.empty(n); kd=1-np.exp(-1/(0.012*SR)); ku=1-np.exp(-1/(0.2*SR))
    for i in range(n): v+=(tg[i]-v)*(kd if tg[i]<v else ku); out[i]=v
    return out
def phone(x): return signal.sosfilt(signal.butter(4,300,'hp',fs=SR,output='sos'),x,axis=0)
def mmax(x,win=0.4):
    m=pyln.Meter(SR,block_size=win); W=int(win*SR)
    if len(x)<W+1: x=np.pad(x,((0,W+1-len(x)),(0,0)))
    return max(m.integrated_loudness(x[i:i+W]) for i in range(0,len(x)-W+1,int(0.02*SR)))
def tp(x): return float(20*np.log10(np.abs(signal.resample_poly(x,4,1,axis=0)).max()+1e-12))
def gr(g): return round(float(-20*np.log10(g.min())),2)
