import * as T from 'three';
import { W,clamp } from '../core/constants.js';

// Bearing, width of the surviving cap, left/right shoulder widths (degrees),
// relief (metres). Each drainage cuts through a different part of the next
// escarpment. The north pass opens on the long shelf below the split rim.
const ridges = [
  [[13,3,11,4,8],[46,12,5,12,12],[94,1,4,6,19],[103,5,5,16,11],
   [144,0,13,6,10],[179,19,7,12,16],[223,3,18,7,10],[282,8,13,4,17],
   [296,0,6,12,10],[330,6,7,16,7]],
  [[26,15,13,5,16],[59,4,3,13,10],[131,7,12,5,23],[144,1,3,6,16],
   [202,6,6,14,12],[234,13,15,5,22],[267,0,7,13,9],[312,4,6,5,16],
   [347,9,14,7,18],[353,2,6,4,14]],
  [[8,3,4,14,13],[71,22,15,6,15],[88,2,4,6,18],[113,6,8,13,11],
   [162,0,21,9,19],[192,11,6,16,14],[221,1,5,9,12],[259,15,10,5,20],
   [299,3,5,14,8],[325,14,12,7,16]],
  [[355,3,4,12,15],[16,1,16,6,6],[40,12,6,13,14],[76,1,9,3,8],
   [111,3,16,7,20],[126,6,4,13,12],[171,12,13,5,10],[205,0,7,16,18],
   [227,7,11,3,15],[269,5,12,7,11],[285,1,4,9,15],[316,9,7,14,18],
   [334,2,11,4,12],[344,6,9,2,7]],
];

// Periodic value noise. Independent lattices keep the same drainage pattern
// from repeating on neighbouring rims and close each one at true north.
function relief(t,count,seed){
  const u=t*count,i=Math.floor(u),f=u-i;
  const sample=k=>{
    const x=Math.sin(((k%count+count)%count)*127.1+seed*311.7)*43758.5453;
    return 2*(x-Math.floor(x))-1;
  };
  return T.MathUtils.lerp(sample(i),sample(i+1),f*f*(3-2*f));
}

// Each angular sector runs from the bottom of the skirt to the far rim.
// Keep separate boxes for the skirt and each ridge so a box crossing eye
// height near the centre cannot make the entire ring look visible.
function escarpmentRange(geo,columns,stride){
  const count=64,width=columns/count;
  const {position}=geo.attributes, point=new T.Vector3();
  const skirt=4,rows=(stride-skirt)/ridges.length;
  const ends=[1,3,skirt,...ridges.map((_,i)=>skirt-1+(i+1)*rows)];
  // Include the next column and both endpoints of each radial band.
  const sectors=Array.from({length:count},(_,i)=>{
    let from=0;
    return ends.map(to=>{
      const box=new T.Box3();
      for(let k=i*width;k<=(i+1)*width;k++){
        const base=k%columns*stride;
        for(let j=from;j<=to;j++)box.expandByPoint(point.fromBufferAttribute(position,base+j));
      }
      from=to;
      return box.expandByScalar(.08);
    });
  });

  // Keep the complete index for secondary cameras and a compact copy for
  // the main view in one allocation. A view looking down can intersect the
  // inner skirt in every direction while seeing very few of the distant cliffs.
  const src=geo.index.array,n=src.length;
  const indices=new src.constructor(2*n);
  indices.set(src);
  const index=new T.BufferAttribute(indices,1).setUsage(T.DynamicDrawUsage);
  geo.setIndex(index);
  geo.setDrawRange(0,n);
  const masks=new Uint8Array(count);
  const proj=new T.Matrix4(),frustum=new T.Frustum();
  let size=-1;
  return (camera,world,range)=>{
    // This shader projects unbent positions. Test in local space to include
    // parallax and the larger planets' non-uniform scale.
    proj.multiplyMatrices(camera.matrixWorldInverse,world).premultiply(camera.projectionMatrix);
    frustum.setFromProjectionMatrix(proj,camera.coordinateSystem,camera.reversedDepth);
    // Use only the four side planes. Float32 depth can round onto the far
    // plane several metres beyond the double-precision CPU cutoff.
    frustum.planes[4].constant=frustum.planes[5].constant=Infinity;
    let changed=size<0;
    for(let i=0;i<count;i++){
      let mask=0;
      for(let j=0;j<ends.length;j++)
        if(frustum.intersectsBox(sectors[i][j]))mask|=1<<j;
      if(mask!==masks[i]){masks[i]=mask;changed=true;}
    }
    if(changed){
      // Preserve original column and triangle order, including at north.
      // Merge consecutive visible bands before copying each column.
      size=0;
      for(let i=0;i<count;i++){
        const mask=masks[i];
        if(!mask)continue;
        for(let k=i*width;k<(i+1)*width;k++){
          const base=k*(stride-1)*6;
          for(let j=0;j<ends.length;j++){
            if(!(mask & (1<<j)))continue;
            const start=j ? ends[j-1] : 0;
            while(mask & (1<<(j+1)))j++;
            indices.copyWithin(n+size,base+start*6,base+ends[j]*6);
            size+=(ends[j]-start)*6;
          }
        }
      }
      index.clearUpdateRanges();
      if(size && size<n){
        index.addUpdateRange(n,size);
        index.needsUpdate=true;
      }
    }
    range.start=size===n ? 0 : n;
    range.count=size;
  };
}

