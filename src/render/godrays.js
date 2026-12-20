import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

const WHITE = new THREE.Color(1, 1, 1);

const vertexShader = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const maskShader = /* glsl */`
uniform sampler2D tScene, tDepth;
uniform vec2 uSun, uTexel;
uniform float uAspect;
varying vec2 vUv;

void main() {
  vec2 offset = (vUv - uSun) * vec2(uAspect, 1.0);
  float radius = length(offset);
  float depth = texture2D(tDepth, vUv).r;
  if (depth < 0.9999999 || radius >= 0.43) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // Transparent rings and smoke modulate the source through their resolved HDR colour.
  float light = dot(texture2D(tScene, vUv).rgb, vec3(0.2126, 0.7152, 0.0722));
  if (isnan(light) || isinf(light)) light = 0.0;
  vec2 border = smoothstep(uTexel * 0.51, uTexel * 2.0, min(vUv, 1.0 - vUv));
  float aperture = (1.0 - smoothstep(0.07, 0.43, radius)) * border.x * border.y;
  float sky = smoothstep(0.035, 0.68, light);
  float disc = smoothstep(5.0, 24.0, light);
  gl_FragColor = vec4(sky * aperture, disc * aperture, 0.0, 1.0);
}
`;

const blurShader = /* glsl */`
uniform sampler2D tMask;
uniform vec2 uSun;
uniform float uAspect;
varying vec2 vUv;

void main() {
  vec2 offset = vUv - uSun;
  vec2 lens = offset * vec2(uAspect, 1.0);
  const float taps = 56.0;
  vec2 delta = -offset * (0.97 / taps);
  // Fixed spatial jitter breaks up sampling bands without making the shafts flicker.
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec2 uv = vUv + delta * jitter;
  float sum = 0.0;
  for (int i = 0; i < 56; ++i) {
    sum += texture2D(tMask, uv).r;
    uv += delta;
  }
  float rays = (sum / taps) * (1.0 - smoothstep(0.19, 1.25, length(lens)));
  float source = texture2D(tMask, uSun).g;
  float streak = source * exp2(-11.0 * abs(lens.x) - 330.0 * abs(lens.y));
  gl_FragColor = vec4(rays + 0.10 * streak, 0.0, 0.0, 1.0);
}
`;

function material(fragmentShader, uniforms) {
  return new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
}

export class GodRaysPass extends Pass {
  constructor(output) {
    super();
    this.needsSwap = false;
    this.enabled = false;
    this.clip = new THREE.Vector4();
    this.sun = { value: new THREE.Vector2() };
    this.aspect = { value: 1 };
    this.mask = new THREE.WebGLRenderTarget(1, 1, { format: THREE.RGFormat, depthBuffer: false });
    this.blur = new THREE.WebGLRenderTarget(1, 1, { format: THREE.RedFormat, depthBuffer: false });
    this.mask.texture.name = 'GodRays.mask';
    this.blur.texture.name = 'GodRays.blur';
    this.maskMaterial = material(maskShader, {
      tScene: { value: null }, tDepth: { value: null },
      uSun: this.sun, uAspect: this.aspect, uTexel: { value: new THREE.Vector2() },
    });
    this.blurMaterial = material(blurShader, {
      tMask: { value: this.mask.texture }, uSun: this.sun, uAspect: this.aspect,
    });
    this.quad = new FullScreenQuad(this.maskMaterial);
    this.tint = { value: new THREE.Color() };
    this.gain = { value: 0 };
    this.result = { value: null };

    // Composite in OutputPass so there is no extra full-resolution draw or HDR buffer swap.
    Object.assign(output.uniforms, { tGodRays: this.result, uRaysTint: this.tint, uRaysGain: this.gain });
    output.material.fragmentShader = output.material.fragmentShader
      .replace('uniform sampler2D tDiffuse;', `
        uniform sampler2D tDiffuse, tGodRays;
        uniform vec3 uRaysTint;
        uniform float uRaysGain;`)
      .replace('gl_FragColor = texture2D( tDiffuse, vUv );', `
        gl_FragColor = texture2D( tDiffuse, vUv );
        if (uRaysGain > 0.0) gl_FragColor.rgb += texture2D(tGodRays, vUv).r * uRaysGain * uRaysTint;`);
  }

  setSize(width, height) {
    // Quarter resolution, capped to the same pixel budget on HiDPI displays.
    const scale = Math.min(0.25, 400 / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    this.mask.setSize(w, h);
    this.blur.setSize(w, h);
    this.aspect.value = width / Math.max(1, height);
    this.maskMaterial.uniforms.uTexel.value.set(1 / w, 1 / h);
  }

  update(camera, sky, strength, storm) {
    const { smoothstep } = THREE.MathUtils;
    this.enabled = false;
    this.gain.value = 0;
    if (!sky || strength <= 0 || sky.sunDir.y <= 0 || sky.night >= 1) return;

    const dir = sky.sunDir;
    camera.updateWorldMatrix(true, false);
    // A direction has no translation, including when the player wraps around the world.
    this.clip.set(dir.x, dir.y, dir.z, 0).applyMatrix4(camera.matrixWorldInverse);
    const facing = -this.clip.z;
    if (facing <= 0.05) return;
    this.clip.applyMatrix4(camera.projectionMatrix);
    const x = this.clip.x / this.clip.w * 0.5 + 0.5;
    const y = this.clip.y / this.clip.w * 0.5 + 0.5;
    const edge = Math.max((Math.abs(x - 0.5) - 0.5) * this.aspect.value, Math.abs(y - 0.5) - 0.5);
    const gain = strength * (1 - sky.night) * smoothstep(dir.y, 0, 0.13)
      * smoothstep(facing, 0.05, 0.35) * (1 - smoothstep(edge, 0.02, 0.30))
      * (0.34 + 0.09 * storm);
    if (!(gain > 0.001)) return;

    this.sun.value.set(x, y);
    this.tint.value.copy(sky.sun.color).lerp(WHITE, smoothstep(dir.y, 0.32, 0.95) * 0.8);
    this.gain.value = gain;
    this.enabled = true;
  }

  render(renderer, writeBuffer, readBuffer) {
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;

    this.maskMaterial.uniforms.tScene.value = readBuffer.texture;
    this.maskMaterial.uniforms.tDepth.value = readBuffer.depthTexture;
    this.quad.material = this.maskMaterial;
    renderer.setRenderTarget(this.mask);
    this.quad.render(renderer);

    this.quad.material = this.blurMaterial;
    renderer.setRenderTarget(this.blur);
    this.quad.render(renderer);
    this.result.value = this.blur.texture;

    renderer.autoClear = autoClear;
  }

  dispose() {
    this.mask.dispose();
    this.blur.dispose();
    this.maskMaterial.dispose();
    this.blurMaterial.dispose();
    this.quad.dispose();
  }
}
