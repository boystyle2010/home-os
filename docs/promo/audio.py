import numpy as np, wave, sys
SR=44100; DUR=13.0; N=int(SR*DUR)
out=np.zeros((N,2)); rs=np.random.default_rng(1)
def env(n,a,d): e=np.ones(n); ai=int(a*SR); di=int(d*SR)
def add(sig,t,gain=1.0,pan=0.0):
    i=int(t*SR); s=sig[:max(0,N-i)]
    l=np.cos((pan+1)*np.pi/4); r=np.sin((pan+1)*np.pi/4)
    out[i:i+len(s),0]+=s*gain*l*1.414; out[i:i+len(s),1]+=s*gain*r*1.414
def tone(f,d,a=0.005,dec=None,shape='sine'):
    n=int(d*SR); tt=np.arange(n)/SR
    ph=2*np.pi*(np.cumsum(f)/SR if np.ndim(f) else f*tt)
    w=np.sin(ph) if shape=='sine' else (2*(ph/(2*np.pi)%1)-1)
    e=np.minimum(1,tt/a)*np.exp(-tt/(dec if dec else d/4)); return w*e
def noise(d): return rs.standard_normal(int(d*SR))
def lp(x,a): # one-pole lowpass
    y=np.empty_like(x); acc=0.0
    for i,v in enumerate(x): acc+=a*(v-acc); y[i]=acc
    return y
mtof=lambda m:440*2**((m-69)/12)
# --- pad: Am  F  C  G (each 3.25s) ---
chords=[[57,60,64,69],[53,57,60,65],[48,55,60,64],[55,59,62,67]]
tt=np.arange(N)/SR
for ci,ch in enumerate(chords):
    s0=ci*3.25; n=int(3.6*SR); t=np.arange(n)/SR
    e=np.minimum(1,t/0.8)*np.minimum(1,np.maximum(0,(3.6-t)/0.8))
    sig=sum(np.sin(2*np.pi*mtof(m)*t+k)*0.5+np.sin(2*np.pi*mtof(m)*1.003*t)*0.5 for k,m in enumerate(ch))/len(ch)
    add(sig*e*0.10,s0)
    # bass
    add(tone(mtof(ch[0]-12),3.2,0.02,1.6)*0.22,s0)
# --- soft beat 112 bpm from 0.3s ---
beat=60/112
kick=lambda: np.sin(2*np.pi*np.cumsum(np.linspace(110,45,int(.25*SR)))/SR)*np.exp(-np.arange(int(.25*SR))/SR/0.08)
hat=lambda: np.diff(noise(.05),prepend=0)*np.exp(-np.arange(int(.05*SR))/SR/0.012)
b=0.3
while b<DUR-0.6:
    add(kick(),b,0.35)
    add(hat(),b+beat/2,0.05,0.3)
    b+=beat
# --- footsteps (same walk curve as the scene) ---
prev=None
for i in range(0,int(2.4*1000)):
    t=i/1000; p=t/2.4; d=380*(1-(1-p)**2); amp=min(1,2.4*(1-p)); ph=d/92
    k=int(np.floor(ph))
    if prev is not None and k!=prev and amp>0.15:
        st=noise(.08); st=lp(st,0.08)*np.exp(-np.arange(len(st))/SR/0.02)
        add(st*3.2+tone(180,.08,.001,.02)*0.3,t,0.5*amp+0.1,-0.5+t/2.4*0.6)
    prev=k
# --- box set down ---
th=lp(noise(.25),0.05)*np.exp(-np.arange(int(.25*SR))/SR/0.05)
add(th*6+tone(90,.25,.002,.08)*0.6,2.78,0.55,-0.6)
# --- spark: rising shimmer ---
n=int(1.0*SR); f=np.linspace(600,2400,n)
add(tone(f,1.0,0.02,0.5)*0.18,3.85,1,0.4)
for j in range(14):
    add(tone(mtof(84+rs.integers(0,12)),0.25,0.002,0.08)*0.08,3.85+j*0.05,1,0.3+rs.random()*0.4)
# --- whoosh/expand + boom ---
w=lp(noise(.9),0.15)*np.sin(np.linspace(0,np.pi,int(.9*SR)))
add(w*1.2,4.05,0.5,0.4)
add(tone(np.linspace(80,40,int(.6*SR)),.6,.005,.25)*0.5,4.15,1,0.2)
# --- electric crackle 4.15-5.35 ---
t=4.15
while t<5.35:
    c=noise(.03)*np.exp(-np.arange(int(.03*SR))/SR/0.006)
    add(np.diff(c,prepend=0)*0.25,t,1,0.3+rs.random()*0.5)
    t+=0.02+rs.random()*0.05
add(tone(np.full(int(1.2*SR),55.0),1.2,0.05,0.6,'saw')*0.05,4.15,1,0.4)
# --- circuit scan arpeggio ---
for j,m in enumerate([72,76,79,83,84,88,91,95]):
    add(tone(mtof(m),.12,.002,.04,'saw')*0.05,6.15+j*0.09,1,0.4)
# --- flip whoosh ---
w=lp(noise(.6),0.2)*np.sin(np.linspace(0,np.pi,int(.6*SR)))
add(w*1.0,6.95,0.5,0.4)
add(tone(mtof(88),.6,.005,.3)*0.12,7.25,1,0.4)
# --- key taps ---
pins=['2','5','8','0','1','4']; base={'1':76,'2':77,'3':79,'4':74,'5':76,'6':77,'7':72,'8':74,'9':76,'0':71}
for ti,k in zip([7.85,8.15,8.45,8.75,9.05,9.35],pins):
    add(tone(mtof(base[k]+12),.12,.001,.035)*0.22,ti,1,0.4)
    add(np.diff(noise(.01),prepend=0)*0.15,ti,1,0.4)
add(tone(mtof(91),.15,.001,.05)*0.25,9.65,1,0.4)
# --- unlock chime ---
for j,m in enumerate([72,76,79,84,88]):
    add(tone(mtof(m),1.2,.004,.5)*0.16,9.8+j*0.07,1,0.2)
add(tone(np.linspace(300,700,int(.3*SR)),.3,.01,.1)*0.12,9.85,1,-0.4)  # hop boing
# --- home screen pops ---
for j in range(6):
    add(tone(mtof(84+j*2),.1,.001,.03)*0.08,10.8+j*0.07,1,0.4)
# master
fade=np.ones(N); fn=int(0.8*SR); fade[-fn:]=np.linspace(1,0,fn); fade[:int(.1*SR)]=np.linspace(0,1,int(.1*SR))
out*=fade[:,None]; out/=max(1e-9,np.abs(out).max())/0.89
pcm=(out*32767).astype(np.int16)
with wave.open(sys.argv[1],'wb') as f:
    f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes(pcm.tobytes())
print('ok')
