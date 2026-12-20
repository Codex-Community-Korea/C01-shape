import * as T from 'three';

const views = new WeakMap();
const axis = new T.Vector3(0, 0, 1);
const life = .72;
function view(g) {
  let state = views.get(g);
  if (!state) {
    state = {materials: new WeakSet(), ship: {value: new T.Vector4(0, 0, 0, 0)},
      eye: {value: new T.Vector3()}, ray: new T.Vector3(), time: -Infinity};
    views.set(g, state);
  }
  return state;
}

// View-space capsule between the chase camera and the airframe. Cut away
// only obstructing fragments, not a whole tumbling field or a physics body.
// The cockpit shares the hull clear zone. Reflection probes use other eyes.
const mask = `
if (labShip.w > 0.0 && distance(cameraPosition, labEye) < 0.01) {
  vec3 ray = -vViewPosition;
  float l2 = dot(labShip.xyz, labShip.xyz);
  float t = clamp(dot(ray, labShip.xyz) / max(l2, 0.0001), 0.0, 1.0);
  float lane = length(ray - t * labShip.xyz) - mix(2.4, 3.5, t);
  float clearance = min(lane, length(ray - labShip.xyz) - labShip.w);
  if (clearance < 0.0) discard;
  if (clearance < 0.55) {
    float grain = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711,0.00584))));
    if (smoothstep(0.0, 0.55, clearance) < grain) discard;
  }
}`;

export function shieldRock(g, material) {
  if (!material) return;
  const state = view(g);
  if (state.materials.has(material)) return;
  state.materials.add(material);
  const prepare = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + '|lab-rock-clearance';
  material.onBeforeCompile = function(shader, renderer) {
    prepare.call(this, shader, renderer);
    const anchor = '#include <clipping_planes_fragment>';
    if (!shader.fragmentShader.includes(anchor) || !shader.fragmentShader.includes('varying vec3 vViewPosition'))
      throw Error('[shield fx] rock shader needs MeshStandardMaterial view coordinates');
    shader.uniforms.labShip = state.ship;
    shader.uniforms.labEye = state.eye;
    shader.fragmentShader = 'uniform vec4 labShip;\nuniform vec3 labEye;\n' +
      shader.fragmentShader.replace(anchor, anchor + '\n' + mask);
  };
  material.needsUpdate = true;
}

// The cap's local +Z axis is the outward normal reported by the swept hit.
// A bright contact, two expanding wavefronts and short glancing streaks
// share one depth-tested draw, anchored to the field instead of the screen.
function pulse(scene) {
  const mat = new T.ShaderMaterial({
    uniforms: {age: {value: 0}, cockpit: {value: 0}, quiet: {value: 0}},
    transparent: true, depthWrite: false, depthTest: true, blending: T.AdditiveBlending,
    side: T.DoubleSide, forceSinglePass: true, toneMapped: false,
    vertexShader: `
      varying vec3 shell;
      varying vec3 eye;
      void main() {
        shell = position;
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        eye = p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 shell;
      varying vec3 eye;
      uniform float age, cockpit, quiet;
      void main() {
        vec3 n = normalize(shell);
        float d = length(n - vec3(0.0, 0.0, 1.0));
        float a = mix(age, 0.28, quiet);
        float spread = 0.09 + 1.30 * (1.0 - exp(-3.2*a));
        float rim = 1.0 - smoothstep(0.006, 0.043, abs(d - spread));
        float echo = 1.0 - smoothstep(0.003, 0.021, abs(d - spread*0.73));
        float flash = exp(-d*d*17.0 - 7.0*a);
        float az = atan(n.y, n.x + 0.00001);
        float glint = smoothstep(0.94, 1.0, sin(az*19.0 + 2.2*sin(az*7.0) + d*4.0));
        glint *= smoothstep(spread-0.24,spread,d) * (1.0-smoothstep(spread,spread+0.13,d));
        float trail = exp(-9.0*abs(d - spread)) * 0.23;
        float centre = smoothstep(0.05, 0.27, length(eye.xy) / max(0.05, abs(eye.z)));
        float fade = (1.0-smoothstep(0.22,1.0,age)) * mix(1.0, 0.36, cockpit);
        fade *= mix(0.13, 1.0, centre) * mix(1.0,0.42,quiet);
        vec3 glow = vec3(0.13,1.3,2.4)*(rim+trail+echo*0.47) +
          vec3(2.25,2.75,3.0)*flash + vec3(1.8,1.0,0.36)*glint;
        gl_FragColor = vec4(glow, fade);
      }`,
  });
  const shell = new T.Mesh(new T.SphereGeometry(1, 64, 36), mat);
  shell.name = 'Lab shield contact';
  scene.add(shell);
  return shell;
}

