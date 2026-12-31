import numpy as np,json,sys,shutil
from PIL import Image
from scipy.ndimage import gaussian_filter
R=sys.argv[1]; NX,NY,NZ=48,37,8
SKY=3.2 # daylight gain relative to the Blender world
day=lambda k:np.load(f'{R}/{k}_sky.npy').astype(np.float32)*SKY+np.load(f'{R}/{k}_sun.npy').astype(np.float32)*1.6
lamp=lambda k:np.load(f'{R}/{k}_lamp.npy').astype(np.float32)
info={}
for n,f in(('day',day),('lamp',lamp)):
    a=f('P').reshape(-1,3)[:NX*NY*NZ*6].reshape(NZ,NY,NX,6,3); a=np.clip(a,0,1.6)
    v=np.ones((6,NZ,NY,NX,4),np.float16); v[...,:3]=a.transpose(3,0,1,2,4); v.tofile(f'data/vol_{n}.bin')
    s=f('S'); mask=s.sum(2)>0; mx=float(np.percentile(s[mask],99.9)); mx=min(max(mx,.5),2.5)
    b=np.stack([gaussian_filter(s[...,i],.8) for i in range(3)],-1); q=np.sqrt(np.clip(b/mx,0,1))*255
    q=np.clip(q+np.random.default_rng(1).uniform(-.5,.5,q.shape),0,255)
    Image.fromarray(q[::-1].round().astype(np.uint8)).save(f'data/lm_{n}.jpg',quality=93,subsampling=0); info[n]=mx; print(n,mx,s[mask].mean())
json.dump(info,open('data/light.json','w'))
