// Temporary test equipment. Keep the actual hotbar, unlocks and save untouched.
// Each shot carries its own profile so switching weapons never alters a shot in flight.
const modes = [
  { name:'레일건', range:90, speed:150, damage:36, interval:.45, shots:[0], single:true, pierce:true,
    color:[.55,2.45,3.4], flash:0x62eaff, pitch:.81, kick:.009 },
  { name:'펄스 소총', range:60, speed:50, damage:7, interval:.09, shots:[0],
    color:[3.4,1.55,.35], flash:0xffae56, pitch:1.28, kick:.003 },
  { name:'산탄총', range:36, speed:30, damage:10, interval:.58, shots:[-.12,-.06,0,.06,.12],
    color:[2.45,.78,3.2], flash:0xd18dff, pitch:.62, kick:.014 },
  { name:'충격포', range:24, speed:20, damage:42, interval:.86, shots:[0], single:true, radius:4,
    color:[3.4,2.8,.45], flash:0xffdf52, pitch:.45, kick:.019 },
];

// Use the world's voxel DDA for cover, including invisible building barriers.
// Keep the stock hit ellipsoid and hurtAlien path for criticals, loot and quests.
const projectile = `
function labWall(p,d,length) {
  return G.world.raycast(p.x,p.y,p.z,d.x,d.y,d.z,length,id=>G.world.isSolidId(id));
}

function labShock(entities,b) {
  const {p,labGun:gun}=b;
  G.fx.ring(p.x,p.y,p.z,.22,gun.radius,gun.flash,.35);
  G.fx.flash(p.x,p.y,p.z,gun.flash,15,9,.18);
  G.fx.burst(p.x,p.y,p.z,{n:22,speed:8,life:.35,size:.32,size1:.02,color:b.color});
  for(const a of [...entities.aliens]) {
    const center=new THREE.Vector3(near(a.p.x,p.x),a.p.y+a.h*.5,near(a.p.z,p.z));
    const delta=center.clone().sub(p), dist=delta.length();
    if(dist>gun.radius || labWall(p,delta.normalize(),dist)) continue;
    entities.hurtAlien(a,Math.round(b.dmg*(1-.65*dist/gun.radius)),center);
  }
}

function labAdvance(entities,b,dt) {
  if(globalThis.__sfLab?.v?.weapons!==true) return true;
  const {p,d,labGun:gun}=b;
  const step=b.speed*Math.min(dt,b.life);
  b.life=b.life-dt<1e-8 ? 0 : b.life-dt;
  const wall=labWall(p,d,step);
  let travel=wall ? Math.max(0,wall.dist-.001) : step, target=null;
  // Find the first point of entry on the swept segment, even at low frame rates.
  // A penetrating shot can remove multiple aliens while iterating.
  for(const a of gun.pierce ? [...entities.aliens] : entities.aliens) {
    if(a.hp<=0 || b.pierced?.has(a)) continue;
    const r=a.boss?2.6:a.hw+.35, sy=Math.max(1,a.h*.5/r);
    const x=near(a.p.x,p.x)-p.x, y=a.p.y+a.h*.5-p.y, z=near(a.p.z,p.z)-p.z;
    const dd=d.x*d.x+(d.y/sy)**2+d.z*d.z;
    const dot=x*d.x+y*d.y/(sy*sy)+z*d.z;
    const c=x*x+(y/sy)**2+z*z-r*r;
    const disc=dot*dot-dd*c;
    if(disc<0 || dd===0 || (c>0 && dot<=0)) continue;
    const entry=c<=0 ? 0 : (dot-Math.sqrt(disc))/dd;
    if(entry>travel) continue;
    // A hitbox may protrude through a wall. Require a clear path to its center.
    const delta=new THREE.Vector3(x,y,z), length=delta.length();
    if(labWall(p,delta.normalize(),length)) continue;
    if(gun.pierce) {
      b.pierced.add(a);
      entities.hurtAlien(a,b.dmg,p.clone().addScaledVector(d,entry));
    } else {
      travel=entry;
      target=a;
    }
  }
  p.addScaledVector(d,travel);
  const end=target || wall || !b.life;
  if(gun.radius && end) labShock(entities,b);
  else if(target) entities.hurtAlien(target,b.dmg,p);
  else if(wall && wall.id!==B.BARRIER) G.fx.sparks(p.x,p.y,p.z,b.color,6,4);
  return !!end;
}
`;

