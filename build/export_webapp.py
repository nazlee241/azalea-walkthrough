"""Exports the Azalea model + baked room light for the web walkthrough.
Run:  blender -b Azalea_TypeA3_Mirrored.blend -P webapp/build/export_webapp.py
Never saves the .blend."""
import bpy,bmesh,json,os,math,sys,time,traceback
import numpy as np
from mathutils import Matrix,Vector
BASE=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT=os.path.join(BASE,'webapp','raw'); os.makedirs(OUT,exist_ok=True)
T0=time.time()
def log(*a):
    s=f'[{time.time()-T0:6.1f}] '+' '.join(map(str,a)); print(s,flush=True)
    open(os.path.join(OUT,'log.txt'),'a').write(s+'\n')
open(os.path.join(OUT,'log.txt'),'w').close()
def main():
    sc=bpy.context.scene
    keep=bpy.data.collections.new('WEB'); sc.collection.children.link(keep)
    drop=[]
    for o in list(sc.objects):
        c=o.users_collection[0].name
        if c=='50_People' or o.type in('CAMERA','EMPTY') or o.name=='Spatula': drop.append(o); continue
    for o in drop: bpy.data.objects.remove(o)
    objs=[(o,o.users_collection[0].name[:2]) for o in list(sc.objects)]
    # everything into one plain, visible collection
    for o,_ in objs:
        for c in list(o.users_collection): c.objects.unlink(o)
        keep.objects.link(o); o.hide_render=False; o.hide_viewport=False
    vl=sc.view_layers['Interior']; bpy.context.window.view_layer=vl
    bpy.context.view_layer.update()
    col={o.name:c for o,c in objs}
    # ---- decimate heavy accessories
    for n,r in(('Frying_Pan',.12),('Walkin_Accessories',.4),('Walkin_Clothes',.7),('Bed_Double_GreyUpholstered',.6),('Sofa_L_Chaise',.75)):
        o=bpy.data.objects[n]; m=o.modifiers.new('d','DECIMATE'); m.ratio=r
        me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); o.data=me
    # ---- balcony slider: outer frame + fixed sash + moving sash
    w=bpy.data.objects['Window_Balcony_Slider']; alu=bpy.data.materials['Aluminium_Black']; gl=bpy.data.materials['Glass_Clear']
    def boxes(name,L):
        bm=bmesh.new(); me=bpy.data.meshes.new(name)
        for (x0,x1,y0,y1,z0,z1,mi) in L:
            v=[bm.verts.new((x,y,z)) for x in(x0,x1) for y in(y0,y1) for z in(z0,z1)]
            for f in((0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)):
                bm.faces.new([v[i] for i in f]).material_index=mi
        bm.normal_update(); bm.to_mesh(me); bm.free(); me.materials.append(alu); me.materials.append(gl); me.uv_layers.new(name='UVMap'); return me
    z0,z1=-.04,2.3; t=.04
    w.data=boxes('Slider_Frame',[(-.6,.6,-.035,.035,z0,z0+t,0),(-.6,.6,-.035,.035,z1-t,z1,0),(-.6,-.6+t,-.035,.035,z0+t,z1-t,0),(.6-t,.6,-.035,.035,z0+t,z1-t,0)])
    def sash(name,xc,yc):
        a,b=-.29,.29; c,d=z0+t,z1-t; s=.045
        me=boxes(name,[(a,b,-.013,.013,c,c+s,0),(a,b,-.013,.013,d-s,d,0),(a,a+s,-.013,.013,c+s,d-s,0),(b-s,b,-.013,.013,c+s,d-s,0),(a+s,b-s,-.012,.012,1.0,1.03,0),(a+s,b-s,-.003,.003,c+s,d-s,1)])
        o=bpy.data.objects.new(name,me); keep.objects.link(o); o.matrix_world=w.matrix_world@Matrix.Translation((xc,yc,0)); col[name]='04'; return o
    sash('Slider_Fixed',-.275,.016); sash('Slider_Moving',.275,-.016)
    # ---- shell -> single mesh, merged faces, lightmap UVs
    SH=[o for o in keep.objects if o.type=='MESH' and (o.name=='Walls' or o.name.startswith('Floor_') and col[o.name]=='02' or o.name.startswith('Ceiling_') and col[o.name]=='03')]
    bm=bmesh.new(); mats=[]
    for o in SH:
        me=o.data.copy(); me.transform(o.matrix_world); mp=[]
        for m in me.materials:
            if m not in mats: mats.append(m)
            mp.append(mats.index(m))
        idx=np.zeros(len(me.polygons),np.int32); me.polygons.foreach_get('material_index',idx); me.polygons.foreach_set('material_index',np.array(mp,np.int32)[idx])
        b1=bmesh.new(); b1.from_mesh(me); b1.normal_update()  # filter in its own bmesh: face order in the big one is not append-only
        want=(lambda f:f.normal.z>.9) if o.name.startswith('Floor_') else (lambda f:f.normal.z<-.9) if o.name=='Ceiling_Slab' else (lambda f:f.normal.z<.9) if o.name.startswith('Ceiling_') else None
        if want: bmesh.ops.delete(b1,geom=[f for f in b1.faces if not want(f)],context='FACES')
        b1.to_mesh(me); b1.free(); bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    bm.normal_update()
    bmesh.ops.dissolve_limit(bm,angle_limit=.01,verts=bm.verts,edges=bm.edges,delimit={'MATERIAL'})
    bmesh.ops.triangulate(bm,faces=bm.faces)
    for f in bm.faces: f.smooth=False
    sm=bpy.data.meshes.new('SHELL'); bm.to_mesh(sm); bm.free()
    for m in mats: sm.materials.append(m)
    shell=bpy.data.objects.new('SHELL',sm); keep.objects.link(shell)
    for o in SH: bpy.data.objects.remove(o)
    log('shell tris',len(sm.polygons))
    lm=sm.uv_layers.new(name='LM'); sm.uv_layers.active=lm
    bpy.context.view_layer.update()
    for o in bpy.context.selected_objects: o.select_set(False)
    shell.select_set(True); bpy.context.view_layer.objects.active=shell
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=.0022,area_weight=0,scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    log('uv done')
    # ---- geometry export
    rx=lambda a:np.stack([a[:,0],a[:,2],-a[:,1]],1)
    blob=bytearray(); meshes=[]; minfo={}
    def put(a):
        while len(blob)%4: blob.append(0)
        o=len(blob); blob.extend(a.tobytes()); return o
    def exmesh(me):
        if me.name in minfo: return minfo[me.name]
        me.calc_loop_triangles(); nt=len(me.loop_triangles); nl=len(me.loops)
        co=np.zeros(len(me.vertices)*3,np.float32); me.vertices.foreach_get('co',co); co=rx(co.reshape(-1,3))
        lv=np.zeros(nl,np.int32); me.loops.foreach_get('vertex_index',lv)
        no=np.zeros(nl*3,np.float32); me.corner_normals.foreach_get('vector',no); no=rx(no.reshape(-1,3))
        def guv(n):
            u=np.zeros(nl*2,np.float32)
            if n in me.uv_layers: me.uv_layers[n].uv.foreach_get('vector',u)
            return u.reshape(-1,2)
        uv=guv('UVMap'); tr=np.zeros(nt*3,np.int32); me.loop_triangles.foreach_get('loops',tr); tm=np.zeros(nt,np.int32); me.loop_triangles.foreach_get('material_index',tm)
        n8=np.clip(np.round(no*127),-127,127).astype(np.int8)
        cols=[lv.astype(np.float64)[:,None],n8.astype(np.float64),np.round(uv*4096)]
        has=('LM' in me.uv_layers)
        if has: l2=guv('LM'); cols.append(np.round(l2*65535))
        _,first,inv=np.unique(np.concatenate(cols,1),axis=0,return_index=True,return_inverse=True); inv=inv.reshape(-1)
        p=co[lv[first]]; lo=p.min(0); hi=p.max(0); sz=np.maximum(hi-lo,1e-6)
        q=np.zeros((len(first),4),np.uint16); q[:,:3]=np.round((p-lo)/sz*65535)
        nn=np.zeros((len(first),4),np.int8); nn[:,:3]=n8[first]
        order=np.argsort(tm,kind='stable'); idx=inv[tr.reshape(-1,3)[order]]; tm=tm[order]; groups=[]
        for m in np.unique(tm):
            w_=np.where(tm==m)[0]; mt=me.materials[m].name if len(me.materials) else None; groups.append([int(w_[0]*3),int(len(w_)*3),mt])
        big=len(first)>65535
        d={'name':me.name,'nv':len(first),'ni':int(idx.size),'big':big,'lo':[round(float(x),5) for x in lo],'sz':[round(float(x),6) for x in sz],'groups':groups,
           'p':put(q),'n':put(nn),'u':put(uv[first].astype(np.float32)),'i':put(idx.reshape(-1).astype(np.uint32 if big else np.uint16))}
        if has: d['l']=put(np.round(np.clip(l2[first],0,1)*65535).astype(np.uint16))
        minfo[me.name]=len(meshes); meshes.append(d); return minfo[me.name]
    C=Matrix(((1,0,0,0),(0,0,1,0),(0,-1,0,0),(0,0,0,1))); out=[]
    for o in sorted(keep.objects,key=lambda o:o.name):
        if o.type!='MESH': continue
        m=C@o.matrix_world@C.inverted()
        out.append({'n':o.name,'c':col.get(o.name,'SH'),'m':exmesh(o.data),'t':[round(m[r][c],5) for c in range(4) for r in range(4)],**({'h':1} if 'hinge' in o.keys() else {})})
    M={}
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        b=next((n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None)
        if not b: continue
        g=lambda k:b.inputs[k].default_value; bl=b.inputs['Base Color'].links
        M[m.name]={'c':[round(x,4) for x in g('Base Color')][:3],'r':round(g('Roughness'),3),'m':round(g('Metallic'),3),'a':round(g('Alpha'),3),'k':round(g('Coat Weight'),2),'e':round(g('Emission Strength'),2),'t':bl[0].from_node.image.name if bl and bl[0].from_node.type=='TEX_IMAGE' else None}
    sun=next(o for o in keep.objects if o.type=='LIGHT' and o.data.type=='SUN'); sd=sun.matrix_world.to_3x3()@Vector((0,0,-1))
    used={g[2] for d in meshes for g in d['groups']}
    json.dump({'meshes':meshes,'objects':out,'materials':{k:v for k,v in M.items() if k in used},'sun':[sd.x,sd.z,-sd.y],'sunE':sun.data.energy},open(OUT+'/scene.json','w'),separators=(',',':'))
    open(OUT+'/scene.bin','wb').write(blob); log('geometry',len(blob),'tris',sum(d['ni']//3 for d in meshes),'objects',len(out))
    # ---- bake setup: shell + windows + frames + curtains only (furniture shadows are live in the app)
    for o in keep.objects:
        if o.type=='MESH' and not(o is shell or col.get(o.name) in('04','06') or o.name.startswith(('DoorFrame','Downlight'))): o.hide_render=True
    pr=bpy.context.preferences.addons['cycles'].preferences
    for t in('OPTIX','CUDA'):
        try:
            pr.compute_device_type=t; pr.get_devices()
            for d in pr.devices: d.use=(d.type==t)
            break
        except Exception as e: log('gpu',t,e)
    sc.render.engine='CYCLES'; sc.cycles.device='GPU'; sc.cycles.max_bounces=12; sc.cycles.diffuse_bounces=8; sc.cycles.transparent_max_bounces=16; sc.cycles.sample_clamp_indirect=6; sc.cycles.use_adaptive_sampling=False
    # probes
    H=.25; NX,NY,NZ=48,37,8; ZS=[.1+i*(2.5/7) for i in range(8)]
    rooms=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'rooms.json')))
    verts=[];faces=[];uvs=[]; W=512; k=0; e=.004; s=.0015
    axes=[Vector(a) for a in((1,0,0),(-1,0,0),(0,0,1),(0,0,-1),(0,-1,0),(0,1,0))] # three.js +x -x +y -y +z -z
    for iz in range(NZ):
        for iy in range(NY):
            for ix in range(NX):
                x=(ix+.5)*H; y=(iy+.5)*H; best=None
                for r in rooms:
                    m=.13; cx=min(max(x,r['x0']+m),r['x1']-m); cy=min(max(y,r['z0']+m),r['z1']-m); d=(cx-x)**2+(cy-y)**2
                    if best is None or d<best[0]: best=(d,cx,cy,r)
                _,x,y,r=best; c=Vector((x,-y,min(ZS[iz],r['h']-.07)))
                for a in axes:
                    u=Vector((0,0,1)) if abs(a.z)<.5 else Vector((1,0,0)); v=a.cross(u); p=c+a*e; b=len(verts)
                    verts+= [p+(-u-v)*s,p+(u-v)*s,p+(u+v)*s,p+(-u+v)*s]
                    q=[b,b+1,b+2,b+3]
                    if (verts[b+1]-verts[b]).cross(verts[b+2]-verts[b]).dot(a)<0: q=q[::-1]
                    faces.append(q); px,py=k%W,k//W; uvs+=[(px/W,py/W),((px+1)/W,py/W),((px+1)/W,(py+1)/W),(px/W,(py+1)/W)]; k+=1
    pm=bpy.data.meshes.new('PROBES'); pm.from_pydata(verts,[],faces); u=pm.uv_layers.new(name='LM'); u.uv.foreach_set('vector',np.array(uvs,np.float32).ravel())
    mt=bpy.data.materials.new('PROBE'); mt.use_nodes=True; pm.materials.append(mt); probe=bpy.data.objects.new('PROBES',pm); keep.objects.link(probe)
    log('probes',k)
    imS=bpy.data.images.new('LMS',2048,2048,float_buffer=True,alpha=False); imP=bpy.data.images.new('LMP',W,W,float_buffer=True,alpha=False)
    for im in(imS,imP): im.colorspace_settings.name='Non-Color'
    def node(m,im):
        n=m.node_tree.nodes.new('ShaderNodeTexImage'); n.image=im
        for x in m.node_tree.nodes: x.select=False
        n.select=True; m.node_tree.nodes.active=n
    for m in mats: node(m,imS)
    node(mt,imP)
    bg=next(n for n in sc.world.node_tree.nodes if n.type=='BACKGROUND'); lamps=[o for o in keep.objects if o.type=='LIGHT' and o is not sun]
    lw=next(n for n in bpy.data.materials['Light_Warm'].node_tree.nodes if n.type=='BSDF_PRINCIPLED').inputs['Emission Strength']
    def bake(o,im,name,filt,sp):
        o_other=probe if o is shell else shell
        probe.hide_render=o is shell
        for x in bpy.context.selected_objects: x.select_set(False)
        o.select_set(True); bpy.context.view_layer.objects.active=o; o.data.uv_layers.active=o.data.uv_layers['LM']
        for l in o.data.uv_layers: l.active_render=(l.name=='UVMap') if o is shell else True
        sc.cycles.samples=sp; bpy.ops.object.bake(type='DIFFUSE',pass_filter=filt,margin=(6 if o is shell else 0),use_clear=True,target='IMAGE_TEXTURES')
        a=np.zeros(im.size[0]*im.size[1]*4,np.float32); im.pixels.foreach_get(a); a=a.reshape(im.size[1],im.size[0],4)[:,:,:3]
        np.save(f'{OUT}/{name}.npy',a.astype(np.float16)); log(name,'mean',a.mean(),'max',a.max())
    def state(day,sn,lp):
        bg.inputs['Strength'].default_value=1 if day else 0; sun.hide_render=not sn; lw.default_value=9 if lp else 0
        for l in lamps: l.hide_render=not lp
        bpy.context.view_layer.update()
    ALL={'DIRECT','INDIRECT'}
    for o,im,p,sp in((probe,imP,'P',4096),(shell,imS,'S',1536)):
        state(1,0,0); bake(o,im,p+'_sky',ALL,sp)
        state(0,1,0); bake(o,im,p+'_sun',{'INDIRECT'},sp)
        state(0,0,1); bake(o,im,p+'_lamp',ALL,sp)
    log('DONE')
try: main()
except Exception: log('ERROR',traceback.format_exc())
