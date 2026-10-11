import numpy as np, soundfile as sf
from scipy import signal
src=open('real.py').read(); cut=src.index('hw=rdw(')
exec(src[:cut].replace("VAR=os.environ.get('VAR','R1')","VAR='R2'"))
rng=np.random.default_rng(77)
cos=rdw('HW4R2/splash-move-soft.wav')
sl=hp(slosh,140); chh=hp(chort,120)
seg=int(0.8*S); parts=[]
offs=[(0.6,8.0),(2.1,15.5),(3.4,22.0),(5.0,31.0)]
for a,b in offs:
    t=np.arange(seg)/S
    w=sl[int(a*S):int(a*S)+seg]/rms(sl)+0.6*chh[int(b*S):int(b*S)+seg]/rms(chh)+0.25*cos[int(a*S)%len(cos):][:seg].copy()/rms(cos) if len(cos[int(a*S)%len(cos):])>=seg else sl[int(a*S):int(a*S)+seg]/rms(sl)
    w=lp(w,3000,4); w=peq(w,500,4,0.7)
    env=np.clip(t/0.06,0,1)**2*np.where(t<0.06,1,(1-np.clip((t-0.06)/0.7,0,1))**1.7)
    w*=env[:,None]; w=room(w,-23); w[-int(0.05*S):]*=np.linspace(1,0,int(0.05*S))[:,None]
    parts.append(w/np.abs(w).max())
spr=np.concatenate(parts)
L=int(2.4*S); xf=int(0.3*S); st=int(2.0*S)
w=sl[st:st+L+xf]; a_=np.sin(np.linspace(0,np.pi/2,xf))[:,None]; lap=w[:L].copy(); lap[:xf]=w[:xf]*a_+w[L:L+xf]*np.cos(np.linspace(0,np.pi/2,xf))[:,None]
c=chh[int(10*S):int(10*S)+L]; lap=lap/rms(lap)+0.4*c/rms(c); lap=lp(lap,1500,4); lap=room(lap,-23,circ=True); lap/=np.abs(lap).max()
def tpd(x): return np.abs(signal.resample_poly(x,4,1,axis=0)).max()
import os; os.makedirs('ripple',exist_ok=True)
for nm,x in [('splash-ripple.wav',spr),('splash-lap-loop.wav',lap)]:
    x=x*10**(-3/20)/tpd(x); sf.write('ripple/master96-'+nm,x,S,subtype='PCM_24'); y=signal.resample_poly(x,1,2,axis=0); sf.write('ripple/'+nm,y,48000,subtype='PCM_24')
print('ok',len(spr)/S,len(lap)/S)
