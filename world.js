'use strict';
// Город: превращает map.json (данные OpenStreetMap) в 3D-сцену, сетку дорог и препятствия.
// Координаты в метрах: x на восток, z на юг. Курс h: вперёд = (sin h, cos h), вправо = (-cos h, sin h).
const V3=THREE.Vector3,clamp=(v,a,b)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t,hyp=Math.hypot;
let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647},pick=a=>a[Math.floor(rnd()*a.length)];
const _l=v=>Math.pow(v/255,2.2),hex=c=>[_l(c>>16&255),_l(c>>8&255),_l(c&255)];
const W={};// всё, что нужно игре

class Grid{constructor(s){this.s=s;this.m=new Map()}
  k(i,j){return i*4099+j}
  add(x0,z0,x1,z1,o){const s=this.s;for(let i=Math.floor(Math.min(x0,x1)/s);i<=Math.floor(Math.max(x0,x1)/s);i++)for(let j=Math.floor(Math.min(z0,z1)/s);j<=Math.floor(Math.max(z0,z1)/s);j++){const k=this.k(i,j);let a=this.m.get(k);if(!a)this.m.set(k,a=[]);a.push(o)}}
  near(x,z,r,f){const s=this.s;for(let i=Math.floor((x-r)/s);i<=Math.floor((x+r)/s);i++)for(let j=Math.floor((z-r)/s);j<=Math.floor((z+r)/s);j++){const a=this.m.get(this.k(i,j));if(a)for(const o of a)f(o)}}}

// ---------- сборка геометрии ----------
class Geo{constructor(){this.p=[];this.n=[];this.c=[];this.i=[];this.v=0}
  vert(x,y,z,nx,ny,nz,c,m=1){this.p.push(x,y,z);this.n.push(nx,ny,nz);this.c.push(c[0]*m,c[1]*m,c[2]*m);return this.v++}
  quad(a,b,c,d,col,m0=1,m1=1){ // a,b снизу, c,d сверху, против часовой, если смотреть снаружи
    const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=d[0]-a[0],vy=d[1]-a[1],vz=d[2]-a[2];
    let x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;const l=hyp(x,y,z)||1;x/=l;y/=l;z/=l;
    const i=this.v;this.vert(...a,x,y,z,col,m0);this.vert(...b,x,y,z,col,m0);this.vert(...c,x,y,z,col,m1);this.vert(...d,x,y,z,col,m1);this.i.push(i,i+1,i+2,i,i+2,i+3)}
  tri(a,b,c,col){this.quad(a,b,c,c,col);this.i.length-=3;
    const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx,l=hyp(x,y,z)||1;for(let k=1;k<=4;k++){const j=(this.v-k)*3;this.n[j]=x/l;this.n[j+1]=y/l;this.n[j+2]=z/l}}
  flat(P,y,col){ // P: [[x,z]..] многоугольник лицом вверх
    const v=P.map(p=>new THREE.Vector2(p[0],p[1])),T=THREE.ShapeUtils.triangulateShape(v,[]),b=this.v;for(const p of P)this.vert(p[0],y,p[1],0,1,0,col);
    for(const t of T){const[a,q,c]=t,s=(P[q][0]-P[a][0])*(P[c][1]-P[a][1])-(P[q][1]-P[a][1])*(P[c][0]-P[a][0]);s<0?this.i.push(b+a,b+q,b+c):this.i.push(b+a,b+c,b+q)}}
  box(cx,y0,cz,sx,sy,sz,r,col,top){const s=Math.sin(r),c=Math.cos(r),P=(x,y,z)=>[cx+x*c+z*s,y,cz-x*s+z*c],a=sx/2,b=sz/2,y1=y0+sy;
    this.quad(P(-a,y0,b),P(a,y0,b),P(a,y1,b),P(-a,y1,b),col,.86);this.quad(P(a,y0,-b),P(-a,y0,-b),P(-a,y1,-b),P(a,y1,-b),col,.86);
    this.quad(P(a,y0,b),P(a,y0,-b),P(a,y1,-b),P(a,y1,b),col,.86);this.quad(P(-a,y0,-b),P(-a,y0,b),P(-a,y1,b),P(-a,y1,-b),col,.86);
    this.quad(P(-a,y1,b),P(a,y1,b),P(a,y1,-b),P(-a,y1,-b),top||col)}
  add(g,col,mx){const q=g.index?g.toNonIndexed():g.clone();if(mx)q.applyMatrix4(mx);const p=q.attributes.position,n=q.attributes.normal,f=typeof col==='function'?col:()=>col;
    for(let k=0;k<p.count;k++)this.i.push(this.vert(p.getX(k),p.getY(k),p.getZ(k),n.getX(k),n.getY(k),n.getZ(k),f(p.getX(k),p.getY(k),p.getZ(k))))}
  build(uv){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(this.p),3));
    g.setAttribute('normal',new THREE.BufferAttribute(Int8Array.from(this.n,v=>Math.round(clamp(v,-1,1)*127)),3,true));
    g.setAttribute('color',new THREE.BufferAttribute(Uint8Array.from(this.c,v=>Math.round(clamp(v,0,1)*255)),3,true));
    if(uv){const u=new Float32Array(this.v*2);for(let k=0;k<this.v;k++){u[k*2]=this.p[k*3]/uv;u[k*2+1]=this.p[k*3+2]/uv}g.setAttribute('uv',new THREE.BufferAttribute(u,2))}
    g.setIndex(this.v>65535?new THREE.BufferAttribute(new Uint32Array(this.i),1):new THREE.BufferAttribute(new Uint16Array(this.i),1));return g}}

const mat4=(x,y,z,ry=0,sx=1,sy=1,sz=1)=>new THREE.Matrix4().compose(new V3(x,y,z),new THREE.Quaternion().setFromAxisAngle(new V3(0,1,0),ry),new V3(sx,sy,sz));

function noiseTex(size,lo,hi,blobs){const c=document.createElement('canvas');c.width=c.height=size;const g=c.getContext('2d'),d=g.createImageData(size,size);
  for(let i=0;i<size*size;i++){const v=lo+Math.random()*(hi-lo);d.data.set([v,v,v,255],i*4)}g.putImageData(d,0,0);
  for(let i=0;i<blobs;i++){const x=Math.random()*size,y=Math.random()*size,r=size*(.05+Math.random()*.12);for(const[ox,oy]of[[0,0],[size,0],[-size,0],[0,size],[0,-size]]){const q=g.createRadialGradient(x+ox,y+oy,0,x+ox,y+oy,r),k=i%2?'0,0,0':'255,255,255';q.addColorStop(0,`rgba(${k},.13)`);q.addColorStop(1,`rgba(${k},0)`);g.fillStyle=q;g.fillRect(x+ox-r,y+oy-r,2*r,2*r)}}
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;return t}

// ---------- дороги ----------
function buildGraph(M){
  W.nodes=[];for(let i=0;i<M.nodes.length;i+=2)W.nodes.push({x:M.nodes[i]/10,z:M.nodes[i+1]/10,out:[],id:i/2,deg:0,lit:-1});
  W.rg=new Grid(50);
  W.edges=M.edges.map((e,id)=>{const P=[];for(let i=0;i<e[8].length;i+=2)P.push([e[8][i]/10,e[8][i+1]/10]);const L=[0];for(let i=1;i<P.length;i++)L.push(L[i-1]+hyp(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]));
    const o={id,a:e[0],b:e[1],cls:e[2],w:e[3],name:e[4]>=0?M.streets[e[4]]:'',ow:e[5],br:e[6],ok:e[7],P,L,len:L[L.length-1]};
    for(let i=1;i<P.length;i++)W.rg.add(P[i-1][0],P[i-1][1],P[i][0],P[i][1],{e:o,i,x:P[i-1][0],z:P[i-1][1],dx:P[i][0]-P[i-1][0],dz:P[i][1]-P[i-1][1]});return o}).filter(e=>e.len>.5);
  for(const e of W.edges){W.nodes[e.a].deg++;W.nodes[e.b].deg++;if(e.ow>=0)W.nodes[e.a].out.push([e,1]);if(e.ow<=0)W.nodes[e.b].out.push([e,-1])}}
