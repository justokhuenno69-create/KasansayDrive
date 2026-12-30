'use strict';
// Картинка: общий шейдерный слой поверх материалов three.js. Без отдельных проходов по экрану, чтобы хватало мощности телефона.
// Цвета считаются в линейном пространстве, на выходе ACES + sRGB, туман добавляется до тонмаппинга.
const LC=c=>new THREE.Color(c).convertSRGBToLinear();
const GFX={U:{uT:{value:0},uSun:{value:new THREE.Vector3(0,1,0)},uSunC:{value:new THREE.Color(1,1,1)},uSky:{value:new THREE.Color(.2,.4,.8)},uHor:{value:new THREE.Color(.6,.7,.8)},uGr:{value:new THREE.Color(.1,.1,.06)},uWet:{value:0},uSnow:{value:0},uNi:{value:0},uDet:{value:1},uN:{value:null}}};
{const C=THREE.ShaderChunk;C.fog_fragment='';
C.tonemapping_fragment=`#ifdef USE_FOG
 {float ff=smoothstep(fogNear,fogFar,vFogDepth);vec3 fc=fogColor;
 #ifdef GX
  ff*=1.-.45*smoothstep(12.,70.,vW.y);fc+=uSunC*.16*pow(max(dot(normalize(vW-cameraPosition),uSun),0.),5.);
 #endif
 gl_FragColor.rgb=mix(gl_FragColor.rgb,fc,ff);}
#endif
#if defined(TONE_MAPPING)
 gl_FragColor.rgb=toneMapping(gl_FragColor.rgb);
 {float lu=dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722));gl_FragColor.rgb=max(vec3(0.),mix(vec3(lu),gl_FragColor.rgb,1.13)+(lu-.35)*vec3(.012,.002,-.014));}
#endif`;
// бесшовный шум в трёх каналах: крупный, средний, полосы
const n=256,d=new Uint8Array(n*n*4),mk=(oct,sd)=>{const o=new Float32Array(n*n);let amp=1,tot=0;for(const f of oct){const g=[];let r=sd+f*31;for(let i=0;i<f*f;i++){r=(r*16807)%2147483647;g.push(r/2147483647)}for(let y=0;y<n;y++)for(let x=0;x<n;x++){const u=x/n*f,v=y/n*f,i=Math.floor(u),j=Math.floor(v);let a=u-i,b=v-j;a=a*a*(3-2*a);b=b*b*(3-2*b);const q=(p,s)=>g[(p%f)+(s%f)*f];o[y*n+x]+=amp*((q(i,j)*(1-a)+q(i+1,j)*a)*(1-b)+(q(i,j+1)*(1-a)+q(i+1,j+1)*a)*b)}tot+=amp;amp*=.62}let lo=9,hi=-9;for(const v of o){lo=Math.min(lo,v);hi=Math.max(hi,v)}return o.map(v=>(v-lo)/(hi-lo))};
const A=mk([4,8,16,32],11),B=mk([16,32,64,128],23),E=mk([6,24,96],57);for(let i=0;i<n*n;i++){d[i*4]=A[i]*255;d[i*4+1]=B[i]*255;d[i*4+2]=E[i]*255;d[i*4+3]=255}
const t=new THREE.DataTexture(d,n,n,THREE.RGBAFormat);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;GFX.U.uN.value=t}
const GP=`#define GX
varying vec3 vW,vWN;uniform float uT,uWet,uSnow,uNi,uDet;uniform vec3 uSun,uSunC,uSky,uHor,uGr;uniform sampler2D uN;
vec3 envC(vec3 r){vec3 u=mix(uHor,uSky,pow(max(r.y,0.),.5)),d=mix(uHor*.5,uGr,smoothstep(0.,.3,-r.y));return mix(d,u,smoothstep(-.16,.1,r.y));}
`;
const GK={
 // дома: штукатурка, потёки, грязь у земли, гофра на крышах, снег сверху
 bld:[`{vec3 N=normalize(vWN);float ds=smoothstep(130.,25.,distance(vW,cameraPosition));if(abs(N.y)<.3){vec2 h=normalize(vec2(-N.z,N.x)+1e-5);vec2 t=vec2(dot(vW.xz,h),vW.y);vec3 a=texture2D(uN,t*.085).rgb,b=texture2D(uN,t*.47).rgb;float s=texture2D(uN,vec2(t.x*.16,t.y*.012)).b;
  diffuseColor.rgb*=mix(1.,.8+.34*b.g,.4+.6*ds)*(.88+.24*a.r);diffuseColor.rgb*=1.-.3*smoothstep(.56,.86,s)*smoothstep(.2,2.6,vW.y);
  float ck=(1.-smoothstep(.0,.022,abs(a.r-.52)))*step(.55,a.b)*ds;diffuseColor.rgb*=1.-.4*ck;float gm=exp(-max(vW.y,0.)*1.9)*(.35+.75*a.g);diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.5,.43,.34),clamp(gm,0.,1.));}
  else{vec2 h=normalize(vec2(-N.z,N.x)+1e-5);float u=dot(vW.xz,h);vec3 a=texture2D(uN,vW.xz*.05).rgb;if(N.y<.985){float w=fwidth(u);diffuseColor.rgb*=1.+.24*sin(u*22.)*(1.-smoothstep(.04,.16,w));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.23,.09,.035),.6*smoothstep(.66,.92,a.b)*a.g);}diffuseColor.rgb*=.8+.36*a.r;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.84,.9),uSnow*.95*smoothstep(.25,.6,N.y+a.g*.2));}}`,''],
 // дорога и тротуар: трещины, заплатки, мокрый блеск, лужи
 road:[`float pud=0.;{vec3 a=texture2D(uN,vW.xz*.021).rgb,b=texture2D(uN,vW.xz*.17).rgb;float ds=smoothstep(95.,18.,distance(vW,cameraPosition));diffuseColor.rgb*=(.74+.46*a.r)*mix(1.,.82+.34*b.g,.35+.65*ds);
  float ck=(1.-smoothstep(0.,.016,abs(a.g-.5)))*smoothstep(.46,.6,a.b);diffuseColor.rgb*=1.-.5*ck*ds;diffuseColor.rgb*=1.-.26*smoothstep(.695,.71,b.r)*ds;
  pud=uWet*smoothstep(.56,.66,a.r);diffuseColor.rgb*=1.-.5*uWet;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.76,.82),uSnow*(.3+.5*smoothstep(.35,.7,b.r)));}`,
  `{vec3 V=normalize(cameraPosition-vW);float f=pow(1.-max(V.y,0.),5.);vec3 r=reflect(-V,vec3(0.,1.,0.));vec3 ec=envC(r);ec=mix(vec3(dot(ec,vec3(.3,.5,.2))),ec,.45)*vec3(1.03,1.,.95);outgoingLight=mix(outgoingLight,ec*.8,clamp(f*(.05+.42*uWet)+pud*(.07+.55*f),0.,.8));outgoingLight+=uSunC*pow(max(dot(r,uSun),0.),60.)*(.05+uWet*.9);}`],
 flat:[`{vec3 a=texture2D(uN,vW.xz*.03).rgb,b=texture2D(uN,vW.xz*.23).rgb;diffuseColor.rgb*=(.74+.5*a.r)*(.82+.34*b.g)*(1.-.34*uWet);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.82,.88),uSnow*.85);}`,''],
 mark:[`{float b=texture2D(uN,vW.xz*.31).g;diffuseColor.rgb*=.5+.6*b;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13),.55*smoothstep(.6,.8,b));}`,''],
 // земля: трава переходит в сухую глину
 ground:[`{vec3 a=texture2D(uN,vW.xz*.0065).rgb,b=texture2D(uN,vW.xz*.052).rgb,e=texture2D(uN,vW.xz*.41).rgb;float ds=smoothstep(80.,10.,distance(vW,cameraPosition));float g=smoothstep(.36,.62,a.r*.62+b.g*.42);
  vec3 dirt=mix(vec3(.30,.225,.13),vec3(.42,.34,.215),b.r),gr=mix(vec3(.075,.135,.032),vec3(.16,.21,.055),b.b);diffuseColor.rgb=mix(dirt,gr,g)*mix(1.,.62+.72*e.g,.35+.65*ds)*(.85+.3*a.g)*(1.-.3*uWet);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.84,.9),uSnow*smoothstep(.1,.45,b.r+.25));}`,''],
 // кузов: дешёвая замена зондов отражений, небо и земля считаются формулой
 car:['',`{vec3 N=normalize(vWN),V=normalize(cameraPosition-vW);float nv=max(dot(N,V),0.);vec3 r=reflect(-V,N);vec3 dc=diffuseColor.rgb;float gls=step(.009,dc.b)*step(dc.r*4.,dc.b)*step(dc.b,.016),pt=max(gls,smoothstep(.012,.05,dot(dc,vec3(.33)))*(1.-step(.5,dc.r)*step(dc.g,.06)));float f=(mix(.06,.12,gls)+.5*pow(1.-nv,4.5))*pt;outgoingLight=mix(outgoingLight,envC(r),clamp(f,0.,.8));outgoingLight+=uSunC*(pow(max(dot(r,uSun),0.),240.)*2.6+pow(max(dot(r,uSun),0.),18.)*.05)*pt*clamp(dot(dc,vec3(.5))+.05+gls*.3,0.,1.);outgoingLight*=.45+.55*smoothstep(.05,.75,vW.y);}`],
 glass:['',`{vec3 N=normalize(vWN),V=normalize(cameraPosition-vW);float nv=max(dot(N,V),0.);vec3 r=reflect(-V,N);float f=.22+.72*pow(1.-nv,3.);float br=texture2D(uN,vW.xy*.02+vW.zz*.017).r;outgoingLight=mix(outgoingLight*.55,envC(r)*(.55+.6*br),f)+uSunC*pow(max(dot(r,uSun),0.),90.)*1.4;}`],
 lit:['',`{vec3 N=normalize(vWN),V=normalize(cameraPosition-vW);float nv=max(dot(N,V),0.);vec3 r=reflect(-V,N);outgoingLight=mix(mix(vec3(.02,.028,.035),envC(r),.22+.72*pow(1.-nv,3.)),outgoingLight,uNi);}`],
 // листва: ветер и просвечивание на солнце
 leaf:[`{float b=texture2D(uN,vW.xz*.06+vW.y*.05).g;diffuseColor.rgb*=.7+.6*b;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.84,.9),uSnow*.75*smoothstep(-.1,.7,vWN.y));}`,`{vec3 V=normalize(cameraPosition-vW);float s=pow(max(dot(-V,uSun),0.),3.);outgoingLight+=diffuseColor.rgb*vec3(1.25,1.2,.45)*uSunC*(s*.55+.1);}`],
 ppl:['',`{vec3 N=normalize(vWN),V=normalize(cameraPosition-vW);outgoingLight+=(uSky*.5+uSunC*.16)*pow(1.-max(dot(N,V),0.),3.)*.8;}`],
 water:[`diffuseColor.rgb*=.7+.5*texture2D(uN,vW.xz*.05+vec2(0.,-uT*.03)).r;`,`{vec2 q=vW.xz;vec3 a=texture2D(uN,q*.09+vec2(.01*uT,-.07*uT)).rgb,b=texture2D(uN,q*.21+vec2(-.02*uT,-.11*uT)).rgb;vec3 N=normalize(vec3((a.g-.5)*.34+(b.g-.5)*.2,1.,(a.b-.5)*.34+(b.r-.5)*.2)),V=normalize(cameraPosition-vW);float f=.06+.94*pow(1.-max(dot(N,V),0.),4.);vec3 r=reflect(-V,N);r.y=abs(r.y);outgoingLight=mix(outgoingLight,envC(r),f*.85)+uSunC*pow(max(dot(r,uSun),0.),120.)*1.2;outgoingLight=mix(outgoingLight,vec3(.75,.8,.8)*(uSunC*.3+uHor*.5),.55*smoothstep(.68,.86,b.g*.6+a.r*.4));}`],
 wall:[`{vec3 a=texture2D(uN,vec2(vW.x+vW.z,vW.y*1.6)*.12).rgb;diffuseColor.rgb*=.55+.8*a.g;}`,'']};
