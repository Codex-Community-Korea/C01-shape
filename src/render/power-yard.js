import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { detailify } from './pbr.js';
import { flagFabric, landingPaint, solarGlass } from './power-yard-paint.js';

const graphite = 0x273039, steel = 0x869094, pale = 0xded5c1, clay = 0xbd532e;
const rubber = 0x151e27, brass = 0xcd9965, up = new T.Vector3(0, 1, 0);
const enamel = detailify(new T.MeshStandardMaterial({
  vertexColors: true, metalness: .28, roughness: .52
}), .54);

function attach(parent, name, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new T.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

// One draw per rigid assembly. Build the distant version lazily through
// the same cache as the other building parts, keeping its outer dimensions.
function assembly(parent, cache, name, build, tilt = 0) {
  function shape(far) {
    const pieces = [];
    function add(color, shape, x = 0, y = 0, z = 0) {
      const g = shape.index ? shape.toNonIndexed() : shape;
      g.translate(x, y, z);
      const c = new T.Color(color), rgb = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i);
      pieces.push(g.setAttribute('color', new T.BufferAttribute(rgb, 3)));
      return g;
    }
    function box(color, x, y, z, w, h, d, bevel = 0, yaw = 0) {
      const g = bevel && !far ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new T.BoxGeometry(w, h, d);
      add(color, g.rotateY(yaw), x, y, z);
    }
    function post(color, y0, y1, r, base = r, x = 0, z = 0, sides = 16) {
      add(color, new T.CylinderGeometry(r, base, y1 - y0, far ? sides / 2 : sides), x, (y0 + y1) / 2, z);
    }
    function rod(color, start, end, r, sides = 8) {
      const a = new T.Vector3(...start), delta = new T.Vector3(...end).sub(a);
      const mid = a.addScaledVector(delta, .5);
      const pipe = new T.CylinderGeometry(r, r, delta.length(), far ? sides / 2 : sides);
      pipe.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, delta.normalize()));
      add(color, pipe, mid.x, mid.y, mid.z);
    }
    build({ add, box, post, rod, far });
    const g = mergeGeometries(pieces);
    // Bake fixed elevation before computing the rotating footprint.
    if (tilt) g.rotateX(tilt);
    g.computeBoundingBox();
    const size = g.boundingBox.getSize(new T.Vector3());
    g.parameters = { width: size.x, height: size.y, depth: size.z };
    return g;
  }
  const geometry = cache('yard:' + name, () => shape(false), .024, () => shape(true));
  return attach(parent, name, geometry, enamel);
}

export function solarArray(group, panel, cache) {
  assembly(group, cache, 'solar-pedestal', ({ box, post, rod, far }) => {
    box(graphite, 0, .09, 0, .88, .18, .88);
    post(steel, .18, .25, .36, .41);
    post(pale, .24, 1.21, .145, .235);
    post(clay, .29, .45, .235, .245);
    post(graphite, 1.18, 1.34, .215, .21);
    post(brass, 1.32, 1.38, .187);
    post(steel, 1.37, 1.64, .086, .115);
    box(graphite, 0, .83, .21, .4, .5, .23, .035);
    box(pale, 0, .84, .321, .355, .428, .048, .02);
    box(rubber, 0, .934, .35, .27, .092, .02);
    if (!far) {
      for (const s of [-1, 1]) {
        for (const z of [-.33, .33]) post(steel, .17, .235, .047, .047, s * .33, z, 8);
        rod(graphite, [s * .28, .2, 0], [s * .13, .76, 0], .046);
        rod(rubber, [s * .13, .24, .22], [s * .13, .63, .26], .026);
      }
      for (let i = 0; i < 3; i++) box(steel, 0, .7 + i * .045, .347, .2, .021, .013);
    }
  });

  assembly(panel, cache, 'panel-backing', ({ box, rod, far }) => {
    rod(graphite, [-1.19, 0, 0], [1.19, 0, 0], .074, 16);
    for (const s of [-1, 1]) {
      const x = s * .75;
      // An open central hinge, thermally isolated glass and two removable trays.
      box(brass, x, .028, 0, 1.29, .116, 1.88, .023);
      box(graphite, x, .082, 0, 1.213, .024, 1.8);
      box(steel, x, -.029, 0, 1.21, .035, 1.8);
      box(pale, x, -.045, 0, 1.15, .02, 1.72);
      rod(clay, [s * .089, 0, 0], [s * .227, 0, 0], .113, 16);
      for (const f of [-1, 1]) {
        box(graphite, x + f * .399, -.066, 0, .057, .075, 1.8, .012);
        box(clay, x, .04, f * .92, 1.297, .123, .065, .009);
        for (const t of [-1, 1]) {
          box(pale, x + f * .564, .058, t * .9, .122, .105, .09, .007);
          box(graphite, x + f * .564, .115, t * .9, .048, .011, .037);
        }
        if (!far) {
          rod(steel, [x + f * .399, -.07, .51], [x, -.05, 0], .024);
          rod(steel, [x + f * .399, -.07, -.51], [x, -.05, 0], .024);
        }
      }
      box(graphite, x, -.069, 0, .414, .101, .254, .023);
      box(clay, x, -.124, 0, .31, .013, .127);
      if (!far) rod(rubber, [x, -.094, .08], [s * .16, -.077, .15], .018);
    }
  });
  const glass = cache('yard:glass', () => new T.PlaneGeometry(1.185, 1.7775).rotateX(-Math.PI / 2));
  for (const x of [-.75, .75]) {
    const cells = attach(panel, 'solar-cells', glass, solarGlass(), x, .096, 0);
    cells.castShadow = false;
    cells.userData.noContact = true;
  }
}

