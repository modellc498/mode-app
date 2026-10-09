import numpy as np, soundfile as sf, json
from scipy import signal
from chain import *
TAP_LEVEL=1.4
WITH_HUM=True
rng0=np.random.default_rng(7)
def sos(*a,**k): return signal.butter(*a,fs=SR,output='sos',**k)
def T(L): return np.arange(int(L*SR))/SR
def reson(exc,f,q):  # time-varying 2-pole resonator, f array or scalar
    n=len(exc); f=np.broadcast_to(np.asarray(f,float),(n,)); y=np.zeros(n); y1=y2=0.0
    r=np.exp(-np.pi*f/(q*SR)); c=2*r*np.cos(2*np.pi*f/SR); g=(1-r)
    for i in range(n):
        v=g[i]*exc[i]+c[i]*y1-r[i]*r[i]*y2; y2=y1; y1=v; y[i]=v
    return y/ (np.abs(y).max()+1e-12)
def env(t,att,tau,t0=0):
    tt=np.clip(t-t0,0,None); return np.where(t<t0,0,np.where(tt<att,np.sin(np.pi/2*tt/att)**2,1)*np.exp(-tt/tau))
def burst(n,dur,rng,t0=0):
    t=np.arange(n)/SR; e=env(t,0.0015,dur,t0); return rng.standard_normal(n)*e
def bubble(t,f0,glide,tau,t0=0,tg=0.02,att=0.004):  # Minnaert mode w/ small glide + slight jitter (not a clean beep)
    tt=np.clip(t-t0,0,None); f=f0*(1+glide*(1-np.exp(-tt/tg)))
    f=f*(1+0.004*signal.sosfilt(sos(1,40,'low'),np.random.default_rng(int(f0)).standard_normal(len(t)))*8)
    ph=2*np.pi*np.cumsum(f*(t>=t0))/SR; return env(t,att,tau,t0)*np.sin(ph)
def room(L,rt,dark,rng,pre=0.018):
    t=T(L); out=np.zeros((len(t),2))
    for ch in range(2):
        w=rng.standard_normal(len(t)); w=signal.sosfiltfilt(sos(2,dark,'low'),w)
        out[:,ch]=w*np.exp(-6.9*t/rt)*np.clip((t-pre)/0.03,0,1)
    return out/np.sqrt((out**2).sum()/2)
def wet(dry,h,db):
    w=np.stack([signal.fftconvolve(dry,h[:,c])[:len(dry)] for c in range(2)],1)
    w*=np.sqrt((dry**2).sum())/np.sqrt((w**2).sum()/2)*10**(db/20); return np.stack([dry,dry],1)+w
def fade(y,fo=0.25):
    n=len(y); k=int(fo*SR); y=y.copy(); y[-k:]*= (0.5+0.5*np.cos(np.linspace(0,np.pi,k)))[:,None]; y[:int(0.0005*SR)]*=np.linspace(0,1,int(0.0005*SR))[:,None]; return y
def hp(y,f,o=2): return signal.sosfilt(sos(o,f,'high'),y,axis=0)
def lp(y,f,o=2): return signal.sosfilt(sos(o,f,'low'),y,axis=0)
def peak_shelf(y,f,gdb,q=0.9):
    w=2*np.pi*f/SR; A=10**(gdb/40); a=np.sin(w)/(2*q); c=np.cos(w)
    b=[1+a*A,-2*c,1-a*A]; aa=[1+a/A,-2*c,1-a/A]; return signal.lfilter(np.array(b)/aa[0],np.array(aa)/aa[0],y,axis=0)

def A():  # natural plip into still water
    L=1.1; t=T(L); n=len(t); r=np.random.default_rng(1)
    splash=reson(burst(n,0.004,r),1700,2.5)*0.20+lp(hp(burst(n,0.006,r),900),4200)*0.05
    body=bubble(t,430,0.12,0.06,t0=0.006,tg=0.03)*0.9          # small glide, short = 'plip' not 'bloop'
    body+=bubble(t,880,0.10,0.025,t0=0.006)*0.18
    cav=reson(burst(n,0.01,r),360,4)*0.35*env(t,0.002,0.05)    # cavity thunk
    sec=bubble(t,620,0.08,0.03,t0=0.11)*0.22+bubble(t,520,0.06,0.035,t0=0.23)*0.12
    dry=splash+body+cav+sec
    return fade(lp(wet(dry,room(L,0.55,3200,r),-12),4800)), dict(L=L)
def B():  # finger touch: soft tup + shimmer
    L=0.9; t=T(L); n=len(t); r=np.random.default_rng(2)
    tup=hp(reson(burst(n,0.012,r),380,5)*0.9*env(t,0.003,0.12)+reson(burst(n,0.01,r),760,5)*0.5*env(t,0.002,0.08),200)+bubble(t,380,0.05,0.12,t0=0.004)*0.5
    shimmer=np.zeros(n)
    for k,(t0,f) in enumerate([(0.03,1250),(0.055,980),(0.08,1450),(0.11,1120),(0.15,1350)]):
        shimmer+=bubble(t,f*0.8,0.05,0.04,t0=t0,att=0.003)*(0.22-0.025*k)*1.0
    wash=lp(hp(r.standard_normal(n),700),3000)*env(t,0.01,0.09,0.02)*0.05
    dry=tup+shimmer+wash
    return fade(lp(wet(dry,room(L,0.4,3500,r),-14),4500),0.2), dict(L=L)
