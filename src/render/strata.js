import { W } from '../core/constants.js';
import { BED } from '../world/strata.js';

// Same folds as bedHeight in world/strata.js. World-space sampling carries
// the bedding around a buttress even where the texture projection changes.
export const strataGLSL = /* glsl */`
float cliffBed(vec3 p) {
  vec2 a = p.xz * (6.2831853 / ${W}.0);
  return p.y + .68 * sin(dot(a, vec2(3., -2.)))
             + .34 * sin(dot(a, vec2(1., 5.)))
             + .13 * cos(dot(a, vec2(11., 9.)))
             + .32 * sin(.935 * p.y + dot(a,vec2(2., 3.)));
}

float erodedProfile(float d, float radius, float pixel) {
  return 1. - smoothstep(.08 * radius, radius + pixel, abs(d));
}

void rockFace(inout TOut o, vec3 p, vec3 N, float pixel, float mask) {
  float fine = 1. - smoothstep(.022, .105, pixel);
  float coarse = tNoise(p, 1.5) - .5;
  float grain = (tNoise(p, .375) - .5) * fine;
  // Let the scanned stone interrupt both fracture families at chips.
  float spall = clamp(o.h - .6, -.26, .26) * fine;
  float chips = .26 * coarse + .12 * grain + .285 * spall;

  // Two oblique fracture sets. The nearest joint defines both the angle
  // of a slab and the width of its weathered edge, even around a corner.
  vec2 uv = p.xz / ${W}.0;
  vec2 slab = vec2(dot(uv, vec2(104., -65.)), dot(uv, vec2(45., 81.)))
            + vec2(.18, -.115) * p.y + vec2(coarse, -coarse) * .48
            + vec2(.14, .09) * grain + .14 * abs(fract(p.y * .78) - .5)
            + vec2(.17, -.13) * spall;
  vec2 split = fract(slab + .5) - .5;
  float span = min(abs(split.x), abs(split.y));
  float weak = fine * smoothstep(-.13, .25, grain - .56 * coarse + .16 * sin(p.y * 5.) - spall);
  float cleft = erodedProfile(span, .017, .41 * pixel) * weak;
  float bevel = erodedProfile(span - .037, .042, .41 * pixel) * weak;
  float plane = (abs(split.x) - .25) + .65 * (abs(split.y) - .25);

  // A fracture cuts through several beds. Offset strata across its two lips.
  float flute = dot(p.xz, vec2(17.,11.)) * (6.2831853 / ${W}.0) + p.y * .15
              + 1.26 * sin(dot(uv, vec2(7.,-9.)) * 6.2831853);
  float cut = cos(flute + .52 * coarse + .115 * grain + .13 * spall);
  float joint = smoothstep(-.38, .24, coarse + .14 * sin(p.y * 1.6));
  float fissure = erodedProfile(cut, .066, pixel * .65) * (.24 + .76 * fine) * joint;
  // Iron washes down the exposed face in broken fans. Keep the
  // drainage nearly vertical even where the sediment beds are tilted.
  float channel = tNoise(vec3(p.x, p.y * .19, p.z), .75);
  float wash = smoothstep(.5, .86, channel + .14 * plane - .24 * spall)
             * smoothstep(-.35, .32, coarse + .28 * grain);
  float fault = .14 * smoothstep(-.12, .12, cut);
  float h = cliffBed(p) + chips + fault + .42 * plane * fine;

  // Resistant ledges survive only in patches. Finer beds fade at distance.
  float y = mod(h + 1.2, ${BED}) - 1.2;
  float cap = .10 + .90 * smoothstep(-.26, .32, coarse - .37 * grain + .26 * sin(flute));
  float shelf = erodedProfile(y, .138 + .10 * coarse, pixel) * cap;
  float lip = erodedProfile(y - .138, .084, pixel) * cap;
  float soft = erodedProfile(y + .31, .53, pixel) * cap;
  float body = .5 + .5 * sin(h * 1.72 + 1.3 * coarse);
  float thinBeds = h + .19 * sin(h * 2.1 + sin(flute) * .42) + .42 * chips + .13 * sin(flute);
  float fineY = mod(thinBeds, .69) - .345;
  float exposed = fine * smoothstep(-.24, .22, coarse + .7 * grain + .26 * plane - spall);
  float veins = erodedProfile(fineY, .041, pixel) * exposed;
  float rim = erodedProfile(fineY - .065, .054, pixel) * exposed;
  float seam = erodedProfile(y - 1.43 - .6 * coarse, .09, pixel)
             * smoothstep(-.14, .32, -coarse + grain) * (.28 + .72 * fine);

  // Fine laminations taper into streaks as erosion eats into softer beds.
  float rill = tNoise(vec3(p.x, .22 * p.y + .23 * coarse, p.z), .375) - .5;
  float drift = thinBeds + .12 * rill + .43 * grain;
  float lamina = (sin(drift * 27.) + .52 * sin(drift * 57. + 1.6 * coarse))
               * (1. - smoothstep(.014, .046, pixel)) * smoothstep(-.32, .32, rill + wash - .16);
  float pocket = smoothstep(.56, .96, wash - .38 * grain - .41 * rill + .19 * (1. - body));
  vec3 base = mix(vec3(.204,.066,.049),vec3(.45,.176,.081),body);
  vec3 rock = mix(o.alb, base, .23 + .13 * coarse);
  rock *= 1. + .49 * coarse + .4 * grain + .63 * plane * fine;
  rock *= vec3(.97,.88,.82) * (1. + 1.21 * spall);
  rock *= (1. - .29 * soft - .56 * shelf) * (1. - .58 * veins - .37 * seam);
  rock *= 1. - .68 * cleft;
  rock *= mix(vec3(1.), vec3(.67,.61,.72), wash);
  rock *= (1. + .15 * lamina + .29 * rill) * (1. - .25 * pocket);
  rock += vec3(.098,.05,.018) * (1. - wash) * max(0., rill + .12) * body;
  // A paler freshly broken edge interrupted by weathered patches.
  float flake = bevel * smoothstep(-.12, .24, grain - .42 * spall);
  rock += vec3(.076,.034,.018) * flake * (1.-wash);
  rock += vec3(.055,.023,.008) * (rim + .65 * bevel);
  rock += vec3(.112,.047,.018) * lip;
  rock = mix(rock, vec3(.042,.019,.031), .68 * fissure);

  // Perturb in the tangent plane so lighting follows the ledge, not the camera.
  vec3 up = vec3(0.,1.,0.) - N * N.y;
  vec3 across = vec3(.84,0.,.54);
  across -= N * dot(across, N);
  vec2 facet = abs(split.x) < abs(split.y) ? vec2(.848,-.53) * sign(split.x)
                                          : vec2(.486,.874) * sign(split.y);
  vec3 edge = vec3(facet.x, 0., facet.y);
  edge -= N * dot(edge, N);
  float tilt = .55 * lip - .43 * shelf - .11 * soft - .24 * seam + .28 * rim - .17 * flake
             + .13 * lamina - .13 * veins;
  vec3 relief = normalize(o.n + up * tilt - edge * (.145 * fine + .39 * bevel)
                + across * (.26 * fissure * sin(flute) * sign(cut)));
  o.n = normalize(mix(o.n, relief, mask));
  o.alb = mix(o.alb, rock, mask);
}
`;
