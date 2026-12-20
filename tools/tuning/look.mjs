// Surface rendering only. Keep the running game's weather, lighting and
// terraforming as the baseline, including when the same frame is redrawn.
function gain(name, low = 0) {
  const value = `globalThis.__sfLab?.v?.${name}`;
  return `(Number.isFinite(${value}) ? Math.max(${low}, Math.min(2, ${value})) : 1)`;
}

export default function look(file, code) {
  function swap(anchor, replacement) {
    const parts = code.split(anchor);
    if (parts.length !== 2) {
      throw new Error(`[lab look] ${file}: expected 1 match for "${anchor}", got ${parts.length - 1}`);
    }
    code = parts.join(replacement);
  }

  switch (file) {
    case 'src/render/post.js': {
      // OutputPass reads the shared renderer's exposure during this draw.
      // The renderer can use the composer or runPasses. Wrap the active call
      // without changing either renderer's quality or cleanup logic.
      const draws = code.match(/^    this\.(?:composer\.render|runPasses)\(dt\);/gm) ?? [];
      if (draws.length !== 1) throw Error(`[lab look] ${file}: expected 1 match for ground draw, got ${draws.length}`);
      swap('\n' + draws[0], `
    const baseExposure = this.renderer.toneMappingExposure;
    const baseSat = this.u.uSat.value;
    try {
      this.renderer.toneMappingExposure = baseExposure * ${gain('exposure', .4)};
      this.u.uSat.value = baseSat * ${gain('saturation')};
      ${draws[0].trim()}
    } finally {
      this.renderer.toneMappingExposure = baseExposure;
      this.u.uSat.value = baseSat;
    }`);
      break;
    }
    case 'src/render/sky.js': {
      // At zero, even storm fog begins beyond the camera's far plane.
      // Finite distances keep smoothstep valid in the water shader too.
      const near = 'this.scene.fog.near = lerp(lerp(11 + 6 * high,40,T), 6, env.storm)';
      const far = 'this.scene.fog.far = lerp(lerp(78 + 19 * high - surface * (11 * sand + 18 * hive),145,T), 38, env.storm)';
      swap(near + ';', `const labFog = ${gain('fog', .001)};\n    ${near} / labFog;`);
      swap(far + ';', `${far} / labFog;`);
      break;
    }
    case 'src/game/buildings.js':
      swap("this.bubbleMat.uniforms.uAlpha.value = has('breathable') ? 0 : 0.55 + 0.45 * G.sky.night;",
        `this.bubbleMat.uniforms.uAlpha.value = has('breathable') ? 0 : (0.55 + 0.45 * G.sky.night) * ${gain('oxygen')};`);
      break;
  }
  return code;
}
