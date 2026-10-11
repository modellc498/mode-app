import numpy as np, soundfile as sf, subprocess
from chain import *
from PIL import Image, ImageDraw, ImageFont
from scipy import signal
import os; D=os.environ['D']; OUT=os.environ['OUT']; TAPG=float(os.environ.get('TAPG','1'))
spr=rd(D+'splash-water-wtc.wav'); soft=rd(D+'splash-move-soft.wav'); dense=rd(D+'splash-move-dense.wav'); tails=rd(D+'splash-move-tails.wav')
MX=float(os.environ['MX']); CURVE=float(os.environ.get('CURVE','0.28')); FPS=30; W,H=540,960; T=12.5; n=int(T*SR)
def fpos(tt):
    if 3.6<=tt<6.6: a=(tt-3.6)/3.0*2*np.pi; return (270+110*np.cos(a),720+70*np.sin(a))
    if 7.4<=tt<10.0: a=(tt-7.4)/2.6*2*np.pi*3.2; return (270+150*np.cos(a),700+110*np.sin(a))
    return None
taps=[(0.7,(270,700)),(1.6,(190,790)),(2.5,(360,640))]
t=np.arange(n)/SR; spd=np.zeros(n); st=int(SR/120)
for i0 in range(0,n,st):
    a=fpos(t[i0]); b=fpos(t[i0]+1/120)
    if a and b: spd[i0:i0+st]=np.hypot(b[0]-a[0],b[1]-a[1])/(1000/120)*0.5
s=np.clip((spd-0.005)/0.4,0,1); tgt=np.where(s>0,s**CURVE,0)*MX
def op(x,a,b):
    o=np.empty_like(x); v=0.0; ka=1-np.exp(-1/(a*SR)); kb=1-np.exp(-1/(b*SR))
    for i,q in enumerate(x): v+=(q-v)*(ka if q>v else kb); o[i]=v
    return o
