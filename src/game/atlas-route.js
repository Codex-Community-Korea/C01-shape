import { Pioneer } from './pioneer.js';
import { updatePioneer } from '../render/pioneer.js';
// Long-distance navigation is optional. Keep the survey rover's cargo,
// route and upgrades independent of this waypoint.
import * as T from 'three';
import { G, flag, has } from '../core/state.js';
import { W, near, wrapi, wdist } from '../core/constants.js';
import { planet } from '../core/world-size.js';
import { directions, posts } from '../world/trails.js';
import { brief, updateFieldwork } from './fieldwork.js';
import { FRONTIER } from '../world/frontier.js';
import { expeditionBeacon } from '../render/rover.js';
import { curveMaterial } from '../render/curve.js';
import { surfaceY } from './rigid.js';
import { linkAtlas, openAtlas } from '../ui/atlas.js';

const distance = (a, b) => wdist(a.x, a.z, b.x, b.z);
const radius = 10;
// All frontier sizes are multiples of the 64 m beacon reveal distance.
// A stop can only serve or guide a player in its cell or an adjacent cell.
const cellSize = 64;
const cell = (x,z) => Math.floor(wrapi(x)/cellSize) + Math.floor(wrapi(z)/cellSize)*(W/cellSize);
function stopIndex(stops) {
  const cells = Array.from({length:(W/cellSize)**2},()=>[]);
  for(const stop of stops){
    for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++){
      cells[cell(stop.x+cellSize*x,stop.z+cellSize*z)].push(stop);
    }
  }
  return cells;
}
const floor = p => G.world.floorY(p.x, p.z) + 1;
const inReach = (p, site, r) => distance(p, site) <= r && Math.abs(p.y - floor(site)) < 5;

// Match the two ring roads on each axis, plus the north/south approach.
// Every junction has a post. On larger planets add service every 128 m.
function network(fields) {
  if (planet.wild) return [...fields,...posts];
  const stops = [...fields];
  const add = (x,z) => {
    x = wrapi(x); z = wrapi(z);
    if (stops.some(s => s.x === x && s.z === z)) return;
    const n = stops.length - fields.length + 1;
    stops.push({x,z, id:'post-' + n, name:'보급소 ' + String(n).padStart(2, '0'), tint:'#71f6cc'});
  };
  const span = W/3;
  for (const sign of [-1,1]) {
    const lane = 96 + sign*span;
    for (let d = 0; d < W; d += 128) {
      add(lane,96+d);
      add(96+d,lane);
    }
  }
  for (let d = 128; d < W; d += 128) add(96,96+d);
  return stops;
}

// A single roadside post is enough within the 64 m reveal distance.
// The luminous cross faces the approaching traveller on either axis.
function makePost() {
  const beacon = expeditionBeacon(0x72ffca);
  const light = curveMaterial(new T.MeshBasicMaterial({color:0x72ffca}));
  const sign = new T.Group();
  const plate = new T.Mesh(new T.CylinderGeometry(.56,.56,.14,8).rotateX(Math.PI/2),
    curveMaterial(new T.MeshStandardMaterial({color:0x1b2832,metalness:.4,roughness:.52})));
  const rim = new T.Mesh(new T.TorusGeometry(.55,.027,5,8),light);
  plate.frustumCulled = rim.frustumCulled = false;
  rim.position.z = .075;
  sign.add(plate,rim);
  for (const [w,h] of [[.84,.22],[.22,.84]]) {
    const bar = new T.Mesh(new T.BoxGeometry(w,h,.12),light);
    bar.position.z = .08;
    bar.frustumCulled = false;
    sign.add(bar);
  }
  sign.position.y = 2.73;
  beacon.add(sign);
  beacon.name = 'Frontier service post';
  G.scene.add(beacon);
  return {beacon,sign};
}