function lattice({ box, post, rod, far }) {
  const half = y => .82 - .098 * y;
  const height = 5.52;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const corner = y => [sx * half(y), y, sz * half(y)];
    const x = sx * .8, z = sz * .8;
    box(graphite, x, .085, z, .44, .17, .44);
    post(pale, .17, .43, .125, .19, x, z, 8);
    rod(pale, corner(.35), corner(height), .073, 12);
    for (const y of [.42, 2.35, 4.95]) rod(clay, corner(y), corner(y + .31), .079);
    // Alternating diagonal braces meet each upright at the cross members.
    for (let k = 0; k < 5; k++) {
      const a = .45 + k, b = a + 1, p = corner(a);
      if (sx === sz) rod(steel, p, [-p[0], a, p[2]], .044);
      else rod(steel, p, [p[0], a, -p[2]], .044);
      const [u, , v] = corner(b);
      if (k % 2 === (sx === sz ? 0 : 1)) rod(graphite, p, [-u, b, v], .039);
      else rod(graphite, p, [u, b, -v], .039);
    }
  }
  // Leave clearance around the rim even as it passes a corner of the deck.
  box(graphite, 0, 5.47, 0, .812, .149, .812, .038);
  box(clay, 0, 5.55, 0, .758, .065, .758);
  post(steel, 5.58, 5.76, .279, .361);
  box(graphite, 0, .155, 0, 1.19, .31, .85, .04);
  box(pale, 0, .825, 0, .99, 1.12, .67, .055);
  box(graphite, 0, 1.14, .342, .76, .29, .05, .022);
  box(clay, 0, .555, .34, .952, .118, .029);
  if (!far) {
    for (let i = 0; i < 8; i++) box(steel, -.296 + i * .084, 1.14, .371, .038, .207, .023);
    box(graphite, 0, .812, .35, .51, .175, .044);
    for (const x of [-.147,-.045,.057]) box(0x8ec0af, x, .812, .374, .066, .091, .01);
    for (const x of [-.13, .13]) {
      rod(rubber, [x, 1.36, 0], [x, 5.49, -.22], .034);
      rod(steel, [x, .32, -.8], [x, 5.49, -.33], .022);
    }
    for (let y = .52; y < 5.43; y += .31) {
      const z = -.8 + (y - .32) * .091;
      rod(steel, [-.13, y, z], [.13, y, z], .018);
    }
  }
}

