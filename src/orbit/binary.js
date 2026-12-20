import { gunzipSync } from 'three/addons/libs/fflate.module.js';

// Exclude source renders, unused hangar variants and superseded Saturn maps.
const files = import.meta.glob([
  './assets/**/*.{png,jpg,glb,bin,ttf}', '!./assets/[A-F].png',
  '!./assets/portraits/kite-*.jpg', '!./assets/2k_saturn*',
], {
  query: '?url&inline', import: 'default', eager: true,
});
export const data = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.slice(9), url]));
function decode(encoded) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded);
  // Older browsers avoid building a temporary JS array for hulls and their reflection map.
  const chars = atob(encoded);
  const bytes = new Uint8Array(chars.length);
  for (let i = 0; i < chars.length; i++) bytes[i] = chars.charCodeAt(i);
  return bytes;
}

export function bin(key) {
  const url = data[key === 'studio' ? 'studio.bin' : key + '.glb'];
  const bytes = decode(url.slice(url.indexOf(',') + 1));
  return url.startsWith('data:application/gzip;') ? gunzipSync(bytes).buffer : bytes.buffer;
}