export default function weapons(file, code) {
  function edit(anchor, replacement) {
    const parts = code.split(anchor);
    if (parts.length !== 2)
      throw Error(`[weapons] ${file} expected 1 match, got ${parts.length-1} for ${JSON.stringify(anchor)}`);
    code = parts.join(replacement);
  }

  if (file === 'src/game/player.js') {
    edit('export class Player {', `const labWeapons = ${JSON.stringify(modes)};
export class Player {
  labWeaponIndex = -1;
  get labWeaponKey() {
    // Reserve Y for Pioneer on survey maps, even while the panel has focus.
    return G.routeAtlas?.survey && (!G.testMode || G.noSave === true) ? 'KeyO' : 'KeyY';
  }
  get labCanEquip() {
    return globalThis.__sfLab?.v?.weapons === true && G.mode === 'play' && !this.dead &&
      !G.expedition?.riding && !G.buildings?.ghost;
  }
  get labWeapon() {
    return this.labCanEquip ? labWeapons[this.labWeaponIndex] ?? null : null;
  }
  labEquip(index) {
    if (!Number.isInteger(index) || index < -1 || index >= labWeapons.length) return false;
    if (index !== -1) {
      if (!this.labCanEquip) return false;
      this.stopDrill();
      this.outline.visible = false;
      terrainU.uTgt.value.w = 0;
    }
    this.labWeaponIndex = index;
    return true;
  }
`);
    edit('const sel = inv.selected();', `const sel = inv.selected();
    if (globalThis.__sfLab?.v?.weapons !== true) {
      if (this.labWeaponIndex >= 0) this.labWeaponIndex = -1;
    } else if (!G.buildings.ghost) {
      if (inp.hit(this.labWeaponKey)) {
        this.labEquip(((this.labWeaponIndex ?? -1) + 1) % labWeapons.length);
      } else if (inp.mouse.wheel || inv.hotbar.some((_, i) => inp.hit('Digit' + (i + 1)))) {
        this.labWeaponIndex = -1;
      }
    }`);
    edit("const sel = G.inv.selected();", "const sel = this.labWeapon ? 'blaster' : G.inv.selected();");
    edit("const selected = G.inv.selected();", "const selected = this.labWeapon ? 'blaster' : G.inv.selected();");
    edit("inp.hit('KeyC') && this.drillTier===3", "inp.hit('KeyC') && !this.labWeapon && this.drillTier===3");
    edit('this.shootCd -= dt;', `this.shootCd -= dt;
    const labGun = this.labWeapon;
    if (labGun) {
      this.stopDrill();
      const trigger = inp.mouse.leftDown || (!labGun.single && inp.mouse.left);
      if (trigger && this.shootCd <= 0) this.shoot();
      return;
    }`);
    edit('this.shootCd = mk2 ? 0.2 : 0.18;', `const mode = this.labWeapon;
    this.shootCd = mode?.interval ?? (mk2 ? 0.2 : 0.18);`);
    edit('const aim = this.aimPoint.clone();', `const aim = this.aimPoint.clone();
    if (mode) {
      // A long barrel can poke through cover before the projectile even spawns.
      const chest = new THREE.Vector3(this.p.x,this.p.y+1,this.p.z);
      const ray = m.clone().sub(chest), length = ray.length();
      ray.normalize();
      const wall = G.world.raycast(chest.x,chest.y,chest.z,ray.x,ray.y,ray.z,length,id=>G.world.isSolidId(id));
      if (wall) m.copy(chest).addScaledVector(ray,Math.max(0,wall.dist-.001));
    }`);
    edit('const shots = mk2 ? [-0.06, 0, 0.06] : [0];',
      'const shots = mode?.shots ?? (mk2 ? [-0.06, 0, 0.06] : [0]);');
    const bolt = "{ dmg: mk2 ? 19 : 12, from: 'player', color: [0.6, 2.6, 3.2] }";
    edit(bolt, `mode ? { dmg:mode.damage, speed:mode.speed, from:'player', color:mode.color, labGun:mode } : ${bolt}`);
    edit('color: [1.5, 3, 3.5]', 'color: mode?.color ?? [1.5, 3, 3.5]');
    edit('m.z, 0x5ff3ff, 8, 8, 0.08', 'm.z, mode?.flash ?? 0x5ff3ff, 8, 8, 0.08');
    edit("G.audio.play('laser', { volume: 0.5, pitch: rand(0.95, 1.05) });",
      "G.audio.play('laser', { volume: 0.5, pitch: rand(0.95, 1.05) * (mode?.pitch ?? 1) });");
    edit('this.pitch += 0.006;', 'this.pitch += mode?.kick ?? 0.006;');
  }

  if (file === 'src/game/entities.js') {
    edit('export class Entities {', projectile + 'export class Entities {');
    const spawn = 'color: o.color, life: 1.2, m });';
    edit(spawn, spawn + `
    if (o.labGun) {
      const b = this.bolts.at(-1);
      b.labGun = o.labGun;
      b.life = o.labGun.range / b.speed;
      if (o.labGun.pierce) {
        b.pierced = new Set();
        m.scale.z = 2.8;
      }
      if (o.labGun.radius) m.geometry = this.labOrbGeo ??= new THREE.SphereGeometry(.23,12,8);
    }`);
    edit('const b = this.bolts[i]; b.life -= dt;', `const b = this.bolts[i];
      if (b.labGun) {
        if (labAdvance(this,b,dt)) {
          this.scene.remove(b.m);
          this.bolts.splice(i,1);
        } else {
          b.m.position.copy(b.p);
          G.particles.emit({x:b.p.x,y:b.p.y,z:b.p.z,life:.18,size:.22,size1:.02,color:b.color});
        }
        continue;
      }
      b.life -= dt;`);
  }

  if (file === 'src/ui/hud.js') {
    edit('const inv = G.inv;', `const inv = G.inv;
    const labGun = P.labWeapon;
    const labKey = P.labWeaponKey.slice(3);
    const labHint = globalThis.__sfLab?.v?.weapons === true && G.mode === 'play' &&
      !G.menu && !P.dead && !rover?.riding && !G.buildings.ghost;
    const labLabel = !labHint ? '' : labGun
      ? labGun.name + ' · ' + labGun.range + ' m · ' + labKey + ' 전환'
      : (ITEMS[inv.selected()]?.name || '장비') + ' · ' + labKey + ' 무기 장착';`);
    edit("s.classList.toggle('sel', i === inv.sel);", "s.classList.toggle('sel', !labGun && i === inv.sel);");
    edit('this.lastSelK !== inv.selected()) { this.lastSel = inv.sel;',
      "this.lastSelK !== inv.selected() || (this.labLabel ?? '') !== labLabel) { this.labLabel = labLabel; this.lastSel = inv.sel;");
    edit("q('#selname').textContent = k ? ITEMS[k].name : '';",
      "q('#selname').textContent = labLabel || (k ? ITEMS[k].name : '');");
    edit("q('#selname').style.opacity = this.selT > 0 ? 1 : 0;",
      "q('#selname').style.opacity = labLabel || this.selT > 0 ? 1 : 0;");
    edit("cross.classList.toggle('gun', inv.selected() === 'blaster');",
      "cross.classList.toggle('gun', !!labGun || inv.selected() === 'blaster');");
  }
  return code;
}
