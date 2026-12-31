// Azalea Type A3 walkthrough. World: metres, x right, y up, z = down the floor plan.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {Reflector} from 'three/addons/objects/Reflector.js';

// a little more contrast and colour on top of the AgX film curve (like Blender's 'Medium High Contrast' look)
{const c=THREE.ShaderChunk.tonemapping_pars_fragment, k='color = agxDefaultContrastApprox( color );'; if(c.includes(k)) THREE.ShaderChunk.tonemapping_pars_fragment=c.replace(k,k+' color = pow( color, vec3( 1.32 ) ); color = max( mix( vec3( dot( color, vec3( .2126, .7152, .0722 ) ) ), color, 1.22 ), 0. );')}
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const V3=THREE.Vector3, clamp=(v,a,b)=>Math.min(b,Math.max(a,v)), PI=Math.PI, D2R=PI/180;
const TOUCH=matchMedia('(pointer:coarse)').matches, LITE=TOUCH||new URLSearchParams(location.search).has('lite');
if(TOUCH) document.body.classList.add('touch');
const KEYS=TOUCH?[['Left stick','walk'],['Drag','look around'],['Pinch','camera distance'],['Tap an object','sit, open or remove'],['Measure','tap one end, then the other']]
 :[['W A S D','walk (hold Shift to run)'],['Mouse','look around'],['← →','turn without the mouse'],['E or click','sit, open, switch'],['X','remove what you point at'],['V','change view'],['M','measure between two clicks'],['Backspace','cancel a half-done measurement'],['Scroll','zoom'],['Esc','free the mouse']];
const keyHTML=KEYS.map(([a,b])=>`<b>${a}</b><span>${b}</span>`).join('');
$('#keys').innerHTML=keyHTML; $('#helpbody').innerHTML=`<div id="keys" style="margin:0">${keyHTML}</div>`;

// ---------------------------------------------------------------- state
const SAVE='azalea-walk-1';
const state={gone:[],off:[],wall:1,night:false};
try{Object.assign(state,JSON.parse(localStorage.getItem(SAVE)||'{}'))}catch{}
if(window.claude?.hot?.data?.gone) Object.assign(state,window.claude.hot.data);
window.claude?.hot?.snapshot?.(()=>state);
const save=()=>{try{localStorage.setItem(SAVE,JSON.stringify(state))}catch{}};
let toastT; const toast=t=>{const e=$('#toast'); e.textContent=t; e.style.opacity=1; clearTimeout(toastT); toastT=setTimeout(()=>e.style.opacity=0,2200)};

// ---------------------------------------------------------------- load
const SIZES={'data/scene.bin':6.4e6,'data/man.bin':1.4e6,'data/vol_day.bin':6.8e5,'data/vol_lamp.bin':6.8e5,'data/lm_day.jpg':1.2e6,'data/lm_lamp.jpg':1.2e6};
const TOTAL=Object.values(SIZES).reduce((a,b)=>a+b); const got={};
function progress(){const p=Math.min(99,Math.round(100*Object.values(got).reduce((a,b)=>a+b,0)/TOTAL)); $('#go').textContent=`Loading ${p}%`}
async function bytes(u){
  const r=await fetch(u); if(!r.ok) throw Error(`${u}: ${r.status}`);
  if(!r.body){const b=await r.arrayBuffer(); got[u]=SIZES[u]; progress(); return b}
  const rd=r.body.getReader(), parts=[]; let n=0;
  for(;;){const {done,value}=await rd.read(); if(done) break; parts.push(value); n+=value.length; got[u]=Math.min(n,SIZES[u]||n); progress()}
  const o=new Uint8Array(n); let k=0; for(const p of parts){o.set(p,k); k+=p.length} return o.buffer;
}
const json=u=>fetch(u).then(r=>{if(!r.ok) throw Error(`${u}: ${r.status}`); return r.json()});
const image=u=>new Promise((ok,no)=>{const i=new Image; i.onload=()=>{got[u]=SIZES[u]||0; progress(); ok(i)}; i.onerror=()=>no(Error(u)); i.src=u});

const canvas=$('#c');
const renderer=new THREE.WebGLRenderer({canvas,antialias:LITE,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,LITE?1.6:1.75));
renderer.toneMapping=THREE.AgXToneMapping; renderer.toneMappingExposure=1.75;
renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate=false;
const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(66,1,.05,120);

let S,SB,NAV,MAN,MB,LIGHT; const T={};
const mats={}, objs={}, U={};
async function load(){
  let vd,vl,ld,ll;
  [S,NAV,MAN,LIGHT,SB,MB,vd,vl,ld,ll]=await Promise.all([json('data/scene.json'),json('data/nav.json'),json('data/man.json'),json('data/light.json'),bytes('data/scene.bin'),bytes('data/man.bin'),bytes('data/vol_day.bin'),bytes('data/vol_lamp.bin'),image('data/lm_day.jpg'),image('data/lm_lamp.jpg')]);
  const names=[...new Set(Object.values(S.materials).map(m=>m.t).filter(Boolean))];
  await Promise.all(names.map(async n=>{const t=T[n]=new THREE.Texture(await image('data/tex/'+n)); t.colorSpace=THREE.SRGBColorSpace; t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=LITE?4:8; t.needsUpdate=true}));
  const tex=i=>{const t=new THREE.Texture(i); t.channel=1; t.anisotropy=4; t.needsUpdate=true; return t};
  const vol=b=>{const t=new THREE.Data3DTexture(new Uint16Array(b),48,37,48); t.format=THREE.RGBAFormat; t.type=THREE.HalfFloatType; t.minFilter=t.magFilter=THREE.LinearFilter; t.needsUpdate=true; return t};
  // room id map + per-room table: volume clamps, lamp level
  const R=NAV.rooms, MW=260,MH=204,id=new Uint8Array(MW*MH*4);
  for(let j=0;j<MH;j++)for(let i=0;i<MW;i++){const x=(i+.5)*.05-.5,z=(j+.5)*.05-.6;let b=1e9,k=0;R.forEach((r,n)=>{const d=Math.hypot(Math.max(r.x0-x,0,x-r.x1),Math.max(r.z0-z,0,z-r.z1));if(d<b){b=d;k=n}});id[(j*MW+i)*4]=k}
  const rm=new THREE.DataTexture(id,MW,MH); rm.needsUpdate=true;
  const tab=new Float32Array(16*2*4); R.forEach((r,n)=>{const c=(a,b,N)=>{let lo=Math.ceil(a/.25-.5+.3),hi=Math.floor(b/.25-.5-.3);return[clamp(lo,0,N-1)+.5,clamp(hi,0,N-1)+.5]};tab.set([...c(r.x0,r.x1,48),...c(r.z0,r.z1,37)],n*4);tab.set([1,1,r.h,R.findIndex(q=>q.g===r.g)],(16+n)*4)});
  const rt=new THREE.DataTexture(tab,16,2,THREE.RGBAFormat,THREE.FloatType); rt.needsUpdate=true; T.rooms=rt;
  Object.assign(U,{uRoomMap:{value:rm},uRoomTab:{value:rt},uVD:{value:vol(vd)},uVL:{value:vol(vl)},uLD:{value:tex(ld)},uLL:{value:tex(ll)},uLM:{value:new THREE.Vector2(LIGHT.day,LIGHT.lamp)},uDay:{value:new THREE.Color(1,1,1)},uLampK:{value:1},
    uContact:{value:null},uCut:{value:0},uDoll:{value:0},uP:{value:new V3},uCW:{value:new V3},uEnvK:{value:1},uPR:{value:0}});
}

