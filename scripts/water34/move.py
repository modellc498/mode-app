import numpy as np, soundfile as sf, json
from scipy import signal
src=open('gen.py').read().split('def soft_crest')[0]; exec(src)
WT=rd('WT-C.wav'); FILE_G=np.abs(WT).max()
# ---- WT-C sprite: 4 variants (variant 0 == WT-C) ----
def Cv(f0,seed):
    global C
    code=src.split('def C():')[1].split('def D():')[0]
    code=code.replace('290',str(f0)).replace('default_rng(3)',f'default_rng({seed})')
    ns={}; exec('def CC():'+code,globals(),ns); y,_=ns['CC'](); return y
parts=[]
ref=None
for f0,seed in [(290,3),(276,31),(304,32),(266,33)]:
    y=Cv(f0,seed); y=y/np.abs(y).max()*FILE_G
    seg=np.zeros((int(1.6*SR),2)); seg[:len(y)]=y; parts.append(seg)
spr=np.concatenate(parts); print('sprite v0 == WT-C maxdiff',np.abs(parts[0][:len(WT)]-WT).max())
# ---- movement loops (circular -> seamless) ----
def loop(L,rate,swirl,seed):
    r=np.random.default_rng(seed); n=int(L*SR); t=np.arange(n)/SR; dry=np.zeros(n)
    for _ in range(int(rate*L)):
        t0=r.uniform(0,L); f0=r.uniform(270,520)*(1 if r.random()<0.75 else 1.6); tau=r.uniform(0.03,0.09)
        tl=np.arange(int(0.5*SR))/SR; e=np.where(tl<0.006,np.sin(np.pi/2*tl/0.006)**2,1)*np.exp(-tl/tau)
        f=f0*(1+r.uniform(0.02,0.06)*(1-np.exp(-tl/0.03))); b=e*np.sin(2*np.pi*np.cumsum(f)/SR)
        b+=0.25*e**1.5*np.sin(2*2*np.pi*np.cumsum(f)/SR)
        i=int(t0*SR); idx=(np.arange(len(b))+i)%n; np.add.at(dry,idx,b*r.uniform(0.3,1.0))
    # swirl: noise through slowly moving resonances (circular filter via FFT)
    w=r.standard_normal(n); W=np.fft.rfft(w); fr=np.fft.rfftfreq(n,1/SR)
    W*=np.exp(-((np.log(fr+1)-np.log(600))**2)/(2*0.45**2)); sw=np.fft.irfft(W,n)
    mod=np.fft.irfft(np.fft.rfft(r.standard_normal(n))*(fr<3),n); mod=(mod-mod.min())/(np.ptp(mod)); sw*=0.3+0.7*mod
    dry=dry/np.std(dry)+swirl*sw/np.std(sw)
    h=room(1.3,1.3,2400,r,pre=0.035); out=np.zeros((n,2))
    for c in range(2):
        hc=np.zeros(n); hc[:min(n,len(h))]+=h[:n,c]
        out[:,c]=np.fft.irfft(np.fft.rfft(dry)*np.fft.rfft(hc),n)
    out*=np.std(dry)/np.std(out)*10**(-6/20); out+=dry[:,None]
    out=signal.sosfiltfilt(sos(2,180,'high'),out,axis=0); out=signal.sosfiltfilt(sos(4,3200,'low'),out,axis=0)
    return out
soft=loop(4.0,7,0.35,41); dense=loop(4.0,26,0.6,42)
def tailsprite():
    segs=[]
    for k in range(4):
        r=np.random.default_rng(60+k); n=int(2.4*SR); t=np.arange(n)/SR; dry=np.zeros(n)
        for j in range(9):
            t0=r.exponential(0.12)*(1+j*0.3); 
            if t0>1.2: continue
            dry+=bubble(t,r.uniform(270,480),0.04,r.uniform(0.04,0.08),t0=t0)*np.exp(-t0/0.35)*r.uniform(0.4,1)
        y=wet(dry,room(2.4,1.3,2400,r,pre=0.035),-6); y=hp(y,180); y=lp(y,3200,4)
        y[-int(0.6*SR):]*=(0.5+0.5*np.cos(np.linspace(0,np.pi,int(0.6*SR))))[:,None]; segs.append(y/np.abs(y).max())
    return np.concatenate(segs)