g=op(tgt,0.015,0.08); sm=op(s,0.06,0.06)
y=np.tile(soft,(n//len(soft)+2,1))[:n]*np.cos(sm*np.pi/2)[:,None]+np.tile(dense,(n//len(dense)+2,1))[:n]*np.sin(sm*np.pi/2)[:,None]
fq=float(os.environ.get('LO','1400'))+1400*sm; out=np.zeros_like(y); zi=np.zeros((2,2))
for i in range(0,n,240):
    b,a=rbj('lp',fq[i],0.6)
    for c in range(2): out[i:i+240,c],zi[:,c]=signal.lfilter(b,a,y[i:i+240,c],zi=zi[:,c])
dry=out*g[:,None]; seg=int(1.6*SR)
for k,(t0,_) in enumerate(taps): i=int(t0*SR); dry[i:i+seg]+=spr[k*seg:(k+1)*seg]*1.4*TAPG
for k,(te,lv) in enumerate([(6.6,0.6),(10.0,0.9)]):
    i=int(te*SR); L=int(2.4*SR); dry[i:i+L]+=tails[k*L:(k+1)*L]*lv*MX

RL=float(os.environ.get('RL','0.42')); WL=float(os.environ.get('WL','0.16'))
rsp=rd('ripple/splash-ripple.wav'); lapl=rd('ripple/splash-lap-loop.wav'); rs=int(0.8*SR)
ripl=np.zeros_like(dry)
for k,(t0,(px,py)) in enumerate(taps):
    for dt,lv in [(0.11,1.0),(0.11+0.15,0.55)]:
        i=int((t0+dt)*SR); seg_=rsp[(k%4)*rs:(k%4+1)*rs].copy(); tt=np.arange(rs)/SR
        fq=np.where(tt<0.168,700+(1600-700)*tt/0.168,1600*(500/1600)**np.clip((tt-0.168)/(0.73-0.168),0,1))
        out_=np.zeros_like(seg_); zi=np.zeros((2,2))
        for j in range(0,rs,240):
            bb,aa=rbj('lp',fq[j],0.5)
            for c in range(2): out_[j:j+240,c],zi[:,c]=signal.lfilter(bb,aa,seg_[j:j+240,c],zi=zi[:,c])
        p=max(-0.4,min(0.4,(px/540-0.5)*0.8)); out_[:,0]*=np.sqrt(0.5-0.5*p)*1.414; out_[:,1]*=np.sqrt(0.5+0.5*p)*1.414
        m=min(rs,n-i); ripl[i:i+m]+=out_[:m]*RL*lv
hm=hum(n); we=np.sqrt(signal.sosfiltfilt(signal.butter(2,2,fs=SR,output='sos'),(hm**2).mean(1)))
we=np.clip((we-np.percentile(we,20))/(np.percentile(we,98)-np.percentile(we,20)),0,1)
lapx=np.tile(lapl,(n//len(lapl)+2,1))[:n]*(WL*we)[:,None]
dry=dry+ripl+lapx
_,grr=bus(ripl); mr=pyln.Meter(SR); print('ripple-only phone M',round(mmax(phone(bus(ripl)[0])),1),'wind lap phone LUFS',round(mr.integrated_loudness(phone(bus(lapx)[0])),1))
tg=np.ones(n)
for t0,_ in taps: tg[(t>=t0)&(t<t0+0.45)]=0.71
tg[g>0.15*MX]=0.71
dk=np.empty(n); v=1.0; step=(1-0.71)/(0.035*SR); ku=1-np.exp(-1/(0.2*SR))
for i,q in enumerate(tg): v=max(q,v-step) if q<v else v+(q-v)*ku; dk[i]=v
o,gl=bus(dry+hum(n)*dk[:,None]); m=pyln.Meter(SR)
k=lambda a,b: gr(gl[int(a*SR):int(b*SR)])
print('GR taps',k(0,3.5),'slow',k(3.5,7.2),'fast',k(7.2,10.1),'release',k(10.1,12.5),'tap phone M',round(mmax(phone(o[int(0.6*SR):int(1.6*SR)])),1))
print('video GR',gr(gl),'TP',round(tp(o),2),'slow drag',round(m.integrated_loudness(phone(o[(t>=3.8)&(t<6.5)])),1),'fast drag',round(m.integrated_loudness(phone(o[(t>=7.6)&(t<9.8)])),1))
sf.write(f'mixes/{OUT}.wav',o,SR,subtype='PCM_24')
bg=Image.open('/workspace/pass49/real/idle-still.png').convert('RGB').resize((W,H))
F=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',30); f2=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',20)
p=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-i',f'mixes/{OUT}.wav','-c:v','libx264','-pix_fmt','yuv420p','-crf','20','-c:a','aac','-b:a','256k','-shortest',OUT+'.mp4'],stdin=subprocess.PIPE)
trail=[]
for f in range(int(T*FPS)):
    tt=f/FPS; im=bg.copy(); d=ImageDraw.Draw(im,'RGBA')
    lab='WT-C taps' if tt<3.2 else 'Slow drag' if tt<7.0 else 'Fast drag' if tt<10.2 else 'Release'
    d.rounded_rectangle((20,40,520,125),18,fill=(0,0,0,150)); d.text((40,48),os.environ.get('TITLE','WT-C water'),font=F,fill=(232,196,110)); d.text((40,92),lab,font=f2,fill=(240,240,240))
    for t0,(px,py) in taps:
        e=tt-t0
        if 0<=e<0.9: r=8+90*e; d.ellipse((px-r,py-r,px+r,py+r),outline=(220,235,255,int(255*(1-e/0.9))),width=3)
        if 0<=e<0.2: d.ellipse((px-14,py-14,px+14,py+14),fill=(255,255,255,200))
    q=fpos(tt)
    if q: trail.append((tt,q))
    trail=[z for z in trail if tt-z[0]<0.6]
    for z in trail: e=tt-z[0]; r=6+40*e; d.ellipse((z[1][0]-r,z[1][1]-r,z[1][0]+r,z[1][1]+r),outline=(220,235,255,int(160*(1-e/0.6))),width=2)
    if q: d.ellipse((q[0]-14,q[1]-14,q[0]+14,q[1]+14),fill=(255,255,255,200))
    p.stdin.write(im.tobytes())
p.stdin.close(); p.wait()