GFX.patch=(m,k)=>{const[a,b]=GK[k],wind=k==='leaf';m.customProgramCacheKey=()=>'gx'+k;m.onBeforeCompile=s=>{Object.assign(s.uniforms,GFX.U);
 s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vW,vWN;uniform float uT;').replace('#include <begin_vertex>','#include <begin_vertex>'+(wind?'\n{float k=max(position.y-1.,0.)*.022+.012*step(position.y,1.2)*position.y;transformed.x+=sin(uT*1.7+position.x*.21+position.z*.13)*k+sin(uT*4.3+position.x*1.7+position.y)*k*.3;transformed.z+=cos(uT*1.3+position.z*.19)*k*.7;}':'')).replace('#include <fog_vertex>','#include <fog_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;vWN=mat3(modelMatrix)*normal;');
 let f=s.fragmentShader.replace('#include <common>','#include <common>\n'+GP).replace('#include <color_fragment>','#include <color_fragment>\n'+a).replace('#include <output_fragment>',b+'\n#include <output_fragment>');if(wind)f=f.replace('#include <normal_fragment_begin>','float faceDirection=1.;vec3 normal=normalize(vNormal);vec3 geometryNormal=normal;');s.fragmentShader=f};return m};

// листья и трава в одном атласе: слева ветка с листьями, справа пучок травы
GFX.leafTex=()=>{const c=document.createElement('canvas');c.width=512;c.height=256;const g=c.getContext('2d');let r=5;const R=()=>{r=(r*16807)%2147483647;return r/2147483647};
 for(let i=0;i<330;i++){const a=R()*6.283,q=Math.pow(R(),.6)*108,x=128+Math.cos(a)*q,y=128+Math.sin(a)*q,s=9+R()*9,v=95+R()*160|0;g.save();g.translate(x,y);g.rotate(R()*6.3);g.fillStyle=`rgb(${v},${v},${v*.86|0})`;g.beginPath();g.ellipse(0,0,s,s*.46,0,0,7);g.fill();g.restore()}
 for(let i=0;i<46;i++){const x=275+R()*218,h=90+R()*150,k=(R()-.5)*70,v=110+R()*145|0;g.fillStyle=`rgb(${v},${v},${v*.75|0})`;g.beginPath();g.moveTo(x-5,256);g.quadraticCurveTo(x+k*.2,256-h*.6,x+k,256-h);g.quadraticCurveTo(x+k*.2+5,256-h*.55,x+6,256);g.fill()}
 const t=new THREE.CanvasTexture(c);t.anisotropy=4;return t};
