import * as T from 'three';
import { G } from '../core/state.js';
import { data } from '../orbit/binary.js';
import { celestial } from '../orbit/sky.js';
import jets from '../orbit/engines.json';
import { glowSprite } from './characters.js';
import { berth, hover } from '../orbit/berth.js';
import { cut } from '../cuts.js';
import { orbitPass } from '../orbit/orbit-pass.js';

// Share the flight sky and the selected hull. Only the backdrop belongs to this scene.
export function titleView({rig,ix},environment,finish=false) {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(40,1,.2,75000);
  const orbit = {story:true,route:1,cover:true,animate:[],time:0};
  const textures=[], loader=new T.TextureLoader();
  celestial(scene,orbit,key=>{
    // The cover uses the same renderer as flight. Borrow its tier-sized
    // sky without taking ownership when the title is dismissed.
    const shared=G.sky?.orbitTextures?.[key];
    if(shared)return shared;
    const map=loader.load(data[key]);
    map.colorSpace=T.SRGBColorSpace;
    textures.push(map);
    return map;
  });
  scene.environment=environment;scene.environmentIntensity=.52;
  const ship=rig.clone();
  scene.add(ship);
  const key=new T.DirectionalLight(0xffead2,3.6), rim=new T.DirectionalLight(0xff9254,5);
  key.position.set(-4,6,2); rim.position.set(3,-2,-5);
  scene.add(key,rim,new T.HemisphereLight(0xbfdbff,0xffa065,1.55));
  const exhaust=jets[ix].map(([x,y,z,r])=>{
    const plume=glowSprite('#84cdff',r*4);
    plume.position.set(x,y,z+.13);
    ship.add(plume);
    return plume;
  });
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pass=finish&&cut(10)?orbitPass(scene,orbit.sky,ship,ix,still):null;
  const dock=finish ? null : berth();
  if(dock)scene.add(dock.bay);
  return {
    draw(renderer,dt) {
      if(!still)orbit.time+=dt;
      const t=orbit.time;
      const aspect=camera.aspect=innerWidth/innerHeight;
      camera.updateProjectionMatrix();
      const tall=aspect<1.05;
      const d=Math.max(12.2,(tall?15:26)/aspect);
      if(pass)pass.draw(t,aspect,d);
      else if(finish){
        ship.rotation.set(.29+.04*Math.sin(t*.24),.79+.09*Math.cos(t*.17),.54+.06*Math.sin(t*.2),'YXZ');
        ship.position.set((tall?.05:.145)*d*aspect,d*(tall?.15:.023)+.14*Math.sin(t*.54),-d);
      }else{
        const x=(tall?.05:.15)*d*aspect, y=d*(tall?.15:.012);
        dock.bay.position.set(x,y,-d);
        dock.bay.rotation.set(.21,-.11,0,'YXZ');
        dock.update(t);
        ship.position.set(x,y,-d);
        ship.rotation.set(-.18+.015*Math.sin(t*.7),.91+.054*Math.sin(t*.55),.29,'YXZ');
        if(!still)hover(ship,t,1.4);
      }
      for(const plume of exhaust)plume.material.opacity=finish?.88+.1*Math.sin(t*9):.76+.12*Math.sin(t*2.24);
      for(const update of orbit.animate)update();
      renderer.setRenderTarget(null);
      renderer.render(scene,camera);
    },
    dispose() {
      pass?.dispose();
      ship.removeFromParent();
      for(const p of exhaust)p.material.dispose();
      for(const map of textures)map.dispose();
      scene.traverse(o=>{if(o.isInstancedMesh)o.dispose();o.geometry?.dispose();o.material?.dispose();});
    }
  };
}
