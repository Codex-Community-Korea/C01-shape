// The surface already provides rock in metres before the tile's wrap offset.
// Work in material space so these details receive the same light and fog.
const relief = /* glsl */ `
{
  vec3 rx = dFdx(rock), rz = dFdy(rock);
  vec3 faceVector = cross(rx, rz);
  float footprint = length(abs(rx) + abs(rz));
  float detail = (1. - smoothstep(.055, .23, footprint))
               * (1. - smoothstep(19., 45., length(vViewPosition)));
  if (detail > .001) {
    vec2 offsetPole = rock.xz - strataPole;
    offsetPole -= 1536. * floor(offsetPole / 1536. + .5);
    float cap = (1. - smoothstep(116., 245., length(offsetPole)))
              * (.45 + .55 * smoothstep(17., 24., rock.y));
    float tilt = dot(faceVector.xz, faceVector.xz) / max(dot(faceVector, faceVector), 1.e-20);
    float wall = smoothstep(.135, .46, tilt) * (1. - cap) * detail;

    if (wall > .001) {
      // Integral frequencies in a 96 m repeat keep both ends of each bed aligned.
      vec2 q = mod(rock.xz, 96.) * (6.28318530718 / 96.);
      float fold = sin(dot(q, vec2(5., -8.))) + .47 * sin(dot(q, vec2(19., 14.)));
      float scour = sin(dot(q, vec2(37., -51.)) + 1.7 * fold + .31 * rock.y);
      float h = rock.y + .24 * fold + .038 * scour;
      float ledge = fract(.79 * h);
      float cut = 1. - smoothstep(.014, .062 + .28 * footprint, abs(ledge - .63));
      float lip = 1. - smoothstep(.018, .083, abs(ledge - .71));
      float silt = smoothstep(.51, .98, sin(26. * h + fold + .55 * scour))
                 * (.48 + .52 * scour) * (1. - smoothstep(.025, .11, footprint));
      diffuseColor.rgb *= 1. - wall * (.35 * cut + .085 * scour);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.84,.47,.23),
                             wall * (.18 * lip + .22 * max(0., silt)));
    }

    if (cap > .001) {
      // A kinked fracture splits into shorter threads under the frosted rim.
      vec2 a = vec2(dot(offsetPole, vec2(.8,.6)), dot(offsetPole, vec2(-.6,.8)));
      float kink = abs(fract(.34 * a.y + .06 * sin(a.x)) - .5);
      float bend = sin(.88 * a.y + .43 * a.x) + .28 * sin(2.1 * a.x - 1.6 * a.y);
      float shift = a.x + .53 * bend + .94 * kink + .07 * rock.y;
      float fault = (fract(shift / 3.85) - .5) * 3.85;
      float split = abs(fault - .41 * sin(2.5 * a.y + .8 * a.x) + .12 * kink);
      float width = .021 + .47 * footprint;
      float fissure = 1. - smoothstep(.008, .019 + width, abs(fault));
      float thread = (1. - smoothstep(.003, width, split))
                   * (1. - smoothstep(.025, .091, footprint)) * smoothstep(-.8, .3, bend);
      float rim = 1. - smoothstep(.018, .115, abs(fault - .044));
      float frost = cap * detail;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.76,.94,.97), .42 * rim * frost);
      diffuseColor.rgb *= 1. - vec3(.76,.49,.31) * frost * max(fissure, .65 * thread);
      roughnessFactor *= 1. - frost * (.27 + .23 * fissure);
    }
  }
}
`

export function applyStrata(surface, ground) {
  if (ground.size !== 1536) return
  const pole = ground.districts.find(site => site.id === 'polar')
  const previous = surface.onBeforeCompile
  surface.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer)
    shader.uniforms.strataPole = {value: [pole.x, pole.z]}
    const stage = '#include <roughnessmap_fragment>'
    shader.fragmentShader = 'uniform vec2 strataPole;\n' +
      shader.fragmentShader.replace(stage, stage + '\n' + relief)
  }
}