W.nearRoad=(x,z,R=60,f)=>{let b=null,bd=1e9;W.rg.near(x,z,R,s=>{if(f&&!f(s.e))return;const l=s.dx*s.dx+s.dz*s.dz||1,t=clamp(((x-s.x)*s.dx+(z-s.z)*s.dz)/l,0,1),px=s.x+s.dx*t,pz=s.z+s.dz*t,d=hyp(x-px,z-pz)-s.e.w*.01;if(d<bd){bd=d;const q=Math.sqrt(l);b={e:s.e,d,px,pz,dx:s.dx/q,dz:s.dz/q,s:s.e.L[s.i-1]+q*t}}});return b&&bd<=R?b:null};
W.at=(e,dir,s,off,o={})=>{const q=clamp(dir>0?s:e.len-s,0,e.len);let i=1;while(i<e.L.length-1&&e.L[i]<q)i++;const a=e.P[i-1],b=e.P[i],l=e.L[i]-e.L[i-1]||1,t=(q-e.L[i-1])/l,dx=(b[0]-a[0])/l*dir,dz=(b[1]-a[1])/l*dir;o.x=a[0]+(b[0]-a[0])*t-dz*off;o.z=a[1]+(b[1]-a[1])*t+dx*off;o.dx=dx;o.dz=dz;return o};
W.lane=e=>e.ow?e.w*.12:e.w/4;
W.route=(x0,z0,x1,z1)=>{const A=W.nearRoad(x0,z0,400,e=>e.ok),B=W.nearRoad(x1,z1,400,e=>e.ok);if(!A||!B)return[];const N=W.nodes,D=new Float64Array(N.length).fill(1e12),pr=new Array(N.length),H=[];
  const push=(d,n)=>{let i=H.length;H.push([d,n]);while(i){const p=i-1>>1;if(H[p][0]<=H[i][0])break;[H[p],H[i]]=[H[i],H[p]];i=p}},pop=()=>{const r=H[0],l=H.pop();if(H.length){H[0]=l;let i=0;for(;;){let c=2*i+1;if(c>=H.length)break;if(c+1<H.length&&H[c+1][0]<H[c][0])c++;if(H[c][0]>=H[i][0])break;[H[c],H[i]]=[H[i],H[c]];i=c}}return r};
  const se=(n,d)=>{if(d<D[n]){D[n]=d;push(d,n)}};if(A.e.ow>=0)se(A.e.b,A.e.len-A.s);if(A.e.ow<=0)se(A.e.a,A.s);
  if(A.e===B.e&&Math.abs(A.s-B.s)<120)return[[A.px,A.pz],[B.px,B.pz]];
  while(H.length){const[d,n]=pop();if(d>D[n])continue;for(const[e,k]of N[n].out){const m=k>0?e.b:e.a,q=d+e.len*(1+e.cls*.12);if(q<D[m]){D[m]=q;pr[m]=[n,e,k];push(q,m)}}}
  const da=B.e.ow>=0?D[B.e.a]+B.s:1e12,db=B.e.ow<=0?D[B.e.b]+B.e.len-B.s:1e12;let n=da<db?B.e.a:B.e.b;if(Math.min(da,db)>1e11)return[[A.px,A.pz],[B.px,B.pz]];
  const R=[[B.px,B.pz]];let g=0;const o={};while(pr[n]&&g++<900){const[m,e,k]=pr[n];for(let s=e.len;s>0;s-=12){W.at(e,k,s,W.lane(e),o);R.push([o.x,o.z])}n=m}R.push([A.px,A.pz]);return R.reverse()};

// ---------- препятствия ----------
W.wg=new Grid(20);
const wall=(x0,z0,x1,z1,k=0)=>W.wg.add(x0,z0,x1,z1,{x:x0,z:z0,dx:x1-x0,dz:z1-z0,k});
W.clear=(x,z,r)=>{let ok=true;W.wg.near(x,z,r,s=>{if(!ok)return;const l=s.dx*s.dx+s.dz*s.dz||1,t=clamp(((x-s.x)*s.dx+(z-s.z)*s.dz)/l,0,1);if(hyp(x-s.x-s.dx*t,z-s.z-s.dz*t)<r)ok=false});return ok&&!W.inB(x,z)};
W.push=(x,z,r)=>{let px=0,pz=0;W.wg.near(x,z,r,s=>{const X=x+px,Z=z+pz,l=s.dx*s.dx+s.dz*s.dz||1,t=clamp(((X-s.x)*s.dx+(Z-s.z)*s.dz)/l,0,1),dx=X-s.x-s.dx*t,dz=Z-s.z-s.dz*t,d=hyp(dx,dz);if(d<r&&d>1e-4){if(s.k===1){const q=W.nearRoad(X,Z,14);if(q&&q.d<q.e.w/2+.6)return}px+=dx/d*(r-d);pz+=dz/d*(r-d)}});
  const b=W.box;if(x+px<b[0]+14)px=b[0]+14-x;if(x+px>b[2]-14)px=b[2]-14-x;if(z+pz<b[1]+14)pz=b[1]+14-z;if(z+pz>b[3]-14)pz=b[3]-14-z;return px||pz?[px,pz]:null};
const inPoly=(x,z,P)=>{let r=false;for(let i=0,j=P.length-1;i<P.length;j=i++)if((P[i][1]>z)!==(P[j][1]>z)&&x<(P[j][0]-P[i][0])*(z-P[i][1])/(P[j][1]-P[i][1])+P[i][0])r=!r;return r};
const unp=a=>{const P=[];for(let i=0;i<a.length;i+=2)P.push([a[i]/10,a[i+1]/10]);return P};
W.bg=new Grid(40);W.inB=(x,z)=>{let r=false;W.bg.near(x,z,.1,b=>{if(!r&&inPoly(x,z,b.P))r=true});return r||inPoly(x,z,W.chan)};
W.free=(x,z,r,road=true)=>{ // ближайшее свободное место у дороги
  for(let R=0;R<420;R+=9)for(let a=0;a<6.28;a+=9/Math.max(R,9)){const X=x+Math.cos(a)*R,Z=z+Math.sin(a)*R;if(!W.clear(X,Z,r))continue;const q=W.nearRoad(X,Z,r+26,e=>e.ok&&e.cls<6);if(!q||q.d<r+q.e.w/2+1.5)continue;const any=W.nearRoad(X,Z,r+26);if(any.d<r+any.e.w/2)continue;return{x:X,z:Z,rx:q.px,rz:q.pz,h:Math.atan2(q.px-X,q.pz-Z),r}}return{x,z,rx:x,rz:z,h:0,r}};

