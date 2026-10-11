m2_level=''''''
import numpy as np, soundfile as sf, json, sys, os
from scipy import signal
exec(open('gen.py').read().split('def soft_crest')[0])
exec('def soft_crest'+open('gen.py').read().split('def soft_crest')[1].split('res={}')[0])
b=open('b37.py').read(); exec(b[b.index('def drag('):b.index("R['W2_drag_original")])
def notch(x,f,q=10):
    bb,aa=signal.iirnotch(f,q,SR); return signal.filtfilt(bb,aa,x,axis=0)
def denoise(x,red_db=8):
    out=np.zeros_like(x)
    for c in range(2):
        f,t,Z=signal.stft(x[:,c],SR,nperseg=2048,noverlap=1536); mag=np.abs(Z)
        nf=np.percentile(mag,15,axis=1,keepdims=True)
        g=np.maximum(1-(nf*2.0/(mag+1e-12))**2,10**(-red_db/20)); g=signal.convolve2d(g,np.ones((3,5))/15,mode='same',boundary='symm')
        _,y=signal.istft(Z*g,SR,nperseg=2048,noverlap=1536); out[:,c]=y[:len(x)]
    return out
def level(out,crest=10):
    n=len(out); rms=np.sqrt(np.mean(out**2)); thr=rms*10**(crest/20)
    x3=np.concatenate([out,out,out]); pk=maximum_filter1d(np.abs(x3).max(1),int(0.006*SR))
    tg=np.minimum(1,thr/np.maximum(pk,1e-9)); g=signal.filtfilt(*signal.butter(1,40,fs=SR),tg)
    for _ in range(3): g=np.minimum(g,signal.filtfilt(*signal.butter(1,40,fs=SR),np.minimum(g,tg)))
    return (x3*g[:,None])[n:2*n]
NOTCH={6:[],1:[223],2:[135],3:[1758],4:[135,223],5:[]}
R={}
for i in [int(a) for a in os.environ.get('IDS','1 2 3 4 5').split()]:
    x,_=sf.read(f'src/HW{i}-raw.wav')
    x=signal.sosfiltfilt(sos(4,60,'high'),x,axis=0)
    for f in NOTCH[i]: x=notch(x,f)
    x=denoise(x)
    x=peak_shelf(x,320,3.0,0.8); x=peak_shelf(x,700,2.0,1.0); x=signal.sosfiltfilt(sos(4,4500,'low'),x,axis=0)
    x=x/10**(tp(x)/20)*10**(-1/20); sf.write(f'HW{i}-clean.wav',x,SR,subtype='PCM_24')
    m=np.abs(x).max(1); e=np.sqrt(signal.convolve(x.mean(1)**2,np.ones(480)/480,'same'))
    # onsets: jump of 10 ms rms vs previous 80 ms
    e10=e[::480]; base=np.array([np.median(e10[max(0,k-8):k]) if k>0 else e10[0] for k in range(len(e10))])
    score=e10/(base+1e-9); score[:3]=0; score[-30:]=0
    idx=[];
    for k in np.argsort(score)[::-1]:
        if all(abs(k-j)>40 for j in idx): idx.append(k)
        if len(idx)==4: break
    seg=int(1.6*SR); parts=[]
    for k in idx:
        st=max(0,k*480-int(0.02*SR)); z=x[st:st+int(1.3*SR)].copy()
        z[:240]*=np.linspace(0,1,240)[:,None]; fo=int(0.45*SR); z[-fo:]*=(0.5+0.5*np.cos(np.linspace(0,np.pi,fo)))[:,None]
        z=signal.sosfiltfilt(sos(2,110,'high'),z,axis=0); z=soft_crest(z/np.abs(z).max(),0.6); zz=np.zeros((seg,2)); zz[:len(z)]=z/np.abs(z).max(); parts.append(zz)
    spr=np.concatenate(parts)
    # tap level: all 4 within GR<=1.4 alone and with ambience
    lo,hi=0.05,1.0
    for _ in range(16):
        s=(lo+hi)/2; ok=True
        for k in range(4):
            for wh in (False,True):
                globals()['WITH_HUM']=wh; _,g=through(spr[k*seg:(k+1)*seg]*s)
                if gr(g)>1.3: ok=False
        lo,hi=(s,hi) if ok else (lo,s)
    spr*=lo; globals()['WITH_HUM']=False; o,_=through(spr[:seg]); tapM=round(mmax(phone(o)),1)
    # drag loop: steadiest loud 2.4 s window away from top transient
    L=int(2.4*SR); xf=int(0.3*SR); best=None
    for st in range(0,len(x)-L-xf,int(0.1*SR)):
        w=e[st:st+L+xf]; sc=np.mean(w)/ (np.std(w)+1e-9)*np.mean(w)
        if best is None or sc>best[0]: best=(sc,st)
    st=best[1]; w=x[st:st+L+xf].copy(); fi=np.sin(np.linspace(0,np.pi/2,xf))[:,None]
    lp_=w[:L].copy(); lp_[:xf]=w[:xf]*fi+w[L:L+xf]*np.cos(np.linspace(0,np.pi/2,xf))[:,None]
    lp_=signal.sosfiltfilt(sos(2,140,'high'),lp_,axis=0); lp_=peak_shelf(lp_,450,3,0.8); lp_=level(lp_,10); lp_=lp_/np.abs(lp_).max()*10**(-1.6/20)
    tails=[]
    for k in range(4):
        s0=(st+k*int(0.5*SR))%(len(x)-int(2.4*SR)); z=x[s0:s0+int(2.4*SR)].copy(); tt=np.arange(len(z))/SR
        z*=np.exp(-tt/0.45)[:,None]*np.clip(tt/0.02,0,1)[:,None]; z[-int(0.5*SR):]*=np.linspace(1,0,int(0.5*SR))[:,None]; tails.append(z/np.abs(z).max())
    tails=np.concatenate(tails)*10**(-1.6/20)
    lo_,hi_=0.2,2.5
    for _ in range(12):
        mx=(lo_+hi_)/2; ok=drag(lp_,mx,'fast')['GR']<=1.2 and drag(lp_,mx,'normal')['phone_LUFS_mix']<=-14.0
        lo_,hi_=(mx,hi_) if ok else (lo_,mx)
    mx=lo_
    D=f'HW{i}/'; os.makedirs(D,exist_ok=True)
    sf.write(D+'splash-water-wtc.wav',spr,SR,subtype='PCM_24')
    for nm in ['soft','dense']: sf.write(D+f'splash-move-{nm}.wav',lp_,SR,subtype='PCM_24')
    sf.write(D+'splash-move-tails.wav',tails,SR,subtype='PCM_24'); open(D+'MX','w').write(str(mx))
    R[f'HW{i}']=dict(onsets_s=[round(k*0.01,2) for k in idx],tap_phone_M400=tapM,tap_file_TP=round(tp(spr),2),loop_from_s=round(st/SR,2),drag_MAX=round(mx,3),drag={k:drag(lp_,mx,k) for k in ['slow','normal','fast']})
    print(i,json.dumps(R[f'HW{i}']),flush=True)
json.dump(R,open(os.environ.get('NJ','numbers.json'),'w'),indent=1)