// ---------------------------------------------------------------- materials: baked room light + see-through walls
const FRAG_HEAD=`
varying vec3 vWP;
#ifdef SHELL
varying vec2 vLM; uniform sampler2D uLD,uLL,uContact; uniform vec2 uLM;
#endif
uniform sampler2D uRoomMap,uRoomTab; uniform highp sampler3D uVD,uVL; uniform vec3 uDay,uP,uCW; uniform float uLampK,uCut,uDoll,uEnvK,uPR;
float gLamp; bool gLine=false;
int roomAt(vec3 p){return int(texture2D(uRoomMap,vec2((p.x+.5)/13.,(p.z+.6)/10.2)).r*255.+.5);}
vec3 vol(highp sampler3D s,vec2 xz,float y,float d){return texture(s,vec3(xz.x/48.,xz.y/37.,(y+d*8.)/48.)).rgb;}
vec3 roomLight(vec3 n,int r){
  vec4 c=texelFetch(uRoomTab,ivec2(r,0),0); vec3 p=vWP+n*.08;
  vec2 xz=clamp(p.xz*4.,c.xz,c.yw); float y=clamp((p.y-.1)*2.8+.5,.5,7.5); vec3 q=n*n;
  float dx=n.x>0.?0.:1.,dy=n.y>0.?2.:3.,dz=n.z>0.?4.:5.;
  vec3 a=q.x*vol(uVD,xz,y,dx)+q.y*vol(uVD,xz,y,dy)+q.z*vol(uVD,xz,y,dz);
  vec3 b=q.x*vol(uVL,xz,y,dx)+q.y*vol(uVL,xz,y,dy)+q.z*vol(uVL,xz,y,dz);
  return a*uDay+b*gLamp*uLampK;
}
float bayer(vec2 p){ivec2 i=ivec2(mod(p,4.));int k=i.x+i.y*4;float m[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);return (m[k]+.5)/16.;}
`;
const CUT=`
#ifdef CUTS
if(uCut>.5){
  vec3 ab=uP-uCW; float L=length(ab); vec3 d=ab/L; float t=dot(vWP-uCW,d), off=length(vWP-uCW-d*t);
  #ifdef SHELL
  // a wall is in the way when its plane separates the camera from the man: the whole wall opens up
  if(vWP.y>.13){
    if(!gl_FrontFacing) discard;
    vec3 n=normalize(cross(dFdx(vWP),dFdy(vWP))); vec3 e=abs(n);
    float h=e.x>e.z?vWP.z:vWP.x; vec2 g=vec2(h,vWP.y)*3.3333; vec2 w=max(fwidth(g),1e-4); vec2 q=abs(fract(g-.5)-.5)/w; float ln=1.-smoothstep(.55,1.25,min(q.x,q.y));
    bool sep=dot(uCW-vWP,n)*dot(uP-vWP,n)<0.&&t<L+.6;
    float m=sep?1.-smoothstep(4.6,5.2,off):0.;
    if(m>0.&&bayer(gl_FragCoord.xy)<m){ if(uCut<1.5&&e.y<.7&&ln>.5) gLine=true; else discard; }
  }
  #else
  if(vWP.y>.12&&t<L-.1&&off<4.6&&abs(texelFetch(uRoomTab,ivec2(roomAt(vWP),1),0).w-uPR)>.5) discard; // tall things in other rooms
  float R=.15+.85*t/L; float m=(1.-smoothstep(R*.95,R,off))*step(.12,vWP.y)*step(t,L-.32);
  if(m>0.&&bayer(gl_FragCoord.xy)<m) discard;
  #endif
}
#endif
#ifdef DOLL
if(uDoll>0.){ vec2 c=vWP.xz-vec2(6.,4.5); vec2 v=normalize(uCW.xz-vec2(6.,4.5)+1e-4); float s=dot(c,v)/5.; float el=smoothstep(.72,.95,normalize(uCW-vec3(6.,0.,4.5)).y);
  float hc=mix(3.,.32,smoothstep(-.15,.75,s)*(1.-el)*uDoll); if(vWP.y>hc) discard; }
#endif
`;
function patch(m,o){
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,U);
    const def=(o.shell?'#define SHELL\n':'')+(o.cut?'#define CUTS\n':'')+(o.doll?'#define DOLL\n':'');
    s.vertexShader=def+'varying vec3 vWP;\n'+(o.shell?'attribute vec2 lm; varying vec2 vLM;\n':'')+s.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz;'+(o.shell?'vLM=lm;':''));
    s.fragmentShader=def+s.fragmentShader.replace('#include <common>','#include <common>\n'+FRAG_HEAD)
     .replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\n'+CUT)
     .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
       vec3 wn=inverseTransformDirection(normal,viewMatrix); int rid=roomAt(vWP+wn*.12); gLamp=texelFetch(uRoomTab,ivec2(rid,1),0).x; ${o.glow?'totalEmissiveRadiance*=gLamp;':''}`)
     .replace('#include <lights_fragment_maps>',`#include <lights_fragment_maps>
       #ifdef SHELL
       vec3 a1=texture2D(uLD,vLM).rgb,b1=texture2D(uLL,vLM).rgb; vec3 rl=a1*a1*uLM.x*uDay+b1*b1*uLM.y*gLamp*uLampK;
       if(wn.y>.9&&vWP.y<.05) rl*=texture2D(uContact,vec2((vWP.x+.4)/12.8,(vWP.z+.4)/10.)).r;
       if(uCut>.5||uDoll>0.){vec3 raw=a1*a1+b1*b1; float lit=smoothstep(.0,.03,dot(raw,vec3(.33))); if(lit<1.) rl=mix(roomLight(wn,rid)*.8,rl,lit);} // faces hidden from the bake
       #else
       vec3 rl=roomLight(wn,rid);
       #endif
       irradiance=rl*PI; 
       #ifdef USE_ENVMAP
       iblIrradiance=vec3(0.); radiance*=clamp(dot(rl,vec3(.33))*uEnvK,0.,1.6);
       #endif`)
     .replace('#include <opaque_fragment>',`${o.cap?'if(!gl_FrontFacing) outgoingLight=vec3(.045,.045,.05);':''}
       #include <opaque_fragment>
       if(gLine) gl_FragColor=vec4(vec3(.36,.38,.41),1.);`);
  };
  m.customProgramCacheKey=()=>JSON.stringify(o); return m;
}
function material(name,cls){
  const k=name+'|'+cls; if(mats[k]) return mats[k];
  const d=S.materials[name]||{c:[.6,.6,.6],r:.8,m:0,a:1,e:0,t:null};
  const m=new THREE.MeshStandardMaterial({color:d.t?0xffffff:new THREE.Color(...d.c),roughness:Math.max(d.r,.06),metalness:d.m,map:d.t?T[d.t]:null});
  if(d.k>0) m.roughness*=.8;
  if(d.a<1){m.transparent=true; m.opacity=d.a; m.depthWrite=false; if(d.a<.2) m.opacity=.1}
  const glow=d.e>0; if(glow){m.emissive=new THREE.Color(...d.c); m.emissiveIntensity=Math.min(d.e*.32,3); if(d.t){m.emissive.set(0xffffff); m.emissiveMap=T[d.t]; m.emissiveIntensity=.8}}
  const shell=cls==='shell', ceil=name==='Ceiling_White'&&shell, floor=shell&&/^(Floor|Tile_Floor)/.test(name), wall=shell&&!ceil&&!floor;
  if(wall) m.side=THREE.DoubleSide; if(/Sheer|Curtain|Glass|Blind/.test(name)) m.side=THREE.DoubleSide;
  if(name==='Wall_Cut') m.color.setRGB(.05,.05,.055);
  m.userData={ceil,doll:wall||cls==='arch'};
  return mats[k]=patch(m,{shell,cut:!floor&&cls!=='low',doll:wall||cls==='arch',cap:wall,glow});
}

// ---------------------------------------------------------------- build
const geos=[], pick=[];
function geometry(i){
  if(geos[i]) return geos[i]; const d=S.meshes[i],g=new THREE.BufferGeometry;
  const q=new Uint16Array(SB,d.p,d.nv*4),p=new Float32Array(d.nv*3); for(let v=0;v<d.nv;v++)for(let a=0;a<3;a++)p[v*3+a]=d.lo[a]+q[v*4+a]/65535*d.sz[a];
  const n4=new Int8Array(SB,d.n,d.nv*4),n=new Int8Array(d.nv*3); for(let v=0;v<d.nv;v++)for(let a=0;a<3;a++)n[v*3+a]=n4[v*4+a];
  g.setAttribute('position',new THREE.BufferAttribute(p,3)); g.setAttribute('normal',new THREE.BufferAttribute(n,3,true)); g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(SB,d.u,d.nv*2),2));
  if(d.l!==undefined) g.setAttribute('lm',new THREE.BufferAttribute(new Uint16Array(SB,d.l,d.nv*2),2,true));
  g.setIndex(new THREE.BufferAttribute(new (d.big?Uint32Array:Uint16Array)(SB,d.i,d.ni),1));
  d.groups.forEach((x,k)=>g.addGroup(x[0],x[1],k)); g.computeBoundingBox(); g.computeBoundingSphere(); return geos[i]=g;
}
// things that belong together: removing the first also removes the rest
const SETS={Sofa_L_Chaise:/^Cushion_(Yellow|Mint|Grey)|^Throw_/,TV_Console:/^TV_50|^Vase_Brown|^Antler/,Coffee_Table:/^Wooden_Bowl/,Dining_Table_Glass:/^Table_Runner|^Place_Setting|^Vase_Red/,
 Kitchen_Base_Cabinets:/^Gas_Hob|^Kitchen_(Sink|Faucet)|^Sink_|^Counter_|^Frying|^Cooking/,Fridge_2Door_410L:/^Fridge_Door/,Bed_Queen_DarkWood:/^Pillow_White(\.00[123])?$|^Cushion_Pattern/,Gateleg_Table_Drawers:/^Fruit_|^Glass_Jar/,Drawer_Chest_White:/^Storage_Boxes/,'Drawer_Chest_White.001':/^Desk_Accessories/,
 Bed_Double_GreyUpholstered:/^Pillow_White\.00[45]|^Cushion_Stripe/,Loft_Bed_Desk_Unit:/^Plush|^Pillow_White\.006|^Cushion_Charcoal$/,Bed_Single_White:/^Pillow_White\.007|^Cushion_Charcoal\.001/,Walkin_Wardrobe_Run:/^WardrobeDoor|^Walkin_(Clothes|Accessories)/,Makeup_Desk:/^Makeup_Cosmetics/,Shelf_Oak_Hooks:/^Tote|^Cap_/};
const LABEL=[[/^Sofa/,'sofa'],[/^Dining_Chair/,'dining chair'],[/^Chair_White/,'study chair'],[/^Makeup_Chair/,'make-up chair'],[/^WC/,'toilet'],[/^Bed_Queen/,'queen bed'],[/^Bed_Double/,'double bed'],[/^Bed_Single/,'single bed'],[/^Loft_Bed/,'loft bed and desk'],[/^Fridge_2/,'fridge'],[/^Fridge_Door_Fr.*zer/,'freezer door'],[/^Fridge_Door/,'fridge door'],[/^WardrobeDoor.*Loft/,'top wardrobe door'],[/^WardrobeDoor/,'wardrobe door'],[/^Walkin_Wardrobe/,'wardrobe'],[/^Walkin_Mirror/,'full-length mirror'],[/^Walkin_/,'wardrobe items'],[/^TV_50/,'TV'],[/^TV_Con/,'TV console'],[/^Leaning/,'leaning mirror'],[/^Pendant/,'pendant light'],[/^Gas_Hob/,'gas hob'],[/^Cooker_Hood/,'cooker hood'],[/^Kitchen_Sink/,'kitchen sink'],[/^Kitchen_Base/,'kitchen cabinets'],[/^Kitchen_Wall/,'wall cabinets'],[/^Rug|Walkin_Rug/,'rug'],[/^Vanity/,'basin'],[/^Water_Heater/,'shower'],[/^Place_Setting/,'place setting'],[/^Pillow/,'pillow'],[/^Cushion/,'cushion'],[/^Gateleg/,'side table'],[/^Drawer/,'drawer chest'],[/^WallArt/,'wall art'],[/^Shelf/,'shelf'],[/^Curtain|^Sheer/,'curtain'],[/^Zebra/,'blind'],[/^Light_Switch/,'light switch'],[/^Slider/,'balcony door']];
const label=n=>{for(const[r,l]of LABEL)if(r.test(n))return l; return n.replace(/\.\d+$/,'').replace(/_/g,' ').toLowerCase()};
const cap=s=>s[0].toUpperCase()+s.slice(1);
// closed angle (deg) of every room door, from the plan
const DOORS={Entrance:[180,'main door'],Dining:[450,'dining door'],Master:[180,'master bedroom door'],Bed1:[450,'bedroom 1 door'],Bed2:[360,'bedroom 2 door'],Bed3:[360,'bedroom 3 door'],Bed4:[180,'wardrobe room door'],BathMaster:[180,'master bath door'],Bath1:[360,'bath 1 door'],Bath3:[450,'bath 3 door'],Laundry:[450,'laundry door'],BathKitchen:[270,'kitchen bath door']};
const ROT={Entrance:92,Dining:364,Master:92,Bed1:370,Bed2:446,Bed3:280,Bed4:270,BathMaster:266,Bath1:280,Bath3:364,Laundry:366,BathKitchen:358};
const FIXED=/^(DoorFrame|Window_|Slider|Handrail|Skirting|Downlight|AC_|Smoke|Ceiling|Pelmet|Light_Switch|Floor_Trap|Door_)/;
const doors=[], swings=new Set, mirrors=[];
function build(){
  for(const o of S.objects){
    const shell=o.n==='SHELL', arch=/^0[3456]$/.test(o.c), d=S.meshes[o.m], cls=shell?'shell':arch?'arch':o.t[13]+d.lo[1]+d.sz[1]>1.15?'furn':'low';
    const m=new THREE.Mesh(geometry(o.m),d.groups.map(g=>material(g[2],cls)));
    m.name=o.n; m.applyMatrix4(new THREE.Matrix4().fromArray(o.t)); m.receiveShadow=true;
    m.castShadow=!/^(Sheer|Window|Slider|Downlight|AC_|Smoke|Pendant|Handrail)/.test(o.n);
    if(o.c==='03') m.userData.ceiling=true;
    scene.add(m); m.updateMatrixWorld();
    const b=new THREE.Box3().setFromObject(m,true);
    const e=objs[o.n]={n:o.n,mesh:m,col:o.c,label:label(o.n),box:b,removable:!shell&&!FIXED.test(o.n),kids:[]};
    m.userData.e=e; if(o.c!=='03') pick.push(m);
    if(!shell&&!arch&&b.min.y<.3&&b.max.y>.07) m.layers.enable(1); // casts a soft floor shadow
    d.groups.forEach((g,k)=>{if(g[2]==='Mirror') mirrors.push(makeMirror(e,k))});
  }
  for(const[k,r]of Object.entries(SETS)) for(const n in objs) if(n!==k&&r.test(n)) objs[k].kids.push(objs[n]);
  for(const s of ['Living','Bed1','Bed2','Bed3','Master']){const g=[`Curtain_${s}_L`,`Curtain_${s}_R`,`Sheer_${s}`,`CurtainTrack_${s}`].map(n=>objs[n]); for(const a of g){a.kids=g.filter(x=>x!==a); a.label='curtains'}}
  // doors
  for(const[k,[c,l]]of Object.entries(DOORS)) door(objs['Door_'+k],l,c*D2R,ROT[k]*D2R,true);
  for(const n in objs) if(/^WardrobeDoor|^Fridge_Door/.test(n)){
    const e=objs[n],o=e.mesh.getWorldPosition(new V3),c=e.box.getCenter(new V3),r=new THREE.Euler().setFromQuaternion(e.mesh.quaternion,'YXZ').y,out=/^Fridge/.test(n)?1:-1;
    const sw=a=>{const dx=c.x-o.x,dz=c.z-o.z;return(dx*Math.cos(a)+dz*Math.sin(a))*out}; const a=100*D2R*(sw(1.7)>sw(-1.7)?1:-1);
    door(e,e.label,r,r+a,false);
  }
  const sl=objs.Slider_Moving; sl.slide=true; sl.label='balcony door'; sl.x0=sl.mesh.position.x; sl.t=sl.goal=0; doors.push(sl); objs.Slider_Fixed.proxy=sl;
  // sun-proof roof that is never drawn, so hiding the ceilings doesn't flood the rooms
  const roof=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false})); 
  for(const r of NAV.rooms) if(r.name!=='Balcony'){const m=roof.clone(); m.position.set((r.x0+r.x1)/2,2.8,(r.z0+r.z1)/2); m.scale.set(r.x1-r.x0+.02,.08,r.z1-r.z0+.02); m.castShadow=true; m.renderOrder=-1; scene.add(m)}
}
function lobbyInit(){ // plain corridor outside the main door
  const g=new THREE.Group,M=(c,r=.9)=>new THREE.MeshBasicMaterial({color:c}); const add=(w,h,x,y,z,rx,ry,c)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),M(c)); m.position.set(x,y,z); m.rotation.set(rx,ry,0); g.add(m)};
  add(3.2,2,1.5,-.03,8.01,-PI/2,0,'#8b8680'); add(3.2,2,1.5,2.6,8.01,PI/2,0,'#b9b5ac'); add(3.2,2.7,1.5,1.3,9,0,PI,'#c4bfb5'); add(2,2.7,-.1,1.3,8,0,PI/2,'#b2ada3'); scene.add(g); man.lobby=g }