function buildWorld(M,scene){
  W.box=M.box;W.chan=unp(M.channel);buildGraph(M);W.M=M;
  const C=200,ch=new Map(),chunk=(x,z)=>{const i=Math.floor(x/C),j=Math.floor(z/C),k=i+'_'+j;let c=ch.get(k);if(!c)ch.set(k,c={x:(i+.5)*C,z:(j+.5)*C,g:new Geo,w:new Geo,d:new Geo,t:new Geo,l:new Leaf});return c};
  const gT=noiseTex(256,205,255,26),aT=noiseTex(256,200,255,14);
  W.mats=[];const L=(o,k)=>{const m=GFX.patch(new THREE.MeshLambertMaterial(Object.assign({vertexColors:true},o)),k);W.mats.push(m);return m};
  // земля с вырезанным руслом
  const ground=new THREE.BufferGeometry(),gp=[],gi=[],gu=[];
  for(const G of M.ground){const P=unp(G[0]);P.pop();const T=THREE.ShapeUtils.triangulateShape(P.map(p=>new THREE.Vector2(p[0],p[1])),[]),b=gp.length/3;for(const p of P){gp.push(p[0],0,p[1]);gu.push(p[0]/18,p[1]/18)}for(const[a,q,c]of T){const s=(P[q][0]-P[a][0])*(P[c][1]-P[a][1])-(P[q][1]-P[a][1])*(P[c][0]-P[a][0]);s<0?gi.push(b+a,b+q,b+c):gi.push(b+a,b+c,b+q)}}
  // дальняя равнина вокруг города
  {const o=[-1700,-3500,1750,3150],F=6000;for(const[x0,z0,x1,z1]of[[-F,-F,F,o[1]],[-F,o[3],F,F],[-F,o[1],o[0],o[3]],[o[2],o[1],F,o[3]]]){const b=gp.length/3;for(const[x,z]of[[x0,z0],[x0,z1],[x1,z1],[x1,z0]]){gp.push(x,0,z);gu.push(x/18,z/18)}gi.push(b,b+1,b+2,b,b+2,b+3)}}
  ground.setAttribute('position',new THREE.Float32BufferAttribute(gp,3));ground.setAttribute('uv',new THREE.Float32BufferAttribute(gu,2));ground.setAttribute('normal',new THREE.Float32BufferAttribute(gp.map((_,i)=>i%3===1?1:0),3));ground.setIndex(gi);
  const mk=(g,m,o)=>{const q=new THREE.Mesh(g,m);q.renderOrder=o;q.receiveShadow=true;q.matrixAutoUpdate=false;q.frustumCulled=false;scene.add(q);return q};
  const gm=GFX.patch(new THREE.MeshLambertMaterial({color:0xffffff}),'ground');mk(ground,gm,-20);
  {const g=new Geo,P=W.chan,st=hex(0x9d978a);for(let i=1;i<P.length;i++){const a=P[i-1],b=P[i];if(hyp(a[0]-b[0],a[1]-b[1])<.05)continue;g.quad([a[0],-3.2,a[1]],[b[0],-3.2,b[1]],[b[0],0,b[1]],[a[0],0,a[1]],st,.6,1);wall(a[0],a[1],b[0],b[1],1)}
    mk(g.build(),L({side:THREE.DoubleSide},'wall'),-19);const s=new Geo;const Q=P.slice(0,-1).filter(p=>p[1]>-3600&&p[1]<3300);if(Q.length>3)s.flat(Q,-2.5,[1,1,1]);
    W.water=GFX.patch(new THREE.MeshLambertMaterial({color:LC(0x35706c)}),'water');mk(s.build(9),W.water,-18)}
  // плоские слои: рисуются по порядку до всего остального, без спора за глубину
  const LA=[];const layer=(n,o)=>LA[n]||(LA[n]=new Geo);
  const ribbon=(g,P,w,col,off=0)=>{const n=P.length,A=[],B=[];for(let i=0;i<n;i++){const p=P[Math.max(0,i-1)],q=P[Math.min(n-1,i+1)];let dx=q[0]-p[0],dz=q[1]-p[1];const l=hyp(dx,dz)||1;dx/=l;dz/=l;let k=1;if(i&&i<n-1){const ax=P[i][0]-p[0],az=P[i][1]-p[1],al=hyp(ax,az)||1;k=1/Math.max(.55,(ax*dx+az*dz)/al)}const u=(off+w/2)*k,v=(off-w/2)*k;A.push(g.vert(P[i][0]-dz*u,0,P[i][1]+dx*u,0,1,0,col));B.push(g.vert(P[i][0]-dz*v,0,P[i][1]+dx*v,0,1,0,col));if(i)g.i.push(A[i-1],B[i],B[i-1],A[i-1],A[i],B[i])}};
  const disc=(g,x,z,r,col,n=12)=>{const c=g.vert(x,0,z,0,1,0,col);for(let i=0;i<n;i++)g.vert(x+Math.cos(i/n*6.283)*r,0,z+Math.sin(i/n*6.283)*r,0,1,0,col);for(let i=0;i<n;i++)g.i.push(c,c+1+(i+1)%n,c+1+i)};
  const AC=[0x5e9a55,0x7fa460,0x93a163,0x6d8f4e,0x8b8a66,0xb0a184,0x8d8d88,0xa09a8e,0x4a98a4].map(hex);
  for(const a of M.areas)if(a[2].length>5)layer(0).flat(unp(a[2]),0,AC[a[0]]);
  for(const c of M.canals){ribbon(layer(1),unp(c[1]),c[0]+1.6,hex(0x9a927c));ribbon(layer(2),unp(c[1]),c[0],hex(0x568f94))}
  const dust=hex(0xb3a582),pave=hex(0xb9b4a8),asph=[0x5c5852,0x605b55,0x66615a,0x6f6a62,0x74726a,0x7f7a6e,0x7a766c].map(hex),wh=hex(0xe9e9e4);
  for(const e of W.edges){const big=e.cls<3,sw=big?5:1.8;ribbon(layer(3),e.P,e.w+sw,big?pave:dust);for(const n of[W.nodes[e.a],W.nodes[e.b]])n.r=Math.max(n.r||0,e.w/2),n.c=Math.min(n.c??9,e.cls),n.sw=Math.max(n.sw||0,(e.w+sw)/2)}
  for(const n of W.nodes)if(n.r)disc(layer(3),n.x,n.z,n.sw,n.c<3?pave:dust);
  for(const e of W.edges)if(!e.br&&e.cls>2&&e.cls<6&&e.len>30)ribbon(layer(4),e.P,.5,hex(0x5d8a86),(e.id%2?1:-1)*(e.w/2+.75));
  for(const e of W.edges)if(e.cls<3)for(const o of[1,-1])ribbon(layer(4),e.P,.34,hex(0xdedad0),o*(e.w/2+.17));
  for(const f of M.foot)ribbon(layer(4),unp(f),2.2,pave);
  const order=[...W.edges].sort((a,b)=>b.cls-a.cls);for(const e of order){ribbon(layer(5),e.P,e.w,asph[e.cls]);for(const n of[W.nodes[e.a],W.nodes[e.b]])if(n.c===e.cls&&!n.dn){n.dn=1;disc(layer(5),n.x,n.z,n.r,asph[e.cls])}}
  // светофоры
  const sig=M.signals.map(s=>[s[0]/10,s[1]/10]);W.cl=[];for(const s of sig){let c=W.cl.find(c=>hyp(c.x-s[0],c.z-s[1])<65);if(!c)W.cl.push(c={x:s[0],z:s[1],n:0});c.x=(c.x*c.n+s[0])/(c.n+1);c.z=(c.z*c.n+s[1])/(c.n+1);c.n++}
  for(const n of W.nodes)if(n.deg>2)for(const s of sig)if(hyp(s[0]-n.x,s[1]-n.z)<26)n.lit=W.cl.findIndex(c=>hyp(c.x-s[0],c.z-s[1])<65);
  W.lights=[];const seg=(g,e,s0,s1,off,w,col)=>{const a=W.at(e,1,s0,off),b=W.at(e,1,s1,off);ribbon(g,[[a.x,a.z],[b.x,b.z]],w,col)};
  W.approach=(e,dir)=>{const n=W.nodes[dir>0?e.b:e.a],m=W.nodes[dir>0?e.a:e.b];return n.lit>=0&&m.lit!==n.lit&&e.len>14?n.lit:-1};
  for(const e of W.edges)for(const dir of[1,-1]){if(e.ow&&e.ow!==dir)continue;const li=W.approach(e,dir);if(li<0)continue;const c=W.cl[li],p=W.at(e,dir,e.len,0);if(c.a===undefined||e.cls<c.cc){c.a=Math.atan2(p.dx,p.dz);c.cc=e.cls}}
  for(const e of W.edges)for(const dir of[1,-1]){if(e.ow&&e.ow!==dir)continue;const li=W.approach(e,dir);if(li<0)continue;const c=W.cl[li],st=e.len-Math.min(9,e.len*.4),p=W.at(e,dir,st,e.w/2+1.4),grp=Math.abs(Math.cos(Math.atan2(p.dx,p.dz)-c.a))>.707?0:1;
    e['sg'+dir]={li,grp,st};W.lights.push({x:p.x,z:p.z,h:Math.atan2(-p.dx,-p.dz),li,grp});W.xs=W.xs||[];{const c=W.at(e,dir,st+4,e.w/2+2);W.xs.push([c.x,c.z,Math.atan2(-c.dx,-c.dz)])}const q=W.at(e,dir,st+1.2,0);
    ribbon(layer(6),[[q.x,q.z],[q.x+(-q.dz)*(e.w/2-.2),q.z+q.dx*(e.w/2-.2)]],.45,wh);for(let o=-e.w/2+.5;o<e.w/2-.2;o+=1.1){const a=W.at(e,dir,st+2.6,o),b=W.at(e,dir,st+5.4,o);ribbon(layer(6),[[a.x,a.z],[b.x,b.z]],.5,wh)}}
  for(const e of W.edges)if(e.cls<4&&e.len>24){const m=e.w/2+4;if(!e.ow){if(e.cls<2){seg(layer(6),e,m,e.len-m,0,.01,wh)}for(let s=m;s<e.len-m-2;s+=7)seg(layer(6),e,s,Math.min(s+3.2,e.len-m),0,.16,wh)}
    if(e.cls<3)for(const o of[e.w/2-.3,-e.w/2+.3])for(let s=m;s<e.len-m;s+=20)seg(layer(6),e,s,Math.min(s+20,e.len-m),o,.13,wh)}
  // мосты: балки и перила
  for(const e of W.edges)if(e.br)for(const o of[e.w/2+.35,-e.w/2-.35]){const a=W.at(e,1,0,o),b=W.at(e,1,e.len,o),l=hyp(a.x-b.x,a.z-b.z),r=Math.atan2(b.x-a.x,b.z-a.z),k=chunk(a.x,a.z).g;k.box((a.x+b.x)/2,-.9,(a.z+b.z)/2,.4,1.05,l,r,hex(0xaaa69c));k.box((a.x+b.x)/2,.95,(a.z+b.z)/2,.12,.12,l,r,hex(0x3b6d8c));for(let i=0;i<=l;i+=2.5)k.box(lerp(a.x,b.x,i/l),.1,lerp(a.z,b.z,i/l),.1,.9,.1,r,hex(0x3b6d8c));wall(a.x,a.z,b.x,b.z)}
  // ---------- здания ----------
  const walls=[0xede9df,0xe6dcc6,0xdcc9a4,0xf2efe8,0xd9c7ae,0xe9e2d2,0xcfdbdd].map(hex),roofs=[0x8b9196,0x9aa0a3,0x7d4a3a,0x4f6f5c,0x8a8378,0x6d7f8c,0x99563f].map(hex),gates=[0x2f6f8f,0x3a7d5c,0x6b4a32,0x7e2f2c,0x51606a,0x24506e].map(hex),dark=hex(0x39444c),SG=[];
  W.sign=(s,x,y,z,r,w,h,bg='#1f5f86',fg='#fff')=>SG.push({s,x,y,z,r,w,h,bg,fg});
  for(const[x,z,h]of W.xs||[]){chunk(x,z).g.box(x,0,z,.08,2.5,.08,h,hex(0x8a9094));SG.push({s:'',ic:1,x,y:2.4,z,r:h,w:.75,h:.75,bg:'#1c4fa0',fg:'#fff'})}
  W.places=[];W.ao=new Geo;const obb=P=>{let bi=0,bl=0;for(let i=0;i<P.length;i++){const q=P[(i+1)%P.length],l=hyp(q[0]-P[i][0],q[1]-P[i][1]);if(l>bl){bl=l;bi=i}}const q=P[(bi+1)%P.length],ux=(q[0]-P[bi][0])/bl,uz=(q[1]-P[bi][1])/bl;let a=1e9,b=-1e9,c=1e9,d=-1e9;for(const p of P){const u=p[0]*ux+p[1]*uz,v=-p[0]*uz+p[1]*ux;a=Math.min(a,u);b=Math.max(b,u);c=Math.min(c,v);d=Math.max(d,v)}const U=(a+b)/2,V=(c+d)/2;return{x:U*ux-V*uz,z:U*uz+V*ux,l:b-a,w:d-c,ux,uz,r:Math.atan2(-uz,ux)}};
  const area=P=>{let s=0;for(let i=0,j=P.length-1;i<P.length;j=i++)s+=P[j][0]*P[i][1]-P[i][0]*P[j][1];return s/2};
  for(const b of M.buildings){let P=unp(b[3]);if(area(P)>0)P.reverse();const A=Math.abs(area(P)),k=b[0],o=obb(P),c=chunk(o.x,o.z),g=c.g,name=b[2]>=0?M.names[b[2]]:'';
    const B={P,k,name,x:o.x,z:o.z};let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(const p of P){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);z0=Math.min(z0,p[1]);z1=Math.max(z1,p[1])}W.bg.add(x0,z0,x1,z1,B);
    let fl=b[1]||(k===1||k===5?2:k===3?3:k===4?2:k===6?1:A>900&&rnd()<.6?2:1),H=k===2?6.5:k===4?fl*4.2:fl*3.2+(A<60?-.5:.2),col=k===1?hex(0xeedcae):k===3?hex(0xf4f1ea):k===4?hex(0xcfccc4):k===2?hex(0xe9dcc0):pick(walls),rc=pick(roofs);
    const road=W.nearRoad(o.x,o.z,90),n=P.length;let best=-1,bi=0;for(let i=0;i<n;i++){const p=P[i],q=P[(i+1)%n],l=hyp(q[0]-p[0],q[1]-p[1]);wall(p[0],p[1],q[0],q[1]);const nx=-(q[1]-p[1])/l,nz=(q[0]-p[0])/l;p.n=[nx,nz,l];g.quad([p[0],0,p[1]],[q[0],0,q[1]],[q[0],H-.7,q[1]],[p[0],H-.7,p[1]],col,.7,1);g.quad([p[0],H-.7,p[1]],[q[0],H-.7,q[1]],[q[0],H,q[1]],[p[0],H,p[1]],col,1,.62);{const f=(a,b)=>{const c=W.ao,i=c.v;for(const[u,w]of[[a,.62],[b,.62]])c.vert(u[0],0,u[1],0,1,0,[w,0,0]);for(const u of[b,a])c.vert(u[0]+nx*1.9,0,u[1]+nz*1.9,0,1,0,[0,0,0]);c.i.push(i,i+1,i+2,i,i+2,i+3)};f(p,q)}
      if(k===0&&l>3)g.quad([p[0]+nx*.04,0,p[1]+nz*.04],[q[0]+nx*.04,0,q[1]+nz*.04],[q[0]+nx*.04,.5,q[1]+nz*.04],[p[0]+nx*.04,.5,p[1]+nz*.04],hex(0x8f877a));
      if(road){const s=((road.px-(p[0]+q[0])/2)*nx+(road.pz-(p[1]+q[1])/2)*nz)/(hyp(road.px-(p[0]+q[0])/2,road.pz-(p[1]+q[1])/2)||1)*Math.min(l,14);if(s>best){best=s;bi=i}}}
    const fillOk=A/(o.l*o.w)>.8&&k!==4&&k!==3&&A<1500;
    if(fillOk){const ov=.45,a=o.l/2+ov,w=o.w/2+ov,h=k===2?.8:Math.min(2.6,w*.42),X=(u,v,y)=>[o.x+u*o.ux-v*o.uz,y,o.z+u*o.uz+v*o.ux],hip=Math.min(a*.5,w*.9)*(o.l>7?1:0);
      const R0=X(-a+hip,0,H+h),R1=X(a-hip,0,H+h);g.quad(X(-a,w,H-.05),X(a,w,H-.05),R1,R0,rc,.85,1.08);g.quad(X(a,-w,H-.05),X(-a,-w,H-.05),R0,R1,rc,.85,1.08);g.tri(X(a,w,H-.05),X(a,-w,H-.05),R1,rc);g.tri(X(-a,-w,H-.05),X(-a,w,H-.05),R0,rc)}
    else{g.flat(P,H-.35,k===4?hex(0x9b9d9e):hex(0xa39d92));for(let i=0;i<n;i++){const p=P[i],q=P[(i+1)%n];g.quad([q[0],H-.4,q[1]],[p[0],H-.4,p[1]],[p[0],H,p[1]],[q[0],H,q[1]],col)}}
    // окна, ворота, виноградник
    const win=(i,u,y,w,h,lit)=>{const p=P[i],q=P[(i+1)%n],l=p.n[2],dx=(q[0]-p[0])/l,dz=(q[1]-p[1])/l,ox=p[0]+p.n[0]*.07,oz=p[1]+p.n[1]*.07,a=u-w/2,e=u+w/2;(lit?c.w:c.d).quad([ox+dx*a,y,oz+dz*a],[ox+dx*e,y,oz+dz*e],[ox+dx*e,y+h,oz+dz*e],[ox+dx*a,y+h,oz+dz*a],lit?[1,1,1]:hex(0x4e6472));g.quad([ox-p.n[0]*.03+dx*(a-.12),y-.12,oz-p.n[1]*.03+dz*(a-.12)],[ox-p.n[0]*.03+dx*(e+.12),y-.12,oz-p.n[1]*.03+dz*(e+.12)],[ox-p.n[0]*.03+dx*(e+.12),y+h+.12,oz-p.n[1]*.03+dz*(e+.12)],[ox-p.n[0]*.03+dx*(a-.12),y+h+.12,oz-p.n[1]*.03+dz*(a-.12)],[.97,.96,.93])};
    for(let i=0;i<n;i++){const l=P[i].n[2];if(l<3.6||(k===0&&A<500&&i!==bi))continue;let u0=1.8;if(k===0&&i===bi&&l>7&&A>70){const w=3.1,p=P[i],q=P[(i+1)%n],dx=(q[0]-p[0])/l,dz=(q[1]-p[1])/l,mx=p[0]+dx*2.6+p.n[0]*.05,mz=p[1]+dz*2.6+p.n[1]*.05,r=Math.atan2(p.n[0],p.n[1]);g.box(mx,0,mz,w+.6,2.75,.3,r,hex(0xd8d0c0));g.box(mx+p.n[0]*.1,.05,mz+p.n[1]*.1,w,2.45,.2,r,pick(gates));u0=6.2;
          if(rnd()<.32&&road&&W.nearRoad(p[0]+dx*l*.6+p.n[0]*5,p[1]+dz*l*.6+p.n[1]*5,30)?.d>5.5&&l>9){const L2=Math.min(7,l-6),cx=p[0]+dx*(6+L2/2)+p.n[0]*1.7,cz=p[1]+dz*(6+L2/2)+p.n[1]*1.7;g.box(cx,2.6,cz,L2,.35,3,r,hex(0x5b8a3e),hex(0x6d9c48));for(const s of[-1,1])g.box(cx+dx*s*L2*.46+p.n[0]*1.4,0,cz+dz*s*L2*.46+p.n[1]*1.4,.1,2.6,.1,r,hex(0x6b5640))}}
      if(k===2){for(let u=2.5;u<l-1.5;u+=4)win(i,u,1.2,1.4,3.2,rnd()<.6);continue}
      const sh=(k===6||(k===0&&A>420&&road&&road.e.cls<3))&&i===bi;for(let f=0;f<fl;f++)for(let u=u0;u<l-1.2;u+=k===4?5:k===0?3.9:3.1)win(i,u,f*3.2+(sh&&!f?.4:1.05),sh&&!f?2.7:k===4?2.6:1.5,sh&&!f?2.3:1.5,rnd()<(k===0?.45:.3))}
    const q=P[bi],qn=q.n||[0,1,1],r=Math.atan2(qn[0],qn[1]),q2=P[(bi+1)%n],mx=(q[0]+q2[0])/2+qn[0]*.25,mz=(q[1]+q2[1])/2+qn[1]*.25;
    if(k===2){const R=clamp(Math.min(o.l,o.w)*.26,2.5,8),t=hex(0x1f9aa8),gl=hex(0xe0b252);g.add(new THREE.CylinderGeometry(R*1.02,R*1.08,2,20),hex(0xe9dcc0),mat4(o.x,H+1,o.z));g.add(new THREE.SphereGeometry(R,20,9,0,6.2832,0,1.5708),t,mat4(o.x,H+2,o.z,0,1,1.15,1));g.add(new THREE.ConeGeometry(.18,2,6),gl,mat4(o.x,H+3+R*1.15,o.z));
      const e=X2(o,o.l/2-1.4,o.w/2-1.4);g.add(new THREE.CylinderGeometry(1,1.5,20,12),hex(0xdcc79c),mat4(e[0],10,e[1]));for(const y of[7,12,17])g.add(new THREE.CylinderGeometry(1.32,1.38,.8,12),t,mat4(e[0],y,e[1]));g.add(new THREE.SphereGeometry(1.3,12,7,0,6.2832,0,1.5708),t,mat4(e[0],20,e[1],0,1,1.3,1));
      g.box(mx+qn[0]*.6,0,mz+qn[1]*.6,7,8.6,1.4,r,hex(0xe4d3ad));g.box(mx+qn[0]*1.35,0,mz+qn[1]*1.35,3.4,5.6,.1,r,hex(0x2a4a57));g.box(mx+qn[0]*1.34,5.9,mz+qn[1]*1.34,6.2,1.7,.08,r,t)}
    if(k===3){for(let s=-9;s<=9;s+=3)g.box(mx+Math.cos(r)*s+qn[0]*2.4,0,mz-Math.sin(r)*s+qn[1]*2.4,.7,H-.6,.7,r,[1,1,1]);g.box(mx+qn[0]*1.6,H-.6,mz+qn[1]*1.6,21,1,3.6,r,[.96,.95,.92]);W.sign('HOKIMIYAT',mx+qn[0]*3.5,H-.1,mz+qn[1]*3.5,r,9,.9,'#f4f1ea','#1d4f6e')}
    if(name&&k!==3)W.sign(k===2?name.replace(/ jome.*/,'')+' masjidi':k===5?name.replace(' Kosonsoy tumani',''):name,mx+qn[0]*(k===2?1.5:.1),k===2?5.1:H-1.1,mz+qn[1]*(k===2?1.5:.1),r,Math.min(P[bi].n?P[bi].n[2]*.8:6,k===2?6:8),.8,k===6?'#8c2f39':k===5?'#1f3f7a':'#1f6f78');
    if(k>1&&k<6&&k!==4)W.places.push({x:o.x,z:o.z,k,name})}
  function X2(o,u,v){return[o.x+u*o.ux-v*o.uz,o.z+u*o.uz+v*o.ux]}
  // подписи учреждений у дороги
  for(const a of M.areas)if(a[0]===5&&a[1]>=0){const P=unp(a[2]);let x=0,z=0;for(const p of P){x+=p[0];z+=p[1]}x/=P.length;z/=P.length;const q=W.nearRoad(x,z,200,e=>e.cls<6);if(!q)continue;const l=hyp(x-q.px,z-q.pz)||1,ux=(x-q.px)/l,uz=(z-q.pz)/l,sx=q.px+ux*(q.e.w/2+3.2),sz=q.pz+uz*(q.e.w/2+3.2),r=Math.atan2(-ux,-uz),nm=M.names[a[1]].replace('Kosonsoy tumani ','').replace('Kosonsoy tuman ','');if(!W.inB(sx,sz)){const g=chunk(sx,sz).g;g.box(sx,0,sz,.12,2.6,.12,r,dark);W.sign(nm,sx,2.6,sz,r,4.2,.9)}W.places.push({x,z,k:1,name:nm,rx:q.px,rz:q.pz})}
  for(const p of M.pois){const x=p[2]/10,z=p[3]/10;if(['hospital','bus_station','big_wheel','monument','community_centre','bank','townhall','police'].includes(p[0]))W.places.push({x,z,k:9,t:p[0],name:p[1]});else if(['cafe','restaurant','supermarket','pharmacy','fast_food'].includes(p[0]))W.places.push({x,z,k:8,name:p[1]})}
  W.places.push({x:-138,z:-151,k:9,t:'bazar',name:'Markaz Bozor'});
  // базар: ряды прилавков на свободных местах
  const aw=[0xc94f3d,0x2d7f9a,0xe0a63a,0x4b8a4f,0xefe7d6].map(hex);for(let i=0;i<160;i++){const x=-138+(rnd()-.5)*190,z=-151+(rnd()-.5)*170;const q=W.nearRoad(x,z,40);if(!W.clear(x,z,2.6)||q&&q.d<q.e.w/2+3)continue;const g=chunk(x,z).g,r=q?Math.atan2(q.dx,q.dz):0;g.box(x,0,z,3,.9,1.6,r,hex(0x9a7a55),pick([0xd9762b,0xb8302f,0x74a03c,0xe7c63d].map(hex)));g.box(x,2.2,z,3.6,.12,2.6,r,pick(aw));for(const s of[-1,1])g.box(x+Math.cos(r)*s*1.6,0,z-Math.sin(r)*s*1.6,.08,2.2,.08,r,dark);wall(x-1.4,z,x+1.4,z)}
  // деревья и столбы
  const blot=(x,z,r,a)=>{const c=W.ao,v=c.vert(x,0,z,0,1,0,[a,0,0]);for(let i=0;i<9;i++)c.vert(x+Math.cos(i/9*6.283)*r,0,z+Math.sin(i/9*6.283)*r,0,1,0,[0,0,0]);for(let i=0;i<9;i++)c.i.push(v,v+1+(i+1)%9,v+1+i)};
  const bark=hex(0x6b5742);
  const pop=(k,x,z,h,c)=>{const g=k.t,n=6,R=h*.095;k.g.box(x,0,z,.3,h*.22,.3,x,bark);const a=[],b=[];for(let i=0;i<n;i++){const s=Math.sin(i/n*6.283+x),q=Math.cos(i/n*6.283+x);a.push(g.vert(x+s*R*.7,h*.15,z+q*R*.7,s,-.2,q,c,.3));b.push(g.vert(x+s*R,h*.45,z+q*R,s,.25,q,c,.5))}const t=g.vert(x,h*.93,z,0,1,0,c,.8);for(let i=0;i<n;i++){const j=(i+1)%n;g.i.push(a[i],a[j],b[j],a[i],b[j],b[i],b[i],b[j],t)}
    for(let i=0;i<9;i++){const y=h*(.2+i*.088),w=h*.33*(1-Math.pow(i/10,2.2))+.5;k.l.card(x+Math.sin(i*2.4)*w*.12,y,z+Math.cos(i*2.4)*w*.12,w,h*.24,i*2.4+x,0,x,h*.35,z,c,.78+i*.055)}blot(x,z,1.7,.6)};
  const ico=new THREE.IcosahedronGeometry(1,0);
  const round=(k,x,z,h,c)=>{k.g.box(x,0,z,.36,h*.52,.36,x,bark);const R=h*.36,cy=h*.67;k.t.add(ico,(a,y)=>{const m=.22+.22*clamp((y-h*.4)/(h*.6),0,1);return[c[0]*m,c[1]*m,c[2]*m]},mat4(x,cy,z,x,R*.72,R*.6,R*.72));
    for(let i=0;i<13;i++){const y=1-(i+.5)/13*1.75,q=Math.sqrt(Math.max(0,1-y*y)),a=i*2.4+x,w=R*(1.15+rnd()*.4);k.l.card(x+Math.cos(a)*q*R*.74,cy+y*R*.66,z+Math.sin(a)*q*R*.74,w,w,rnd()*6.28,(rnd()-.5)*1.5,x,cy-R*.35,z,c,.8+.35*rnd())}blot(x,z,R*1.15,.62)};
  const gr=[0x5c8a48,0x6b9550,0x4f7f45,0x7d9c52].map(hex);W.tg=new Grid(20);let tn=0;
  const tree=(x,z,h,p)=>{if(!W.clear(x,z,1.7))return;const q=W.nearRoad(x,z,16);if(q&&q.d<q.e.w/2+1.3)return;const k=chunk(x,z);p?pop(k,x,z,h,pick(gr)):round(k,x,z,h*.68,pick(gr));wall(x-.12,z,x+.12,z);tn++};
  for(const e of W.edges){if(e.br||e.cls>5)continue;const st=e.cls<3?17:e.cls===5?30:24,po=rnd()<.45;for(const s of[1,-1])for(let u=9+rnd()*9;u<e.len-9;u+=st*(.7+rnd()*.7)){if(rnd()<.25)continue;const p=W.at(e,1,u,s*(e.w/2+(e.cls<3?3.4:2.1)));tree(p.x,p.z,9+rnd()*7,po)}}
  for(let i=1;i<W.chan.length;i++){const a=W.chan[i-1],b=W.chan[i],l=hyp(b[0]-a[0],b[1]-a[1]);if(a[1]<W.box[1]||a[1]>W.box[3]||l<6)continue;for(let u=0;u<l;u+=13){const nx=(b[1]-a[1])/l,nz=-(b[0]-a[0])/l,x=lerp(a[0],b[0],u/l),z=lerp(a[1],b[1],u/l);for(const s of[1,-1])if(rnd()<.7)tree(x+nx*s*(4+rnd()*4),z+nz*s*(4+rnd()*4),11+rnd()*8,rnd()<.6)}}
  for(let i=0;i<2600;i++){const x=lerp(W.box[0],W.box[2],rnd()),z=lerp(W.box[1],W.box[3],rnd());if(!inPoly(x,z,W.chan))tree(x,z,7+rnd()*6,rnd()<.25)}
  // пучки травы у обочин и на пустырях
  const gg=[0x7f9a4a,0x8fa055,0xa89a5a,0x6d8c42].map(hex);for(let i=0;i<30000;i++){let x,z;if(i<17000){const e=W.edges[Math.floor(rnd()*W.edges.length)];if(e.br)continue;const p=W.at(e,1,rnd()*e.len,(rnd()<.5?1:-1)*(e.w/2+(e.cls<3?3.2:1.2)+rnd()*7));x=p.x;z=p.z}else{x=lerp(W.box[0],W.box[2],rnd());z=lerp(W.box[1],W.box[3],rnd())}if(!W.clear(x,z,.5))continue;const q=W.nearRoad(x,z,9);if(q&&q.d<q.e.w/2+(q.e.cls<3?2.8:.9))continue;const h=.25+rnd()*.55;chunk(x,z).l.card(x,-.03,z,h*2.2,h,rnd()*6.28,0,x,0,z,pick(gg),.8+rnd()*.4,1)}
  const lamps=[];W.lampP=lamps;W.poolG=new Geo;for(const e of W.edges)if(e.cls<3&&!e.br)for(let u=18;u<e.len-8;u+=36){const s=Math.floor(u/36)%2?1:-1,p=W.at(e,1,u,s*(e.w/2+1.2));if(!W.clear(p.x,p.z,.6))continue;const g=chunk(p.x,p.z),r=Math.atan2(p.dz*s,-p.dx*s);g.g.box(p.x,0,p.z,.16,7.4,.16,r,hex(0x6f777c));const k=W.at(e,1,u,s*(e.w/2-1.3)),q=W.at(e,1,u,s*e.w/2);g.g.box(q.x,7.3,q.z,.12,.12,2.8,r,hex(0x6f777c));g.w.box(k.x,7.2,k.z,.35,.1,.8,r,[1,1,1]);lamps.push([k.x,k.z]);wall(p.x-.1,p.z,p.x+.1,p.z);const c=W.poolG,v=c.vert(k.x,0,k.z,0,1,0,[.5,.31,.11]);for(let i=0;i<14;i++)c.vert(k.x+Math.cos(i/14*6.283)*13,0,k.z+Math.sin(i/14*6.283)*13,0,1,0,[0,0,0]);for(let i=0;i<14;i++)c.i.push(v,v+1+(i+1)%14,v+1+i)}
  // светофоры: столбы и лампы
  for(const l of W.lights){const g=chunk(l.x,l.z).g;g.box(l.x,0,l.z,.14,3.4,.14,l.h,dark);g.box(l.x,2.6,l.z,.42,1.25,.3,l.h,hex(0x22282b));wall(l.x-.1,l.z,l.x+.1,l.z)}
  W.bulb=new THREE.InstancedMesh(new THREE.CircleGeometry(.16,10),new THREE.MeshBasicMaterial({fog:false}),W.lights.length*3||1);W.bulb.frustumCulled=false;W.lights.forEach((l,i)=>{for(let k=0;k<3;k++)W.bulb.setMatrixAt(i*3+k,mat4(l.x+Math.sin(l.h)*.17,3.6-k*.38,l.z+Math.cos(l.h)*.17,l.h))});scene.add(W.bulb);
  // табло с отсчётом: одна картинка на каждую группу светофора
  W.cds={};W.lights.forEach(l=>{const k=l.li+'_'+l.grp;let o=W.cds[k];if(!o){const c=document.createElement('canvas');c.width=c.height=64;const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;o=W.cds[k]={g:c.getContext('2d'),t,li:l.li,grp:l.grp,m:new THREE.MeshBasicMaterial({map:t,toneMapped:false})}}const m=new THREE.Mesh(new THREE.PlaneGeometry(.62,.62),o.m);m.position.set(l.x+Math.cos(l.h)*.62,3.35,l.z-Math.sin(l.h)*.62);m.rotation.y=l.h;scene.add(m)});
  W.count=()=>{for(const k in W.cds){const o=W.cds[k],t=((W.time||0)+o.li*7)%44,q=o.grp?(t+22)%44:t,s=W.state(o.li,o.grp),n=Math.ceil(s===2?18-q:s===1?21-q:44-q),v=s+'.'+n;if(o.v===v)continue;o.v=v;const g=o.g;g.fillStyle='#0b0d0e';g.fillRect(0,0,64,64);g.fillStyle=s===2?'#3df07a':s===1?'#ffc72e':'#ff4a3d';g.font='800 44px Golos,monospace';g.textAlign='center';g.textBaseline='middle';g.fillText(n,32,35);o.t.needsUpdate=true}};
  const cc=new THREE.Color();W.state=(li,grp)=>{const c=W.cl[li],t=((W.time||0)+li*7)%44,q=grp?(t+22)%44:t;return q<18?2:q<21?1:0};// 2 зелёный, 1 жёлтый, 0 красный
  W.setBulbs=()=>{W.lights.forEach((l,i)=>{const s=W.state(l.li,l.grp);for(let k=0;k<3;k++)W.bulb.setColorAt(i*3+k,cc.setHex(k===0?(s===0?0xff3b30:0x3a1512):k===1?(s===1?0xffc21f:0x3a2f10):(s===2?0x35e06b:0x0f3319)).convertSRGBToLinear())});W.bulb.instanceColor.needsUpdate=true};
  // автостанция, метан (место условное), гараж, автошкола
  const yard=(s,c)=>{const g=layer(4),r=s.r*.92,P=[[-r,r],[r,r],[r,-r],[-r,-r]].map(([a,b])=>[s.x+a*Math.cos(s.h)+b*Math.sin(s.h),s.z-a*Math.sin(s.h)+b*Math.cos(s.h)]);g.flat(P,0,c);ribbon(g,[[s.x,s.z],[s.rx,s.rz]],9,c)};const con=hex(0x9a9890);
  const loc=(s,u,v)=>[s.x+u*Math.cos(s.h)+v*Math.sin(s.h),s.z-u*Math.sin(s.h)+v*Math.cos(s.h)];W.loc=loc;
  W.metan=[[330,1180],[-560,620],[150,-1250]].map(p=>W.free(p[0],p[1],12));for(const s of W.metan){yard(s,con);const g=chunk(s.x,s.z).g;g.box(s.x,4.4,s.z,13,.6,9,s.h,[.95,.95,.95],hex(0x2c7f9b));for(const[u,v]of[[-5.6,3.6],[5.6,3.6],[-5.6,-3.6],[5.6,-3.6]]){const p=loc(s,u,v);g.box(p[0],0,p[1],.35,4.4,.35,s.h,[.9,.9,.9])}for(const u of[-3,3]){const p=loc(s,u,0);g.box(p[0],0,p[1],.8,1.8,.6,s.h,hex(0x2c7f9b));wall(p[0]-.4,p[1],p[0]+.4,p[1])}const p=loc(s,0,4.55);W.sign('METAN',p[0],4.7,p[1],s.h,5,.75,'#2c7f9b');W.places.push({x:s.x,z:s.z,k:7,name:'Metan'});const q=loc(s,0,-9.5);g.box(q[0],0,q[1],9,3.2,3,s.h,[.93,.92,.88],hex(0x8b9196));wall(...loc(s,-4.5,-8),...loc(s,4.5,-8))}
  W.garage=W.free(180,-190,11);{const s=W.garage,g=chunk(s.x,s.z).g;yard(s,con);const p=loc(s,0,-7);g.box(p[0],0,p[1],16,4.6,6,s.h,hex(0xd8d3c8),hex(0x6d7f8c));for(const u of[-5,0,5]){const q=loc(s,u,-3.9);g.box(q[0],0,q[1],3.8,3.4,.2,s.h,hex(0x4a5a64))}const q=loc(s,0,-3.8);W.sign('GARAJ',q[0],4.05,q[1],s.h,4,.7,'#b3541e');wall(...loc(s,-8,-4),...loc(s,8,-4))}
  W.school=W.free(300,1561,13);{const s=W.school,g=chunk(s.x,s.z).g;yard(s,hex(0x6a6c6c));const p=loc(s,0,-11);g.box(p[0],0,p[1],10,3.4,4,s.h,hex(0xe6dcc6),hex(0x99563f));const q=loc(s,0,-8.9);W.sign('AVTOMAKTAB',q[0],2.7,q[1],s.h,5,.7);for(const u of[-2,2]){const a=loc(s,u,-5),b=loc(s,u,1);ribbon(layer(6),[a,b],.18,wh)}ribbon(layer(6),[loc(s,-2,-5),loc(s,2,-5)],.18,wh);W.bay={x:loc(s,0,-2)[0],z:loc(s,0,-2)[1],h:s.h};wall(...loc(s,-5,-9),...loc(s,5,-9));W.places.push({x:s.x,z:s.z,k:7,name:'Avtomaktab'})}
  // посты ДПС и камеры
  W.posts=[[260,900],[45,-900],[-530,900],[700,-420]].map(([x,z],i)=>{const q=W.nearRoad(x,z,300,e=>e.cls<2);if(!q)return null;const o=q.e.w/2+2.6,px=q.px-q.dz*o,pz=q.pz+q.dx*o;return{x:px,z:pz,h:Math.atan2(q.dx,q.dz),cam:i%2===1}}).filter(Boolean);
  for(const p of W.posts)if(p.cam){const g=chunk(p.x,p.z).g;g.box(p.x,0,p.z,.18,5.2,.18,p.h,dark);g.box(p.x,5,p.z,.7,.45,.9,p.h,[.95,.95,.95])}
  // щиты с названием города
  for(const[x,z]of[[290,2500],[-1150,900],[1050,-1000]]){const q=W.nearRoad(x,z,400,e=>e.cls<2);if(!q)continue;const o=q.e.w/2+3.4,s=1,px=q.px-q.dz*o*s,pz=q.pz+q.dx*o*s,to=Math.atan2(-px*.0+(-q.dx)*Math.sign(q.dx*-px+q.dz*-pz),-q.dz*Math.sign(q.dx*-px+q.dz*-pz)),g=chunk(px,pz).g;if(!W.clear(px,pz,2))continue;for(const k of[-1.6,1.6])g.box(px+Math.cos(to)*k,0,pz-Math.sin(to)*k,.12,3.2,.12,to,dark);W.sign('KOSONSOY',px,2.9,pz,to,4.6,1.2)}
  // слои -> сетки
  const pool=[aT,null,null,aT,aT,aT,null];LA.forEach((g,i)=>{if(!g||!g.v)return;const m=L({map:pool[i]||null},i===5?'road':i===6?'mark':'flat');m.depthTest=false;m.depthWrite=false;mk(g.build(pool[i]?7:0),m,-15+i)});
  {const m=GFX.aoMat();const q=mk(W.ao.build(),m,-7);q.receiveShadow=false}
  W.poolMat=new THREE.MeshBasicMaterial({vertexColors:true,blending:THREE.AdditiveBlending,depthTest:false,depthWrite:false,transparent:false,fog:false});W.pools=mk(W.poolG.build(),W.poolMat,-3);
  // город по квадратам
  W.bm=L({},'bld');W.wm=GFX.patch(new THREE.MeshBasicMaterial({color:0xffffff}),'lit');W.dm=L({},'glass');W.cm=GFX.patch(new THREE.MeshLambertMaterial({vertexColors:true}),'car');W.pm=GFX.patch(new THREE.MeshLambertMaterial({vertexColors:true}),'ppl');const lt=GFX.leafTex();W.tm=L({},'leaf');W.lm=L({map:lt,alphaTest:.36,side:THREE.DoubleSide},'leaf');W.chunks=[];
  for(const c of ch.values()){const m=[];for(const[g,mt,s]of[[c.g,W.bm,1],[c.w,W.wm,0],[c.d,W.dm,0],[c.t,W.tm,1],[c.l,W.lm,1]]){if(!g.v)continue;const q=new THREE.Mesh(g.build(),mt);q.castShadow=!!s;q.receiveShadow=true;q.matrixAutoUpdate=false;scene.add(q);q.leaf=mt===W.lm;m.push(q)}W.chunks.push({x:c.x,z:c.z,m})}
  // вывески одним рисунком
  {const n=SG.length,cw=512,rh=64,cols=4,rows=Math.ceil(n/cols),cv=document.createElement('canvas');cv.width=cw*cols;cv.height=Math.max(64,rows*rh);const x=cv.getContext('2d');x.textAlign='center';x.textBaseline='middle';const P=[],U=[],I=[];
    SG.forEach((s,i)=>{const a=(i%cols)*cw,b=Math.floor(i/cols)*rh,asp=clamp(cw/(s.w/s.h*rh),1,9);x.fillStyle=s.bg;x.fillRect(a,b,cw,rh);x.fillStyle=s.fg;x.save();x.translate(a+cw/2,b+rh/2+2);let f=44;x.font=`700 ${f}px Golos,sans-serif`;const w=x.measureText(s.s).width*asp;const k=Math.min(1,(cw-24)/w);x.scale(asp*k,Math.min(1,k*1.25));x.fillText(s.s,0,0);x.restore();if(s.ic){x.save();x.beginPath();x.rect(a,b,cw,rh);x.clip();x.translate(a+cw/2,b+rh/2);x.scale(cw/rh,1);x.fillStyle='#fff';x.beginPath();x.moveTo(0,-26);x.lineTo(27,24);x.lineTo(-27,24);x.fill();x.strokeStyle='#111';x.lineWidth=4;x.lineCap='round';x.beginPath();x.arc(1,-9,2,0,7);x.moveTo(0,-4);x.lineTo(-1,8);x.lineTo(-7,19);x.moveTo(-1,8);x.lineTo(6,19);x.moveTo(-7,4);x.lineTo(0,-1);x.lineTo(7,4);x.stroke();x.restore()}const c=Math.cos(s.r),d=Math.sin(s.r),h=s.w/2,v=P.length/3;for(const[u,y]of[[-h,0],[h,0],[h,s.h],[-h,s.h]])P.push(s.x+u*c+d*.09,s.y+y,s.z-u*d+c*.09);const u0=a/cv.width,u1=(a+cw)/cv.width,v0=1-(b+rh)/cv.height,v1=1-b/cv.height;U.push(u0,v0,u1,v0,u1,v1,u0,v1);I.push(v,v+1,v+2,v,v+2,v+3)});
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(U,2));g.setIndex(I);const t=new THREE.CanvasTexture(cv);t.anisotropy=4;t.encoding=THREE.sRGBEncoding;W.signMat=new THREE.MeshBasicMaterial({map:t,side:THREE.DoubleSide});const q=new THREE.Mesh(g,W.signMat);q.frustumCulled=false;scene.add(q)}
  // большой флаг
  {const x=31,z=-143,g=new Geo;g.add(new THREE.CylinderGeometry(.18,.5,42,10),hex(0xdfe3e6),mat4(x,21,z));g.box(x,0,z,5,1,5,0,hex(0xb9b4a8));scene.add(new THREE.Mesh(g.build(),W.bm));wall(x-1.5,z,x+1.5,z);const f=new THREE.PlaneGeometry(15,7.5,16,6);f.translate(7.5,0,0);const cv=document.createElement('canvas');cv.width=256;cv.height=128;const c=cv.getContext('2d');[['#0099b5',0,40],['#ce1126',40,3],['#fff',43,42],['#ce1126',85,3],['#1eb53a',88,40]].forEach(([k,y,h])=>{c.fillStyle=k;c.fillRect(0,y,256,h)});c.fillStyle='#fff';c.beginPath();c.arc(30,20,14,0,7);c.fill();c.fillStyle='#0099b5';c.beginPath();c.arc(35,20,13,0,7);c.fill();c.fillStyle='#fff';for(let r=0;r<3;r++)for(let k=0;k<3+r;k++){c.beginPath();c.arc(98-k*11,9+r*11,2.3,0,7);c.fill()}
    W.flag=new THREE.Mesh(f,new THREE.MeshLambertMaterial({map:Object.assign(new THREE.CanvasTexture(cv),{encoding:THREE.sRGBEncoding}),side:THREE.DoubleSide}));W.flag.position.set(x,37.5,z);W.flag.rotation.y=.4;W.flag.castShadow=true;scene.add(W.flag)}
  // колесо обозрения
  {const g=new Geo,st=hex(0xe8ecee),R=13;g.add(new THREE.TorusGeometry(R,.16,6,36),st,mat4(0,0,.9));g.add(new THREE.TorusGeometry(R,.16,6,36),st,mat4(0,0,-.9));for(let i=0;i<12;i++){const m=new THREE.Matrix4().makeRotationZ(i/12*6.283);for(const z of[.9,-.9]){const b=new THREE.BoxGeometry(R,.12,.12);b.translate(R/2,0,z);g.add(b,st,m)}}
    W.wheel=new THREE.Group();W.wheel.add(new THREE.Mesh(g.build(),W.bm));W.cab=[];for(let i=0;i<12;i++){const c=new Geo;c.box(0,-1.9,0,1.7,1,1.5,0,pick([0xc94f3d,0x2d7f9a,0xe0a63a,0x4b8a4f].map(hex)));c.box(0,0,0,1.9,.15,1.7,0,st);for(const s of[-1,1])c.box(s*.8,-.9,0,.08,.9,.08,0,st);const m=new THREE.Mesh(c.build(),W.bm);m.position.set(Math.cos(i/12*6.283)*R,Math.sin(i/12*6.283)*R,0);W.wheel.add(m);W.cab.push(m)}W.wheel.position.set(171,15.5,-68);scene.add(W.wheel);const s=new Geo;for(const z of[1.6,-1.6])for(const k of[-1,1]){const b=new THREE.BoxGeometry(.4,17,.4);const m=new THREE.Matrix4().makeRotationZ(k*.4);m.setPosition(171+k*3.2,7.6,-68+z);s.add(b,st,m)}scene.add(new THREE.Mesh(s.build(),W.bm));wall(165,-68,177,-68)}
  // горы: рисунок условный, выше на севере
  {const n=180,ring=7,g=new Geo,ix=[];const h=(a,k)=>{const north=Math.pow(clamp((1-Math.cos(a))/2,0,1),1.6),r=Math.sin(a*9)*.22+Math.sin(a*23+1)*.13+Math.sin(a*51)*.07+Math.sin(a*97+k)*.04;return(70+780*north)*(.72+r)*[0,.16,.34,.62,.86,1,.9][k]*(1+.12*Math.sin(a*40+k*2))};
    for(let k=0;k<ring;k++)for(let i=0;i<n;i++){const a=i/n*6.283,y=Math.max(0,h(a,k)),R=3900+k*260,s=clamp((y-430)/200,0,1),m=.8+.22*Math.sin(a*60+k*1.7);const c=[lerp(lerp(.74,.55,k/6),.96,s)*m,lerp(lerp(.74,.56,k/6),.97,s)*m,lerp(lerp(.66,.56,k/6),1,s)*m];ix.push(g.vert(Math.sin(a)*R,y-6,Math.cos(a)*R,0,1,0,c))}
    for(let k=0;k<ring-1;k++)for(let i=0;i<n;i++){const j=(i+1)%n,a=ix[k*n+i],b=ix[k*n+j],c=ix[(k+1)*n+j],d=ix[(k+1)*n+i];g.i.push(a,b,c,a,c,d)}
    W.mtMat=new THREE.MeshBasicMaterial({vertexColors:true,fog:false,side:THREE.DoubleSide});W.mt=new THREE.Mesh(g.build(),W.mtMat);W.mt.frustumCulled=false;W.mt.renderOrder=-25;W.mtMat.depthWrite=false;scene.add(W.mt)}
  W.dist=M.districts.map(d=>({n:M.names[d[0]],P:unp(d[1])}));W.district=(x,z)=>{for(const d of W.dist)if(inPoly(x,z,d.P))return d.n;return''};W.stats={trees:tn,lamps:lamps.length,signs:SG.length,bld:M.buildings.length};
}

