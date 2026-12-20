// Aurorite shares one batch with the foliage and lights. Each face stores
// distance from its bisector and half-width in the existing vertex layout.
export function prismShader(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec4 vPrism;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
vPrism = vec4((modelMatrix * vec4(position,1.)).xyz,aSway);`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec4 vPrism;')
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
if (vLit.z < 0.) roughnessFactor = .235;`)
    .replace('#include <opaque_fragment>', `#include <opaque_fragment>
if (vLit.z < 0.) {
  vec3 V = normalize(vViewPosition);
  float facing = clamp(dot(V, normal),0.,1.);
  float fresnel = pow(max(1.-facing,0.), 3.);
  float radius = max(.001,-vLit.z-.001);
  float edgeDist = radius-abs(vPrism.w);
  float px = max(.0005,fwidth(edgeDist));
  float bevel = (1.-smoothstep(.0, .004+px, edgeDist))*min(1.,.007/px);
  // Project the incident ray through two internal cleavage planes. Scaled
  // world coordinates wrap at the world width even when a chunk crosses the seam.
  vec3 ray = refract(-V,normal,1./1.54);
  float depth = radius/max(.65,-dot(ray,normal));
  vec3 stepRay = transformDirectionByInverseViewMatrix(ray,viewMatrix)*depth;
  vec3 p = (vPrism.xyz+stepRay)*6.2831853;
  vec3 q = (vPrism.xyz+1.72*stepRay)*6.2831853;
  float strata = sin(dot(q,vec3(.25,.5,-.375))) + sin(dot(p,vec3(-.5,.125,.125)));
  float vein = sin(dot(p,vec3(1.,-1.,3.)) + 1.4*strata);
  float plane = sin(dot(q,vec3(1.125,1.125,-.625)) + 1.2*strata);
  float internal = smoothstep(.36,.55,vein)*(.2+.8*smoothstep(-.72,-.58,plane));
  float fracture = abs(plane-.39+.14*vein);
  float blur = clamp(fwidth(fracture),.035,.36);
  float glint = (1.-smoothstep(0.,.11+blur,fracture)) * (.12/(.11+blur))
              * smoothstep(-.45,.2,vein) * smoothstep(-1.1,.25,strata);
  // Thin edges admit cool sky light, thicker roots absorb it and retain
  // a deeper purple. Keep the variation smooth across a shared ring.
  float thin = exp(-5.8*depth);
  float detail = 1.-smoothstep(.018,.064,length(fwidth(vPrism.xyz)));
  vec3 tint = mix(vec3(.17,.1,.94),vec3(.85,.24,.92),smoothstep(.1,.74,vGlow+.14*strata));
  float light = .19+.81*vGlow;
  vec3 inner = (tint*(.12+detail*.33*internal)+vec3(.24,.66,.90)*detail*.29*glint)*light;
  // The reflected sky comes from the standard material. For transmitted
  // light use the opposite exit face and the already filtered sky capture.
  vec3 sky = vec3(0.);
  #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
    // Growth planes tilt the rear facet. Above the critical angle the
    // transmitted ray vanishes, so use its internal reflection instead.
    vec3 rear = normalize(normal + mat3(viewMatrix)*vec3(.045*strata,.09,.037*strata));
    vec3 exitRay = refract(ray,rear,1.54);
    if (dot(exitRay,exitRay)<.01) exitRay = reflect(ray,rear);
    vec3 skyDir = transformDirectionByInverseViewMatrix(exitRay,viewMatrix);
    sky = textureLod(envMap,envMapRotation * skyDir,roughnessToMip(.26)).rgb
      * envMapIntensity * mix(.07,1.,vLit.x);
    sky = sky / (1. + sky);
  #endif
  vec3 rim = vec3(.54,.77,1.)*(.41*fresnel+.34*bevel)*(.51+.49*vGlow);
  vec3 body = .42*totalDiffuse + .48*totalEmissiveRadiance + totalSpecular/(1.+.72*totalSpecular);
  gl_FragColor.rgb = body + inner + sky*mix(tint,vec3(.57,.84,1.),.45*thin)*(.33+.27*thin) + rim;
  gl_FragColor.a = mix(.985,.72-.145*thin,smoothstep(.0,.58,vGlow))+.22*fresnel;
  gl_FragColor.a = min(1.,gl_FragColor.a+.15*bevel);
}`);
}