function door(e,l,closed,open,room){Object.assign(e,{label:l,closed,open,t:room?1:0,goal:room?1:0,room}); e.removable=false; doors.push(e); if(e.n==='Door_Entrance') e.t=e.goal=0; poseDoor(e)}
function poseDoor(e){
  const k=e.t*e.t*(3-2*e.t);
  if(e.slide) e.mesh.position.x=e.x0-.55*k; else e.mesh.rotation.set(0,e.closed+(e.open-e.closed)*k,0);
}
function makeMirror(e,k){
  const g=e.mesh.geometry,gr=g.groups[k],ix=g.index,p=g.attributes.position,nr=g.attributes.normal,mw=e.mesh.matrixWorld,v=[],n=new V3,c=new V3;
  for(let i=gr.start;i<gr.start+gr.count;i++){v.push(new V3().fromBufferAttribute(p,ix.getX(i)).applyMatrix4(mw)); n.add(new V3().fromBufferAttribute(nr,ix.getX(i)).transformDirection(mw))}
  // keep the front face only
  const best=new V3; let area=0; for(let i=0;i<v.length;i+=3){const f=new V3().crossVectors(v[i+1].clone().sub(v[i]),v[i+2].clone().sub(v[i])); if(f.length()>area){area=f.length();best.copy(f).normalize()}}
  const fr=[]; let far=-1e9; for(let i=0;i<v.length;i+=3) for(const s of[0,1,2]) far=Math.max(far,v[i+s].dot(best));
  for(let i=0;i<v.length;i+=3) if([0,1,2].every(s=>far-v[i+s].dot(best)<.004)) fr.push(v[i],v[i+1],v[i+2]);
  const bb=new THREE.Box3().setFromPoints(fr); bb.getCenter(c);
  const q=new THREE.Quaternion().setFromUnitVectors(new V3(0,0,1),best),qi=q.clone().invert(),geo=new THREE.BufferGeometry().setFromPoints(fr.map(x=>x.clone().sub(c).applyQuaternion(qi)));
  return{e,c:c.addScaledVector(best,.003),n:best,q,geo,r:null};
}
function mirrorFor(m){
  if(m.r) return m.r; const r=m.r=new Reflector(m.geo,{textureWidth:768,textureHeight:1024,color:0xb9c1c1,clipBias:.001,multisample:4});
  r.position.copy(m.c); r.quaternion.copy(m.q); const f=r.onBeforeRender;
  r.onBeforeRender=(...a)=>{ if(inMirror) return; inMirror=true; const c=U.uCut.value,d=U.uDoll.value,v=man.root.visible; U.uCut.value=0;U.uDoll.value=0;man.root.visible=true; for(const x of mirrors) if(x.r&&x.r!==r) x.r.visible=false; f.apply(r,a); U.uCut.value=c;U.uDoll.value=d;man.root.visible=v; inMirror=false};
  scene.add(r); return r;
}
let inMirror=false;

// ---------------------------------------------------------------- soft contact shadows on the floor
const contact={};
function contactInit(){
  const W=LITE?768:1152,H=Math.round(W*10/12.8),o={type:THREE.UnsignedByteType}; contact.a=new THREE.WebGLRenderTarget(W,H,o); contact.b=new THREE.WebGLRenderTarget(W,H,o);
  const c=contact.cam=new THREE.OrthographicCamera(-6.4,6.4,5,-5,.01,.46); c.position.set(6,-.03,4.6); c.up.set(0,0,1); c.lookAt(6,1,4.6); c.layers.set(1); c.updateMatrixWorld();
  contact.mat=new THREE.ShaderMaterial({side:THREE.DoubleSide,vertexShader:'varying float h;void main(){vec4 w=modelMatrix*vec4(position,1.);h=w.y;gl_Position=projectionMatrix*viewMatrix*w;}',fragmentShader:'varying float h;void main(){float k=clamp(h/.42,0.,1.);gl_FragColor=vec4(vec3(mix(.12,1.,sqrt(k))),1.);}'});
  contact.blur=new THREE.ShaderMaterial({uniforms:{t:{value:null},d:{value:new THREE.Vector2}},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'varying vec2 u;uniform sampler2D t;uniform vec2 d;void main(){float s=0.,w=0.;for(int i=-7;i<=7;i++){float g=exp(-float(i*i)/22.);s+=g*texture2D(t,u+d*float(i)).r;w+=g;}gl_FragColor=vec4(vec3(s/w),1.);}',depthTest:false});
  contact.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),contact.blur); contact.qs=new THREE.Scene; contact.qs.add(contact.quad); contact.qc=new THREE.Camera;
}
function contactUpdate(){
  const {a,b,cam,mat,blur,qs,qc}=contact, bg=scene.background,cc=new THREE.Color; renderer.getClearColor(cc); const ca=renderer.getClearAlpha();
  scene.overrideMaterial=mat; scene.background=null; renderer.setClearColor(0xffffff,1); renderer.setRenderTarget(a); renderer.clear(); renderer.render(scene,cam); scene.overrideMaterial=null; scene.background=bg;
  const st=1.5/a.width; for(const s of[1,2]){blur.uniforms.t.value=a.texture; blur.uniforms.d.value.set(st*s,0); renderer.setRenderTarget(b); renderer.render(qs,qc); blur.uniforms.t.value=b.texture; blur.uniforms.d.value.set(0,st*s*1.28); renderer.setRenderTarget(a); renderer.render(qs,qc)}
  renderer.setRenderTarget(null); renderer.setClearColor(cc,ca); U.uContact.value=a.texture;
}

