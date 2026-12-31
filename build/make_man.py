"""Builds the simple rigged 175 cm man (separate skin / shirt / trousers / shoes / hair meshes)."""
import numpy as np,json,sys
from skimage.measure import marching_cubes
B={ # name: (parent, head)
'hips':(None,(0,.95,0)),'spine':('hips',(0,1.08,-.005)),'chest':('spine',(0,1.27,-.01)),'neck':('chest',(0,1.475,-.015)),'head':('neck',(0,1.56,0)),
'armL':('chest',(.178,1.425,-.015)),'foreL':('armL',(.232,1.145,-.02)),'handL':('foreL',(.262,.895,.015)),
'legL':('hips',(.092,.925,0)),'shinL':('legL',(.098,.505,.005)),'footL':('shinL',(.102,.085,-.02)),'toeL':('footL',(.108,.03,.10))}
for k in list(B):
    if k.endswith('L'):
        p,h=B[k]; B[k[:-1]+'R']=(p[:-1]+'R' if p.endswith('L') else p,(-h[0],h[1],h[2]))
P={k:np.array(v[1],float) for k,v in B.items()}; names=list(B)
END={'head':(0,1.75,0),'handL':(.268,.80,.03),'handR':(-.268,.80,.03),'toeL':(.11,.03,.17),'toeR':(-.11,.03,.17),'hips':(0,1.08,0),'spine':(0,1.27,-.01),'chest':(0,1.475,-.015),'neck':(0,1.56,0)}
for s in 'LR':
    END['arm'+s]=P['fore'+s];END['fore'+s]=P['hand'+s];END['leg'+s]=P['shin'+s];END['shin'+s]=P['foot'+s];END['foot'+s]=P['toe'+s]
def cap(X,a,b,r0,r1,sq=(1,1,1)):
    sq=np.array(sq); a=np.array(a,float);b=np.array(b,float); X_=(X-a)*sq; d=(b-a)*sq; t=np.clip((X_@d)/(d@d),0,1); return np.linalg.norm(X_-t[...,None]*d,axis=-1)-(r0+(r1-r0)*t)
def ell(X,c,r):
    r=np.array(r); k=np.linalg.norm((X-np.array(c))/r,axis=-1); return (k-1)*r.min()
def su(a,b,k):
    h=np.clip(.5+.5*(b-a)/k,0,1); return b*(1-h)+a*h-k*h*(1-h)
def U(k,*L):
    o=L[0]
    for x in L[1:]: o=su(o,x,k)
    return o
def side(f): return lambda X:np.minimum(f(X,1),f(X,-1))
m=lambda p,s:(p[0]*s,p[1],p[2])
L=lambda n:tuple(P[n])
def skin(X):
    hd=U(.03,ell(X,(0,1.655,.012),(.074,.098,.092)),ell(X,(0,1.605,.03),(.054,.052,.062)),ell(X,(0,1.565,.052),(.03,.022,.03)))
    hd=su(hd,ell(X,(0,1.632,.108),(.011,.02,.016)),.014); hd=su(hd,ell(X,(0,1.592,.094),(.022,.007,.008)),.008)
    nk=cap(X,(0,1.45,-.02),(0,1.58,.0),.056,.052); o=su(hd,nk,.03)
    for s in(1,-1):
        o=np.minimum(o,su(ell(X,(.077*s,1.64,.0),(.009,.028,.017)),hd,.006))
        fa=U(.03,cap(X,m(L('foreL'),s),m((.262,.92,.012),s),.040,.027),cap(X,m((.19,1.32,-.016),s),m(L('foreL'),s),.043,.041))
        hn=U(.012,cap(X,m((.264,.885,.016),s),m((.268,.845,.024),s),.03,.031,(1.55,1,1)),*[cap(X,m((.268,.83,.024+z),s),m((.262,.765+abs(z)*.35,.034+z),s),.0095,.008) for z in(-.024,-.008,.008,.024)],cap(X,m((.258,.88,.036),s),m((.246,.825,.06),s),.012,.009))
        o=np.minimum(o,su(fa,hn,.02))
    return o
