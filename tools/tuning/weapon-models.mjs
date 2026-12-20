// Installed after weapons.mjs only by the development server.
export default function weaponModels(file,code){
  function edit(before,after){
    const parts=code.split(before);
    if(parts.length!==2)throw Error(`[weapon models] ${file}: expected one "${before}", got ${parts.length-1}`);
    code=parts.join(after);
  }
  if(file==='src/game/player.js'){
    code="import { labMuzzle } from '../dev/armory.js';\n"+code;
    edit('this.model.anim(dt, {',`this.model.anim(dt, {
      labArm: this.labWeapon ? this.labWeaponIndex : -1,`);
    // A switch and the first shot can arrive before the animation tick.
    edit('this.model.parts.muzzle.getWorldPosition(m);',
      'labMuzzle(this.model.parts,this.labWeapon ? this.labWeaponIndex : -1).getWorldPosition(m);');
  }
  if(file==='src/render/characters.js'){
    code="import { animateArm } from '../dev/armory.js';\n"+code;
    // Cutscenes call anim() without labArm, restoring the original equipment.
    edit("P.blaster.visible = o.tool === 'blaster';",`P.blaster.visible = o.tool === 'blaster';
    animateArm(P,P.blaster.visible ? o.labArm : -1,dt);`);
  }
  return code;
}
