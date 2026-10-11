import subprocess, os, re, numpy as np, soundfile as sf, sys
exec(open('gen.py').read().split('def soft_crest')[0])
exec('def soft_crest'+open('gen.py').read().split('def soft_crest')[1].split('res={}')[0])
b=open('b37.py').read(); exec(b[b.index('def drag('):b.index("R['W2_drag_original")])
for V in sys.argv[1:]:
    D=f'HW4{V}/'; lpx=rd(D+'splash-move-soft.wav')
    lo,hi=0.2,4.0
    for _ in range(12):
        mx=(lo+hi)/2; ok=drag(lpx,mx,'fast')['GR']<=1.1 and drag(lpx,mx,'normal')['phone_LUFS_mix']<=-14.0
        lo,hi=(mx,hi) if ok else (lo,mx)
    mx=lo
    spr=rd(D+'splash-water-wtc.wav'); seg=int(1.6*SR); a,bb=0.3,3.0
    for _ in range(14):
        s=(a+bb)/2; ok=True
        for k in range(4):
            for wh in (False,True):
                globals()['WITH_HUM']=wh; _,g=through(spr[k*seg:(k+1)*seg]*s)
                if gr(g)>1.2: ok=False
        a,bb=(s,bb) if ok else (a,s)
    spr*=a; sf.write(D+'splash-water-wtc.wav',spr,SR,subtype='PCM_24')
    tg=1.0
    for it in range(6):
        env=dict(os.environ,LO='1800',CURVE='0.4',D=D,OUT=f'HW4-{V}',MX=str(mx),TAPG=str(tg),TITLE=f'HW4 {V} ('+('mostly real' if V=='R1' else 'half real / half cosmic')+')')
        out=subprocess.run(['python3','movevid3.py'],env=env,capture_output=True,text=True).stdout
        v={k:float(x) for k,x in re.findall(r'(taps|slow|fast|release) (-?[\d.]+)',out)}
        dm=max(v['slow'],v['fast'],v['release'])
        if v['taps']<=1.45 and dm<=1.45: break
        if v['taps']>1.45: tg*=10**(-(v['taps']-1.3)/20)
        if dm>1.45: mx*=10**(-(dm-1.3)/20)
    spr*=tg; sf.write(D+'splash-water-wtc.wav',spr,SR,subtype='PCM_24'); open(D+'MX','w').write(str(round(mx,3)))
    globals()['WITH_HUM']=False; taps=[round(mmax(phone(through(spr[k*seg:(k+1)*seg])[0])),1) for k in range(4)]
    print(V,'MX',round(mx,3),'tap gain x',round(a*tg,3),'tap phone LUFS',taps,'drag',{k:drag(lpx,mx,k) for k in ['slow','normal','fast']},'| video:',out.replace('\n',' '))