def torso(X):
    return U(.07,ell(X,(0,1.31,-.004),(.158,.165,.108)),ell(X,(0,1.12,.0),(.146,.19,.104)),ell(X,(0,.93,-.004),(.180,.30,.130)),cap(X,(0,1.445,-.018),(.135,1.408,-.015),.055,.052),cap(X,(0,1.445,-.018),(-.135,1.408,-.015),.055,.052))
def sleeves(X): return np.minimum(*[cap(X,m((.172,1.402,-.015),s),m((.219,1.19,-.02),s),.054,.052) for s in(1,-1)])
def shirt(X):
    t=torso(X)
    for s in(1,-1): t=su(t,cap(X,m((.172,1.402,-.015),s),m((.219,1.19,-.02),s),.054,.052),.03)
    t=np.maximum(t,.868-X[...,1]); t=np.maximum(t,-(cap(X,(0,1.47,-.018),(0,1.7,.02),.062,.08)))
    # sleeve hems
    for s in(1,-1):
        d=np.array(m((.054,-.28,-.005),s)); d/=np.linalg.norm(d); h=(X-np.array(m((.221,1.205,-.02),s)))@d; far=(X[...,0]*s>.165)&(X[...,1]<1.26); t=np.where(far,np.maximum(t,h),t)
    return t
def trousers(X):
    o=U(.05,ell(X,(0,.94,-.004),(.138,.095,.098)),ell(X,(0,.87,-.016),(.140,.09,.104)))
    for s in(1,-1): o=su(o,U(.03,cap(X,m(L('legL'),s),m(L('shinL'),s),.073,.058),cap(X,m(L('shinL'),s),m((.102,.075,-.012),s),.058,.053)),.03)
    o=np.maximum(o,np.where(np.abs(X[...,0])<.014,(.80-X[...,1]),-1)*.5) ; return np.maximum(o,.062-X[...,1])
def shoes(X):
    o=None
    for s in(1,-1):
        q=U(.03,cap(X,m((.102,.045,-.045),s),m((.11,.036,.135),s),.043,.04,(1,1.05,1)),cap(X,m((.102,.05,-.02),s),m((.102,.10,-.02),s),.047,.043)); q=np.maximum(q,.0-X[...,1]); o=q if o is None else np.minimum(o,q)
    return o
def hair(X):
    o=U(.03,ell(X,(0,1.672,-.004),(.084,.1,.1)),ell(X,(0,1.728,.03),(.062,.036,.062)))
    n=.0035*np.sin(X[...,0]*210+X[...,2]*60)*np.sin(X[...,1]*90+2); o=o-n*(X[...,1]>1.66)
    face=ell(X,(0,1.60,.105),(.088,.103,.098)); o=np.maximum(o,-face); return np.maximum(o,1.585-X[...,1]+.35*np.maximum(X[...,2]+.02,0))
def eyes(X): return np.minimum(ell(X,(.029,1.647,.091),(.0125,.0085,.012)),ell(X,(-.029,1.647,.091),(.0125,.0085,.012)))
def brows(X): return np.minimum(cap(X,(.015,1.667,.1015),(.045,1.668,.089),.0042,.003),cap(X,(-.015,1.667,.1015),(-.045,1.668,.089),.0042,.003))
parts=[('skin',skin,(-.33,.72,-.14),(.33,1.8,.17),.0075,None,None),('shirt',shirt,(-.33,.84,-.16),(.33,1.53,.16),.0105,None,('hips','spine','chest','arm')),('trousers',trousers,(-.24,.03,-.17),(.24,1.07,.15),.0115,None,('hips','leg','shin')),
('shoes',shoes,(-.18,-.02,-.12),(.18,.17,.2),.0085,None,('foot','toe')),('hair',hair,(-.12,1.56,-.13),(.12,1.8,.13),.006,None,('head',)),('eyes',eyes,(-.06,1.62,.06),(.06,1.68,.12),.0028,None,('head',)),('brows',brows,(-.06,1.65,.07),(.06,1.68,.12),.0024,None,('head',))]
def seg(X,a,b):
    a=np.array(a,float);b=np.array(b,float);d=b-a;t=np.clip((X-a)@d/(d@d),0,1);return np.linalg.norm(X-a-t[:,None]*d,axis=1)