// ---------------------------------------------------------------- walking grid
const CS=.04,GX=-.4,GZ=-.4,GW=330,GH=260,grid=new Uint8Array(GW*GH); let WALLN;
const cell=(x,z)=>{const i=Math.floor((x-GX)/CS),j=Math.floor((z-GZ)/CS);return i<0||j<0||i>=GW||j>=GH?-1:j*GW+i};
function cellsIn(x0,z0,x1,z1){const o=[];for(let j=Math.max(0,Math.ceil((z0-GZ)/CS-.5));(j+.5)*CS+GZ<z1&&j<GH;j++)for(let i=Math.max(0,Math.ceil((x0-GX)/CS-.5));(i+.5)*CS+GX<x1&&i<GW;i++)o.push(j*GW+i);return o}
function footprint(e){ // cells an object covers between shin and chest height
  const g=e.mesh.geometry,p=g.attributes.position,ix=g.index,mw=e.mesh.matrixWorld,a=new V3,b=new V3,c=new V3,row={};
  const mark=(x,z)=>{const k=cell(x,z);if(k<0)return;const j=(k/GW)|0,i=k%GW,r=row[j]||(row[j]=[i,i]);if(i<r[0])r[0]=i;if(i>r[1])r[1]=i};
  for(let i=0;i<ix.count;i+=3){a.fromBufferAttribute(p,ix.getX(i)).applyMatrix4(mw);b.fromBufferAttribute(p,ix.getX(i+1)).applyMatrix4(mw);c.fromBufferAttribute(p,ix.getX(i+2)).applyMatrix4(mw);
    if(Math.max(a.y,b.y,c.y)<.15||Math.min(a.y,b.y,c.y)>1.3) continue; const n=Math.min(60,Math.ceil(Math.max(a.distanceTo(b),b.distanceTo(c),c.distanceTo(a))/CS*1.2)+1);
    for(let u=0;u<=n;u++)for(let v=0;v<=n-u;v++){const s=u/n,t=v/n,w=1-s-t;mark(a.x*s+b.x*t+c.x*w,a.z*s+b.z*t+c.z*w)}}
  const o=[];for(const j in row)for(let i=row[j][0];i<=row[j][1];i++)o.push(j*GW+i);return o;
}
function navInit(){
  WALLN=new Uint8Array(GW*GH); for(const w of NAV.walls) for(const k of cellsIn(...w)) WALLN[k]=1;
  for(let j=0;j<GH;j++)for(let i=0;i<GW;i++){const x=(i+.5)*CS+GX,z=(j+.5)*CS+GZ; if(!NAV.rooms.some(r=>x>=r.x0-.01&&x<=r.x1+.01&&z>=r.z0-.01&&z<=r.z1+.01)) WALLN[j*GW+i]=2}
  for(const e of Object.values(objs)){
    if(/^(SH|0[1-6])$/.test(e.col)||/^WardrobeDoor|^Fridge_Door|^Walkin_(Clothes|Acc)|Mat$|Rug|Throw|Cushion|Pillow/.test(e.n)||e.box.min.y>1.2||e.box.max.y<.15) continue;
    e.cells=footprint(e); for(const k of e.cells) grid[k]++;
  }
  const near={Entrance:[2.05,6.8,2.95,7],Dining:[3.04,4.79,3.16,5.71],Master:[1.98,4.54,2.86,4.66],Bed1:[9.08,2.51,9.2,3.27],Bed2:[6.24,2.39,7.16,2.51],Bed3:[8.35,3.27,9.15,3.39],Bed4:[6.21,3.27,7.05,3.39],BathMaster:[.94,4.54,1.76,4.66],Bath1:[10.54,3.27,11.16,3.39],Bath3:[10.44,5.34,10.56,6.11],Laundry:[4.89,6.59,5.01,7.46],BathKitchen:[4.89,7.84,5.01,8.66]};
  for(const k in near) objs['Door_'+k].gate=cellsIn(...near[k]);
  objs.Slider_Moving.gate=cellsIn(1.6,.76,2.8,.9); objs.Slider_Moving.half=cellsIn(2.2,.76,2.8,.9);
  gates(); 
}
let gateSet=new Set;
function gates(){gateSet=new Set; for(const d of doors){ if(d.gate&&d.goal<.5) d.gate.forEach(k=>gateSet.add(k)); }}
const RAD=.155; let ghost=false;
function hits(x,z,r=RAD){let n=0;const s=Math.ceil(r/CS);const ci=Math.floor((x-GX)/CS),cj=Math.floor((z-GZ)/CS);
  for(let j=cj-s;j<=cj+s;j++)for(let i=ci-s;i<=ci+s;i++){if(i<0||j<0||i>=GW||j>=GH){n+=5;continue}const dx=(i+.5)*CS+GX-x,dz=(j+.5)*CS+GZ-z;if(dx*dx+dz*dz>r*r)continue;const k=j*GW+i;if(WALLN[k]&&!(ghost&&WALLN[k]===1)&&!(ghost&&inHome(x,z)))n++;else if(!ghost&&(grid[k]||gateSet.has(k)))n++}return n}
const WAYS=[0,.3,-.3,.6,-.6,.9,-.9,1.15,-1.15,1.4,-1.4]; // straight on, else slide round the corner
const inHome=(x,z)=>x>.1&&x<11.9&&z>.1&&z<8.95;
function freeNear(x,z,R=2){for(let r=0;r<R;r+=.06)for(let k=0;k<Math.max(1,r*40);k++){const a=k/Math.max(1,r*40)*2*PI,px=x+Math.cos(a)*r,pz=z+Math.sin(a)*r;if(!hits(px,pz)&&roomOf(px,pz)===roomOf(x,z))return[px,pz]}return null}
function roomOf(x,z){let b=1e9,k=null;for(const r of NAV.rooms){const d=Math.hypot(Math.max(r.x0-x,0,x-r.x1),Math.max(r.z0-z,0,z-r.z1));if(d<b){b=d;k=r}}return k}

// ---------------------------------------------------------------- the man, 175 cm
const man={bones:{},root:new THREE.Group,yaw:PI,phase:0,walk:0,sit:0};
function buildMan(){
  const skel=MAN.bones.map(([n,p,h])=>{const b=new THREE.Bone; b.name=n; b.userData.h=h; man.bones[n]=b; return b});
  MAN.bones.forEach(([n,p,h],i)=>{const q=p<0?[0,0,0]:MAN.bones[p][2]; skel[i].position.set(h[0]-q[0],h[1]-q[1],h[2]-q[2]); if(p>=0) skel[p].add(skel[i]); else man.root.add(skel[i])});
  man.root.updateMatrixWorld(true); const sk=new THREE.Skeleton(skel);
  const C={skin:['#b9825c',.55],shirt:['#2f6f8a',.9],trousers:['#4b4438',.92],shoes:['#e9e5dd',.6],hair:['#15100d',.6],eyes:['#120b08',.15],brows:['#17110d',.8]};
  for(const d of MAN.parts){const g=new THREE.BufferGeometry; const n4=new Int8Array(MB,d.nn,d.nv*4),n=new Int8Array(d.nv*3); for(let v=0;v<d.nv;v++)for(let a=0;a<3;a++)n[v*3+a]=n4[v*4+a];
    g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(MB,d.p,d.nv*3),3)); g.setAttribute('normal',new THREE.BufferAttribute(n,3,true)); g.setAttribute('skinIndex',new THREE.BufferAttribute(new Uint8Array(MB,d.s,d.nv*4),4)); g.setAttribute('skinWeight',new THREE.BufferAttribute(new Uint8Array(MB,d.w,d.nv*4),4,true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(MB,d.i,d.ni),1));
    const m=new THREE.SkinnedMesh(g,patch(new THREE.MeshStandardMaterial({color:C[d.n][0],roughness:C[d.n][1]}),{man:1})); if(d.sit!==undefined){g.morphAttributes.position=[new THREE.BufferAttribute(new Float32Array(MB,d.sit,d.nv*3),3)]; g.morphTargetsRelative=true; m.updateMorphTargets(); man.shirt=m} m.bind(sk,new THREE.Matrix4); m.frustumCulled=false; m.castShadow=false; m.receiveShadow=true; man.root.add(m)}
  const bl=document.createElement('canvas'); bl.width=bl.height=64; const x=bl.getContext('2d'),gr=x.createRadialGradient(32,32,2,32,32,32); gr.addColorStop(0,'rgba(0,0,0,.55)'); gr.addColorStop(1,'rgba(0,0,0,0)'); x.fillStyle=gr; x.fillRect(0,0,64,64);
  man.blob=new THREE.Mesh(new THREE.PlaneGeometry(.75,.75).rotateX(-PI/2),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(bl),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2})); man.blob.position.y=.006; man.root.add(man.blob); scene.add(man.root);
}
function poseMan(dt,speed){
  const b=man.bones,w=man.walk+=(clamp(speed/1.35,0,1.35)-man.walk)*Math.min(1,dt*9); man.phase+=dt*Math.min(speed,2.6)*4.4; const s=Math.sin(man.phase),c=Math.cos(man.phase),t=man.sit*man.sit*(3-2*man.sit),i=1-t,time=performance.now()/1000,br=Math.sin(time*1.6)*.012;
  const leg=(k,sg)=>{b['leg'+k].rotation.set((-sg*s*.46*w)*i-1.5*t,0,(k==='L'?.09:-.09)*t); b['shin'+k].rotation.x=(.05+w*(.12+.85*Math.max(0,sg*c)))*i+1.47*t; b['foot'+k].rotation.x=w*i*(sg*s*-.12+.25*Math.max(0,-sg*s*.5))*.6; };
  leg('L',1); leg('R',-1);
  const arm=(k,sg)=>{const q=k==='L'?1:-1; b['arm'+k].rotation.set((sg*s*.42*w)*i-.27*t,0,-.09*q*i-.03*q*t); b['fore'+k].rotation.set(-(.12+.32*w)*i-.92*t,0,-.05*q*i-.46*q*t); b['hand'+k].rotation.set(-.32*t,0,.2*q*t)}; arm('L',1); arm('R',-1);
  if(man.shirt) man.shirt.morphTargetInfluences[0]=t;
  b.hips.position.y=.95+(Math.abs(c)*.022-.016)*w*i; b.hips.rotation.y=s*.06*w*i; b.spine.rotation.set(.02+br*.5-.06*t,-s*.05*w*i,0); b.chest.rotation.set(br,-s*.05*w*i,0); b.head.rotation.set(-.02,s*.04*w*i,0);
}

// ---------------------------------------------------------------- player
const P={x:2.45,z:6.2,y:0,yaw:PI,pitch:-.04,sitting:null,dist:2.7,view:'first'}; const keys=new Set, stick={x:0,y:0}; const cam={pos:new V3,look:new V3,blend:1,from:new V3,fromQ:new THREE.Quaternion};
const fwd=(y=P.yaw)=>new V3(Math.sin(y),0,Math.cos(y));
const SEATS=[];
function seatsInit(){
  const add=(n,x,z,yaw,h)=>{const e=objs[n]; if(h===undefined){const rc=new THREE.Raycaster(new V3(x,1.05,z),new V3(0,-1,0)); const r=rc.intersectObject(e.mesh)[0]; h=r?clamp(r.point.y,.36,.62):.46} SEATS.push({e,x,z,yaw,h}); e.seat=true};
  add('Sofa_L_Chaise',3.84,1.72,PI/2); add('Sofa_L_Chaise',3.84,2.3,PI/2); add('Sofa_L_Chaise',4.35,.9,PI/2);
  for(const n in objs){const e=objs[n],m=e.mesh,o=m.position; if(!/^(Dining_Chair|Chair_White|Makeup_Chair|WC_)/.test(n)) continue; const f=new V3(0,0,-1).applyQuaternion(m.quaternion),y=Math.atan2(f.x,f.z),k=/^WC/.test(n)?.39:.03; add(n,o.x+f.x*k,o.z+f.z*k,y,/^WC/.test(n)?.40:undefined)}
  add('Bed_Queen_DarkWood',1.2,1.98,-PI/2); add('Bed_Double_GreyUpholstered',10.7,1.92,0); add('Bed_Single_White',9.68,4.75,-PI/2);
}
function sit(st){ if(P.sitting) return; P.sitting=st; P.back=[P.x,P.z]; P.from={x:P.x,z:P.z,yaw:man.yaw}; P.sitT=0; if(P.view==='first'){P.yaw=nearAngle(P.yaw,st.yaw); P.pitch=-.08} setTarget(null); toast(`Sitting on the ${st.e.label}. Move to stand up.`) }
const nearAngle=(a,b)=>b+Math.round((a-b)/(2*PI))*2*PI;
function stand(){ const s=P.sitting; if(!s||P.rising) return; P.rising=true; const f=[s.x+Math.sin(s.yaw)*.62,s.z+Math.cos(s.yaw)*.62]; const q=!hits(...f)?f:(freeNear(...f,1)||P.back); P.up={x:q[0],z:q[1]} }

