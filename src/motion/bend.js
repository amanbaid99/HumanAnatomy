/**
 * Bending the anatomy at its joints, on the graphics card.
 *
 * Every vertex carries two weights, one for each joint of a limb: 0 stays with
 * the body, 1 goes with the moving part. A vertex turns about the joint by its
 * weight times the joint's angle, so it keeps its distance from the joint and a
 * bent limb keeps its thickness instead of pinching. Meshes without weights
 * read as 0 and are untouched.
 *
 * The far joint turns first, then the near one carries the result, which is
 * what lets a knee stay bent while the hip lifts it.
 */
import { Vector3 } from '../../vendor/three.module.min.js';

// Shared by every material, so one write moves bone, muscle and outline alike.
export const BEND = {
  uBendPivot: { value: [new Vector3(), new Vector3()] },
  uBendAxis: { value: [new Vector3(1, 0, 0), new Vector3(1, 0, 0)] },
  uBendAngle: { value: [0, 0] },
};

const DECLARATIONS = `
  attribute vec2 bend;
  uniform vec3 uBendPivot[2]; uniform vec3 uBendAxis[2]; uniform float uBendAngle[2];
  vec3 turnAbout(vec3 v, vec3 axis, float angle) {
    float s = sin(angle), c = cos(angle);
    return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
  }
  vec3 bendPoint(vec3 p) {
    p = uBendPivot[0] + turnAbout(p - uBendPivot[0], uBendAxis[0], uBendAngle[0] * bend.x);
    return uBendPivot[1] + turnAbout(p - uBendPivot[1], uBendAxis[1], uBendAngle[1] * bend.y);
  }
  vec3 bendNormal(vec3 n) {
    return turnAbout(turnAbout(n, uBendAxis[0], uBendAngle[0] * bend.x), uBendAxis[1], uBendAngle[1] * bend.y);
  }`;

/** Teach a built-in material's shader to bend. `swell` adds a contracting belly. */
export function applyBend(shader, swell = null) {
  Object.assign(shader.uniforms, BEND);
  if (swell) shader.uniforms.uSwell = swell;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>${DECLARATIONS}${swell ? '\n  uniform float uSwell;' : ''}`)
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      objectNormal = bendNormal(objectNormal);`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      ${swell ? 'transformed += normal * uSwell * (1.0 - smoothstep(0.05, 0.6, tendon));' : ''}
      transformed = bendPoint(transformed);`);
}

const _axis = new Vector3();
/** The same turn on the CPU, for a marker that rides on the moving part. */
export function bendVector(v, weights) {
  [0, 1].forEach((joint) => {
    const angle = BEND.uBendAngle.value[joint] * weights[joint];
    if (!angle) return;
    const pivot = BEND.uBendPivot.value[joint];
    v.sub(pivot).applyAxisAngle(_axis.copy(BEND.uBendAxis.value[joint]).normalize(), angle).add(pivot);
  });
  return v;
}
