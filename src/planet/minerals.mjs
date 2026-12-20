import {MeshStandardMaterial} from 'three'

// Opaque crystal inclusions. Keep instance colour, fog and shadows in the
// standard pass, including when a cluster straddles two copies of the map.
export function crystalMaterial(){
  const material=new MeshStandardMaterial({flatShading:true,roughness:.21,emissive:0x261052})
  material.name='mineral-facets'
  material.customProgramCacheKey=()=>'mineral-facets'
  material.onBeforeCompile=shader=>{
    const varyings='varying vec4 conePoint; varying vec4 veinSpace; varying vec3 growthAxis;\n'
    shader.vertexShader=varyings+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      // Coordinates relative to the crystal centre, in units of its height.
      // Tile translations and camera movement never move the inclusions.
      #ifdef USE_INSTANCING
        mat3 basis=mat3(instanceMatrix);
        vec2 origin=instanceMatrix[3].xz;
      #else
        mat3 basis=mat3(1.);
        vec2 origin=vec2(0.);
      #endif
      float span=max(.001,length(basis[1]));
      conePoint=vec4(position,span);
      growthAxis=normalize(mat3(modelViewMatrix)*basis[1]);
      veinSpace=vec4(basis*position,length(basis[0]))/span;
      veinSpace.y+=.24*(fract(dot(origin,vec2(2.17,3.61)))-.5);
    `)
    shader.fragmentShader=varyings+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 eyeDir=normalize(vViewPosition);
      vec3 incident=refract(-eyeDir,normal,1./1.54);
      vec3 travel=transformDirectionByInverseViewMatrix(incident,viewMatrix);
      float taper=clamp(.5-conePoint.y,0.,1.);
      float radius=taper*veinSpace.w;
      float path=radius/max(.5,-dot(incident,normal));

      // Two inclined mineral seams at different depths give parallax as
      // the viewer walks around a facet. Fade out subpixel detail.
      vec3 shallow=veinSpace.xyz+travel*(path*.45);
      vec3 deep=veinSpace.xyz+travel*(path*1.38);
      float stripe=dot(shallow,vec3(-.62,1.,.35))+.024*sin(33.*shallow.z);
      float fault=dot(deep,vec3(.72,1.,-.6))+.042*sin(22.*deep.x);
      float width=max(.002,fwidth(stripe)+fwidth(fault));
      float vein=1.-smoothstep(.007,.016+width,abs(stripe+.08));
      float glint=1.-smoothstep(.002,.009+width,abs(fault-.14));

      // A polygon corner sits on the circular cross-section, while the
      // middle of its facet lies inside. Soften the edge in screen space.
      float gap=max(0.,taper-length(conePoint.xz));
      float bevel=1.-smoothstep(.0,.009+fwidth(gap),gap);
      float grazing=pow(1.-clamp(dot(eyeDir,normal),0.,1.),3.);
      float detail=1.-smoothstep(.045,.17,width);
      // Veins scale with each shard, absorption depends on distance in metres.
      float clear=exp(-4.6*path*conePoint.w);
      outgoingLight*=mix(.63,1.12,clear);
      outgoingLight+=diffuseColor.rgb*(.12*clear+.16*grazing);
      #if NUM_HEMI_LIGHTS > 0
        // The far face slopes the other way along the growth axis. Sample
        // the scene's day/night light in the ray's exit direction, including
        // total internal reflection, without a background texture or pass.
        vec3 backFace=reflect(normal,normalize(growthAxis));
        vec3 exitDir=refract(incident,backFace,1.54);
        if(dot(exitDir,exitDir)<.001)exitDir=reflect(incident,backFace);
        float skyWeight=.5+.5*dot(exitDir,hemisphereLights[0].direction);
        vec3 ambient=mix(hemisphereLights[0].groundColor,hemisphereLights[0].skyColor,skyWeight);
        outgoingLight+=ambient*mix(diffuseColor.rgb,vec3(.73,.88,1.),.35)*clear*.16;
      #endif
      outgoingLight+=detail*(diffuseColor.rgb*.41*vein+
        vec3(.35,.67,.92)*(.31*glint+.27*bevel));
      #include <opaque_fragment>
    `)
  }
  return material
}