tails=tailsprite()
# normalise: loops to equal phone loudness, peaks -1.5 dBTP max
def pl(x): return pyln.Meter(SR).integrated_loudness(phone(x))
dense=dense/np.abs(dense).max()*10**(-1.6/20)
soft=soft*10**((pl(dense)-4-pl(soft))/20)
if np.abs(soft).max()>0.83: soft*=0.83/np.abs(soft).max()
tails*=10**(-1.6/20)
# ---- sim of app chain for drags ----
P2=dict(thr=0.005,span=0.4,curve=0.4,mx=None,att=0.015,rel=0.06,lo=1400,span_f=1400)
def drag_render(spd,mx,soft,dense):
    n=len(spd); s=np.clip((spd-P2['thr'])/P2['span'],0,1); tgt=np.where(s>0,s**P2['curve'],0)*mx
    def op(x,a,b):
        o=np.empty_like(x); v=0.0; ka=1-np.exp(-1/(a*SR)); kb=1-np.exp(-1/(b*SR))
        for i,q in enumerate(x): v+=(q-v)*(ka if q>v else kb); o[i]=v
        return o
    g=op(tgt,P2['att'],P2['rel']); sm=op(s,0.06,0.06)
    sl=np.tile(soft,(n//len(soft)+2,1))[:n]; dl=np.tile(dense,(n//len(dense)+2,1))[:n]
    y=sl*np.cos(sm*np.pi/2)[:,None]+dl*np.sin(sm*np.pi/2)[:,None]
    fq=P2['lo']+P2['span_f']*sm; out=np.zeros_like(y); zi=np.zeros((2,2))
    for i in range(0,n,240):
        b,a=rbj('lp',fq[i],0.6)
        for c in range(2): out[i:i+240,c],zi[:,c]=signal.lfilter(b,a,y[i:i+240,c],zi=zi[:,c])
    return out*g[:,None],g
def drag_duck(g,mx):
    n=len(g); tg=np.where(g>0.15*mx,0.71,1.0); o=np.empty(n); v=1.0
    for i,q in enumerate(tg): v+=(q-v)*((1-np.exp(-1/(0.012*SR))) if q<v else (1-np.exp(-1/(0.2*SR)))); o[i]=v
    return o
def run(kind,mx):
    T=5.0; n=int(T*SR); t=np.arange(n)/SR; on=(t>=0.5)&(t<4.0)
    v=0.35+0.15*np.sin(2*np.pi*0.9*t) if kind=='normal' else (0.12+0.04*np.sin(2*np.pi*0.7*t) if kind=='slow' else 1.0+0*t)
    spd=np.where(on,v,0); y,g=drag_render(spd,mx,soft,dense)
    o,gl=bus(y+hum(n)*drag_duck(g,mx)[:,None]); os_,_=bus(y); w=(t>=1)&(t<4)
    m=pyln.Meter(SR); return dict(phone_LUFS_mix=round(m.integrated_loudness(phone(o[w])),1),phone_LUFS_move_only=round(m.integrated_loudness(phone(os_[w])),1),GR_dB=gr(gl),TP=round(tp(o),2))
mx=0.85
for it in range(6):
    r=run('normal',mx); print(mx,r)
    d=-14.5-r['phone_LUFS_move_only']; mx=float(np.clip(mx*10**(d/20),0.2,1.6))
    if abs(d)<0.3: break
res={k:run(k,mx) for k in ['slow','normal','fast']}; res['MOVE_MAX']=round(mx,3)
dith=lambda x:x+(np.random.default_rng(0).random(x.shape)-np.random.default_rng(1).random(x.shape))/2**23
for nm,x in [('splash-water-wtc.wav',spr),('splash-move-soft.wav',soft),('splash-move-dense.wav',dense),('splash-move-tails.wav',tails)]:
    sf.write('move-out/'+nm,dith(x),SR,subtype='PCM_24'); res[nm+'_TP']=round(tp(x),2)
print(json.dumps(res,indent=1)); json.dump(res,open('move-numbers.json','w'),indent=1)