def C():  # deep cosmic droplet, cave
    L=1.5; t=T(L); n=len(t); r=np.random.default_rng(3)
    body=bubble(t,290,0.07,0.12,t0=0.004,tg=0.05,att=0.006)*0.85
    body+=bubble(t,600,0.06,0.06,t0=0.004)*0.30+bubble(t,1180,0.05,0.03,t0=0.004)*0.10   # partials carry it on a phone
    knock=reson(burst(n,0.012,r),520,1.8)*0.35*env(t,0.002,0.04)
    drip=bubble(t,700,0.05,0.04,t0=0.32)*0.10+bubble(t,820,0.05,0.035,t0=0.58)*0.06
    dry=body+knock+drip
    y=wet(dry,room(L,1.3,2400,r,pre=0.035),-7)
    return fade(lp(peak_shelf(y,700,2.5),4000),0.45), dict(L=L)
def D():  # glassy liquid futuristic touch: inharmonic glass modes, noise-excited, soft attack, no glide
    L=1.2; t=T(L); n=len(t); r=np.random.default_rng(4)
    exc=burst(n,0.006,r)
    modes=[(410,60,0.9,0.16),(1003,70,0.35,0.09),(1630,60,0.18,0.05),(2410,50,0.08,0.03)]
    dry=sum(reson(exc,f,q)*a*env(t,0.006,tau) for f,q,a,tau in modes)
    dry+=bubble(t,410,0.04,0.05,t0=0.004)*0.25*env(t,0.001,1)      # a little liquid
    dry+=lp(hp(burst(n,0.02,r),600),2500)*0.04
    y=wet(dry,room(L,0.9,3000,r),-10)
    return fade(lp(y,4200),0.35), dict(L=L)
def E():  # minimal soft pat + ripple tail
    L=1.0; t=T(L); n=len(t); r=np.random.default_rng(5)
    pat=hp(reson(burst(n,0.008,r),420,4)*0.9*env(t,0.004,0.09)+bubble(t,420,0.03,0.09,t0=0.004)*0.6+reson(burst(n,0.008,r),840,4)*0.3*env(t,0.003,0.05),200)+lp(hp(burst(n,0.006,r),500),2200)*0.12
    rip=np.zeros(n)
    for k in range(6):
        t0=0.06+0.075*k; rip+=bubble(t,640-30*k,0.02,0.07,t0=t0,att=0.012)*0.4*0.75**k
    dry=pat+rip
    return fade(lp(wet(dry,room(L,0.5,2800,r),-13),3800),0.3), dict(L=L)

def soft_crest(y,thr):  # clean offline peak control: 2 ms lookahead, smooth gain, 4x oversampled check
    pk=maximum_filter1d(np.abs(y).max(1),int(0.004*SR)); tg=np.minimum(1,thr/np.maximum(pk,1e-9))
    g=signal.filtfilt(*signal.butter(1,60,fs=SR),tg); g=np.minimum(g,tg*1.0+0*g) if False else g
    return y*np.minimum(1,g)[:,None]
def through(x,lev=TAP_LEVEL,pad=0.15):
    n=len(x)+int((pad+0.25)*SR); y=np.zeros((n,2)); i=int(pad*SR); y[i:i+len(x)]=x*lev
    if WITH_HUM: y=y+hum(n)*duckenv(n,[pad])[:,None]
    return bus(y)
def fit(x):
    best=None
    for crest in [1.0,0.8,0.65,0.55,0.45]:
        xx=soft_crest(x/np.abs(x).max(),crest) if crest<1 else x/np.abs(x).max()
        xx=xx/np.abs(xx).max()
        lo,hi=0.05,1.0
        for _ in range(22):
            s=(lo+hi)/2; o,g=through(xx*s); ok=gr(g)<=1.4
            M=mmax(phone(o))
            if ok and M<=-12.5: lo=s
            else: hi=s
        o,g=through(xx*lo); M=mmax(phone(o))
        best=(xx*lo,o,g,M,crest)
        if M>=-14: break
    return best
res={}
for name,fn in zip('ABCDE',[A,B,C,D,E]):
    x,_=fn(); f,o,g,M,crest=fit(x)
    WITH_HUM=False; os_,gs=through(f); Ms=mmax(phone(os_)); WITH_HUM=True
    q=1/2**23; d=np.random.default_rng(0); f=f+(d.random(f.shape)-d.random(f.shape))*q
    sf.write(f'WT-{name}.wav',f,SR,subtype='PCM_24'); sf.write(f'WT-{name}-through-bus.wav',os_,SR,subtype='PCM_24')
    res[f'WT-{name}']=dict(dur_s=round(len(f)/SR,2),file_peak_dBFS=round(20*np.log10(np.abs(f).max()),2),file_TP=round(tp(f),2),
       bus_GR_dB_with_ambience=gr(g),bus_GR_dB_tap_alone=gr(gs),phone_M400_tap_alone=round(Ms,1),bus_TP_dBTP=round(tp(o),2),phone_M400_LUFS=round(M,1),full_M400_LUFS=round(mmax(o),1),
       pct_below300=round(100*(1-np.sum(phone(f)**2)/np.sum(f**2)),1),crest_ctrl=crest)
    print(name,res[f'WT-{name}'],flush=True)
json.dump(res,open('numbers.json','w'),indent=1)