class Leaf{constructor(){this.p=[];this.n=[];this.c=[];this.u=[];this.i=[];this.v=0}
 card(x,y,z,w,h,ry,rx,cx,cy,cz,col,m,grass){const s=Math.sin(ry),k=Math.cos(ry),sr=Math.sin(rx),cr=Math.cos(rx),b=this.v;for(const[a,e]of[[-1,-1],[1,-1],[1,1],[-1,1]]){const lx=a*w/2,ly=grass?(e+1)*h/2:e*h/2*cr,lz=grass?0:e*h/2*sr,X=x+lx*k+lz*s,Y=y+ly,Z=z-lx*s+lz*k;this.p.push(X,Y,Z);let nx=X-cx,ny=Y-cy,nz=Z-cz;if(grass){nx=0;ny=1;nz=0}const l=Math.hypot(nx,ny,nz)||1;this.n.push(nx/l,ny/l,nz/l);const q=grass?(e>0?1.15:.6)*m:m*(.72+.4*Math.max(0,ny/l));this.c.push(col[0]*q,col[1]*q,col[2]*q);this.u.push(grass?(a>0?.985:.515):(a>0?.495:.005),e>0?.995:.005);this.v++}this.i.push(b,b+1,b+2,b,b+2,b+3)}
 build(){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(this.p),3));g.setAttribute('normal',new THREE.BufferAttribute(Int8Array.from(this.n,v=>Math.round(v*127)),3,true));g.setAttribute('color',new THREE.BufferAttribute(Uint8Array.from(this.c,v=>Math.min(255,Math.round(v*255))),3,true));g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(this.u),2));g.setIndex(this.v>65535?new THREE.BufferAttribute(new Uint32Array(this.i),1):this.i);return g}}

