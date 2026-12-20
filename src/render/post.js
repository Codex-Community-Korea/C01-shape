// Post-processing: ambient occlusion, sun shafts, bloom and cinematic grade.
import * as THREE from 'three';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { G } from '../core/state.js';
import { curveMaterial } from './curve.js';
import { attachContact } from './contact-shadow.js';
import { GodRaysPass } from './godrays.js';
import { ChunkView } from './chunk-view.js';
import { SettlementView } from './settlement-view.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uVignette: { value: 0.36 }, uDamage: { value: 0 }, uO2: { value: 0 },
    uAberr: { value: 0.0011 }, uFlash: { value: 0 }, uUnder: { value: 0 }, uSat: { value: 1.04 }, uLetter: { value: 0 }, uFade: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) }, uWarp: { value: 0 }, uSpeed: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */`
uniform sampler2D tDiffuse; uniform float uTime, uVignette, uDamage, uO2, uAberr, uFlash, uUnder, uSat, uLetter, uFade, uWarp, uSpeed; uniform vec2 uRes;
varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
void main(){
  vec2 uv = vUv;
  if (uUnder > 0.0) uv += vec2(sin(uv.y * 30.0 + uTime * 2.0), cos(uv.x * 26.0 + uTime * 1.7)) * 0.0025 * uUnder;
  vec2 c = uv - 0.5;
  if (uWarp > 0.0) uv = 0.5 + c * (1.0 - uWarp * 0.35 * dot(c,c));
  float ab = uAberr + uDamage * 0.006 + uWarp * 0.02;
  vec3 col;
  col.r = texture2D(tDiffuse, uv + c * ab).r;
  col.b = texture2D(tDiffuse, uv - c * ab).b;
  // contrast-adaptive sharpening: crisper rock and suit detail without halos
  {
    vec3 n, s, e, w;
    #ifdef LOW_TIER
    // The five unshifted taps land on texel centres. Match ClampToEdge
    // explicitly, and keep bilinear samples for all subpixel displacements.
    if (uUnder == 0.0 && uWarp == 0.0) {
      ivec2 p = ivec2(gl_FragCoord.xy), hi = ivec2(uRes) - 1;
      col.g = texelFetch(tDiffuse, p, 0).g;
      n = texelFetch(tDiffuse, ivec2(p.x, min(p.y + 1, hi.y)), 0).rgb;
      s = texelFetch(tDiffuse, ivec2(p.x, max(p.y - 1, 0)), 0).rgb;
      e = texelFetch(tDiffuse, ivec2(min(p.x + 1, hi.x), p.y), 0).rgb;
      w = texelFetch(tDiffuse, ivec2(max(p.x - 1, 0), p.y), 0).rgb;
    } else
    #endif
    {
      vec2 px = 1.0 / uRes;
      col.g = texture2D(tDiffuse, uv).g;
      n = texture2D(tDiffuse, uv + vec2(0.0, px.y)).rgb;
      s = texture2D(tDiffuse, uv - vec2(0.0, px.y)).rgb;
      e = texture2D(tDiffuse, uv + vec2(px.x, 0.0)).rgb;
      w = texture2D(tDiffuse, uv - vec2(px.x, 0.0)).rgb;
    }
    vec3 mn = min(min(min(n, s), min(e, w)), col), mx = max(max(max(n, s), max(e, w)), col);
    vec3 amp = sqrt(clamp(min(mn, 2.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0));
    vec3 wgt = -amp * 0.16;
    col = clamp((col + (n + s + e + w) * wgt) / (1.0 + 4.0 * wgt), 0.0, 1.0);
  }
  // speed streaks: radial smear towards the screen edges plus thin lines rushing outward
  if (uSpeed > 0.002) {
    vec2 dir = c / max(length(c), 1e-4);
    float w = smoothstep(0.16, 0.72, length(c)) * uSpeed;
    vec3 acc = col;
    for (int i = 1; i <= 6; i++) acc += texture2D(tDiffuse, uv - dir * float(i) * 0.011 * w).rgb;
    col = acc / 7.0;
    float ang = atan(c.y, c.x) * 90.0, lane = floor(ang);
    float on = step(0.86, h(vec2(lane, 3.0)));
    float dash = smoothstep(0.82, 1.0, fract(length(c) * 2.2 - uTime * (2.5 + 3.0 * h(vec2(lane, 7.0)))));
    col += vec3(0.78, 0.92, 1.0) * on * dash * w * 0.4 * (1.0 - abs(fract(ang) - 0.5) * 2.0);
  }
  // film grade: cool lifted shadows, warm highlights, gentle S-curve
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSat);
  col = col * mix(vec3(0.94, 1.0, 1.08), vec3(1.06, 1.0, 0.92), smoothstep(0.08, 0.7, l)) + vec3(0.004, 0.008, 0.014) * (1.0 - smoothstep(0.0, 0.25, l));
  col = clamp(col, 0.0, 1.0);
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.5);
  // low oxygen: desaturate + blue pulse at edges
  float pulse = 0.5 + 0.5 * sin(uTime * 6.0);
  col = mix(col, vec3(l), uO2 * 0.6);
  float edge = smoothstep(0.25, 0.75, length(c) * 1.3);
  col += vec3(0.1, 0.35, 0.8) * edge * uO2 * pulse * 0.6;
  col += vec3(0.9, 0.05, 0.08) * edge * uDamage * 0.9;
  col = mix(col, col * vec3(0.4, 0.75, 1.0) + vec3(0.0, 0.04, 0.08), uUnder * 0.8);
  col *= 1.0 - uVignette * smoothstep(0.35, 0.95, length(c) * 1.25);
  col += (h(uv * uRes + fract(uTime) * 61.0) - 0.5) * 0.016;
  col += vec3(1.0, 0.95, 0.9) * uFlash;
  float bar = step(abs(vUv.y - 0.5), 0.5 - uLetter * 0.11);
  col *= bar;
  col = mix(col, vec3(0.0), uFade);
  gl_FragColor = vec4(col, 1.0);
}`,
};