// ---------------------------------------------------------------- actions
const hist=[];
function setGone(e,g,quiet){ if(!!e.gone===g) return; e.gone=g; e.mesh.visible=!g; const i=pick.indexOf(e.mesh); if(g){if(i>=0)pick.splice(i,1)}else if(i<0)pick.push(e.mesh); if(e.cells) for(const k of e.cells) grid[k]+=g?-1:1; if(!quiet) dirty() }
function dirty(){ renderer.shadowMap.needsUpdate=true; contactDirty=true; mapBase=null }
let contactDirty=true;
function remove(e){ const a=[e,...e.kids].filter(x=>!x.gone); if(P.sitting&&a.includes(P.sitting.e)) stand(); a.forEach(x=>setGone(x,true,true)); dirty(); hist.push({n:e.label,a:a.map(x=>x.n)}); state.gone=hist; save(); setTarget(null); lists(); toast(`${cap(e.label)} removed`) }
function undo(i=hist.length-1){ const h=hist.splice(i,1)[0]; if(!h) return; h.a.forEach(n=>objs[n]&&setGone(objs[n],false,true)); dirty(); unstick(); state.gone=hist; save(); lists(); toast(`${cap(h.n)} is back`) }
function unstick(){ if(!P.sitting&&hits(P.x,P.z)){const f=freeNear(P.x,P.z,3); if(f)[P.x,P.z]=f} }
function toggleDoor(d){ d.goal=d.goal>.5?0:1; swings.add(d); gates(); if(d.gate&&d.goal<.5&&hits(P.x,P.z)){const f=freeNear(P.x+(-Math.sin(P.yaw))*.2,P.z-Math.cos(P.yaw)*.2,1.2); if(f)[P.x,P.z]=f} }
const GROUPS=[['main','Living, dining, kitchen'],['foyer','Foyer'],['master','Master bedroom'],['bathm','Master bath'],['bed1','Bedroom 1'],['bath1','Bath 1'],['bed2','Bedroom 2'],['bed3','Bedroom 3'],['bath3','Bath 3'],['wardrobe','Wardrobe room'],['laundry','Laundry'],['bathk','Kitchen bath']];
const lamp={}; GROUPS.forEach(([k])=>lamp[k]=state.off.includes(k)?0:1); lamp.balcony=0; const lampNow={...lamp};
function setLamp(k,v){ lamp[k]=v; state.off=Object.keys(lamp).filter(k=>k!=='balcony'&&!lamp[k]); save(); lists() }
function setNight(n){ state.night=n; save(); U.uDay.value.setRGB(...(n?[.012,.018,.035]:[1,1,1])); sun.intensity=n?0:3.4; U.uLampK.value=n?1.0:.82; sky.material.map=n?skyN:skyD; renderer.toneMappingExposure=n?1.9:1.75; renderer.shadowMap.needsUpdate=true; envDirty=true; lists() }
// what each object offers
function actions(e){ if(!e||e.gone) return[]; if(e.proxy) e=e.proxy; const a=[];
  if(e.goal!==undefined) a.push({t:e.goal>.5?'Close':'Open',k:'E',f:()=>toggleDoor(e)});
  else if(/^Light_Switch/.test(e.n)){const r=roomOf(e.box.min.x/2+e.box.max.x/2,e.box.min.z/2+e.box.max.z/2); const g=switchRoom(e)||r.g; a.push({t:lamp[g]?'Turn off':'Turn on',k:'E',f:()=>setLamp(g,lamp[g]?0:1)})}
  else if(e.seat){ a.push({t:'Sit',k:'E',f:()=>{const c=hitPoint; const s=SEATS.filter(s=>s.e===e).sort((p,q)=>Math.hypot(p.x-c.x,p.z-c.z)-Math.hypot(q.x-c.x,q.z-c.z))[0]; if(P.view==='doll'){[P.x,P.z]=freeNear(s.x,s.z,2)||[P.x,P.z]; setView('third')} sit(s)}}) }
  if(e.removable) a.push({t:'Remove',k:'X',s:1,f:()=>remove(e)}); return a }
function switchRoom(e){const c=e.box.getCenter(new V3),n=new V3(0,0,-1).applyQuaternion(e.mesh.quaternion); return roomOf(c.x+n.x*.3,c.z+n.z*.3)?.g}
let target=null; const hitPoint=new V3; let hl;
function setTarget(e,pinned=false){ if(e?.proxy) e=e.proxy; const a=actions(e); if(!a.length) e=null; const sig=e?e.n+a.map(x=>x.t)+pinned:''; if(sig===setTarget.sig) return; setTarget.sig=sig; target=e; setTarget.pin=pinned;
  const el=$('#act'); el.hidden=!e; hl.visible=!!e; $('#dot').classList.toggle('on',!!e); if(!e) return;
  el.innerHTML=''; const b=document.createElement('b'); b.textContent=cap(e.label); el.append(b);
  for(const x of a){const q=document.createElement('button'); if(x.s) q.className='s'; if(!TOUCH){const k=document.createElement('kbd'); k.textContent=x.k; q.append(k)} q.append(x.t); q.onclick=ev=>{ev.stopPropagation(); x.f(); refresh(); canvas.focus({preventScroll:true})}; el.append(q)}
  hl.geometry=e.mesh.geometry; hl.matrix=e.mesh.matrixWorld; hl.matrixAutoUpdate=false }
const refresh=()=>{const t=target,p=setTarget.pin; setTarget.sig=null; setTarget(t,p)};
const act=k=>{const a=target&&actions(target).find(x=>x.k===k); if(a){a.f(); refresh()}};
const ray=new THREE.Raycaster; ray.layers.enableAll();
function cast(nx,ny,reach){ ray.setFromCamera({x:nx,y:ny},camera); ray.near=0; ray.far=P.view==='doll'?70:reach?reach+1+(P.view==='third'?P.dist:0):25;
  if(P.view==='third'&&state.wall) ray.near=Math.max(0,camera.position.distanceTo(headPos())-.55);
  let r=ray.intersectObjects(pick,false).filter(h=>{const m=h.object.material[h.face.materialIndex]; if(m?.userData.ceil&&P.view==='doll') return false; if(meas.on&&P.view==='doll') return !dollCut(m,h.point)&&!(m?.transparent&&m.opacity<.2); if(P.view==='doll'&&(h.object.name==='SHELL'&&h.point.y>.05&&h.face.normal.y<.5||/^0[456]/.test(h.object.userData.e.col)&&!h.object.userData.e.goal===undefined)) return false; return !(m?.transparent&&m.opacity<.2)});
  const h=r[0]; if(!h) return null; hitPoint.copy(h.point); if(reach&&Math.hypot(h.point.x-P.x,h.point.z-P.z)>reach) return null; return h }
const headPos=()=>new V3(P.x,1.3,P.z);
function nearest(){ // something useful just in front of the player
  let b=null,bd=1.05; const f=fwd(P.view==='third'?man.yaw:P.yaw); const test=(e,x,z)=>{const dx=x-P.x,dz=z-P.z,d=Math.hypot(dx,dz); if(d<bd&&(dx*f.x+dz*f.z)/(d+1e-4)>.35&&!e.gone){b=e;bd=d;hitPoint.set(x,.5,z)}};
  for(const s of SEATS) test(s.e,s.x,s.z); for(const d of doors) if(d.room){const c=new THREE.Vector3; new THREE.Box3().setFromObject(d.mesh).getCenter(c); test(d,c.x,c.z)} return b }

// ---------------------------------------------------------------- measure: click two ends, read metres
const meas={on:false,a:null,live:null,list:[],t:0}; const SNAP=TOUCH?22:14, metres=d=>d.toFixed(2)+' m';
const toPx=v=>{const p=v.clone().project(camera); return[(p.x*.5+.5)*innerWidth,(-p.y*.5+.5)*innerHeight]};
const sstep=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
function dollCut(m,p){ if(!m?.userData.doll) return false; // cut away in the dollhouse: same rule as the DOLL part of the shader
  const c=camera.position,vx=c.x-6,vz=c.z-4.5,l=Math.hypot(vx,vz)||1,s=((p.x-6)*vx+(p.z-4.5)*vz)/l/5,el=sstep(.72,.95,c.y/Math.hypot(vx,c.y,vz)),k=sstep(-.15,.75,s)*(1-el)*U.uDoll.value; return p.y>3+(.32-3)*k }
const inFront=v=>-v.clone().applyMatrix4(camera.matrixWorldInverse).z>.06;
function measPick(nx,ny){ const h=cast(nx,ny); if(!h) return null; // surface under the pointer, or a corner of it close by
  const p=h.point.clone(),sx=(nx*.5+.5)*innerWidth,sy=(-ny*.5+.5)*innerHeight,g=h.object.geometry.attributes.position; let bd=SNAP; p.snap=false;
  for(const i of[h.face.a,h.face.b,h.face.c]){ const v=new V3().fromBufferAttribute(g,i).applyMatrix4(h.object.matrixWorld); if(!inFront(v)||P.view==='doll'&&dollCut(h.object.material[h.face.materialIndex],v)) continue; const q=toPx(v),d=Math.hypot(q[0]-sx,q[1]-sy); if(d<bd){bd=d; p.copy(v); p.snap=true} } return p }
function measTap(nx,ny){ const p=measPick(nx,ny); if(!p){toast('Nothing to measure there');return} if(!meas.a) meas.a=p; else { if(meas.a.distanceTo(p)<.005) return; meas.list.push(measNew(meas.a,p)); meas.a=null } meas.live=null; measList() }
function measNew(a,b,live){ const N='http://www.w3.org/2000/svg',g=document.createElementNS(N,'g'),mk=(t,c)=>{const e=document.createElementNS(N,t); if(c) e.setAttribute('class',c); g.append(e); return e}; if(live) g.setAttribute('class','live');
  const m={a,b,g,lines:[mk('line','halo'),mk('line')],dots:[mk('circle'),mk('circle')],tag:document.createElement('b')}; m.dots.forEach(d=>d.setAttribute('r',5)); $('#meas svg').append(g); $('#meas').append(m.tag); return m }
function measDrop(m){ m.g.remove(); m.tag.remove() }
function measCancel(){ meas.a=null; measList() }
function measSet(on){ if(meas.on===on) return; meas.on=on; meas.a=meas.live=null; setTarget(null); measList(); ui() }
function measList(){ $('#mhint').textContent=meas.a?(TOUCH?'Now tap the other end.':'Now click the other end. Backspace cancels.'):TOUCH?'Tap one end, then the other.':'Click one end, then the other. Points snap to nearby corners.'; $('#mclear').hidden=!meas.list.length;
  $('#mlist').replaceChildren(...meas.list.map((m,i)=>{ const r=document.createElement('div'),s=document.createElement('span'),x=document.createElement('button'),h=Math.hypot(m.a.x-m.b.x,m.a.z-m.b.z),v=Math.abs(m.a.y-m.b.y); r.className='row'; s.textContent=`${i+1}.  ${metres(m.a.distanceTo(m.b))}`;
    if(h>.01&&v>.01){const k=document.createElement('small'); k.textContent=`${metres(h)} across, ${metres(v)} in height`; s.append(k)} x.textContent='Delete'; x.setAttribute('aria-label',`Delete measurement ${i+1}`); x.onclick=()=>{measDrop(m); meas.list.splice(meas.list.indexOf(m),1); measList()}; r.append(s,x); return r })) }