// запечённое затенение: множитель к цвету земли
GFX.aoMat=()=>new THREE.ShaderMaterial({blending:THREE.MultiplyBlending,transparent:false,depthTest:false,depthWrite:false,vertexColors:true,toneMapped:false,vertexShader:'varying float a;varying float d;void main(){a=color.r;vec4 m=modelViewMatrix*vec4(position,1.);d=-m.z;gl_Position=projectionMatrix*m;}',fragmentShader:'varying float a;varying float d;void main(){float k=a*a*(1.-smoothstep(120.,330.,d));gl_FragColor=vec4(vec3(1.-k),1.);}'});
GFX.blobMat=()=>new THREE.ShaderMaterial({blending:THREE.MultiplyBlending,transparent:false,depthTest:false,depthWrite:false,toneMapped:false,vertexShader:'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 u;void main(){vec2 q=abs(u);float k=(1.-smoothstep(.45,1.,q.x))*(1.-smoothstep(.62,1.,q.y));gl_FragColor=vec4(vec3(1.-k*.72),1.);}'});
// свечение ламп, фар и стоп-сигналов вместо тяжёлого Bloom
GFX.glow=n=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(n*3),3));g.setAttribute('col',new THREE.BufferAttribute(new Float32Array(n*4),4));const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,uniforms:{h:{value:800},k:{value:1}},vertexShader:'attribute vec4 col;varying vec3 c;uniform float h,k;void main(){vec4 m=modelViewMatrix*vec4(position,1.);c=col.rgb*k*(1.-smoothstep(200.,520.,-m.z));m.z+=.35;gl_Position=projectionMatrix*m;gl_PointSize=min(col.a*h/-m.z,h*.3);}',fragmentShader:'varying vec3 c;void main(){float r=length(gl_PointCoord*2.-1.);float a=max(0.,1.-r);gl_FragColor=vec4(c*(a*a*a*.8+pow(a,9.)),1.);}'});const p=new THREE.Points(g,m);p.frustumCulled=false;p.renderOrder=5;return p};
GFX.dust=n=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(n*3),3));g.setAttribute('col',new THREE.BufferAttribute(new Float32Array(n*4),4));g.setAttribute('sz',new THREE.BufferAttribute(new Float32Array(n),1));const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{h:{value:800}},vertexShader:'attribute vec4 col;attribute float sz;varying vec4 c;uniform float h;void main(){vec4 m=modelViewMatrix*vec4(position,1.);c=col;gl_Position=projectionMatrix*m;gl_PointSize=min(sz*h/-m.z,h*.5);}',fragmentShader:'varying vec4 c;void main(){float r=length(gl_PointCoord*2.-1.);float a=c.a*(1.-smoothstep(.25,1.,r));if(a<.004)discard;gl_FragColor=vec4(c.rgb,a);\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n}'});const p=new THREE.Points(g,m);p.frustumCulled=false;p.renderOrder=4;return p};
