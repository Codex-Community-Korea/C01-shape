import { planet } from '../core/world-size.js';
import * as T from 'three';
import { W, H, CS, NC, wrapi } from '../core/constants.js';
import { curveU } from './curve.js';
import { B, BLOCKS } from '../data/blocks.js';

// Low-frequency continuation of the actual mineable relief. The patch is
// anchored to the lattice, so individual summits stay put during travel.
const pitch = 3, cells = planet.wild ? 164 : 128, side = cells + 1;

// Ten cells form a 30 m tile. Centre tile boundaries on the anchor so
// the four central tiles fit within the 50 m opening when walking.
const tile = 10, bands = 2 * Math.ceil(cells / (2*tile)), half = cells*pitch/2;
const edges = Uint16Array.from({length:bands+1}, (_,i) =>
  Math.max(0, Math.min(cells, cells/2 + (i-bands/2)*tile)));
const inner2 = (50 - pitch) ** 2, outer2 = ((planet.wild ? 232 : 180) + pitch) ** 2;

function clipRelief(mesh) {
  const { geometry, material } = mesh, full = geometry.index;
  const projection = new T.Matrix4(), previous = new T.Matrix4();
  const frustum = new T.Frustum(), eye = new T.Vector3(), origin = new T.Vector3();
  const masks = new Uint32Array(bands), range = { start:0, count:0 };
  let curve, singleSample, margin, clipped, original;

  // Enclose the full editable height and the shader's 0.7–9 m offset.
  // Pioneer's positive eye-space scale preserves the signs of all four
  // perspective side planes, but can move vertices past the near plane.
  function intersects(x0,x1,z0,z1) {
    const dx = Math.max(0, x0 - eye.x, eye.x - x1), dz = Math.max(0, z0 - eye.z, eye.z - z1);
    const fx = Math.max(eye.x - x0, x1 - eye.x), fz = Math.max(eye.z - z0, z1 - eye.z);
    const near = dx*dx + dz*dz, far = fx*fx + fz*fz;
    // For single-sample coverage the interpolated range lies between
    // vertex values. MSAA can interpolate at a centre outside the triangle.
    if (singleSample && margin < pitch && (near > outer2 || far < inner2)) return false;
    const y0 = origin.y - 9 - curve * far, y1 = origin.y + H - curve * near;
    for (let i=0; i<4; i++) {
      const { normal:n, constant:d } = frustum.planes[i];
      if (n.x * (n.x > 0 ? x1 : x0) + n.y * (n.y > 0 ? y1 : y0) +
          n.z * (n.z > 0 ? z1 : z0) + d < -margin) return false;
    }
    return true;
  }

  function select(camera,k,single) {
    const m = mesh.matrixWorld.elements, e = camera.matrixWorld.elements;
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (curve === k && singleSample === single && previous.equals(projection) &&
        origin.x === m[12] && origin.y === m[13] && origin.z === m[14] &&
        eye.x === e[12] && eye.z === e[14]) return;
    curve = k;
    singleSample = single;
    previous.copy(projection);
    origin.setFromMatrixPosition(mesh.matrixWorld);
    eye.setFromMatrixPosition(camera.matrixWorld);
    frustum.setFromProjectionMatrix(projection);
    // Account for Float32 rounding far from the origin, including the
    // change in the quadratic bend over the same coordinate uncertainty.
    const scale = Math.max(origin.manhattanLength(),eye.manhattanLength()) + half;
    const extent = 2*half + Math.abs(origin.x-eye.x) + Math.abs(origin.z-eye.z);
    margin = .1 + scale*1e-6*(1+2*curve*extent);

    // At most 18 tiles per band. Repack only when a bit mask changes.
    let changed = false;
    const x = origin.x - half, z = origin.z - half;
    for (let i=0; i<bands; i++) {
      const z0 = z + edges[i]*pitch, z1 = z + edges[i+1]*pitch;
      let mask = 0;
      for (let j=0; j<bands; j++) {
        if (intersects(x + edges[j]*pitch,x + edges[j+1]*pitch,z0,z1)) mask |= 1 << j;
      }
      if (mask !== masks[i]) { masks[i] = mask; changed = true; }
    }
    if (!changed && clipped) return;

    // Copy complete runs within each original row so triangle order and
    // equal-depth ties are unchanged. All runs still use one indexed draw.
    clipped ??= new T.BufferAttribute(new Uint16Array(full.count),1).setUsage(T.DynamicDrawUsage);
    let count = 0;
    for (let i=0; i<bands; i++) {
      const mask = masks[i];
      if (!mask) continue;
      for (let row=edges[i]; row<edges[i+1]; row++) {
        for (let j=0; j<bands; j++) {
          if (!(mask & (1 << j))) continue;
          const left = row*cells + edges[j];
          while (mask & (1 << (j+1))) j++;
          const right = row*cells + edges[j+1];
          clipped.array.set(full.array.subarray(left*6,right*6),count);
          count += (right-left)*6;
        }
      }
    }
    range.count = count;
    if (count && count < full.count) {
      clipped.clearUpdateRanges();
      clipped.addUpdateRange(0,count);
      clipped.needsUpdate = true;
    }
  }

  // Only this mesh's ordinary colour draw gets the compact index. Restore
  // before another pass as well, in case a prior draw was interrupted.
  function restore() {
    if (!original) return;
    geometry.setIndex(full);
    geometry.drawRange = original;
    original = null;
  }
  mesh.onBeforeRender = (renderer,scene,camera,geo,mat) => {
    restore();
    const m = mesh.matrixWorld.elements, p = camera.projectionMatrix.elements;
    const k = material.uniforms.uCurve.value;
    if (geo !== geometry || geo.index !== full || full.version || mat !== material ||
        scene.overrideMaterial || mat.wireframe || geo.drawRange.start || geo.drawRange.count !== Infinity ||
        renderer?.xr?.isPresenting || !camera.isPerspectiveCamera || camera.isArrayCamera ||
        p[12] || p[13] || p[15] || !Number.isFinite(k) || k < 0 ||
        m[0]!==1 || m[5]!==1 || m[10]!==1 || m[15]!==1 || m[1] || m[2] || m[3] ||
        m[4] || m[6] || m[7] || m[8] || m[9] || m[11]) return;
    select(camera,k,renderer?.getRenderTarget?.()?.samples === 0);
    if (range.count === full.count) return;
    original = geometry.drawRange;
    geometry.drawRange = range;
    if (range.count) geometry.setIndex(clipped);
  };
  mesh.onBeforeShadow = mesh.onAfterRender = restore;
  geometry.addEventListener('dispose',()=>{ restore(); clipped = null; curve = undefined; });
}