// ---------- машины и люди ----------
const CARS=[ // размеры примерные; названия придуманы
 {id:0,n:'Chumoli',ru:'Маленький хэтчбек',uz:'Kichik xetchbek',L:3.6,W:1.6,H:1.49,hh:.93,th:.98,A:.27,B:.42,C:.93,D:.985,wb:2.38,acc:12.5,vm:155,br:7.8,tank:36,k:1,p:0,c:0xf3f3f0},
 {id:1,n:'Uloqcha',ru:'Микроавтобус',uz:'Mikroavtobus',L:3.8,W:1.5,H:1.92,hh:1.08,th:1.1,A:.05,B:.2,C:.97,D:.992,wb:1.95,acc:24,vm:115,br:6.2,tank:40,k:1.35,p:9e6,c:0xe9ecee},
 {id:2,n:'Lochin',ru:'Седан',uz:'Sedan',L:4.48,W:1.74,H:1.51,hh:.95,th:1.05,A:.29,B:.44,C:.7,D:.84,wb:2.62,acc:11.7,vm:170,br:7.8,tank:55,k:1.3,p:22e6,c:0xffffff},
 {id:3,n:'Burgut',ru:'Кроссовер',uz:'Krossover',L:4.27,W:1.79,H:1.66,hh:1.06,th:1.12,A:.27,B:.42,C:.9,D:.975,wb:2.57,acc:10.4,vm:185,br:7.9,tank:55,k:1.5,p:45e6,c:0x26343c},
 {id:4,n:'Tulpor',ru:'Быстрый гибрид',uz:'Tezkor gibrid',L:4.76,W:1.84,H:1.48,hh:.93,th:1.08,A:.27,B:.44,C:.68,D:.88,wb:2.72,acc:7.4,vm:205,br:8.4,tank:60,k:1.6,p:80e6,c:0x1e5c8a}];