blob=bytearray();out=[]
def put(a):
    while len(blob)%4: blob.append(0)
    o=len(blob); blob.extend(a.tobytes()); return o
for n,f,lo,hi,h,_,al in parts:
    ax=[np.arange(l,u+h,h) for l,u in zip(lo,hi)]; G=np.stack(np.meshgrid(*ax,indexing='ij'),-1); V=f(G)
    v,t,_,_=marching_cubes(V,0,spacing=(h,)*3); v=v+np.array(lo)
    e=1e-3; N=np.stack([f(v+np.eye(3)[i]*e)-f(v-np.eye(3)[i]*e) for i in range(3)],-1); N/=np.linalg.norm(N,axis=1)[:,None]+1e-9
    fn=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]]); 
    if (fn*N[t[:,0]]).sum()<0: t=t[:,::-1]
    W=np.zeros((len(v),len(names)))
    for i,b in enumerate(names):
        base=b[:-1] if b[-1] in 'LR' and b not in('hips',) else b
        if al and base not in al: continue
        if n=='skin' and base in('leg','shin','foot','toe','hips','spine'): continue
        d=seg(v,P[b],END[b]); w=1/(d+.012)**7
        if b[-1] in 'LR' and base!=b:
            s=1 if b[-1]=='L' else -1; w=np.where(v[:,0]*s<-.004,0,w)
        W[:,i]=w
    if n=='skin':
        headm=(np.abs(v[:,0])<.12)&(v[:,1]>1.40)
        for i,b in enumerate(names): W[headm if b[:3] in('arm','for','han') else ~headm if b in('head','neck','chest') else np.zeros(len(v),bool),i]=0
        hi_=headm&(v[:,1]>1.585); W[hi_]=0; W[hi_,names.index('head')]=1
    if n=='shirt': # sleeves follow the arms, everything else only the trunk
        k=np.clip((torso(v)-sleeves(v)+.022)/.05,0,1); k=k*k*(3-2*k); T=W.copy()
        for i,b in enumerate(names):
            if b.startswith('arm'): T[:,i]=0
        T/=T.sum(1,keepdims=True); W=T*(1-k[:,None])
        for s,b in((1,'armL'),(-1,'armR')): W[:,names.index(b)]=np.where(v[:,0]*s>0,k,0)
    W/=W.sum(1,keepdims=True)+1e-30; o4=np.argsort(-W,1)[:,:4]; w4=np.take_along_axis(W,o4,1); w4/=w4.sum(1,keepdims=True)
    w8=np.round(w4*255).astype(int); w8[:,0]+=255-w8.sum(1)
    ex={}
    if n=='shirt': # sitting: the front hem gathers on the lap instead of hanging through the thighs
        f_=np.clip((v[:,2]+.075)/.09,0,1); f_=f_*f_*(3-2*f_); lo_=np.clip((1.10-v[:,1])/.23,0,1); near=np.clip((.215-np.abs(v[:,0]))/.03,0,1)
        dl=np.zeros_like(v); tgt=np.where(v[:,1]<1.10,1.10-(1.10-v[:,1])*.30,v[:,1]); dl[:,1]=(tgt-v[:,1])*f_*near; dl[:,2]=.022*lo_*f_*np.sin(lo_*np.pi*.8); dl[:,1]+=(1-f_)*near*lo_*.035
        ex={'sit':put(dl.astype(np.float32))}
    out.append({**ex,'n':n,'nv':len(v),'ni':int(t.size),'p':put(v.astype(np.float32)),'nn':put(np.concatenate([np.round(N*127),np.zeros((len(v),1))],1).astype(np.int8)),'s':put(o4.astype(np.uint8)),'w':put(w8.astype(np.uint8)),'i':put(t.astype(np.uint32 if len(v)>65535 else np.uint16).reshape(-1))})
    print(n,len(v),len(t),v.min(0).round(3),v.max(0).round(3))
json.dump({'bones':[[n,names.index(B[n][0]) if B[n][0] else -1,list(B[n][1])] for n in names],'parts':out},open('data/man.json','w'),separators=(',',':')); open('data/man.bin','wb').write(blob); print(len(blob))