class RouteAtlas {
  constructor() {
    this.fields = FRONTIER.map(f => ({...f,tint:'#ffca8a'}));
    this.home = {...G.expedition.home,id:'home',tint:'#99dcff'};
    if(planet.pioneer){
      this.survey=new Pioneer(G.surveySave);
      this.sync();
    } else {
      this.stops = network(this.fields);
      this.index = stopIndex(this.stops);
      this.points = [this.home, ...this.stops];
      this.post = makePost();
    }
    G.input.handlers.push(e => {
      if (e.code !== 'KeyN' || e.metaKey || e.ctrlKey || e.altKey || G.mode !== 'play' || G.player.dead) return;
      if (G.ui.overlay?.querySelector('.routeMap')) G.ui.closeAll(true);
      else if (!G.menu || G.menu === 'map' || G.menu === 'expedition') this.open();
    });
  }
  sync(){
    this.stops=[...this.fields.filter(f=>this.seen(f)),...this.survey.posts];
    this.points=[this.home,...this.stops];
    if(this.waypoint)this.points.push(this.waypoint);
  }
  pin(x,z){
    this.waypoint={x:wrapi(Math.floor(x)),z:wrapi(Math.floor(z)),id:'pin',name:'탐사 핀',tint:'#ffcc7c'};
    this.sync();
    G.ui.fieldTarget=this.waypoint;
    G.ui.closeAll(true);
  }
  get target() {
    return this.points.includes(G.ui.fieldTarget) ? G.ui.fieldTarget : null;
  }
  seen(site) { return has('frontier:' + site.id); }
  open() { openAtlas(this); }
  link(overlay) {
    linkAtlas(this, overlay);
    // A manual T selection should immediately return control to the rover.
    for (const button of overlay.querySelectorAll('[data-route]')) {
      button.addEventListener('click', () => { if (this.target) G.ui.fieldTarget = null; });
    }
  }
  nearest(p, stops = this.stops) {
    let best, range = Infinity;
    for (const s of stops) {
      const d = distance(p, s);
      if (d < range) { best = s; range = d; }
    }
    return best ?? (this.survey ? this.home : undefined);
  }
  supplies(p) {
    if(this.survey)return this.survey.posts.some(s=>s.active&&distance(s,p)<=radius&&Math.abs(p.y-s.y)<5);
    return this.index[cell(p.x,p.z)].some(s => inReach(p, s, radius));
  }
  routeTo(p,goal) {
    if(!this.survey)return directions(p,goal);
    // Anchor surface landmarks to the current ground, never to a tunnel below.
    // Posts already carry their installation height. Free pins stay two-dimensional.
    const surface=goal===this.home||this.fields.includes(goal);
    return this.survey.route(p,surface?{...goal,y:floor(goal)}:goal);
  }
  guide(p,dt) {
    const target=this.target;
    this.nextTurn=null;
    if (!target || !G.expedition.riding) return;
    this.refresh=(this.refresh||0)-dt;
    if (target!==this.last || this.refresh<=0) {
      this.last=target;
      this.route=this.routeTo(p,target);
      this.refresh=.38;
    }
    if(!this.route || distance(p,target)<(this.survey?17:32))return;
    const next=this.route.path.find(q=>distance(q,p)>=(this.survey?12:18));
    if(next)this.nextTurn={...next,name:'탐사로',remaining:Math.round(this.route.meters)};
  }
  explore(dt){
    const survey=this.survey, p=G.player.p, rover=G.expedition;
    if(G.mode==='play' && !G.player.dead && !G.menu && !G.paused && dt>0){
      let refresh=false;
      for(const f of this.fields){
        if(distance(f,p)>46||!flag('frontier:'+f.id))continue;
        refresh=true;
        G.ui.toast('<b>'+f.name+'</b>　탐사지 발견 · '+this.fields.filter(q=>this.seen(q)).length+'/'+this.fields.length,'ok');
        G.audio.play('build');
      }
      if(refresh)survey.lastScan=null;
      const count=survey.posts.length;
      survey.update(p,rover,this.fields,f=>this.seen(f));
      if(refresh||count!==survey.posts.length)this.sync();
      if(rover.battery<100&&this.supplies(rover.p))rover.battery=Math.min(100,rover.battery+18*dt);
      const target=this.target;
      if(target&&distance(p,target)<7){
        // Free pins mark a column. A station needs a working connection on this level.
        const here=rover.riding?rover.p:p;
        const arrived=target===this.waypoint || (survey.posts.includes(target)
          ? target.active && !G.player.submerged && Math.abs(here.y-target.y)<5
          : Math.abs(here.y-floor(target))<5 && (!this.fields.includes(target)||brief(target).done));
        if(arrived){
          if(target===this.waypoint)this.waypoint=null;
          G.ui.fieldTarget=null;this.sync();
          G.ui.toast(target.name+' 도착','ok');
        }
      }
      this.guide(p,dt);
    } else if(G.player.dead) survey.pen=null;
    updatePioneer(dt,survey);
    updateFieldwork(dt,this);
  }
  update(dt) {
    if(this.survey)return this.explore(dt);
    if(planet.wild) {
      this.guide(G.player.p,dt);
      updateFieldwork(dt,this);
    }
    const player = G.player.p, rover = G.expedition;
    const {beacon,sign} = this.post;
    const stop = this.nearest(player, this.index[cell(player.x,player.z)]);
    const range = stop ? distance(player, stop) : Infinity;
    beacon.visible = G.mode === 'play' && range < 64;
    if (beacon.visible) {
      const x = near(stop.x + 3, player.x), z = near(stop.z + 3, player.z);
      const y = floor({x,z});
      beacon.position.set(x, (surfaceY(G.world,x,y+1,z) ?? y)-.12, z);
      sign.rotation.y = Math.atan2(G.camera.position.x-x, G.camera.position.z-z);
    }
    if (G.mode !== 'play' || G.player.dead || dt <= 0) return;
    if (rover.battery < 100 && this.supplies(rover.p)) {
      rover.battery = Math.min(100,rover.battery + 18*dt);
    }
    if (this.target === this.home && inReach(player,this.home,7)) {
      G.ui.fieldTarget = null;
      G.ui.toast('회수 기지 도착', 'ok');
    }
    if (range > radius + 4) this.active = null;
    if (!stop || !inReach(player,stop,radius)) return;
    if (this.target === stop && (!planet.wild || !this.fields.includes(stop) || brief(stop).done)) G.ui.fieldTarget = null;
    if (this.active === stop) return;
    this.active = stop;
    const first = this.fields.includes(stop) && flag('frontier:' + stop.id);
    const count = first ? this.fields.filter(s => this.seen(s)).length : 0;
    const message = first ? '첫 방문 · ' + count + '/' + this.fields.length : '보급소 연결';
    G.ui.toast('<b>' + stop.name + '</b>　' + message + '<br>반경 10m에서 산소와 로버 전력 자동 충전', 'ok');
    G.audio.play('build');
  }
}

export function updateAtlas(dt) {
  if (!FRONTIER.length || !G.expedition) return;
  G.routeAtlas ??= new RouteAtlas();
  G.routeAtlas.update(dt);
}