// кузов собирается из плавных сечений: 9 точек на половину, вдоль длины около 30 сечений
function carParts(c){const L=c.L/2,wr=c.H>1.8?.29:.315,F=u=>L-u*c.L,zf=c.wb/2+.04,zr=-c.wb/2+.04,van=c.H>1.8;
  const T=[[0,c.hh-.34],[.012,c.hh-.2],[.04,c.hh-.1],[Math.max(.06,c.A*.55),c.hh-.035],[c.A,c.hh+.03],[lerp(c.A,c.B,.5),lerp(c.hh+.03,c.H-.05,.56)],[c.B,c.H-.055],[lerp(c.B,c.C,.22),c.H-.008],[lerp(c.B,c.C,.6),c.H],[c.C,c.H-.06],[lerp(c.C,c.D,.55),lerp(c.H-.06,c.th,.5)],[c.D,c.th],[.988,c.th-.05],[1,c.th-.2]].filter((p,i,A)=>!i||p[0]>A[i-1][0]+.002);
  const top=u=>{let i=1;while(i<T.length-1&&T[i][0]<u)i++;const p=T[i-1],q=T[i],k=clamp((u-p[0])/(q[0]-p[0]),0,1);return lerp(p[1],q[1],k)},half=u=>c.W/2*(1-(van?.1:.24)*Math.pow(Math.max(0,1-u/.13),2.2)-(van?.05:.15)*Math.pow(Math.max(0,1-(1-u)/.12),2.2)),low=u=>.19+.12*Math.pow(Math.max(0,1-Math.min(u,1-u)/.09),1.6);
  const mid=(lerp(c.A,c.B,.6)+lerp(c.C,c.D,.35))/2,st=[...new Set([0,.006,.015,.03,.05,.075,.1,.14,.2,.93,.955,.975,.988,.996,1,...T.map(p=>p[0]),mid-.012,mid+.012,...[.2,.4,.6,.8].map(k=>lerp(c.A,c.D,k)),lerp(c.A,c.B,.25),lerp(c.A,c.B,.8),lerp(c.C,c.D,.8)].map(v=>+v.toFixed(4)))].sort((p,q)=>p-q);
  const P=[],bi=[],gi=[],N=17;for(const u of st){const t=top(u),w=half(u),y0=low(u),bl=Math.min(lerp(c.hh,c.th,u),t-.04),q=clamp((t-bl-.04)/(c.H-c.hh),0,1),z=F(u),h=[[.84,y0],[.975,y0+.1],[1,lerp(y0,bl,.55)],[.985,bl-.03],[lerp(.95,.955,q),bl+.035*q],[lerp(.9,.79,q),t-.1*q-.012],[lerp(.82,.715,q),t-.028*q-.004],[.42,t+.004],[0,t+.014]];
    for(let k=0;k<9;k++)P.push(h[k][0]*w,h[k][1],z);for(let k=7;k>=0;k--)P.push(-h[k][0]*w,h[k][1],z)}
  for(let i=1;i<st.length;i++){const u=(st[i]+st[i-1])/2,side=u>lerp(c.A,c.B,.42)&&u<lerp(c.C,c.D,.62)&&Math.abs(u-mid)>.012,front=u>c.A+.004&&u<c.B-.002,back=u>c.C+.004&&u<c.D-.004;for(let k=0;k<N-1;k++){const r=k<8?k:15-k,g=r===4?side:r>=6?front||back:false,a=(i-1)*N+k,b=i*N+k;(g?gi:bi).push(a,b,b+1,a,b+1,a+1)}}
  for(const e of[0,st.length-1]){const o=e*N,c0=P.length/3,z=P[o*3+2]+(e?-.02:.02);let y=0;for(let k=0;k<N;k++){P.push(P[(o+k)*3],P[(o+k)*3+1],P[(o+k)*3+2]);y+=P[(o+k)*3+1]}P.push(0,y/N,z);for(let k=0;k<N;k++){const m=(k+1)%N;e?bi.push(c0+N,c0+m,c0+k):bi.push(c0+N,c0+k,c0+m)}}
  const mkG=ix=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setIndex(ix);g.computeVertexNormals();return g},all=mkG([...bi,...gi]),nr=all.attributes.normal,body=mkG(bi),gg=mkG(gi);body.setAttribute('normal',nr);
  {const p=gg.attributes.position,n=nr;for(let i=0;i<p.count;i++)p.setXYZ(i,p.getX(i)+n.getX(i)*.004,p.getY(i)+n.getY(i)*.004,p.getZ(i)+n.getZ(i)*.004);gg.setAttribute('normal',nr)}
  const gl=[gg];
  const d=new Geo,x=c.W/2,dk=hex(0x14171a),xf=half(.012),xr=half(.988),yh=c.hh-.29,yr=c.th-.34;
  d.box(0,yh-.02,L-.045,c.W*(van?.5:.44),.13,.1,0,dk);d.box(0,yh+.035,L-.035,c.W*.4,.018,.1,0,hex(0xc8ced2));d.box(0,.27,L-.035,c.W*.52,.13,.1,0,dk);d.box(0,.27,-L+.03,c.W*.6,.09,.1,0,dk);d.box(0,.17,0,c.W*.8,.1,c.L*.84,0,dk);
  for(const k of[-1,1]){d.box(k*xf*.82,yh+.005,L-.1,.34,.12,.14,k*.42,[.93,.95,.93]);d.box(k*xf*.82,yh-.012,L-.106,.375,.155,.14,k*.42,dk);d.box(k*xf*.74,yh+.03,L-.093,.1,.075,.15,k*.42,[.55,.6,.63]);d.box(k*xf*.78,.31,L-.075,.13,.08,.1,k*.25,[.9,.9,.84]);
    d.box(k*xr*.84,yr,-L+.06,.27,van?.34:.27,.15,k*-.28,[.62,.02,.015]);d.box(k*xr*.8,yr+.07,-L+.052,.2,.07,.15,k*-.28,[.95,.35,.3]);d.box(k*(x+.09),c.hh+.03,F(lerp(c.A,c.B,.45)),.17,.12,.08,0,dk);d.box(k*(x-.03),c.hh+.05,F(lerp(c.A,c.B,.45)),.14,.04,.05,0,dk);
    for(const u of[mid+.02,lerp(c.C,c.D,.15)])d.box(k*(x*.985),c.hh-.13,F(u-.02),.03,.03,.15,0,hex(0xb9bfc2));d.box(k*x*.985,.27,F(mid),.02,c.hh-.32,.012,0,dk);d.box(k*x*.972,.24,(zf+zr)/2,.05,.05,c.wb-.85,0,dk);
    for(const z of[zf,zr]){const a=new THREE.CylinderGeometry(wr+.065,wr+.065,.22,20);a.rotateZ(Math.PI/2);d.add(a,[.006,.006,.007],mat4(k*(x-.104),wr+.068,z))}}
  d.box(0,yh-.2,L+.005,.5,.11,.03,0,[.9,.9,.9]);d.box(0,van?yr-.1:yr+.02,-L-.012,.5,.115,.03,0,[.9,.9,.9]);
  const wg=new Geo;const cy=new THREE.CylinderGeometry(wr,wr,.19,20);cy.rotateZ(Math.PI/2);wg.add(cy,hex(0x17191b));const rm=new THREE.CylinderGeometry(wr*.66,wr*.66,.2,20);rm.rotateZ(Math.PI/2);wg.add(rm,(a,y,z)=>Math.floor((Math.atan2(y,z)+3.14)/6.283*10)%2?hex(0xc9ced1):hex(0x777f84));
  return{body,glass:gl,det:d,wheel:wg.build(),wr,wp:[[x-.084,zf],[-x+.084,zf],[x-.084,zr],[-x+.084,zr]]}}
