import numpy as np, soundfile as sf, os
from scipy import signal
S=96000
def sos(*a,**k): return signal.butter(*a,fs=S,output='sos',**k)
def rdw(f):
    x,sr=sf.read(f,always_2d=True)
    if x.shape[1]==1: x=np.repeat(x,2,1)
    if sr!=S: x=signal.resample_poly(x,S//1000*1, sr//1000*1 if sr%1000==0 else 1,axis=0) if sr==48000 else signal.resample_poly(x,320,147,axis=0)
    return x
def hp(x,f,o=2): return signal.sosfiltfilt(sos(o,f,'high'),x,axis=0)
def lp(x,f,o=2): return signal.sosfiltfilt(sos(o,f,'low'),x,axis=0)
def peq(x,f,g,q=1.0):
    w=2*np.pi*f/S; A=10**(g/40); a=np.sin(w)/(2*q); c=np.cos(w)
    b=[1+a*A,-2*c,1-a*A]; aa=[1+a/A,-2*c,1-a/A]; return signal.lfilter(np.array(b)/aa[0],np.array(aa)/aa[0],x,axis=0)
def hshelf(x,f,g):
    return x+ (10**(g/20)-1)*hp(x,f,1)
def rms(x): return np.sqrt(np.mean(x**2))+1e-12
VAR=os.environ.get('VAR','R1'); REAL,COS={'R1':(1.0,0.3),'R2':(0.75,0.75)}[VAR]
rng=np.random.default_rng(11)
# room: approved short dark room, 1.0 s, -23 dB, 20 ms pre, 3 kHz cut
def ir(L=1.4):
    n=int(L*S); t=np.arange(n)/S; h=np.zeros((n,2))
    for c in range(2):
        w=lp(hp(rng.standard_normal(n),120),3000); h[:,c]=w*np.exp(-6.9*t/1.0)*np.clip((t-0.02)/0.015,0,1)
    return h/np.sqrt((h**2).sum()/2)
H=ir()
def room(x,wet=-23,circ=False):
    n=len(x); y=np.zeros_like(x)
    for c in range(2):
        if circ:
            hc=np.zeros(n); k=min(n,len(H)); hc[:k]=H[:k,c]; y[:,c]=np.fft.irfft(np.fft.rfft(x[:,c])*np.fft.rfft(hc),n)
        else: y[:,c]=signal.fftconvolve(x[:,c],H[:,c])[:n]
    return x+y*np.sqrt((x**2).sum()/(y**2).sum())*10**(wet/20)
def deartifact(x):
    # tame the synthetic 135/223 Hz tones (gentle dips, not notches), smooth codec swirl above 2.5 kHz
    x=peq(x,135,-5,4); x=peq(x,223,-5,4); x=lp(x,2500,2); return x
def bubble(n,f0,tau,t0,glide=0.08,amp=1.0):
    t=np.arange(n)/S; tt=np.clip(t-t0,0,None); on=t>=t0
    f=f0*(1+glide*(1-np.exp(-tt/0.03))); ph=2*np.pi*np.cumsum(f*on)/S
    e=(1-np.exp(-tt/0.0015))*np.exp(-tt/tau)*on; return amp*e*np.sin(ph)
def reson(exc,f,q):
    w=2*np.pi*f/S; r=np.exp(-w/(2*q)); return signal.lfilter([1-r],[1,-2*r*np.cos(w),r*r],exc)
from scipy.ndimage import maximum_filter1d
def level(out,crest=10,circ=True):
    n=len(out); r=rms(out); thr=r*10**(crest/20)
    x3=np.concatenate([out,out,out]) if circ else np.concatenate([np.zeros_like(out),out,np.zeros_like(out)])
    pk=maximum_filter1d(np.abs(x3).max(1),int(0.006*S)); tg=np.minimum(1,thr/np.maximum(pk,1e-9))
    bb,aa=signal.butter(1,40,fs=S); g=signal.filtfilt(bb,aa,tg)
    for _ in range(3): g=np.minimum(g,signal.filtfilt(bb,aa,np.minimum(g,tg)))
    return (x3*g[:,None])[n:2*n]
def phl(x): return rms(hp(x[:int(0.4*S)],300,4))
# ---------- real sources ----------
bath=rdw('real/Bathtub_water_splashes.wav'); chort=rdw('real/Water_bubbles_chortling.wav'); slosh=rdw('real/Water_sloshing_in_a_small_bottle.wav')
def onsets(x,k=8,minsep=0.4):
    m=x.mean(1); e=np.sqrt(signal.convolve(m**2,np.ones(480)/480,'same'))[::480]
    base=np.array([np.median(e[max(0,i-40):i]) if i else e[0] for i in range(len(e))]); sc=e/(base+1e-9); sc[:5]=0; sc[-200:]=0
    out=[]
    for i in np.argsort(sc)[::-1]:
        if all(abs(i-j)*480/S>minsep for j in out): out.append(i)
        if len(out)==k: break
    return [i*480 for i in out]
bo=onsets(bath); co=onsets(chort,8,0.6)
hw=rdw('HW4/splash-water-wtc.wav'); hws=int(1.6*S)
seg=int(1.6*S); parts=[]
for v in range(4):
    n=seg; t=np.arange(n)/S
    sp=bath[max(0,bo[v]-int(0.004*S)):][:int(0.6*S)].copy(); sp=hp(sp,150); sp=hshelf(sp,4000,-4); sp=lp(sp,8000,4)
    sp*=np.exp(-np.arange(len(sp))/S/0.15)[:,None]; spl=np.zeros((n,2)); spl[:len(sp)]=sp/rms(sp)
    f0=[340,300,380,320][v]
    exc=rng.standard_normal(n)*np.exp(-t/0.004)*(1-np.exp(-t/0.0007))
    cav=reson(exc,f0*0.8,6); cav/=np.abs(cav).max()
    bub=bubble(n,f0,[0.15,0.2,0.12,0.25][v],0.006)+bubble(n,f0*1.9,0.05,0.07,0.06,0.25)+bubble(n,f0*1.4,0.08,0.16,0.05,0.18)
    ch=chort[co[v]:co[v]+n].copy(); ch=hp(ch,90); ch*=np.exp(-t/0.3)[:,None]
    plop=np.stack([cav*0.6+bub,cav*0.6+bub],1)
    real=spl*0.35*rms(plop)+plop+0.5*ch/rms(ch)*rms(plop)
    cos=deartifact(hw[v*hws:(v+1)*hws][:n]); cos=np.vstack([np.zeros((int(0.008*S),2)),cos])[:n]
    y=REAL*real/rms(real)+COS*cos/rms(cos)
    y=room(y); fo=int(0.35*S); y[-fo:]*=(0.5+0.5*np.cos(np.linspace(0,np.pi,fo)))[:,None]; y[:96]*=np.linspace(0,1,96)[:,None]
    y=peq(y,600,3,0.8); y=y/phl(y); y=level(y,13,circ=False); parts.append(y)
tap=np.concatenate(parts); tap/=np.abs(tap).max()
# ---------- drag loop 2.4 s ----------
L=int(2.4*S); xf=int(0.3*S)
def mkloop(x,st):
    w=x[st:st+L+xf].copy(); a=np.sin(np.linspace(0,np.pi/2,xf))[:,None]; o=w[:L].copy(); o[:xf]=w[:xf]*a+w[L:L+xf]*np.cos(np.linspace(0,np.pi/2,xf))[:,None]; return o
sl=mkloop(hp(slosh,110),int(1.5*S)); e=np.sqrt(signal.convolve(chort.mean(1)**2,np.ones(9600)/9600,'same')); cst=int(np.argmax(e[:len(e)-L-xf]))
cl=mkloop(hp(chort,90),max(0,cst-L//2))
real=sl/rms(sl)+0.55*cl/rms(cl); real=hshelf(real,4000,-4); real=lp(real,8000,4)
hwl=deartifact(rdw('HW4/splash-move-soft.wav'))[:L]
loop=REAL*real/rms(real)+COS*hwl/rms(hwl)
loop=room(loop,circ=True); loop=hp(loop,160,2); loop=peq(loop,550,7,0.7); loop=peq(loop,1000,3,1.0); loop=level(loop,9)
n=L; fr=np.fft.rfftfreq(n,1/S); air=np.zeros((n,2))
for c in range(2):
    W=np.fft.rfft(rng.standard_normal(n))/np.sqrt(1+(120/np.maximum(fr,1))**4)/np.sqrt(1+(fr/500)**4); air[:,c]=np.fft.irfft(W,n)
loop=loop+air*rms(loop)/rms(air)*10**(-29/20); loop/=np.abs(loop).max()
tails=[]
for k in range(4):
    st=int((0.3+1.1*k)*S); z=(REAL*hp(slosh,110)[st:st+int(2.4*S)]/rms(sl)+COS*0.0); 
    c2=hp(chort,90)[co[4+k]:co[4+k]+int(2.4*S)]; z=z+0.5*c2/rms(cl)
    z=lp(hshelf(z,4000,-4),8000,4); tt=np.arange(len(z))/S; z*=np.exp(-tt/0.45)[:,None]*np.clip(tt/0.02,0,1)[:,None]
    z=room(z); z[-int(0.5*S):]*=np.linspace(1,0,int(0.5*S))[:,None]; z=peq(z,550,4,0.7); tails.append(z/np.abs(z).max())
tails=np.concatenate(tails); tails=hp(tails,160,2)
D=f'HW4{VAR}/'; os.makedirs(D+'master96',exist_ok=True)
def tpd(x): return np.abs(signal.resample_poly(x,4,1,axis=0)).max()
for nm,x,pk in [('splash-water-wtc.wav',tap,10**(-5/20)),('splash-move-soft.wav',loop,10**(-1.6/20)),('splash-move-tails.wav',tails,10**(-6/20))]:
    x=x*pk/tpd(x); sf.write(D+'master96/'+nm,x,S,subtype='PCM_24')
    y=signal.resample_poly(x,1,2,axis=0); y*=min(1,pk/tpd(y))
    sf.write(D+nm,y,48000,subtype='PCM_24')
    if 'soft' in nm: sf.write(D+'splash-move-dense.wav',y,48000,subtype='PCM_24')
open(D+'MX','w').write('0.87'); print(VAR,'written; onsets bath',[round(b/S,2) for b in bo[:4]],'chort',[round(c/S,2) for c in co[:4]])
