// Every marked material belongs to rocks. Leave the pilot, HUD and post
// pipeline untouched, and never repurpose obj.visible as a camera mask:
// the shower simulation uses that flag as its pool's allocation bit.
export default function shieldFx(file, code) {
  function after(anchor, extra) {
    const parts = code.split(anchor);
    if (parts.length !== 2) throw Error(`[shield fx] ${file} expected 1 match, got ${parts.length - 1} for ${anchor}`);
    code = parts.join(anchor + extra);
  }
  switch (file) {
    case 'src/orbit/main.js':
      after(' minerals(m,route)', '\n if(!game.mission)shieldRock(game,m)');
      after(' g.sky.position.copy(camera.position)', '\n if(!g.mission)shieldFrame(scene,g,camera,reduced.matches || G.filmMode)');
      return "import { shieldRock, shieldFrame } from '../dev/shield-fx.js'\n" + code;
    case 'src/orbit/cinema.js':
      after('const bulk=add(scene,new T.InstancedMesh(geo,m,49)),d=new T.Object3D()', '\n if(!g.mission)shieldRock(g,m)');
      break;
    case 'src/orbit/traffic.js':
      after(' minerals(material,g.route)', '\n if(!g.mission&&!junk)shieldRock(g,material)');
      break;
    case 'src/orbit/approach.js':
      after('roughness:.92, color:0xb69f90 });', '\n    if(!g.mission)shieldRock(g,mat);');
      break;
    case 'src/orbit/race-view.js':
      after('shell.visible=g.protection>0', ' && (!!g.mission || globalThis.__sfLab?.v?.hazards!==true)');
      return code;
    default: return code;
  }
  return "import { shieldRock } from '../dev/shield-fx.js'\n" + code;
}