// The cockpit sits inside the 5.5 m physical shield. Sweep the longer
// external camera arm against the same bounds the simulation just used.
// Shorten immediately on entry and ease back out on the flight clock.
function clearArm(g, camera, state) {
  const ray = state.ray.subVectors(camera.position, g.p);
  const length = ray.length();
  if (g.cockpit || length < 5.2 || g.sortie?.active || g.time < state.time) {
    state.arm = undefined;
    return;
  }
  ray.divideScalar(length);
  let limit = length;
  function check(p, radius) {
    const r = radius + .30, z = p.z - g.p.z;
    if (Math.abs(z) > r + limit) return;
    const x = p.x - g.p.x, y = p.y - g.p.y;
    const t = x * ray.x + y * ray.y + z * ray.z;
    if (t <= 0 || t > limit + r) return;
    const h = r*r - (x*x + y*y + z*z - t*t);
    if (h > 0) limit = Math.min(limit, Math.max(5.18, t - Math.sqrt(h)));
  }
  for (const field of [g.rocks, g.labDust]) if (field) {
    for (const rock of field) if (!rock.destroyed) check(rock[0], rock[2] ?? rock[1]);
  }
  if (g.route !== 6 && g.movers) for (const m of g.movers)
    if (!m.destroyed) check(m.pos, m.labRadius ?? m.rad);
  if (g.shower) for (const m of g.shower)
    if (m.obj.visible) check(m.obj.position, m.radius * (m.labScale ?? 1));
  const incoming = g.labBelt?.incoming;
  if (incoming && !incoming.destroyed && incoming.obj.visible) check(incoming.pos, incoming.rad);
  if (state.arm !== undefined) limit = Math.min(limit, state.arm + Math.max(0, g.time - state.time) * 16);
  state.arm = limit < length ? limit : undefined;
  if (limit < length) {
    camera.position.copy(g.p).addScaledVector(ray, limit);
    g.sky?.position.copy(camera.position);
  }
}

export function shieldFrame(scene, g, camera, quiet = false) {
  const enabled = globalThis.__sfLab?.v?.hazards === true;
  const state = view(g), hit = g.labShieldHit;
  if (state.shell) state.shell.visible = false;
  if (!enabled || g.time < state.time) state.ignore = hit;
  if (!enabled) { state.ship.value.w = 0; state.arm = undefined; state.time = g.time; return; }
  clearArm(g, camera, state);
  state.time = g.time;
  if (g.labBelt && state.belt !== g.labBelt) {
    state.belt = g.labBelt;
    shieldRock(g, g.labBelt.fixed[0]?.mesh?.material);
    shieldRock(g, g.labBelt.incoming?.obj?.material);
  }
  camera.updateMatrixWorld();
  state.eye.value.setFromMatrixPosition(camera.matrixWorld);
  state.ship.value.set(g.p.x, g.p.y, g.p.z, 1).applyMatrix4(camera.matrixWorldInverse);
  state.ship.value.w = 5.5;
  if (!hit || hit === state.ignore || g.time < hit.at) return;
  // Race results freeze the flight clock while the re-entry shot continues.
  const elapsed = g.time - hit.at + (g.result ? g.reentry || 0 : 0);
  if (elapsed >= life) return;
  const shell = state.shell ??= pulse(scene);
  shell.position.copy(g.p);
  shell.quaternion.setFromUnitVectors(axis, hit.normal);
  shell.scale.setScalar(hit.radius);
  const uniforms = shell.material.uniforms;
  uniforms.age.value = elapsed / life;
  uniforms.cockpit.value = g.cockpit ? 1 : 0;
  uniforms.quiet.value = quiet ? 1 : 0;
  shell.visible = true;
}