// Coalesce edits until the renderer consumes them. A slide updates the
// entire lattice and must take precedence over any partial refresh.
function upload(position,shade,first,end) {
  const pending = shade.updateRanges[0];
  if (pending) {
    first = Math.min(first,pending.start);
    end = Math.max(end,pending.start+pending.count);
    position.clearUpdateRanges();
    shade.clearUpdateRanges();
  }
  position.addUpdateRange(first*3,(end-first)*3);
  shade.addUpdateRange(first,end-first);
  position.needsUpdate = shade.needsUpdate = true;
}

// Write the rotated plane directly in draw order. X/Z are integral metres
// in [-246,246] and Y is a voxel height. Unnormalized shorts preserve each
// coordinate exactly, including in the normal pass and at wrapped seams.
function reliefGrid() {
  const count = side * side, geo = new T.BufferGeometry();
  const xyz = new Int16Array(count * 3), normals = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2), index = new Uint16Array(cells * cells * 6);
  const nz = Math.cos(Math.PI / 2);
  for (let z = 0, k = 0; z < side; z++) for (let x = 0; x < side; x++) {
    const i = z * side + x;
    xyz[3*i] = x*pitch-half; xyz[3*i+2] = z*pitch-half;
    normals[3*i+1] = 1; normals[3*i+2] = nz;
    uv[2*i] = x/cells; uv[2*i+1] = 1-z/cells;
    if (x === cells || z === cells) continue;
    index[k++] = i; index[k++] = i+side; index[k++] = i+1;
    index[k++] = i+side; index[k++] = i+side+1; index[k++] = i+1;
  }
  geo.setIndex(new T.BufferAttribute(index,1));
  geo.setAttribute('position', new T.BufferAttribute(xyz,3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('normal', new T.BufferAttribute(normals,3));
  geo.setAttribute('uv', new T.BufferAttribute(uv,2));
  geo.setAttribute('shade', new T.BufferAttribute(new Float32Array(count),1).setUsage(T.DynamicDrawUsage));
  return geo;
}

export class Horizon {
  constructor(scene,world) {
    this.world = world;
    const geo = reliefGrid();
    const mat = new T.ShaderMaterial({
      uniforms: { ...curveU, haze:{value:scene.fog.color}, reach:{value:95} },
      side:T.DoubleSide,
      vertexShader: `
        attribute float shade;
        uniform float uCurve;
        varying float vShade,vRange,vHeight;
        void main(){
          vec4 p=modelMatrix*vec4(position,1.);
          vec2 delta=p.xz-cameraPosition.xz;
          vRange=length(delta);
          vShade=shade;vHeight=p.y;
          p.y-=dot(delta,delta)*uCurve + mix(9.,.7,smoothstep(62.,101.,vRange));
          ${planet.pioneer?`
          // Treat the far shell as a backdrop. Its coarse facets must never
          // cut through a loaded high resolution cliff at grazing angles.
          vec4 eye=viewMatrix*p;
          eye.xyz*=1.+43./max(8.,length(eye.xyz));
          gl_Position=projectionMatrix*eye;`:'gl_Position=projectionMatrix*viewMatrix*p;'}
        }`,
      fragmentShader: `
        varying float vShade,vRange,vHeight;
        uniform vec3 haze;
        uniform float reach;
        void main(){
          if(vRange<50. || vRange>${planet.wild?'232.':'180.'}) discard;
          float d=smoothstep(79.,174.,vRange);
          float contrast=smoothstep(42.,98.,reach)*(1.-.62*d);
          vec3 rock=vec3(1.14,.91,.85)*vShade;
          ${planet.wild ? `
          float band=sin(vHeight*1.38 + .83*sin(.57*vHeight));
          float facet=clamp(.37*vShade+.25+.008*(vHeight-31.)+.039*band,.24,1.2);
          vec3 iron=vec3(1.28,.95,.88)*facet;
          vec3 blue=vec3(.99,1.17,1.25)*facet;
          vec3 surface=mix(iron,blue,smoothstep(1.36,1.69,vShade));
          ${planet.pioneer?`
          float grain=.033*sin(vHeight*3.+.8*sin(1.7*vHeight));
          surface*=.93+grain+.13*clamp((vHeight-22.)*.055,0.,1.);
          vec3 lit=haze*mix(surface,vec3(1.),.10+.71*smoothstep(95.,232.,vRange));`:
          'vec3 lit=haze*mix(surface,vec3(1.),.2+.62*smoothstep(80.,230.,vRange));'}
          gl_FragColor=vec4(mix(haze,lit,smoothstep(40.,90.,reach)),1.);` :
          'gl_FragColor=vec4(haze*mix(vec3(1.),rock,contrast),1.);'}
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.scene = scene;
    this.mesh = new T.Mesh(geo,mat);
    this.mesh.name = 'Survey relief';
    this.mesh.frustumCulled = false;
    clipRelief(this.mesh);
    scene.add(this.mesh);
  }
  // Re-sample the changed columns before sliding the lattice. The slope
  // uses neighbours two metres away. A 384 m map can occur twice in view.
  invalidate(dirty) {
    if (!dirty || this.x == null || dirty.size > 320) { this.x = null; return; }
    const { position, shade } = this.mesh.geometry.attributes;
    const span = cells * pitch, x0 = this.x - span/2, z0 = this.z - span/2;
    const pad = 2, size = CS - 1 + 2 * pad;
    let first = position.count, end = 0;
    for (const key of dirty) {
      // Wrap the far corner so a chunk straddling the first row is included.
      const ex = wrapi((key % NC + 1) * CS - 1 + pad - x0);
      const ez = wrapi((Math.floor(key / NC) + 1) * CS - 1 + pad - z0);
      for (let z=ez; z<=span+size; z+=W) for (let x=ex; x<=span+size; x+=W) {
        const left = Math.max(0,Math.ceil((x-size)/pitch)), right = Math.min(cells,Math.floor(x/pitch));
        const top = Math.max(0,Math.ceil((z-size)/pitch)), bottom = Math.min(cells,Math.floor(z/pitch));
        if (left>right || top>bottom) continue;
        first = Math.min(first,top*side+left);
        end = Math.max(end,bottom*side+right+1);
        for (let j=top; j<=bottom; j++) for (let i=left; i<=right; i++) {
          this.sample(j*side+i,position,shade);
        }
      }
    }
    if (first<end) upload(position,shade,first,end);
  }
  sample(i,position,shade) {
    const world = this.world;
    // Half the patch fits in one world. Wrap its centre once per move.
    let u = this.u + position.getX(i), v = this.v + position.getZ(i);
    if (u<0) u+=W; else if (u>=W) u-=W;
    if (v<0) v+=W; else if (v>=W) v-=W;
    // A solid top is already the floor. Only plants or empty columns
    // require the downward scan. Keep surface() for border neighbours.
    const { top, blocks } = world, j = v*W + u;
    let y = top?.[j] ?? -1, id = y<0 ? B.AIR : blocks[y*W*W + j];
    if (!BLOCKS[id]?.solid) {
      y = world.floorY(u,v);
      id = blocks[y*W*W + j];
    }
    position.setY(i,y+1);
    const slope = top && u>=2 && u<W-2 ? top[j+2]-top[j-2] :
      world.surface(u+2,v)-world.surface(u-2,v);
    const value = id===B.ICE ? 1.4 : id===B.BASALT || id===B.DARKSAND ? .66 : .92;
    if (planet.wild) {
      const dz = top && v>=2 && v<W-2 ? top[j+2*W]-top[j-2*W] :
        world.surface(u,v+2)-world.surface(u,v-2);
      const light=(.56*slope-.68*dz)/Math.sqrt(16+slope*slope+dz*dz);
      shade.setX(i,(id===B.ICE?1.82:value)+.57*light);
    } else shade.setX(i,value + .22*Math.tanh(slope*.4));
  }
  update(x,z) {
    this.mesh.material.uniforms.reach.value = this.scene.fog.far;
    const ax = Math.round(x/pitch)*pitch, az = Math.round(z/pitch)*pitch;
    if (ax === this.x && az === this.z) return;
    const dx = (ax - this.x) / pitch, dz = (az - this.z) / pitch;
    const reuse = this.x != null && Math.abs(dx) < side && Math.abs(dz) < side;
    this.x = ax; this.z = az;
    this.u = wrapi(ax); this.v = wrapi(az);
    this.mesh.position.set(ax,0,az);
    const {position,shade} = this.mesh.geometry.attributes;
    const count = position.count;
    if (!reuse) {
      for (let i=0; i<count; i++) this.sample(i,position,shade);
    } else {
      // Slide the whole buffer, including the row seams. Heights are
      // interleaved with fixed X/Z coordinates, so copy just Y in place.
      const shift = dz * side + dx, offset = shift * 3, xyz = position.array;
      if (shift > 0) {
        shade.array.copyWithin(0,shift);
        for (let i=1; i<xyz.length-offset; i+=3) xyz[i] = xyz[i+offset];
      } else {
        shade.array.copyWithin(-shift,0);
        for (let i=xyz.length-2; i>=-offset; i-=3) xyz[i] = xyz[i+offset];
      }
      // Resample the exposed rows and columns, replacing anything that
      // spilled across a seam. Each corner is sampled only once.
      const left = dx > 0 ? side - dx : 0, top = dz > 0 ? side - dz : 0;
      for (let row=0; row<side; row++) {
        const full = row >= top && row < top + Math.abs(dz);
        const start = row * side + (full ? 0 : left);
        const end = start + (full ? side : Math.abs(dx));
        for (let i=start; i<end; i++) this.sample(i,position,shade);
      }
    }
    upload(position,shade,0,count);
  }
}
