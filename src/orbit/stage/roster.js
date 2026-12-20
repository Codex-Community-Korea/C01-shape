import * as T from 'three';

// A role becomes playable with the ground model by changing its kind here.
// Numbers in this table apply only to stand-ins.
const roles = {
  swarm:   { kind: 'shardling', r: 1.35, hp: 3,   speed: 1,    color: 0x9257ff },
  shooter: { kind: 'spitter',   r: 1.7,  hp: 4,   speed: .65,  color: 0x2affd0 },
  heavy:   { kind: null,        r: 2.6,  hp: 14,  speed: .56,  color: 0xff428f },
  elite:   { kind: null,        r: 2.1,  hp: 20,  speed: 1.18, color: 0x995aff },
  boss:    { kind: null,        r: 5,    hp: 180, speed: .48,  color: 0xff4fd8 },
};

const crystal = color => new T.MeshStandardMaterial({
  color, emissive: color, emissiveIntensity: .46, roughness: .22, flatShading: true,
});

function dummy(role) {
  const { r, hp, speed, color } = roles[role] ?? roles.swarm;
  const model = new T.Group();
  const glow = crystal(color);
  if (role === 'boss') {
    // The core faces the pilot (+Z). The separate shield and limbs belong
    // to the encounter, so swapping in a model never changes their hitboxes.
    const plate = new T.OctahedronGeometry(1);
    const shell = crystal(0x6827ac);
    for (let i = 0; i < 9; i++) {
      const a = i * 2 * Math.PI / 9;
      const chunk = new T.Mesh(plate, shell);
      chunk.scale.set(1.95, 2.5 + i % 3 * .4, 2);
      chunk.position.set(-2.3 * Math.sin(a), 2.3 * Math.cos(a), -1);
      chunk.rotation.set(.25, i * .8, a);
      model.add(chunk);
    }
    const core = new T.Mesh(new T.IcosahedronGeometry(2.1, 1), glow);
    core.position.z = 1.5;
    model.add(core);
  } else {
    const plate = role === 'heavy' || role === 'shooter';
    const geometry = plate ? new T.BoxGeometry(r * 1.65, r * 1.2, r * .55)
      : role === 'elite' ? new T.ConeGeometry(r, 2 * r, 3).rotateX(Math.PI / 2)
      : new T.SphereGeometry(r, 14, 10);
    model.add(new T.Mesh(geometry, glow));
  }
  function animate(t, dt, charge = 0) {
    glow.emissiveIntensity = .65 + .2 * Math.sin(t * 4) + 3 * charge;
    if (role === 'boss') model.rotation.z += dt * .18;
  }
  const label = 'DUMMY · ' + role.toUpperCase();
  model.name = label;
  return { model, kind: 'dummy', label, dummy: true, r, hp, speed, color, animate };
}

function ready(def) {
  return def && [def.hw, def.h, def.hp, def.speed].every(n => Number.isFinite(n) && n > 0);
}

// The character factory caches geometry, materials and a sprite map. Give
// the flight scene independent disposable meshes and leave the map shared.
function ownMeshes(group) {
  const copies = new Map();
  const copy = original => {
    if (!copies.has(original)) copies.set(original, original.clone());
    return copies.get(original);
  };
  group.traverse(child => {
    if (child.geometry) child.geometry = copy(child.geometry);
    if (child.material) child.material = Array.isArray(child.material)
      ? child.material.map(copy) : copy(child.material);
  });
  return copies;
}

function airborne(role, table, createAlien) {
  const kind = roles[role]?.kind;
  const def = kind && table?.[kind];
  if (!ready(def) || typeof createAlien !== 'function') return dummy(role);
  const ref = ready(table.shardling) ? table.shardling : def;
  const { group, parts, mats } = createAlien(kind);
  if (!group?.isObject3D || !parts?.body || !mats?.[0]?.color || !mats[1]?.emissive) return dummy(role);
  // The current factory's catch-all builds a queen even for unfinished kinds.
  if (kind !== 'queen' && parts.wings && parts.ring) return dummy(role);
  const own = ownMeshes(group);
  const bounds = new T.Box3().setFromObject(group);
  const size = bounds.getSize(new T.Vector3());
  const span = Math.max(size.x, size.y, size.z);
  if (!(span > 0 && Number.isFinite(span))) return dummy(role);
  const core = own.get(mats[1]);
  if (!core || !own.has(mats[0])) return dummy(role);
  const r = T.MathUtils.clamp(roles.swarm.r * Math.sqrt(def.hw * def.h / (ref.hw * ref.h)), .9, 5);
  const hp = Math.max(1, Math.round(roles.swarm.hp * def.hp / ref.hp));
  const speed = def.speed / ref.speed;
  const color = mats[0].emissive?.getHex() || mats[0].color.getHex();
  const model = new T.Group();
  model.name = kind;
  model.scale.setScalar(2 * r / span);
  group.position.sub(bounds.getCenter(new T.Vector3()));
  model.add(group);
  // The walking animation writes to a shared material. Pitch the airborne
  // model and pulse its private core instead of mutating a ground creature.
  const glow = core.emissiveIntensity;
  function animate(t, dt, charge = 0) {
    parts.body.rotation.x = -.14 + .08 * Math.sin(t * 4 * speed);
    parts.body.rotation.z = .13 * Math.sin(t * 3 * speed);
    core.emissiveIntensity = glow + .5 * Math.sin(t * 6) + 6 * charge;
  }
  return { model, kind, label: kind, dummy: false, r, hp, speed, color, animate };
}

export async function loadRoster() {
  try {
    const [{ ALIEN }, { createAlien }] = await Promise.all([
      import('../../game/entities.js'), import('../../render/characters.js'),
    ]);
    return role => {
      try { return airborne(role, ALIEN, createAlien); }
      catch { return dummy(role); }
    };
  } catch {
    return dummy;
  }
}
