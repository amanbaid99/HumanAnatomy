/**
 * Bending the anatomy at its joints, on the graphics card.
 *
 * Every vertex carries three weights, one for each joint of a limb: 0 stays
 * with the body, 1 goes with the moving part. A vertex turns about the joint by
 * its weight times the joint's angle, so it keeps its distance from the joint
 * and a bent limb keeps its thickness instead of pinching. Meshes without
 * weights read as 0 and are untouched.
 *
 * The far joint turns first, then the middle one, then the near one carries the
 * result, which is what lets a knee stay bent while the hip lifts it.
 *
 * A joint can be a row of joints that turn together, like the knuckles: then a
 * vertex also carries how far its own joint is from the shared pivot, and turns
 * about its own. Meshes without that read as no distance.
 */
import { Vector3 } from '../../vendor/three.module.min.js';

export const JOINT_COUNT = 3;
const SLOTS = [0, 1, 2];

// Shared by every material, so one write moves bone, muscle and outline alike.
export const BEND = {
  uBendPivot: { value: SLOTS.map(() => new Vector3()) },
  uBendAxis: { value: SLOTS.map(() => new Vector3(1, 0, 0)) },
  uBendAngle: { value: SLOTS.map(() => 0) },
};

const DECLARATIONS = `
  attribute vec3 bend; attribute vec3 bendShift0; attribute vec3 bendShift1; attribute vec3 bendShift2;
  uniform vec3 uBendPivot[3]; uniform vec3 uBendAxis[3]; uniform float uBendAngle[3];
  vec3 turnAbout(vec3 v, vec3 axis, float angle) {
    float s = sin(angle), c = cos(angle);
    return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
  }
  vec3 bendPoint(vec3 p) {
    vec3 o = uBendPivot[0] + bendShift0;
    p = o + turnAbout(p - o, uBendAxis[0], uBendAngle[0] * bend.x);
    o = uBendPivot[1] + bendShift1;
    p = o + turnAbout(p - o, uBendAxis[1], uBendAngle[1] * bend.y);
    o = uBendPivot[2] + bendShift2;
    return o + turnAbout(p - o, uBendAxis[2], uBendAngle[2] * bend.z);
  }
  vec3 bendNormal(vec3 n) {
    n = turnAbout(n, uBendAxis[0], uBendAngle[0] * bend.x);
    n = turnAbout(n, uBendAxis[1], uBendAngle[1] * bend.y);
    return turnAbout(n, uBendAxis[2], uBendAngle[2] * bend.z);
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

const _axis = new Vector3(), _pivot = new Vector3();
/** The same turn on the CPU, for a marker that rides on the moving part. */
export function bendVector(v, weights, shifts = null) {
  SLOTS.forEach((joint) => {
    const angle = BEND.uBendAngle.value[joint] * weights[joint];
    if (!angle) return;
    _pivot.copy(BEND.uBendPivot.value[joint]);
    if (shifts) _pivot.add(shifts[joint]);
    v.sub(_pivot).applyAxisAngle(_axis.copy(BEND.uBendAxis.value[joint]).normalize(), angle).add(_pivot);
  });
  return v;
}
