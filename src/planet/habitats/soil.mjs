import * as T from 'three'

// Match the two triangles per metre in terrain.height. No raised floor or
// second collision surface. Each species compiles only its own ground detail.
const pattern={
  red:`
    vec2 f=plates(p*1.8);
    pigment=mix(vec3(.26,.036,.018),vec3(.74,.185,.061),.28+.44*f.x+.23*n);
    pigment*=.45+.55*smoothstep(.012,.04,f.y);
    pigment+=vec3(.16,.06,.02)*smoothstep(.76,.83,grain);
  `,
  horn:`
    vec2 f=plates(p*1.22);
    pigment=mix(vec3(.05,.052,.094),vec3(.23,.252,.33),.5*f.x+.35*n);
    pigment*=.41+.59*smoothstep(.009,.04,f.y);
    light=vec3(.64,.27,.04)*(1.-smoothstep(.001,.018,f.y))*smoothstep(.63,.79,n);
  `,
  whisker:`
    vec2 f=plates(p*1.55);
    pigment=mix(vec3(.034,.02,.065),vec3(.158,.084,.245),.53*n+.4*f.x);
    light=vec3(.15,.032,.56)*(1.-smoothstep(.006,.044,f.y))*(.22+.56*n);
    light+=vec3(.14,.85,.87)*step(.992,grain)*(.53+.42*sin(t*2.+p.x*6.));
  `,
  sand:`
    float dune=sin(9.*p.y+2.*sin(p.x*1.2+p.y)+p.x*1.9+n);
    float fine=sin(52.*p.y+p.x*12.+dune*2.);
    pigment=mix(vec3(.6,.24,.052),vec3(1.,.70,.28),.55+.16*dune+.036*fine+.2*n);
    light=vec3(.14,.088,.029)*smoothstep(.76,1.,sin(p.x*1.6+p.y*1.4-t*1.6+n*4.))*n;
  `,
  frost:`
    vec2 f=plates(p*.8);
    float ice=smoothstep(.23,.66,n+.13*f.x);
    pigment=mix(vec3(.065,.36,.66),vec3(.65,.84,.96),ice);
    pigment*=.62+.38*smoothstep(.006,.025,f.y);
    light=vec3(.03,.38,.69)*(1.-smoothstep(.001,.021,f.y));
    light+=vec3(.04,.11,.17)*ice;
  `,
  coal:`
    vec2 f=plates(p*1.08+.13*sin(p.yx*4.)+.035*sin(p.yx*17.));
    pigment=mix(vec3(.056,.027,.044),vec3(.22,.11,.11),.6*n+.34*f.x);
    float heat=.6+.4*sin(t*1.45+p.x*.8+p.y);
    float lava=1.-smoothstep(.005,.018+.048*heat,f.y);
    light=vec3(1.,.17+.3*lava*heat,.015)*(lava+.26*exp(-f.y*11.))*smoothstep(.15,.69,n);
  `,
  tide:`
    float wave=.6*sin(4.*p.y+1.8*sin(p.x+t)+t)+.4*cos(6.*p.x-3.*p.y-t*.76);
    float crest=sin(p.y*24.+p.x*3.+wave*3.4+t*2.);
    float depth=smoothstep(.09,.62,n+.07*wave);
    pigment=mix(vec3(.72,.52,.27),vec3(.012,.36,.44),depth);
    light=vec3(.02,.235,.27)*depth*(.85+.26*wave)+vec3(.18,.48,.47)*smoothstep(.84,.995,crest)*smoothstep(.18,.96,wave);
    light+=vec3(.25,.39,.38)*(1.-smoothstep(.016,.095,abs(n+.07*wave-.22)));
  `
}
const noise=`
  uniform float t;
  varying vec2 siteXZ;
  float grainAt(vec2 a){return fract(sin(dot(a,vec2(127.1,311.7)))*43758.5453);}
  float drift(vec2 p){
    vec2 a=floor(p),b=fract(p);
    b=b*b*(3.-2.*b);
    return mix(mix(grainAt(a),grainAt(a+vec2(1,0)),b.x),mix(grainAt(a+vec2(0,1)),grainAt(a+1.),b.x),b.y);
  }
  vec2 plates(vec2 p){
    vec2 a=floor(p),b=fract(p);
    float first=9.,second=9.;
    for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
      vec2 s=vec2(float(x),float(y));
      vec2 k=a+s;
      vec2 v=s+.5+.61*(vec2(grainAt(k),grainAt(k+11.7))-.5)-b;
      float d=dot(v,v);
      second=min(second,max(first,d));
      first=min(first,d);
    }
    return vec2(sqrt(first),sqrt(second)-sqrt(first));
  }
`
export function soil(key,y,clock){
  const size=24
  const geo=new T.PlaneGeometry(size,size,size,size).rotateX(-Math.PI/2)
  const pos=geo.attributes.position
  for(let i=0;i<pos.count;i++)pos.setY(i,y(pos.getX(i),pos.getZ(i)))
  geo.computeVertexNormals()
  const mat=new T.MeshStandardMaterial({transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetUnits:-2,polygonOffsetFactor:-1,
    roughness:key==='tide'?.28:key==='frost'?.49:.95})
  mat.customProgramCacheKey=()=>'soil-'+key
  mat.onBeforeCompile=shader=>{
    shader.uniforms.t=clock
    shader.vertexShader='varying vec2 siteXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nsiteXZ=position.xz;')
    shader.fragmentShader=noise+shader.fragmentShader.replace('#include <color_fragment>',`
      vec2 p=siteXZ;
      float n=.65*drift(p*.73)+.35*drift(p*2.4);
      float edge=length(vec2(p.x,.91*p.y))+(n-.5)*2.36+.34*sin(p.x*1.7+p.y);
      float fade=1.-smoothstep(4.75,8.45,edge);
      if(fade<.002)discard;
      float grain=grainAt(floor(p*64.));
      vec3 pigment=vec3(0.);
      vec3 light=vec3(0.);
      ${pattern[key]}
      diffuseColor=vec4(pigment*(.92+.12*grain),fade);
      totalEmissiveRadiance+=light;
    `)
  }
  const mesh=new T.Mesh(geo,mat)
  mesh.receiveShadow=true
  mesh.renderOrder=-2
  return mesh
}
