import test from 'node:test';
import assert from 'node:assert/strict';
import * as module from 'node:module';
import { G } from '../src/core/state.js';
import { Input } from '../src/core/input.js';
import { Farm } from '../src/game/farming.js';

test('도보 농사 메뉴가 질주 중 급수와 명시적인 재배대 회수를 구분한다', {
  skip: !module.registerHooks && 'Node 22.15+ for CSS imports'
}, async t => {
  const hooks=module.registerHooks({load(url,context,next){
    if(url.endsWith('.css')) return {format:'module',source:'',shortCircuit:true};
    return next(url,context);
  }});
  t.after(()=>hooks.deregister());
  const {openFieldActions,walkingFarm}=await import('../src/ui/field-actions.js');
  const saved={window:globalThis.window,document:globalThis.document};
  const before=Object.getOwnPropertyDescriptors(G);
  t.after(()=>{Object.assign(globalThis,saved);Object.defineProperties(G,before);});
  const tag=()=>({dataset:{},children:[],appendChild(c){this.children.push(c);},append(...args){this.children.push(...args);}});
  globalThis.window=Object.assign(new EventTarget(),{matchMedia:()=>({matches:true})});
  globalThis.document=Object.assign(new EventTarget(),{documentElement:new EventTarget(),hidden:false,createElement:tag});
  const input=new Input(new EventTarget()), farm=new Farm();
  const player={dead:false,p:{x:40,y:13,z:40},drillTier:1};
  const tile={x:40,y:12,z:40,crop:'potato',progress:0,wet:false};
  farm.aim=()=>tile;
  input.canRelock=()=>!G.menu;
  let buttons;
  const ui={toast(){},hudEl:{querySelector:()=>null},panel:(_,body)=>body,
    open(id,body){G.menu=id;buttons=Object.fromEntries(body.children[0].children.map(b=>[b.dataset.key,b]));},
    closeAll(){G.menu=null;}};
  Object.assign(G,{input,player,ui,mode:'play',menu:null,paused:false,expedition:null,routeAtlas:null,
    buildings:{farm,ghost:null,list:[]},audio:{play(){}},fx:{burst(){}}});
  function menu(){openFieldActions(ui);return buttons;}
  function step(){
    assert.equal(G.menu,null);
    farm.action(player,input);
    input.endFrame();
  }
  function tap(key){input.touchKey(key,true);input.touchKey(key,false);step();}
  assert.equal(menu().KeyF,undefined);
  buttons.Comma.onclick();
  step();
  assert.equal(farm.enabled,true);
  tap('Slash');
  assert.equal(farm.seed,1);
  input.touchKey('ShiftLeft',true);
  tap('KeyF');
  assert.equal(farm.plots[0],tile);
  assert.match(farm.prompt,/첫 급수 무료/);
  tap('KeyF');
  assert.equal(tile.wet,true);
  assert.equal(farm.plots.length,1);
  assert.doesNotMatch(farm.prompt,/Shift|<b>,/);
  input.touchKey('ShiftLeft',false);
  menu().KeyF.onclick();
  assert.ok(input.hit('ShiftRight') && !input.down('ShiftRight'));
  step();
  assert.equal(farm.plots.length,0);
  assert.equal(input.hit('ShiftRight'),false);
  player.swimming=true;
  assert.equal(menu().Comma,undefined);
  ui.closeAll();
  player.swimming=false;
  player.boarding=true;
  assert.equal(walkingFarm(),null);
  player.boarding=false;
  G.buildings.ghost={};
  assert.equal(walkingFarm(),null);
  G.buildings.ghost=null;
  G.expedition={riding:true};
  assert.equal(walkingFarm(),null);
});
