// Only the dense, live prefix is drawn. A zero length in WebGL2's
// bufferSubData overload means the entire remainder of the source array.
export function uploadParticleRange(attribute, count) {
  if (!count) return;
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, count * attribute.itemSize);
  attribute.needsUpdate = true;
}
