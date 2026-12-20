import {MeshStandardMaterial} from 'three'

// Opaque crystal inclusions. Keep instance colour, fog and shadows in the
// standard pass, including when a cluster straddles two copies of the map.
export function crystalMaterial(){
  const material=new MeshStandardMaterial({flatShading:true,roughness:.21,emissive:0x261052})
  material.name='mineral-facets'
  material.customProgramCacheKey=()=>'mineral-facets'
  material.onBeforeCompile=shader=>{
    const varyings='varying vec3 conePoint; varying vec4 veinSpace;\n'
    shader.vertexShader=varyings+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      conePoint=position;
      // Coordinates relative to the crystal centre, in units of its height.
      // Tile translations and camera movement never move the inclusions.
      #ifdef USE_INSTANCING
        mat3 basis=mat3(instanceMatrix);
        float span=max(.001,length(basis[1]));
        veinSpace=vec4(basis*position,length(basis[0]))/span;
        veinSpace.y+=.24*(fract(dot(instanceMatrix[3].xz,vec2(2.17,3.61)))-.5);
      #else
        veinSpace=vec4(position,1.);
      #endif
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
      float clear=exp(-4.6*path);
      outgoingLight*=mix(.63,1.12,clear);
      outgoingLight+=diffuseColor.rgb*(.12*clear+.16*grazing);
      outgoingLight+=detail*(diffuseColor.rgb*.41*vein+
        vec3(.35,.67,.92)*(.31*glint+.27*bevel));
      #include <opaque_fragment>
    `)
  }
  return material
}