// The edge of the reflector stands 36 cm above the vertex. Its receiver
// faces back towards the bowl from the focus f = r² / (4 * depth).
function reflector({ add, post, rod, far }) {
  const radius = 1.26, depth = .36, focus = radius * radius / (4 * depth);
  const point = (u, offset) => new T.Vector2(u * radius, u * u * depth + offset);
  const rings = far ? 4 : 8, slices = far ? 24 : 48;
  const front = [], back = [];
  for (let i = 0; i <= rings; i++) {
    front.push(point(1 - i / rings, 0));
    back.push(point(i / rings, -.043));
  }
  // Individually coated gores, with two alignment marks and a darker
  // receiver boss. Keep the existing curved bowl and rotating clearance.
  const bowl = add(pale, new T.LatheGeometry(front, slices));
  const { uv, color } = bowl.attributes;
  const tint = new T.Color();
  for (let i=0; i<uv.count; i+=3) {
    const azimuth = (uv.getX(i)+uv.getX(i+1)+uv.getX(i+2))/3;
    const panel = Math.floor(azimuth*12);
    const radial = (uv.getY(i)+uv.getY(i+1)+uv.getY(i+2))/3;
    const register = panel%6===1 && radial<.25;
    tint.set(register ? clay : radial>.75 ? steel : panel%2 ? pale : 0xeee8d8);
    for (let j=i; j<i+3; j++) color.setXYZ(j,tint.r,tint.g,tint.b);
  }
  add(steel, new T.LatheGeometry(back, slices));
  add(clay, new T.LatheGeometry([
    point(.982, -.057), point(1.013, -.054), point(1.013, .009), point(.975, .012)
  ], slices));
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    const polar = (r, y) => [r * Math.sin(a), y, r * Math.cos(a)];
    if (i % 3 === 0) {
      rod(graphite, polar(1.17, .289), polar(.108, focus + .057), .023);
      rod(brass, polar(1.17, .289), polar(1.072, .365), .039);
    }
    rod(graphite, polar(.15, -.148), polar(1.254, .295), .023);
    // Taper each panel seam into the centre along the same curved profile.
    if (!far) add(0xa59e8d, new T.LatheGeometry(front, 1, a - .005, .01), 0, .003, 0);
  }
  post(graphite, -.25, -.035, .274, .166);
  post(clay, -.162, -.074, .267, .232);
  post(brass, focus - .06, focus + .04, .082, .163);
  post(graphite, focus + .024, focus + .236, .105, .13);
  post(clay, focus + .18, focus + .248, .11);
}

export function radioTower(group, dish, cache) {
  assembly(group, cache, 'relay-truss', lattice);
  assembly(dish, cache, 'dish-bearing', ({ post, rod }) => {
    post(graphite, -.52, -.426, .199, .278);
    for (const x of [-.19, .19]) rod(pale, [x, -.48, -.03], [x, -.096, -.16], .077);
    rod(steel, [-.321, -.096, -.16], [.321, -.096, -.16], .093, 16);
    post(graphite, 1.235, 1.43, .073, .078, 0, -.35);
  });
  assembly(dish, cache, 'parabolic-dish', reflector, 1.02);
}

export function landingDeck(group, cache) {
  assembly(group, cache, 'landing-pad', ({ box, post, far }) => {
    post(graphite, 0, .217, 3.3, 3.3, 0, 0, 64);
    post(steel, .216, .315, 3.226, 3.3, 0, 0, 64);
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6, x = Math.sin(a), z = Math.cos(a);
      box(rubber, x * 3.05, .332, z * 3.05, .435, .047, .178, .018, a);
      box(i % 3 === 0 ? clay : steel, x * 3.254, .183, z * 3.254, .602, .226, .17, .024, a);
      for (const s of [-1, 1]) box(pale, x * 3.328 + z * .216 * s, .18,
        z * 3.328 - x * .216 * s, .051, .151, .033, 0, a);
    }
    // The movable beacon controller sits clear of the landing circle.
    box(graphite, 2.65, .132, 2.65, 1.02, .264, .992, .042);
    box(pale, 2.65, .747, 2.65, .84, 1.001, .77, .071);
    box(clay, 2.65, .412, 2.65, .858, .132, .778, .017);
    box(graphite, 2.65, 1.032, 2.65, .872, .286, .798, .032);
    box(0x36556b, 2.65, 1.066, 2.65, .886, .172, .806, .043);
    box(pale, 2.65, 1.25, 2.65, .97, .167, .89, .039);
    if (!far) {
      for (let i = 0; i < 4; i++) box(steel, 2.65, .59 + i * .054, 3.046, .516, .031, .045);
      for (const x of [2.27, 3.03]) box(graphite, x, 1.028, 2.65, .041, .301, .823);
    }
  });
  const deck = cache('yard:touchdown', () => new T.CircleGeometry(3.223, 64).rotateX(-Math.PI / 2));
  const paint = attach(group, 'touchdown-markings', deck, landingPaint(), 0, .32, 0);
  paint.castShadow = false;
}