export class Post {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.camera = camera;
    this.raysStrength = null;
    this.skyExposure = 1;
    const size = renderer.getSize(new THREE.Vector2());
    // RGBA8 is renderable on every WebGL2 device. Only the scene needs depth.
    const type = G.renderBudget?.hdr === false ? THREE.UnsignedByteType : THREE.HalfFloatType;
    this.beauty = new THREE.WebGLRenderTarget(1, 1, {
      type, resolveDepthBuffer: false,
    });
    this.scenePass = new RenderPass(scene, camera);
    this.settlement = new SettlementView();
    this.chunkView = new ChunkView();
    this.shaded = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
    this.mapped = this.shaded.clone();
    this.output = new OutputPass();
    this.toneOnly = this.output.material.fragmentShader;
    this.rays = new GodRaysPass(this.output);
    // ambient occlusion; its normal pass gets the same planet-curvature bend as the scene
    this.gtao = new GTAOPass(scene, camera, size.x, size.y);
    curveMaterial(this.gtao.normalMaterial, null, 'gtao-normal');
    this.gtao.updateGtaoMaterial({ radius: 1.1, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples: 12 });
    this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    this.gtao.blendIntensity = 0.85;
    // only solid, depth-writing meshes belong in the AO g-buffer (sprites, glass, bubbles and glow would print dark squares)
    this.gtao._overrideVisibility = function () {
      const cache = this._visibilityCache;
      this.scene.traverseVisible((o) => {
        const m = o.material;
        const mm = Array.isArray(m) ? m[0] : m;
        // objects whose own material does not bend with the planet (sky, asteroids) would land in the wrong place
        const skip = o.isPoints || o.isLine || o.isLine2 || o.isSprite || (mm && (mm.transparent || mm.depthWrite === false || mm.blending === THREE.AdditiveBlending || !mm.userData.curved));
        if (skip) { cache.push(o); o.visible = false; }
      });
    };
    this.contact = attachContact(this.output, this.gtao);
    this.toneWithLighting = this.output.material.fragmentShader;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.3, 0.55, 1.35); // restrained: only real light sources glow
    // never let a stray NaN/Inf pixel get smeared over the whole screen by the blur
    const hp = this.bloom.materialHighPassFilter;
    hp.fragmentShader = hp.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );',
      'vec4 texel = texture2D( tDiffuse, vUv ); if (texel.r != texel.r || texel.g != texel.g || texel.b != texel.b) texel = vec4(0.0); texel.rgb = clamp(texel.rgb, 0.0, 48.0);');
    hp.needsUpdate = true;
    this.grade = new ShaderPass(GradeShader);
    this.grade.renderToScreen = true;
    this.u = this.grade.uniforms;
    this.setSize(size.x, size.y);
  }

  // main supplies drawing-buffer pixels, including DPR and dynamic resolution.
  setSize(w, h) {
    w = Math.max(1, Math.floor(w));
    h = Math.max(1, Math.floor(h));
    const tier = G.renderTier ?? G.settings.quality;
    const ao = tier === 'high', glow = tier !== 'low';
    // Low renders directly into the HDR texture with an ordinary depth
    // buffer. Only the sun shafts on medium/high sample the scene depth.
    const { beauty } = this;
    const samples = glow ? 4 : 0;
    // Three releases the old framebuffer on resize, but not on a same-size
    // MSAA change. Dispose while it still owns the outgoing depth texture.
    if (beauty.samples !== samples && beauty.width === w && beauty.height === h) beauty.dispose();
    beauty.setSize(w, h);
    if (beauty.samples !== samples) {
      beauty.samples = samples;
      beauty.depthTexture = glow ? new THREE.DepthTexture(w, h) : null;
    }
    // Low reads beauty only at matching pixel centres. Leave mapped
    // linear for the lens, water distortion and speed streaks.
    beauty.texture.minFilter = beauty.texture.magFilter = glow ? THREE.LinearFilter : THREE.NearestFilter;
    // This intermediate already holds tone-mapped sRGB. Low can filter
    // it in RGBA8 at half the bandwidth, keeping HDR in the scene itself.
    const mappedType = glow ? beauty.texture.type : THREE.UnsignedByteType;
    const { mapped } = this;
    if (mapped.texture.type !== mappedType) {
      if (mapped.width === w && mapped.height === h) mapped.dispose();
      mapped.texture.type = mappedType;
    }
    mapped.setSize(w, h);
    this.u.uRes.value.set(w, h);

    // Omit the contact and shaft samplers entirely on low. Only switch
    // programs across the low boundary, never on a resize or water entry.
    const output = this.output.material, grade = this.grade.material;
    const shader = glow ? this.toneWithLighting : this.toneOnly;
    if (output.fragmentShader !== shader) {
      output.fragmentShader = shader;
      if (glow) delete grade.defines.LOW_TIER;
      else grade.defines.LOW_TIER = 1;
      grade.depthTest = grade.depthWrite = glow;
      output.needsUpdate = grade.needsUpdate = true;
    }

    // Shrinking disabled targets releases their GPU attachments even on
    // a tier change that leaves the drawing-buffer size unchanged.
    this.gtao.enabled = ao;
    this.bloom.enabled = glow;
    this.shaded.setSize(ao ? w : 1, ao ? h : 1);
    this.gtao.setSize(ao ? w : 1, ao ? h : 1);
    this.bloom.setSize(glow ? w : 1, glow ? h : 1);
    this.rays.setSize(glow ? w : 1, glow ? h : 1);
    this.output.uniforms.tContactZ.value = ao ? this.gtao.depthTexture : null;
    this.output.uniforms.tContactN.value = ao ? this.gtao.normalTexture : null;
    if (!glow) {
      this.rays.enabled = false;
      this.rays.gain.value = 0;
      this.rays.result.value = null;
      this.rays.maskMaterial.uniforms.tDepth.value = null;
    }
  }

  // 0 underground, 1 fully exposed, null to use world skylight again.
  setRaysStrength(strength) {
    this.raysStrength = Number.isFinite(strength) ? THREE.MathUtils.clamp(strength, 0, 1) : null;
  }

  render(dt) {
    if(G.cover)return G.cover.draw(G.renderer,dt);
    this.u.uTime.value += dt;
    const sky = (G.renderTier ?? G.settings.quality) === 'low' ? null : G.sky;
    let exposure = this.raysStrength ?? 1;
    if (sky && this.raysStrength === null && G.world) {
      const { x, y, z } = this.camera.position;
      const light = G.world.skyAt(Math.floor(x), Math.floor(y), Math.floor(z));
      const target = THREE.MathUtils.smoothstep(light, 3, 12);
      this.skyExposure = THREE.MathUtils.damp(this.skyExposure, target, 8, dt);
      exposure = this.skyExposure;
    }
    this.rays.update(this.camera, sky, exposure * (1 - this.u.uUnder.value), G.env.storm);
    this.contact(this.camera, 1 - this.u.uUnder.value);
    this.runPasses(dt);
  }

  runPasses(dt) {
    const { renderer, beauty, scenePass, gtao, rays, bloom } = this;
    const target = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    try {
      this.settlement.begin(scenePass.scene, this.camera, beauty.height);
      // Only now is the final camera (including cinematic and photo overrides) known.
      const farm = G.buildings?.farm;
      farm?.view?.draw(farm.plots, farm.target, G.player.p, G.t,
        this.settlement.scene === scenePass.scene && !scenePass.scene.overrideMaterial &&
        !scenePass.overrideMaterial && !renderer.xr?.isPresenting ? this.settlement : null);
      this.chunkView.begin(scenePass.scene, this.camera, G.chunks, this.settlement);
      // Sun shafts are the only consumer of the scene's resolved depth.
      beauty.resolveDepthBuffer = rays.enabled;
      scenePass.render(renderer, null, beauty, dt);
      if (rays.enabled) rays.render(renderer, null, beauty, dt);
      let color = beauty;
      if (gtao.enabled) {
        // The normal pass uses the same transforms and no lights. Reuse
        // the scene matrices and avoid rendering the sun shadow map twice.
        const { shadowMap } = renderer;
        const { scene } = scenePass;
        const shadows = shadowMap.autoUpdate, matrices = scene.matrixWorldAutoUpdate;
        try {
          shadowMap.autoUpdate = false;
          scene.matrixWorldAutoUpdate = false;
          gtao.render(renderer, this.shaded, beauty, dt);
        } finally {
          shadowMap.autoUpdate = shadows;
          scene.matrixWorldAutoUpdate = matrices;
        }
        color = this.shaded;
      }
      beauty.resolveDepthBuffer = false;
      if (bloom.enabled) bloom.render(renderer, null, color, dt);
      // Both passes cover every pixel. The tone target has no depth
      // attachment and the low-tier grade ignores the canvas depth buffer.
      if (!this.grade.material.depthTest) renderer.autoClear = false;
      this.output.render(renderer, this.mapped, color, dt);
      this.grade.render(renderer, null, this.mapped, dt);
    } finally {
      renderer.autoClear = autoClear;
      beauty.resolveDepthBuffer = false;
      this.chunkView.end();
      this.settlement.end();
      renderer.setRenderTarget(target);
    }
  }
}
