import {dart} from './lancet.js';
import {mantis} from './reaper.js';
import {sky} from './tempest.js';
import {space} from './nebula.js';
import {bell,ray} from './stellar-drifters.js';
import * as T from 'three';

// All creatures face +Z. Their skeletons stay in local space. The flight
// controller owns the pose and scale of the root, including during a retry.
const sides = [-1, 1];
const {sin, cos, PI} = Math;
const sphere = new T.SphereGeometry(1, 16, 10);
const orbit = new T.TorusGeometry(1, .022, 6, 64);

// A broad shoulder, a thin trailing edge and a swept, upturned tip.
// The span runs along +X. A half turn about Y makes the opposite wing.
function sweptWing() {
  const xyz = [], indices = [], rows = 14, segments = 10;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, chord = (.38 + 1.24 * Math.sin(PI * t ** .68)) * (1 - .84 * t);
    for (let j = 0; j < segments; j++) {
      const a = 2 * PI * j / segments;
      xyz.push(t, t * t * .82 + chord * cos(a), chord * sin(a));
      if (!i) continue;
      const k = (i - 1) * segments + j, n = (i - 1) * segments + (j + 1) % segments;
      indices.push(k, n, k + segments, n, n + segments, k + segments);
    }
  }
  const end = rows * segments;
  for (let j = 1; j < segments - 1; j++) indices.push(0,j+1,j,end,end+j,end+j+1);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
const wing = sweptWing();

function joint(parent,x=0,y=0,z=0) {
  const node = new T.Object3D();
  parent.add(node);
  node.position.set(x,y,z);
  return node;
}

// Batch articulated parts by their shared geometry and lighting.
// Static colours never need to be uploaded again during flight.
function skeleton(root) {
  const body = new T.Object3D();
  const shell = new T.MeshStandardMaterial({roughness:.48,metalness:.16});
  const light = new T.MeshBasicMaterial({toneMapped:false});
  const groups = new Map();
  function part(parent, geo, tint, x,y,z, sx,sy,sz, glow=false) {
    const node = joint(parent,x,y,z);
    node.scale.set(sx,sy,sz);
    const key = geo.id * 2 + Number(glow);
    if (!groups.has(key)) groups.set(key, {geo,material:glow?light:shell,parts:[]});
    groups.get(key).parts.push({node,tint});
    return node;
  }
  function oval(parent,tint,...args) { return part(parent,sphere,tint,...args); }
  function fin(parent,side,tint,x,y,z,length,width,depth,tilt,lit=false) {
    const blade = part(parent,wing,tint,side*x,y,z,length,width,depth,lit);
    blade.rotation.set(0,side < 0 ? PI : 0,side*tilt,'ZXY');
    return blade;
  }
  function ring(parent,tint,radius) {
    return part(parent,orbit,tint,0,0,0,radius,radius,radius,true);
  }
  const batches = [];
  function mount() {
    for (const {geo,material,parts} of groups.values()) {
      const mesh = new T.InstancedMesh(geo,material,parts.length);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.boundingSphere = new T.Sphere(new T.Vector3(),1.55);
      parts.forEach(({tint},i)=>mesh.setColorAt(i,new T.Color(tint)));
      root.add(mesh);
      batches.push({mesh,parts});
    }
  }
  function update(time,attack,hurt) {
    shell.emissive.setRGB(.042 + hurt*.94, .03 + hurt*.34, .04 + hurt*.18);
    light.color.setScalar(1.25 + .13*sin(time*4) + attack*1.9 + hurt*2);
    body.updateMatrixWorld(true);
    for (const {mesh,parts} of batches) {
      for (let i = 0; i < parts.length; i++) mesh.setMatrixAt(i,parts[i].node.matrixWorld);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return {body,part,oval,fin,ring,mount,update};
}

const builders={dart,mantis,sky,space,bell,ray};
export function makeFlyer(kind) {
  if (!Object.hasOwn(builders,kind)) throw new RangeError('Unknown flyer '+kind);
  const root=new T.Group();
  root.name='escape:'+kind;
  const rig=skeleton(root), pose=builders[kind](rig);
  rig.mount();
  function animate(time=0,attack=0,hurt=0) {
    pose(time,attack);
    rig.update(time,attack,hurt);
  }
  animate();
  return {root,animate};
}
