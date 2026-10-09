import numpy as np, soundfile as sf, pyloudnorm as pyln, json, sys
from scipy import signal
SR=48000; P='public/'
def rd(f):
    x,sr=sf.read(f,always_2d=True); assert sr==SR; return x if x.shape[1]==2 else np.repeat(x,2,1)
def rbj(kind,f,q,gdb=0):
    w=2*np.pi*f/SR; a=np.sin(w)/(2*q); c=np.cos(w); A=10**(gdb/40)
    if kind=='lp': b=[(1-c)/2,1-c,(1-c)/2]; aa=[1+a,-2*c,1-a]
    if kind=='hp': b=[(1+c)/2,-(1+c),(1+c)/2]; aa=[1+a,-2*c,1-a]
    if kind=='ls':
        sA=2*np.sqrt(A)*a
        b=[A*((A+1)-(A-1)*c+sA),2*A*((A-1)-(A+1)*c),A*((A+1)-(A-1)*c-sA)]; aa=[(A+1)+(A-1)*c+sA,-2*((A-1)+(A+1)*c),(A+1)+(A-1)*c-sA]
    return np.array(b)/aa[0], np.array(aa)/aa[0]
def tv_filter(x, kind, fseq, q, blk=240):
    y=np.zeros_like(x); zi=np.zeros((2,2))
    for i in range(0,len(x),blk):
        b,a=rbj(kind,fseq[min(i,len(fseq)-1)],q)
        for ch in range(2):
            y[i:i+blk,ch],zi[:,ch]=signal.lfilter(b,a,x[i:i+blk,ch],zi=zi[:,ch])
    return y
def onepole(target, tau_up, tau_dn):
    out=np.zeros_like(target); v=0.0
    ku=1-np.exp(-1/(tau_up*SR)); kd=1-np.exp(-1/(tau_dn*SR))
    for i,t in enumerate(target):
        v+= (t-v)*(ku if t>v else kd); out[i]=v
    return out
def limiter(x, ceil_db=-1.5, la=0.005, rel=0.16):
    ceil=10**(ceil_db/20); n=int(la*SR); pk=np.max(np.abs(x),1)
    mx=np.array(__import__('scipy.ndimage',fromlist=['x']).maximum_filter1d(pk,n+1,origin=-(n//2)))
    tgt=np.minimum(1,ceil/np.maximum(mx,1e-9)); g=np.empty_like(tgt); v=1.0; att=np.exp(-1/(n/4)); r=np.exp(-1/(rel*SR))
    for i,t in enumerate(tgt): v = t+(v-t)*(att if t<v else r); g[i]=v
    d=np.vstack([np.zeros((n,2)),x[:-n]]); return np.clip(d*g[:,None],-0.98,0.98), g.min()
def bus(x):
    x=x*0.5
    x=signal.sosfilt(signal.butter(4,90,'hp',fs=SR,output='sos'),x,axis=0)
    b,a=rbj('lp',7500,0.5); x=signal.lfilter(b,a,x,axis=0)
    x=x*10**(6/20); return limiter(x)
def speed_profile(T, kind):
    t=np.arange(int(T*SR))/SR; s=np.zeros_like(t)
    on=(t>=0.5)&(t<4.0)
    if kind=='normal': v=0.35+0.15*np.sin(2*np.pi*0.9*t)   # 0.2-0.5 px/ms circles
    elif kind=='slow': v=0.12+0.04*np.sin(2*np.pi*0.7*t)
    s[on]=v[on]; return t,s
def render(cfg, kind, T=5.5):
    t,spd=speed_profile(T,kind); n=len(t)
    sw=rd(P+cfg['swish']); L=len(sw); sw=np.tile(sw,(n//L+2,1))[int(0.37*L):int(0.37*L)+n]
    s=np.clip((spd-cfg['thr'])/cfg['span'],0,1); tgt=np.where(s>0,s**cfg['pow'],0)*cfg['max']
    g=onepole(tgt,cfg['tau_up'],cfg['tau_dn'])
    fq=onepole(cfg['f0']+cfg['f1']*s,0.06,0.06)
    y=sw
    if cfg.get('hp'): b,a=rbj('hp',cfg['hp'],0.7); y=signal.lfilter(b,a,y,axis=0)
    y=tv_filter(y,'lp',fq,cfg['q'])*g[:,None]
    hum=rd(P+'splash-hum.wav'); hum=np.tile(hum,(n//len(hum)+2,1))[:n]
    b,a=rbj('ls',220,0.707,-9); hum=signal.lfilter(b,a,hum,axis=0)*1.78
    dk=np.ones(n)
    if cfg.get('duck'): dk=onepole(np.where(g>0.15*cfg['max'],cfg['duck'],1.0),0.03,0.25)
    out,mg=bus(y+hum*dk[:,None])
    solo,_=bus(y)
    return out,solo,g,mg,t
def lufs_st(x,win=3.0):
    m=pyln.Meter(SR,block_size=0.4); return m.integrated_loudness(x)
def phone(x): return signal.sosfilt(signal.butter(4,300,'hp',fs=SR,output='sos'),x,axis=0)
def tp(x): return 20*np.log10(np.max(np.abs(signal.resample_poly(x,4,1,axis=0)))+1e-12)
def meas(cfg,kind,tag):
    out,solo,g,mg,t=render(cfg,kind)
    w=(t>=1.0)&(t<4.0)
    ph=phone(out); phs=phone(solo)
    mom=pyln.Meter(SR,block_size=0.4)
    # time to audible: first 400ms-block after onset where solo phone momentary > -30
    # simpler: gain reaching -6 dB of its drag mean
    gm=g[w].mean(); ta=float(t[np.argmax((t>=0.5)&(g>=gm*0.5))]-0.5)
    sf.write(f'{tag}-{kind}.wav',out,SR,subtype='PCM_24')
    return dict(phone_ST_LUFS_drag_mix=round(lufs_st(ph[w]),1), phone_ST_LUFS_drag_swish_only=round(lufs_st(phs[w]),1),
        full_LUFS_mix=round(lufs_st(out[w]),1), TP_dBTP=round(tp(out),2), clipped=int((np.abs(out)>=0.98).sum()), limiter_min_gain_dB=round(20*np.log10(mg),2),
        swish_gain_mean_dB=round(20*np.log10(gm+1e-9),1), ms_to_half_level=round(ta*1000))
BEFORE=dict(swish='splash-swish.wav',thr=0.02,span=0.9,pow=0.6,max=1.0,tau_up=0.045,tau_dn=0.06,f0=380,f1=1000,q=0.5)
if __name__=='__main__':
    cfgs={'before':BEFORE}
    if len(sys.argv)>1: cfgs['after']=json.loads(sys.argv[1])
    res={}
    for tag,c in cfgs.items():
        for k in ['normal','slow']: res[f'{tag}/{k}']=meas(c,k,tag)
    print(json.dumps(res,indent=1))