function onScreen([x0,y0],[x1,y1]){ let a=0,b=1; const dx=x1-x0,dy=y1-y0; for(const[p,q]of[[-dx,x0],[dx,innerWidth-x0],[-dy,y0],[dy,innerHeight-y0]]){ if(!p){if(q<0)return null;continue} const r=q/p; if(p<0) a=Math.max(a,r); else b=Math.min(b,r) } return a>b?null:[x0+dx*(a+b)/2,y0+dy*(a+b)/2] }
function measPut(m){ const E=[m.a,m.b].map(v=>v.clone().applyMatrix4(camera.matrixWorldInverse)),near=-.06,vis=E.map(v=>v.z<near); m.g.style.display=vis[0]||vis[1]?'':'none'; m.tag.hidden=true; if(!vis[0]&&!vis[1]) return;
  if(vis[0]!==vis[1]){const k=(near-E[0].z)/(E[1].z-E[0].z); E[vis[0]?1:0]=E[0].clone().lerp(E[1],k)} // one end is behind the camera
  const q=E.map(v=>{v.applyMatrix4(camera.projectionMatrix); return[(v.x*.5+.5)*innerWidth,(-v.y*.5+.5)*innerHeight]}); for(const l of m.lines){l.setAttribute('x1',q[0][0]);l.setAttribute('y1',q[0][1]);l.setAttribute('x2',q[1][0]);l.setAttribute('y2',q[1][1])}
  m.dots.forEach((d,i)=>{d.style.display=vis[i]?'':'none'; d.setAttribute('cx',q[i][0]); d.setAttribute('cy',q[i][1])}); const d=m.a.distanceTo(m.b),c=d>.001&&onScreen(...q); if(!c) return; m.tag.hidden=false; m.tag.textContent=metres(d); m.tag.style.transform=`translate(${c[0]}px,${c[1]}px) translate(-50%,-150%)` }
function measFrame(dt){ if(meas.on&&!TOUCH&&cam.blend===1&&(meas.t-=dt)<0){ meas.t=.05; meas.live=locked()?measPick(0,0):mouse.in?measPick(mouse.x,mouse.y):null }
  const a=meas.a||meas.live,b=meas.live||meas.a; if(meas.on&&a){ const m=meas.draft||(meas.draft=measNew(a,b,true)); m.a=a; m.b=b; m.dots[1].setAttribute('class',b.snap?'snap':''); measPut(m) } else if(meas.draft){measDrop(meas.draft); meas.draft=null}
  for(const m of meas.list) measPut(m) }