export function badlands(scene,sky,noiseGLSL){
  const N=896,pos=[],idx=[],crest=[],reliefMask=[],tau=Math.PI*2;
  // One continuous surface. The inner skirt extends under the curved
  // playable ground so looking down from a high ledge cannot reveal sky.
  for(let k=0;k<N;k++){
    const t=k/N,a=t*tau,sin=Math.sin(a),cos=Math.cos(a);
    const row=(r,y,lip=0,rock=0)=>{
      pos.push(sin*r,y,-cos*r);
      crest.push(lip);
      reliefMask.push(rock);
    };
    const low=relief(t,17,2)*4+relief(t,78,1)*2;
    row(1,-110);
    row(74,-66+low);
    row(104,-42+low*1.4);
    row(125,-25+low);
    for(const [j,peaks] of ridges.entries()){
      const noise=(freq,seed)=>relief(t,freq,j*20+seed);
      const cut=noise(53,1)+.63*noise(145,2)+.43*noise(387,3);
      const face=noise(97,4)+.87*noise(204,5)+.68*noise(533,6);
      const bearing=t*360+1.15*cut;
      let rise=0,cap=0;
      for(const [center,width,left,right,height] of peaks){
        const d=(bearing-center+540)%360-180;
        const x=clamp((Math.abs(d)-width*.5)/(d<0?left:right),0,1);
        const h=height*(1-x)*(1-.56*x);
        if(h>rise){
          rise=h;
          cap=clamp(1-x*3,0,1);
        }
      }
      const radius=[163,235,329,462][j];
      const scale=radius/200;
      const r=radius+scale*(9*noise(9,7)+2*cut);
      const scarp=1.9*face+1.25*cut;
      const reliefScale=clamp(rise/9,.21,1);
      const base=[-14,-7,6,25][j]+noise(9,8)*4+noise(27,9)*2*reliefScale;
      const floor=base-2+1.1*noise(39,10);
      const top=base+rise+reliefScale*(1-.75*cap)*(1.55*cut+.83*face)+.46*noise(627,11);
      const flute=noise(281,14)+.54*noise(491,15);
      const fan=noise(46,16)+.56*noise(187,17);
      const toe=.9*noise(85,12)+.44*noise(213,13);
      // Channels splay out into fans. Lower spurs have only a sloping
      // shoulder, while harder cap rock leaves a narrow vertical scarp.
      const apron=base+rise*.27+reliefScale*(toe*1.36+cut*1.36+1.1*flute);
      const bench=top-(.15+.22*cap+.06*toe)*rise;
      // Fade the radial displacement of each fluted crest into a broader
      // fan below it. Keep each sample ordered even at a deep incision.
      const bend=(dr,weight=0)=>r+scale*(dr+weight*scarp);
      // Distinguish bare rock from deposits on the low, sheltered flats.
      const rock=clamp(rise/7,0,1);
      row(bend(-26),floor);
      row(bend(-19-2*fan),floor*.75+apron*.25+fan*1.1,0,.19*rock);
      row(bend(-12-1.3*fan-toe,.23),apron,0,.62*rock);
      row(bend(-7.3-toe-.8*flute,.52),bench+reliefScale*1.2*toe,0,rock);
      row(bend(-4.6-.7*flute,.78),bench+reliefScale*.82*toe,0,rock);
      row(bend(-2+.7*flute,.92),top-.16*rise-.5+.7*flute,0,rock);
      row(bend(0,1),top,cap,rock);
      row(bend(7,.61),top-.8+.72*toe,0,rock);
      row(bend(13),base+rise*.35+.53*cut+.85*fan,0,.32*rock);
    }
  }
  const stride=crest.length/N;
  for(let k=0;k<N;k++){
    for(let i=1;i<stride;i++){
      const b=k*stride+i,c=(k+1)%N*stride+i;
      idx.push(b-1,c,b,c,b-1,c-1);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setIndex(idx);
  geo.setAttribute('crest',new T.Float32BufferAttribute(crest,1));
  geo.setAttribute('reliefMask',new T.Float32BufferAttribute(reliefMask,1));
  geo.computeVertexNormals();
  const material=new T.ShaderMaterial({uniforms:sky,
    vertexShader:`attribute float crest,reliefMask;
    varying vec3 p,faceNormal; varying float cap,rock;
    void main(){
      faceNormal=normal;
      cap=crest;
      rock=reliefMask;
      p=position;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    fragmentShader:`varying vec3 p,faceNormal; varying float cap,rock;
    uniform float uDay,uStorm,uTerra;
    uniform vec3 uSunDir,uHor;
    ${noiseGLSL}
    void main(){
      vec3 facet=normalize(cross(dFdx(p),dFdy(p)));
      vec3 n=normalize(mix(facet,faceNormal,.76-.28*rock));
      float d=length(p.xz);
      float depth=smoothstep(150.,485.,d);
      float low=1.-smoothstep(.15,.86,uSunDir.y);
      float sunward=clamp(dot(normalize(p.xz),uSunDir.xz)*.5+.5,0.,1.);
      // Dust softens the contrast in the gullies. Keep the brightest
      // highlights on sun-facing buttresses instead of outlining the rim.
      vec3 wall=vec3(p.xz*.19,p.y*.08);
      float folds=n3(wall)*2.-1.;
      float chips=n3(wall*3.7+folds)-.5;
      float strata=n3(vec3(p.xz*.047,p.y*.84+.36*folds))-.5;
      float fine=n3(vec3(p.xz*.15,p.y*2.2+folds))-.5;
      float bank=smoothstep(.6,.98,n.y);
      float light=smoothstep(.31,1.07,dot(n,uSunDir)+.15*folds+.23*chips);
      float cut=smoothstep(-.42,.55,folds+.65*chips+.27*strata);
      light*=.59+.41*cut;
      float bed=.24*strata+.16*fine+.14*chips+.09*folds;
      vec3 shade=vec3(.061,.043,.108);
      vec3 sunlit=mix(vec3(.30,.131,.124),vec3(.414,.131,.098),low);
      vec3 stone=mix(shade,sunlit,.045+.59*light+.08*bank);
      stone*=1.+bed;
      stone+=vec3(.14,.055,.035)*cap*light;
      float basin=1.-smoothstep(-9.,6.,p.y-.127*(d-155.)+folds*1.4);
      // Dust pools in the lee of the rim. Fine, wind-sorted deposits
      // interrupt the darker rock with wide, shallow washes.
      float drift=n3(vec3(p.xz*.022,p.y*.049));
      float wash=smoothstep(.32,.78,drift+.21*strata+.075*folds);
      // Small channels retain colour where dust blankets the low flats.
      float drainage=abs(drift-.45+.075*strata+.042*folds);
      float deposit=(1.-smoothstep(.008,.057,drainage))*(.5+.38*folds);
      vec3 silt=mix(vec3(.076,.05,.117),vec3(.244,.115,.129),wash);
      silt*=1.+.29*deposit+.07*chips;
      silt+=vec3(.072,.027,.014)*smoothstep(.0,.7,rock)*light;
      stone=mix(silt,stone*(1.+.17*light),.32+.68*smoothstep(.27,.94,rock));
      float haze=.31+.35*depth+.15*basin+.046*sunward*low-.09*rock*depth;
      vec3 veil=mix(vec3(.143,.087,.182),vec3(.242,.172,.339),depth);
      veil=mix(veil,uHor,.067*depth+.047*sunward+.086*basin);
      vec3 day=mix(stone,veil,haze);
      float foot=1.-smoothstep(-19.,-3.,p.y+.18*(d-135.));
      day=mix(day,mix(vec3(.223,.162,.304),uHor,.145),foot*.98);
      day=mix(day,vec3(.215,.307,.409),uTerra*.65);
      vec3 night=mix(vec3(.009,.01,.029),vec3(.026,.031,.063),min(1.,depth+.12*basin));
      vec3 col=mix(night,day,uDay);
      col=mix(col,mix(vec3(.048,.026,.02),vec3(.48,.272,.154),uDay),uStorm);
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  const slopes=new T.Mesh(geo,material);
  slopes.name='Distant escarpment';slopes.frustumCulled=false;
  if (W > 288) slopes.scale.set(1.56,1.13,1.56);

  // Only the sky camera's colour draw may use the shortened range.
  const total=geo.index.count,select=escarpmentRange(geo,N,stride);
  const full=geo.drawRange,arc={start:0,count:0};
  let eye;
  const restore=()=>{if(geo.drawRange===arc)geo.drawRange=full;};
  slopes.onBeforeRender=(_,pass,camera,g,m)=>{
    restore(); // A previous draw may have thrown before onAfterRender.
    if(pass!==scene||scene.overrideMaterial||camera.position!==eye||
       !camera.isPerspectiveCamera||camera.isArrayCamera||g!==geo||m!==material||m.wireframe||
       geo.drawRange!==full||full.start!==0||full.count!==total)return;
    select(camera,slopes.matrixWorld,arc);
    geo.drawRange=arc;
  };
  slopes.onAfterRender=restore;
  scene.add(slopes);
  // Periodic parallax is continuous even at either world seam.
  return cam=>{
    eye=cam;
    const k=tau/W;
    slopes.position.set(cam.x-Math.sin((cam.x-96)*k)*14,0,cam.z-Math.sin((cam.z-96)*k)*14);
    slopes.visible=sky.uEntry.value<.9;
  };
}
