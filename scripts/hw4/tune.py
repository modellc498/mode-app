import subprocess, os, re, numpy as np, soundfile as sf
for i in ['4F']:
    D=f'HW{i}/'; mx=float(open(D+'MX').read()); tg=1.0
    for it in range(6):
        env=dict(os.environ,LO='1800',CURVE='0.4',D=D,OUT=f'HW{i}'.replace('HW4F','HW4-final'),MX=str(mx),TAPG=str(tg),TITLE='HW4 final (room + air)')
        out=subprocess.run(['python3','movevid3.py'],env=env,capture_output=True,text=True).stdout
        v=dict(re.findall(r'(taps|slow|fast|release) (-?[\d.]+)',out)); v={k:float(x) for k,x in v.items()}
        dm=max(v['slow'],v['fast'],v['release'])
        if v['taps']<=1.45 and dm<=1.45: break
        if v['taps']>1.45: tg*=10**(-(v['taps']-1.3)/20)
        if dm>1.45: mx*=10**(-(dm-1.3)/20)
    x,sr=sf.read(D+'splash-water-wtc.wav'); sf.write(D+'splash-water-wtc.wav',x*tg,sr,subtype='PCM_24'); open(D+'MX','w').write(str(mx))
    env['TAPG']='1'; out=subprocess.run(['python3','movevid3.py'],env=env,capture_output=True,text=True).stdout
    print(f'HW{i} MX={mx:.3f} tapgain={20*np.log10(tg):.1f}dB ::',out.replace('\n',' '))