// ---------------------------------------------------------------- views
const orbit=new OrbitControls(camera,canvas); orbit.enabled=false; orbit.enableDamping=true; orbit.minDistance=3; orbit.maxDistance=46; orbit.maxPolarAngle=1.42; orbit.target.set(6,.4,4.5); orbit.zoomToCursor=false; orbit.screenSpacePanning=false;
function setView(v){ if(P.view===v&&setView.done) return; const old=P.view; setView.done=true; P.view=v; cam.from.copy(camera.position); cam.fromQ.copy(camera.quaternion); cam.blend=0; $$('#views button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===v));
  if(v==='doll'){document.exitPointerLock?.(); const n=innerWidth<700; dollCam.set(6+(n?5:3.2),n?32:13.6,4.5+(n?20:10.4)); orbit.target.set(6,.2,n?4.5:3.9)} else if(old==='doll'){P.pitch=v==='third'?-.3:-.05}
  if(v==='third'&&old==='first') P.pitch=Math.min(P.pitch,-.22); if(v==='first'){P.pitch=clamp(P.pitch+(old==='third'?.2:0),-1.3,1.3)}
  orbit.enabled=false; setTarget(null); ui() }
const dollCam=new V3; let started=false;
function ui(){ const d=P.view==='doll'; $('#labels').hidden=!d||!started||meas.on; $('#dot').hidden=d||!started||(P.view==='third'||meas.on)&&!locked()||TOUCH; $('#stick').hidden=!TOUCH||d||!started; $('#map').hidden=d&&TOUCH||!started; for(const s of['#where','#views','#tools']) $(s).hidden=!started; if(d) $('#where').hidden=true }
const locked=()=>document.pointerLockElement===canvas;
function lock(){ if(TOUCH) return; try{const p=canvas.requestPointerLock(); p?.catch?.(()=>{})}catch{} }

// ---------------------------------------------------------------- input
addEventListener('keydown',e=>{ if(!started||e.ctrlKey||e.metaKey||e.target.closest?.('.sheet')&&e.code==='Space') return; const k=e.code; keys.add(k); if(/^Arrow/.test(k)||k==='Space'&&e.target===canvas) e.preventDefault(); if(e.repeat) return;
  if(k==='KeyE'){ if(P.sitting) stand(); else act('E')} else if(k==='KeyX') act('X'); else if(k==='KeyV') setView({first:'third',third:'doll',doll:'first'}[P.view]); else if(k==='KeyZ') undo(); else if(k==='KeyM') $('#tools [data-s=measure]').click(); else if(k==='Backspace'&&meas.a){e.preventDefault(); measCancel()} });
addEventListener('keyup',e=>keys.delete(e.code)); addEventListener('blur',()=>keys.clear()); document.addEventListener('pointerlockchange',ui);
const wake=()=>{$('#wake').hidden=!started||TOUCH||document.hasFocus()}; addEventListener('blur',()=>setTimeout(wake,150)); addEventListener('focus',wake); $('#wake').onclick=()=>{window.focus(); canvas.focus({preventScroll:true}); wake(); if(P.view!=='doll') lock()};
const ptr=new Map; let pinch=0,moved=0,downAt=0; const mouse={x:0,y:0,in:false};
const look=(dx,dy,k)=>{P.yaw-=dx*k; P.pitch=clamp(P.pitch-dy*k,P.view==='third'?-1.25:-1.4,P.view==='third'?.25:1.35)};
canvas.addEventListener('pointerdown',e=>{window.focus(); canvas.focus({preventScroll:true}); ptr.set(e.pointerId,[e.clientX,e.clientY]); moved=0; downAt=performance.now(); if(P.view!=='doll'&&!locked()) try{canvas.setPointerCapture(e.pointerId)}catch{} });
canvas.addEventListener('pointermove',e=>{ mouse.x=e.clientX/innerWidth*2-1; mouse.y=1-e.clientY/innerHeight*2; mouse.in=true;
  if(locked()){look(e.movementX,e.movementY,.0021); return} const p=ptr.get(e.pointerId); if(!p) return; const dx=e.clientX-p[0],dy=e.clientY-p[1]; moved+=Math.abs(dx)+Math.abs(dy);
  if(P.view!=='doll'){ if(ptr.size===2){const o=[...ptr.entries()].find(([i])=>i!==e.pointerId)[1],n=Math.hypot(e.clientX-o[0],e.clientY-o[1]); if(pinch) zoom(-(n-pinch)*.012); pinch=n} else look(dx,dy,TOUCH?.0052:.0042)} ptr.set(e.pointerId,[e.clientX,e.clientY]) });
const up=e=>{ const had=ptr.delete(e.pointerId); if(ptr.size<2) pinch=0; if(!had||e.type==='pointercancel'||!started) return; if(moved<7&&performance.now()-downAt<450) tap(e) };
canvas.addEventListener('pointerup',up); canvas.addEventListener('pointercancel',up);
function tap(e){ if(meas.on){ if(locked()) measTap(0,0); else measTap(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2); return }
  if(locked()){ const a=target&&actions(target)[0]; if(a&&a.k==='E'){a.f(); refresh()} return }
  const h=cast(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2); if(!h){setTarget(null);return} const o=h.object.userData.e;
  if(actions(o).length) setTarget(o,true); else { setTarget(null); if(!TOUCH&&P.view!=='doll') lock() } }
const zoom=d=>{ if(P.view==='third') P.dist=clamp(P.dist+d,1.3,7); else if(P.view==='first'&&d>0.05&&(zoom.a=(zoom.a||0)+d)>.7){zoom.a=0;P.dist=1.6;setView('third')} };
canvas.addEventListener('wheel',e=>{ if(P.view==='doll') return; e.preventDefault(); if(P.view==='third'&&e.deltaY<0&&P.dist<=1.32){setView('first');return} zoom(Math.sign(e.deltaY)*.28)},{passive:false});
{ const el=$('#stick'),kn=el.firstElementChild; let id=null; const mv=e=>{const r=el.getBoundingClientRect(); let x=(e.clientX-r.left-62)/46,y=(e.clientY-r.top-62)/46; const l=Math.hypot(x,y); if(l>1){x/=l;y/=l} stick.x=x;stick.y=y;kn.style.transform=`translate(${x*37}px,${y*37}px)`};
  el.addEventListener('pointerdown',e=>{id=e.pointerId;el.setPointerCapture(id);mv(e)}); el.addEventListener('pointermove',e=>{if(e.pointerId===id)mv(e)}); const end=()=>{id=null;stick.x=stick.y=0;kn.style.transform=''}; el.addEventListener('pointerup',end); el.addEventListener('pointercancel',end) }
$$('#views button').forEach(b=>b.onclick=()=>{setView(b.dataset.v); canvas.focus({preventScroll:true})});
$$('#tools button').forEach(b=>b.onclick=()=>{const id='s-'+b.dataset.s,o=$('#'+id).hidden; $$('.sheet').forEach(s=>s.hidden=true); $$('#tools button').forEach(x=>x.setAttribute('aria-expanded',false)); $('#'+id).hidden=!o; b.setAttribute('aria-expanded',o); measSet(o&&b.dataset.s==='measure'); if(b.dataset.s==='measure') canvas.focus({preventScroll:true}); lists()});
$('#mclear').onclick=()=>{meas.list.forEach(measDrop); meas.list=[]; measList()};
$$('#time button').forEach(b=>b.onclick=()=>setNight(b.dataset.t==='night')); $$('#wmode button').forEach(b=>b.onclick=()=>{state.wall=+b.dataset.w; save(); lists()});
$('#ghost').onclick=()=>{ghost=!ghost; if(!ghost) unstick(); lists()}; $('#undo').onclick=()=>undo(); $('#restore').onclick=()=>{while(hist.length) undo(); toast('Everything is back')};
$('#alllamps').onclick=()=>{const on=GROUPS.some(([k])=>lamp[k]); GROUPS.forEach(([k])=>lamp[k]=on?0:1); setLamp('main',lamp.main)};
function lists(){ $('#lamps').replaceChildren(...GROUPS.map(([k,n])=>{const b=document.createElement('button'); b.className='row'; b.setAttribute('role','switch'); b.setAttribute('aria-checked',!!lamp[k]); b.append(n,document.createElement('i')); b.onclick=()=>setLamp(k,lamp[k]?0:1); return b}));
  $('#alllamps').textContent=GROUPS.some(([k])=>lamp[k])?'Turn all lights off':'Turn all lights on'; $$('#time button').forEach(b=>b.setAttribute('aria-pressed',(b.dataset.t==='night')===state.night)); $$('#wmode button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.w===state.wall)); $('#ghost').setAttribute('aria-checked',ghost);
  $('#gone').replaceChildren(...(hist.length?hist.map((h,i)=>{const b=document.createElement('button'); b.className='row'; b.append(cap(h.n)); const s=document.createElement('span'); s.textContent='Put back'; s.style.color='var(--teal)'; b.append(s); b.onclick=()=>undo(i); return b}).reverse():[Object.assign(document.createElement('p'),{textContent:'Nothing removed yet. Point at an object and choose Remove.'})])); $('#undo').disabled=$('#restore').disabled=!hist.length }

// ---------------------------------------------------------------- mini-map
let mapBase=null; const mc=$('#map canvas'),mx=mc.getContext('2d'),MS=416/12.6,mp=(x,z)=>[(x+.3)*MS,(z+.25)*MS];
function drawMap(){ if(!mapBase){mapBase=document.createElement('canvas'); mapBase.width=416; mapBase.height=318; const c=mapBase.getContext('2d'); c.fillStyle='#fbfaf7'; c.fillRect(0,0,416,318); for(const r of NAV.rooms){c.fillStyle=r.f<0?'#cfd8d8':'#ead9c6'; c.fillRect(...mp(r.x0,r.z0),(r.x1-r.x0)*MS,(r.z1-r.z0)*MS)} c.fillStyle='#bfa78f'; for(let k=0;k<grid.length;k++) if(grid[k]){const[x,y]=mp((k%GW)*CS+GX,((k/GW)|0)*CS+GZ); c.fillRect(x,y,CS*MS+.5,CS*MS+.5)} c.fillStyle='#3a3734'; for(const w of NAV.walls) c.fillRect(...mp(w[0],w[1]),(w[2]-w[0])*MS,(w[3]-w[1])*MS); c.fillStyle='#9cc3cc'; for(const w of NAV.windows){const v=w[2]-w[0]>w[3]-w[1]; c.fillRect(...mp(w[0]+(v?0:.06),w[1]+(v?.06:0)),(w[2]-w[0]-(v?0:.12))*MS,(w[3]-w[1]-(v?.12:0))*MS)}}
  mx.drawImage(mapBase,0,0); const[x,y]=mp(P.x,P.z),a=P.view==='first'?P.yaw:man.yaw; mx.save(); mx.translate(x,y); mx.rotate(-a+PI); mx.fillStyle='#17646d33'; mx.beginPath(); mx.moveTo(0,0); mx.arc(0,0,46,-PI/2-.55,-PI/2+.55); mx.fill(); mx.fillStyle='#17646d'; mx.strokeStyle='#fff'; mx.lineWidth=2.5; mx.beginPath(); mx.moveTo(0,-13); mx.lineTo(9,9); mx.lineTo(0,4); mx.lineTo(-9,9); mx.closePath(); mx.stroke(); mx.fill(); mx.restore() }
mc.addEventListener('click',e=>{const r=mc.getBoundingClientRect(); go((e.clientX-r.left)/r.width*416/MS-.3,(e.clientY-r.top)/r.height*318/MS-.25)});
function go(x,z,yaw){ const f=inHome(x,z)&&freeNear(x,z,2.2); if(!f) return; P.sitting=null; P.rising=false; man.sit=0; [P.x,P.z]=f; if(yaw!==undefined) P.yaw=man.yaw=yaw; if(P.view==='doll') setView('first') }
const START={'Living and dining':[4.6,3.15,0],'Corridor':[6.4,2.9,PI/2],'Bedroom 1':[9.9,2.7,2.4],'Bedroom 2':[8.6,2.1,-2.4],'Bedroom 3':[8.8,3.8,.5],'Wardrobe room':[7,3.7,.15],'Master bedroom':[2.2,4.2,-2.7],'Foyer':[2.45,6.2,PI],'Kitchen':[4.5,6.6,-.3],'Bath 1':[10.9,3.75,1.3],'Bath 3':[10.85,5.75,1.6],'Master bath':[1.4,4.95,-.4],'Kitchen bath':[5.4,8.0,1.3],'Laundry':[5.4,7.1,2.2],'Balcony':[2.2,.4,PI]};
const labels=[]; function labelInit(){ for(const r of NAV.rooms){ if(r.name==='Corridor') continue; const b=document.createElement('button'); b.textContent=r.name; b.onclick=()=>{const s=START[r.name]; go(s[0],s[1],s[2])}; $('#labels').append(b); labels.push([b,new V3((r.x0+r.x1)/2,1.1,(r.z0+r.z1)/2+({'Living and dining':-.6,Foyer:.7,'Master bath':-.5}[r.name]||0))]) } }

// ---------------------------------------------------------------- light, sky
let sun,sky,skyD,skyN,envDirty=true,pm,envRT;
function skyTex(n){ const c=document.createElement('canvas'); c.width=2048;c.height=1024; const x=c.getContext('2d'),g=x.createLinearGradient(0,0,0,1024); (n?[[0,'#070b18'],[.42,'#131b30'],[.52,'#2b3347'],[1,'#12151c']]:[[0,'#5f98cf'],[.36,'#a9cbe6'],[.5,'#e6eef2'],[.54,'#cfd8d6'],[1,'#93a08f']]).forEach(s=>g.addColorStop(...s)); x.fillStyle=g; x.fillRect(0,0,2048,1024);
  let s=7; const R=()=>(s=(s*16807)%2147483647)/2147483647; for(let l=0;l<3;l++){ for(let i=0;i<2048;){const w=18+R()*46,h=(14+R()*52)*(1-l*.22)+(R()>.93?46:0); x.fillStyle=n?['#1a2134','#161c2c','#11151f'][l]:['#c3d0da','#aebfc9','#93a7ae'][l]; const y=524+l*9; x.fillRect(i,y-h,w,h+40); if(n) for(let a=i+3;a<i+w-3;a+=6)for(let b=y-h+4;b<y;b+=7) if(R()>.72){x.fillStyle=R()>.4?'#e9c98d':'#b9cbe0'; x.fillRect(a,b,2,3)} i+=w+R()*16}} x.fillStyle=n?'#0f1712':'#8c9a88'; x.beginPath(); x.moveTo(0,1024); for(let i=0;i<=2048;i+=8) x.lineTo(i,548+Math.sin(i*.05)*3+R()*6); x.lineTo(2048,1024); x.fill();
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; return t }
function lightInit(){ skyD=skyTex(0); skyN=skyTex(1); sky=new THREE.Mesh(new THREE.SphereGeometry(55,40,24),new THREE.MeshBasicMaterial({map:skyD,side:THREE.BackSide,depthWrite:false})); sky.renderOrder=-2; scene.add(sky);
  sun=new THREE.DirectionalLight('#fff0d8',3.4); const d=new V3(...S.sun).normalize(); sun.target.position.set(6,0,4.5); sun.position.copy(sun.target.position).addScaledVector(d,-16); sun.castShadow=true; const s=sun.shadow; s.mapSize.setScalar(LITE?2048:4096); Object.assign(s.camera,{left:-8.2,right:8.2,top:7,bottom:-7,near:4,far:28}); s.bias=-.0004; s.normalBias=.02; s.radius=2.4; scene.add(sun,sun.target); pm=new THREE.PMREMGenerator(renderer) }
function envUpdate(){ envDirty=false; const v=man.root.visible,c=U.uCut.value,d=U.uDoll.value,h=hl.visible; hl.visible=man.root.visible=false; U.uCut.value=U.uDoll.value=0; mirrors.forEach(m=>m.r&&(m.r.visible=false)); scene.environment=null; const ce=ceilingVis; ceilings(true); const rt=pm.fromScene(scene,.01,.05,60,{size:256,position:new V3(4.7,1.4,3)}); envRT?.dispose(); envRT=rt; scene.environment=rt.texture; ceilings(ce); man.root.visible=v; hl.visible=h; U.uCut.value=c; U.uDoll.value=d; U.uEnvK.value=state.night?1.8:1.3 }
let ceilingVis=true; function ceilings(v){ if(v===ceilingVis) return; ceilingVis=v; for(const n in objs) if(objs[n].col==='03') objs[n].mesh.visible=v; mats['Ceiling_White|shell'].visible=v }

// ---------------------------------------------------------------- picture quality (desktop: ambient occlusion)
let post=null;
async function postInit(){ if(LITE) return; try{
  const [{EffectComposer},{OutputPass},{SMAAPass},{N8AOPass}]=await Promise.all([import('three/addons/postprocessing/EffectComposer.js'),import('three/addons/postprocessing/OutputPass.js'),import('three/addons/postprocessing/SMAAPass.js'),import('n8ao')]);
  const c=new EffectComposer(renderer),a=new N8AOPass(scene,camera,innerWidth,innerHeight); Object.assign(a.configuration,{aoRadius:.42,distanceFalloff:.6,intensity:2.6,halfRes:true,depthAwareUpsampling:true,gammaCorrection:false,aoSamples:16,denoiseSamples:6,denoiseRadius:9,screenSpaceRadius:false});
  c.addPass(a); c.addPass(new OutputPass); c.addPass(new SMAAPass(innerWidth,innerHeight)); post={c,a}; resize() }catch(e){console.warn('plain rendering',e)} }
function resize(){ const w=innerWidth,h=innerHeight; renderer.setSize(w,h,false); camera.aspect=w/h; fovSet(); post?.c.setPixelRatio(renderer.getPixelRatio()); post?.c.setSize(w,h) }
const fovSet=()=>{camera.fov=P.view==='doll'?42:camera.aspect<.8?78:66; camera.updateProjectionMatrix()};
addEventListener('resize',resize);

// ---------------------------------------------------------------- frame
const clock=new THREE.Clock; let hoverT=0,mapT=0,frames=0;
function step(dt){
  // walking
  let mxv=0,mz=0; if(P.view!=='doll'&&started){ mz=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0)-stick.y; mxv=(keys.has('KeyD')?1:0)-(keys.has('KeyA')?1:0)+stick.x;
    const turn=(keys.has('ArrowLeft')?1:0)-(keys.has('ArrowRight')?1:0); P.yaw+=turn*2.3*dt; if(P.view==='third'&&!locked()&&!ptr.size&&!TOUCH&&!P.sitting) P.yaw-=mxv*.9*dt }
  let l=Math.hypot(mxv,mz),speed=0; if(l>1){mxv/=l;mz/=l;l=1}
  if(P.sitting){ const s=P.sitting; if(l>.3&&P.sitT>=.6) stand(); const a=P.rising?P.up:{x:s.x,z:s.z}; P.sitT=P.rising?P.sitT-dt*2.8:Math.min(1,P.sitT+dt*1.7); const k=clamp(P.sitT,0,1),e=k*k*(3-2*k),o=P.rising?P.up:P.from; P.x=o.x+(s.x-o.x)*e; P.z=o.z+(s.z-o.z)*e; man.sit=k; const y0=P.rising?s.yaw:nearAngle(P.from.yaw,s.yaw); man.yaw=y0+(s.yaw-y0)*Math.min(1,k*1.6); P.sy=(s.h+.095-.95)*e; if(P.rising&&P.sitT<=0){P.sitting=null;P.rising=false;man.sit=0;P.sy=0;unstick()} }
  else if(l>.05){ const f=fwd(),top=keys.has('ShiftLeft')||keys.has('ShiftRight')?3.6:2; P.v=Math.min(top*l,(P.v||.9)+dt*14); const dx=(f.x*mz-f.z*mxv)/l,dz=(f.z*mz+f.x*mxv)/l,x0=P.x,z0=P.z;
    let left=P.v*dt; while(left>1e-4){ const q=Math.min(.03,left); left-=q; const h=hits(P.x,P.z); let ok=false;
      for(const a of WAYS){ const c=Math.cos(a),n=Math.sin(a),k=q*Math.max(.35,c),nx=P.x+(dx*c-dz*n)*k,nz=P.z+(dz*c+dx*n)*k,t=hits(nx,nz); if(!t||t<h){P.x=nx;P.z=nz;ok=true;WAYS.last=Math.sign(a);break} } if(!ok) break }
    speed=Math.hypot(P.x-x0,P.z-z0)/dt; const want=nearAngle(P.view==='first'?P.yaw:Math.atan2(dx,dz),man.yaw); let df=((Math.atan2(dx,dz)-man.yaw+PI)%(2*PI)+2*PI)%(2*PI)-PI; if(P.view==='first') df=((P.yaw-man.yaw+PI)%(2*PI)+2*PI)%(2*PI)-PI; man.yaw+=df*Math.min(1,dt*11); setTarget.pin&&setTarget(null) } else P.v=0;
  const rm=roomOf(P.x,P.z); P.y+=((rm.f||0)-P.y)*Math.min(1,dt*14); if(rm.name!==step.room){step.room=rm.name; $('#room').textContent=rm.name}
  man.root.position.set(P.x,P.y+(P.sitting?P.sy:0),P.z); man.root.rotation.y=man.yaw; man.blob.visible=!P.sitting; poseMan(dt,speed);
  // doors, lamps
  for(const d of swings){ d.t+=clamp(d.goal-d.t,-dt*1.7,dt*1.7); poseDoor(d); renderer.shadowMap.needsUpdate=true; if(d.t===d.goal){swings.delete(d); d.mesh.updateMatrixWorld(); d.box.setFromObject(d.mesh)} }
  let ch=false; NAV.rooms.forEach((r,i)=>{const w=lamp[r.g]??0; let n=lampNow[r.g]??0; if(n!==w){n+=clamp(w-n,-dt*3,dt*3); if(Math.abs(n-w)<.01)n=w; lampNow['_'+r.g]=n; ch=true}}); if(ch||step.first!==0){step.first=0; for(const k in lampNow) if(k[0]==='_'){lampNow[k.slice(1)]=lampNow[k]; delete lampNow[k]} const t=T.rooms; NAV.rooms.forEach((r,i)=>t.image.data[(16+i)*4]=lampNow[r.g]??0); t.needsUpdate=true}
  // camera
  const pos=cam.pos,look=cam.look; const sitF=P.sitting?man.sit:0;
  if(P.view==='first'){ const f=fwd(); pos.set(P.x+f.x*.07,P.y+1.62-sitF*(1.62-(P.sitting?P.sitting.h+.74:0))+Math.abs(Math.cos(man.phase))*.014*man.walk*(sitF?0:1),P.z+f.z*.07); look.set(Math.sin(P.yaw)*Math.cos(P.pitch),Math.sin(P.pitch),Math.cos(P.yaw)*Math.cos(P.pitch)).add(pos) }
  else if(P.view==='third'){ const c=new V3(P.x,P.y+1.42-sitF*.45,P.z),cp=Math.cos(P.pitch); let D=P.dist; const dir=new V3(-Math.sin(P.yaw)*cp,-Math.sin(P.pitch),-Math.cos(P.yaw)*cp); if(!state.wall){ // solid walls: pull the camera in
      ray.set(c,dir); ray.near=0; ray.far=D; const h=ray.intersectObject(objs.SHELL.mesh)[0]; if(h) D=Math.max(.5,h.distance-.15) } 
    cam.d=cam.d===undefined?D:cam.d+(D-cam.d)*Math.min(1,dt*9); pos.copy(c).addScaledVector(dir,cam.d); if(pos.y<.25) pos.y=.25; const rt=new V3(-Math.cos(P.yaw),0,Math.sin(P.yaw)).multiplyScalar(.22); pos.add(rt); look.copy(c).add(rt) }
  if(P.view==='doll'){ if(cam.blend<1){pos.copy(dollCam); look.copy(orbit.target)} else {orbit.enabled=started; orbit.update(dt)} const t=orbit.target; t.set(clamp(t.x,-1,13),clamp(t.y,-.5,2),clamp(t.z,-1,10)) }
  if(cam.blend<1){ cam.blend=Math.min(1,cam.blend+dt*(matchMedia('(prefers-reduced-motion:reduce)').matches?9:1.5)); const k=cam.blend,e=k<.5?4*k*k*k:1-(-2*k+2)**3/2; camera.position.copy(pos); camera.lookAt(look); const q=camera.quaternion.clone(); camera.position.lerpVectors(cam.from,pos,e); camera.quaternion.slerpQuaternions(cam.fromQ,q,e); const f=P.view==='doll'?42:camera.aspect<.8?78:66; camera.fov+=(f-camera.fov)*e; camera.updateProjectionMatrix() }
  else if(P.view!=='doll'){ camera.position.copy(pos); camera.lookAt(look) }
  camera.updateMatrixWorld();
  U.uPR.value=NAV.rooms.findIndex(q=>q.g===rm.g); U.uCW.value.copy(camera.position); U.uP.value.set(P.x,P.y+1.0-sitF*.3,P.z); const e=cam.blend; U.uCut.value=P.view==='third'&&e>.4?state.wall:0; U.uDoll.value=P.view==='doll'?e:cam.blend<1&&camera.position.y>3?1-e:0;
  man.root.visible=!(P.view==='first'&&cam.blend>.75); const roofOff=camera.position.y>2.45; ceilings(!roofOff); sky.visible=P.view!=='doll'||cam.blend<.5; man.lobby.visible=P.view!=='doll'&&camera.position.z<6.95&&camera.position.y<2.45; sky.position.set(camera.position.x,0,camera.position.z);
  // what am I pointing at
  if(started&&!meas.on&&!setTarget.pin&&(hoverT-=dt)<0&&cam.blend===1){ hoverT=.12; let h=null; if(P.sitting) setTarget(null); else if(P.view==='doll'){ if(!TOUCH&&mouse.in&&!ptr.size){h=cast(mouse.x,mouse.y); setTarget(h?h.object.userData.e:null)} } else { h=TOUCH?cast(0,0,2.1):locked()||P.view==='first'?cast(0,0,2.4):mouse.in?cast(mouse.x,mouse.y,2.6):null; let t=h&&h.object.userData.e; if(!t||!actions(t).length) t=nearest(); setTarget(t) } }
  // one live mirror, the closest in front of the camera
  let best=null,bd=level>2?0:LITE?2.2:3.6; if(P.view!=='doll') for(const m of mirrors){ if(m.e.gone) continue; const d=camera.position.clone().sub(m.c),L=d.length(); if(d.dot(m.n)>.05&&L<bd&&roomOf(camera.position.x,camera.position.z).g===roomOf(m.c.x+m.n.x*.3,m.c.z+m.n.z*.3).g){best=m;bd=L} } for(const m of mirrors) if(m!==best&&m.r) m.r.visible=false; if(best) mirrorFor(best).visible=true;
  if(P.view==='doll'){ const put=[]; for(const l of labels){ const[b,p]=l,v=p.clone().project(camera),x=(v.x*.5+.5)*innerWidth,y=(-v.y*.5+.5)*innerHeight,w=(l.w||(l.w=b.offsetWidth))/2+2; const clash=put.some(q=>Math.abs(q[0]-x)<q[2]+w&&Math.abs(q[1]-y)<33); b.style.visibility=clash?'hidden':''; if(!clash) put.push([x,y,w]); b.style.transform=`translate(-50%,-50%) translate(${x}px,${y}px)` } }
  measFrame(dt);
  if((mapT-=dt)<0&&!$('#map').hidden){mapT=.06;drawMap()}
}
let level=0,sumT=0,nT=0; // drops picture quality within a second or two when frames are slow, so walking stays smooth
function lower(){ level++; if(level===1) renderer.setPixelRatio(Math.min(1,renderer.getPixelRatio())); else if(level===2) post=null; else if(level===3) renderer.setPixelRatio(.75); else if(level===4){renderer.setPixelRatio(.65); sun.castShadow=false} resize() }
function frame(){ const raw=clock.getDelta(),dt=Math.min(.15,raw); step(dt); if(contactDirty){contactDirty=false;contactUpdate()} if(envDirty&&frames>1) envUpdate();
  if(post) post.c.render(dt); else renderer.render(scene,camera);
  frames++; if(started&&frames>12&&raw<1&&document.visibilityState==='visible'){ sumT+=raw; nT++; if(nT>=30||sumT>1.2){ const avg=sumT/nT; sumT=nT=0; if(avg>.024&&level<4) lower() } }
}
async function main(){
  await load(); build(); contactInit(); buildMan(); lightInit(); navInit(); seatsInit(); labelInit(); lobbyInit();
  hl=new THREE.Mesh(new THREE.BufferGeometry,new THREE.MeshBasicMaterial({color:'#3fb3bf',transparent:true,opacity:.11,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})); hl.visible=false; hl.frustumCulled=false; scene.add(hl);
  const old=Array.isArray(state.gone)?state.gone:[]; for(const h of old){const a=(h.a||[]).filter(n=>objs[n]); if(a.length){a.forEach(n=>setGone(objs[n],true,true)); hist.push({n:String(h.n),a})}} state.gone=hist;
  scene.background=new THREE.Color('#c9d2d9'); setNight(state.night); resize();
  // opening shot: living room
  camera.position.set(5.55,1.55,3.6); camera.lookAt(3.9,1.05,.4); cam.blend=1; const intro=()=>{ if(started) return; };
  if(contactDirty){contactDirty=false;contactUpdate()} envUpdate(); await postInit(); const shot=camera.position.clone(),q=camera.quaternion.clone();
  renderer.setAnimationLoop(()=>{ if(!started){ const t=performance.now()/9000; camera.position.copy(shot); camera.position.x+=Math.sin(t)*.12; camera.quaternion.copy(q); camera.updateMatrixWorld(); U.uCW.value.copy(camera.position); man.root.visible=false; const s=step.first; if(s!==0){step(0.001); camera.position.copy(shot); camera.quaternion.copy(q)} if(post) post.c.render(.016); else renderer.render(scene,camera); clock.getDelta(); return } frame() });
  const b=$('#go'); b.disabled=false; b.textContent='Start walking'; b.onclick=()=>{ started=true; $('#start').hidden=true; setView.done=false; setView('first'); canvas.focus({preventScroll:true}); lock(); lists(); wake() };
}
main().catch(e=>{console.error(e); $('#go').textContent='Could not load. Reload the page to try again.'});
window.__app={meas,measPick,toPx,cast,P,man,objs,hits,sit,SEATS,setView,actions,remove,undo,toggleDoor,setNight,setLamp,go,state,camera,setTarget,doors,mirrors,renderer,cam,orbit,get post(){return post},get level(){return level},keys,step,frame,U,stand};
