import * as T from 'three';

// Painted once on first use. Collision, settlement and save tests can build
// the same solids in Node without asking their canvas stubs to rasterise.
function paint(w, h, draw) {
  if (typeof CanvasRenderingContext2D === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'));
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function gradient(g, x, y, dx, dy, stops) {
  const fill = g.createLinearGradient(x, y, x + dx, y + dy);
  for (const [t, color] of stops) fill.addColorStop(t, color);
  return fill;
}

// Four pressure-fabric gores per repeat. The two shells place their eaves,
// window sills and dust skirts at the same rows even at different heights.
function blanket(g) {
  const rect = (paint, ...bounds) => { g.fillStyle = paint; g.fillRect(...bounds); };
  const ivory = '#e6dfcf', graphite = '#273039', clay = '#d96739';
  for (let i = 0; i < 4; i++) {
    g.save();
    g.translate(i * 256, 0);
    rect([ivory, '#ded8c9', '#ede7d9', '#dcd7cd'][i], 0, 0, 256, 512);
    // A pair of broad painted gores identifies the module from above.
    if (i === 1) {
      rect(clay, 0, 0, 256, 155);
      rect(ivory, 0, 101, 256, 5);
      rect('#a54d32', 0, 145, 256, 10);
    }
    for (const y of [105, 155, 217, 376, 451]) {
      rect('#453c3466', 0, y, 256, 2);
      rect('#fff9e986', 0, y + 2, 256, 1);
    }
    rect('#b35334', 0, 358, 256, 17);
    rect(clay, 0, 358, 256, 12);
    for (const x of [28, 37, 46]) rect(ivory, x, 358, 5, 17);
    // Overlapping service plates and recessed ventilation grilles.
    const shutter = i % 2 === 0;
    rect('#867f75', 50, 388, 156, 54);
    rect('#c6bfb0', 52, 390, 152, 50);
    rect('#e6dfcf', 54, 391, 148, 47);
    if (shutter) {
      rect(graphite, 63, 397, 130, 34);
      for (let y = 400; y < 430; y += 8) rect('#828481', 63, y, 130, 3);
    } else {
      rect('#b65331', 64, 399, 8, 30);
      g.fillStyle = graphite;
      g.font = 'bold 20px sans-serif';
      g.fillText('AIR', 79, 420);
      rect(graphite, 166, 406, 25, 12);
      rect('#99988e', 169, 409, 19, 4);
    }
    // The clamps straddle the seams, with a glint on the sunward edge.
    rect(gradient(g, 0, 0, 256, 0, [
      [0, '#49342260'], [.13, '#4d321300'], [.5, '#ffffff19'],
      [.87, '#4d321300'], [1, '#49342260'],
    ]), 0, 0, 256, 455);
    for (const x of [0, 243]) {
      rect('#837b70', x, 0, 13, 456);
      rect('#cac4b6', x + 1, 0, 11, 456);
      rect('#fbefda', x + 2, 0, 2, 456);
      for (const y of [149, 211, 370, 429]) {
        rect('#41474a', x - 2, y, 17, 14);
        rect('#aab0ad', x, y + 2, 13, 7);
      }
    }
    rect(graphite, 0, 454, 256, 58);
    rect('#77736b', 0, 461, 256, 19);
    rect('#b2a799', 0, 461, 256, 3);
    rect('#444543', 10, 484, 236, 12);
    rect(gradient(g, 0, 356, 0, 156, [[0, '#94502200'], [1, '#813d2565']]), 0, 356, 256, 156);
    g.restore();
  }
  // Short, reproducible dust trails below the fasteners and across the cap.
  let seed = 239;
  const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  for (let n = 0; n < 2400; n++) {
    const y = rand() * 490;
    rect(y > 350 ? '#7034190c' : '#70401d07', rand() * 1024, y, 1 + 4 * rand(), 2 + 25 * rand());
  }
}

// Both maps use the same silhouettes. The two small views keep a whole
// furnished room from repeating in the clerestories and inspection ports.
// Pixel bounds from the top left, shared by the painter and the window UVs.
export const paneTiles = [
  [0, 0, 192, 128],     // planter and shelf
  [192, 0, 192, 128],   // lounge
  [384, 0, 128, 64],    // ventilation gallery
  [384, 64, 128, 64],   // inner hatch
];

function observation(g, lit) {
  const rect = (paint, ...bounds) => { g.fillStyle = paint; g.fillRect(...bounds); };
  const shape = (paint, path) => { g.fillStyle = paint; g.fill(new Path2D(path)); };
  const shade = lit ? '#1c1414' : '#172935';
  const edge = lit ? '#b87748' : '#59798a';
  const trim = lit ? '#663b27' : '#30475a';
  for (const [room, [left, top, width, height]] of paneTiles.entries()) {
    g.save();
    g.translate(left, top);
    g.scale(width / 256, height / 128);
    g.save();
    const mirror = room % 2;
    if (mirror) g.transform(-1, 0, 0, 1, 256, 0);
    const x = mirror ? 92 : 77;
    if (lit) {
      // Account for the portion of the lit wall hidden by each silhouette.
      const radius = [153, 150, 120, 145][room];
      const spill = g.createRadialGradient(x, 21, 0, x, 27, radius);
      spill.addColorStop(0, mirror ? '#ffd59c' : '#ffe5bc');
      spill.addColorStop(.45, mirror ? '#a25a2d' : '#bb7643');
      spill.addColorStop(1, '#0c0a0c');
      rect(spill, 0, 0, 256, 128);
    } else {
      rect(gradient(g, 0, 0, 0, 128, [
        [0, '#152330'], [.26, '#345267'], [.52, '#598099'],
        [.58, '#304453'], [.73, '#233443'], [1, '#101d28'],
      ]), 0, 0, 256, 128);
    }

    // A recessed liner with chamfered returns, lit along the ceiling rail.
    shape('#101b295c', 'M0 0L32 24V90L0 115ZM256 0L205 24V90L256 115Z');
    shape('#14121c30', 'M0 0H256L205 24H32Z');
    shape('#1812224a', 'M28 22H208V95H202V40L192 30H45L35 40V93H28Z');
    rect('#452c2538', x - 48, 11, 96, 9);
    rect(lit ? '#ffedcd' : '#415565', x - 44, 16, 88, 5);

    // The centre bar of the wide windows falls between the planter and shelf.
    if (room === 0) {
      const leaf = lit ? '#25332a' : '#14323a';
      shape(leaf,
        'M71 82L61 68Q48 67 38 51Q56 51 65 66L76 82ZM71 82Q54 66 40 80Q52 86 71 82Z' +
        'M73 83Q57 67 65 35Q83 48 75 76L78 79Q80 43 105 45Q99 63 84 66L78 82Z');
      shape(gradient(g, 78, 80, 35, -15, [[0, leaf], [1, lit ? '#626238' : '#254744']]),
        'M74 82Q90 54 112 67Q103 80 74 82Z');
      shape(lit ? '#79743f' : '#37605d', 'M65 35Q82 47 74 73ZM82 65Q90 50 105 45ZM38 51Q55 54 63 67ZM88 72Q101 62 112 67Q101 66 88 72Z');
      shape(gradient(g, 55, 0, 39, 0, [[0, shade], [.43, trim], [1, shade]]), 'M55 80H94L89 102H60Z');
      rect(edge, 54, 79, 41, 3);
      shape('#120e1a59', 'M147 68H205V78H158Z');
      rect(shade, 147, 64, 58, 6);
      rect(trim, 149, 63, 56, 2);
      rect(shade, 157, 44, 14, 20);
      rect(trim, 164, 45, 6, 19);
      shape(shade, 'M177 64L169 45L176 42L185 64Z');
      rect(trim, 157, 48, 6, 2);
      rect(trim, 157, 59, 6, 1);
    } else if (room === 1) {
      // Seat, cushion and a mug catching light on the near worktop.
      shape(shade, 'M35 108L40 66Q41 55 52 54L100 51Q115 51 116 66L120 108Z');
      shape(gradient(g, 72, 55, 0, 38, [[0, trim], [1, shade]]),
        'M43 88L46 66Q47 58 55 58L101 55Q111 55 112 68L114 91Z');
      shape(edge, 'M43 71Q42 56 55 56L100 53Q112 52 113 65Q109 54 100 56L56 59Q46 59 43 71Z');
      shape(gradient(g, 73, 61, 8, 34, [[0, lit ? '#984427' : '#584851'], [1, shade]]),
        'M72 62Q85 63 104 69Q107 80 99 95L66 90Q66 70 72 62Z');
      shape(trim, 'M28 85L38 80H58L53 85ZM53 93H111V97H53ZM102 93L110 83H135L129 93Z');
      shape(lit ? '#b85f36' : '#605364', 'M72 62Q85 63 104 69L102 71L74 65L69 73Z');
      shape(shade, 'M28 85H53V108H28ZM102 93H135V108H102Z');
      shape(shade, 'M151 79H171V84Q187 81 180 92Q178 95 171 94V99H151ZM171 87V91Q181 91 178 87Z');
      rect(edge, 151, 79, 20, 2);
      rect(trim, 153, 81, 4, 13);
    } else if (room === 2) {
      // The upper ventilation gallery only shows the ribs and duct.
      shape('#0c1420ae', 'M151 43H202L222 34V104H151Z');
      rect(trim, 151, 43, 4, 54);
      rect(shade, 160, 54, 36, 19);
      for (let slat = 164; slat < 195; slat += 7) rect(trim, slat, 55, 3, 17);
    } else {
      // Second hatch through the lock.
      shape('#15121b82', 'M53 97V51L67 37H171L185 51V97H173V55L164 46H74L65 55V97Z');
      rect(shade, 116, 45, 6, 55);
      rect(trim, 125, 65, 7, 22);
    }
    shape(shade, 'M0 101H124L139 95H222L256 107V128H0Z');
    rect(trim, 129, 98, 101, 3);
    rect(edge, 136, 97, 62, 1);
    g.restore();

    rect(gradient(g, 0, 0, 0, 128, [
      [0, '#0f16293d'], [.14, '#0f162900'], [.7, '#0f162900'], [1, '#0f162965'],
    ]), 0, 0, 256, 128);
    // Keep the reflection in front of the furniture, independent of power.
    if (!lit) {
      rect(gradient(g, 0, 0, 0, 128, [
        [0, '#95cbea00'], [.52, '#a2d6f129'], [.58, '#5695b414'], [1, '#5b9dc000'],
      ]), 0, 0, 256, 128);
      g.transform(1, 0, -.48, 1, mirror ? -96 : 0, 0);
      rect('#bfedff1b', 185, 0, 39, 128);
      rect('#bfedff1b', 230, 0, 6, 128);
    }
    g.restore();
  }
}

// Front plates for the two field locks and residential entry, followed by
// the slatted breather on the outer wall of each field vestibule.
function pressureDoors(g) {
  const rect = (color, ...bounds) => { g.fillStyle = color; g.fillRect(...bounds); };
  for (const id of ['A', 'B', 'R']) {
    rect(gradient(g, 0, 0, 0, 256, [
      [0, '#9a9385'], [.14, '#e8e2d4'], [.74, '#c5bfb2'], [1, '#937862'],
    ]), 0, 0, 128, 256);
    for (const x of [7, 116]) rect('#897f74', x, 27, 5, 195);
    for (const y of [24, 121, 222]) rect('#776c62', 4, y, 120, 2);
    rect('#373e41', 0, 222, 128, 34);
    rect('#c85b2e', 13, 174, 45, 42);
    g.font = 'bold 36px sans-serif';
    g.fillStyle = '#f5efdb';
    g.fillText(id, 23, 209);
    rect('#373e41', 74, 199, 31, 10);
    rect('#b9b5a8', 78, 202, 23, 3);
    for (let y = 133; y < 164; y += 8) rect('#5a615f', 17, y, 16, 4);
    for (let x = 14; x < 115; x += 14) rect('#cd7b40', x, 226, 8, 7);
    g.translate(128, 0);
  }
  rect('#858783', 0, 0, 128, 256);
  rect('#232c31', 6, 4, 116, 248);
  for (let y = 11; y < 182; y += 14) rect('#777e7e', 10, y, 108, 6);
  rect('#d96537', 10, 198, 108, 36);
  rect('#362b28', 19, 208, 56, 15);
}

let surfaces;
export function habitatSurfaces() {
  if (surfaces) return surfaces;
  const map = paint(1024, 512, blanket);
  if (map) map.wrapS = T.RepeatWrapping;
  const glass = paint(512, 128, g => observation(g, false));
  const spill = paint(512, 128, g => observation(g, true));
  const doors = paint(512, 256, pressureDoors);
  surfaces = {
    blanket: new T.MeshStandardMaterial({ map, color: map ? 0xffffff : 0xe6dfcf, roughness: .74 }),
    doors: new T.MeshStandardMaterial({ map: doors, color: doors ? 0xffffff : 0xb5b2a5, roughness: .57 }),
    glass: new T.MeshStandardMaterial({
      color: glass ? 0xffffff : 0x274154, map: glass, roughness: .19, metalness: .34,
      emissiveMap: spill, emissive: spill ? 0xffffff : 0x593623, emissiveIntensity: .24,
    }),
  };
  return surfaces;
}