const _parts={};const parts=c=>_parts[c.id]||(_parts[c.id]=carParts(c));
function carGeo(c,col,extra){const p=parts(c),g=new Geo;g.add(p.body,hex(col));for(const q of p.glass)g.add(q,[.002,.006,.0125]);g.add(p.det.build(),(x,y,z)=>[1,1,1]);
  // цвета деталей
  const n=p.det.v;let k=g.v-p.det.i.length;for(const i of p.det.i){g.c[k*3]=p.det.c[i*3];g.c[k*3+1]=p.det.c[i*3+1];g.c[k*3+2]=p.det.c[i*3+2];k++}
  const w=p.wheel.toNonIndexed(),wc=w.attributes.color;for(const[x,z]of p.wp){const s=g.v;g.add(w,[1,1,1],mat4(x,p.wr,z));for(let i=0;i<wc.count;i++){g.c[(s+i)*3]=wc.getX(i)/ (wc.getX(i)>1?255:1);g.c[(s+i)*3+1]=wc.getY(i)/(wc.getY(i)>1?255:1);g.c[(s+i)*3+2]=wc.getZ(i)/(wc.getZ(i)>1?255:1)}}
  if(extra)extra(g,c);return g.build()}
function playerCar(c,col){const p=parts(c),G=new THREE.Group(),B=new THREE.Group();G.add(B);G.body=B;G.paint=GFX.patch(new THREE.MeshLambertMaterial({color:LC(col)}),'car');const m=(g,mt)=>{const q=new THREE.Mesh(g,mt);q.castShadow=true;B.add(q);return q};m(p.body,G.paint);const gm=GFX.patch(new THREE.MeshLambertMaterial({color:new THREE.Color(.002,.006,.0125)}),'car');for(const q of p.glass)m(q,gm);m(p.det.build(),GFX.patch(new THREE.MeshLambertMaterial({vertexColors:true}),'car'));
  const wm=GFX.patch(new THREE.MeshLambertMaterial({vertexColors:true}),'car');G.wh=p.wp.map(([x,z])=>{const a=new THREE.Group(),q=new THREE.Mesh(p.wheel,wm);q.castShadow=true;a.position.set(x,p.wr,z);a.add(q);G.add(a);a.s=q;return a});G.bl=new THREE.MeshBasicMaterial({color:0x5a0d0b});for(const k of[-1,1]){const q=new THREE.Mesh(new THREE.BoxGeometry(.19,.06,.03),G.bl);q.rotation.y=k*-.28;q.position.set(k*c.W*.355,c.th-.31,-c.L/2-.018);B.add(q)}G.wr=p.wr;return G}
function personGeo(shirt,pants,cap,skirt){const g=new Geo,sk=hex(0xc99a74);if(skirt)g.add(new THREE.CylinderGeometry(.17,.34,1,8),hex(pants),mat4(0,.55,0));else for(const s of[-1,1])g.box(s*.1,0,0,.15,.85,.17,0,hex(pants));g.box(0,.85,0,.42,.6,.24,0,hex(shirt));for(const s of[-1,1])g.box(s*.26,.8,0,.1,.6,.13,0,hex(shirt));g.add(new THREE.SphereGeometry(.13,10,8),sk,mat4(0,1.62,0));if(cap!==undefined)g.add(new THREE.CylinderGeometry(.12,.14,.1,8),hex(cap),mat4(0,1.74,0));return g.build()}