function bollard({ box, post, far }, x) {
  box(graphite, x, .075, 0, .41, .15, .41);
  post(pale, .143, .412, .104, .162, x);
  post(clay, .377, .497, .107, .124, x);
  post(graphite, .49, .558, .094, .109, x);
  if (!far) for (const s of [-1, 1]) for (const z of [-.151, .151]) {
    post(steel, .15, .192, .027, .027, x + s * .151, z, 8);
  }
}

export function taskLight(group, cache) {
  assembly(group, cache, 'lamp-post', kit => {
    const { box, post, rod, far } = kit;
    const x = -.233;
    bollard(kit, x);
    post(steel, .55, 3.23, .044, .075, x);
    post(pale, .55, 1.36, .08, .091, x);
    post(graphite, 1.35, 1.451, .078, .085, x);
    post(clay, 2.73, 2.86, .071, .071, x);
    rod(graphite, [x, 2.82, 0], [.108, 3.195, 0], .033);
    box(graphite, .03, 3.197, 0, .669, .104, .142, .012);
    box(pale, .287, 3.225, 0, .65, .172, .38, .046);
    box(clay, .287, 3.184, 0, .658, .053, .385, .013);
    box(graphite, .287, 3.124, 0, .685, .074, .428, .022);
    for (let i = 0; i < 5; i++) box(steel, .135 + i * .074, 3.313, 0, .036, .039, .244, .006);
    if (!far) {
      box(graphite, x, 1.093, .075, .146, .342, .104, .018);
      box(clay, x, 1.14, .132, .078, .137, .027);
    }
  });
}

export function colonyFlag(group, cloth, cache) {
  assembly(group, cache, 'flag-pole', kit => {
    const { post, rod } = kit;
    bollard(kit, -.39);
    post(steel, .55, 2.952, .035, .053, -.39);
    post(brass, 2.932, 2.994, .062, .061, -.39);
    post(graphite, 1.031, 1.108, .057, .057, -.39);
    rod(brass, [-.482, 1.072, 0], [-.398, 1.072, 0], .017);
    rod(graphite, [-.476, 1.074, 0], [-.435, 2.85, 0], .011);
    for (const y of [2.17, 2.828]) {
      post(graphite, y - .044, y + .044, .053, .053, -.39);
      rod(brass, [-.398, y, 0], [-.291, y, 0], .025);
    }
  });
  // Independent, lightweight cloth per pole. The hoist is pinned, the
  // unsupported fly hangs lower and responds last to each small gust.
  const g = new T.PlaneGeometry(1.08, .72, 18, 5);
  const { position, normal, uv } = g.attributes;
  position.setUsage(T.DynamicDrawUsage);
  normal.setUsage(T.DynamicDrawUsage);
  attach(cloth, 'blue-flag', g, flagFabric());
  function wave(t) {
    for (let i = 0; i < position.count; i++) {
      const u = uv.getX(i), v = uv.getY(i);
      const phase = 8.2 * u - 1.72 * t + .73 * v;
      const fold = Math.sin(phase) + .29 * Math.sin(2 * phase + v);
      const sag = .154 * u * u + .066 * Math.sin(Math.PI * u);
      position.setXYZ(i, u * (1.044 + .009 * Math.cos(phase)), .72 * (v - 1) - sag + .021 * u * fold,
        (.047 + .035 * u) * Math.min(1, u * 5) * fold + u * .06 * Math.sin(.91 * t));
    }
    position.needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingBox();
  }
  wave(0);
  return wave;
}
