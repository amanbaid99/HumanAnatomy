/**
 * Moves the anatomy itself: which joint, how far, and what goes with it.
 *
 * Joint centres and axes were measured from the bones in the model (the hip and
 * shoulder by fitting a sphere to the ball of the joint). They are for the right
 * side, in metres, with x to the body's right, y up and z forward; the left side
 * is their mirror image.
 */
import { BufferAttribute, Vector3 } from '../../vendor/three.module.min.js';
import { BEND, bendVector } from './bend.js?v=motion-1';

const HAND = /hand|scaphoid|lunate|triquetr|pisiform|trapezi|trapezoid|capitate|hamate/;
const FOOT = /foot|talus|calcaneus|navicular|cuneiform|cuboid/;

const smooth = (from, to, v) => { const t = Math.min(1, Math.max(0, (v - from) / (to - from))); return t * t * (3 - 2 * t); };
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function fromSegment(p, a, b) {
  const ab = b.map((v, i) => v - a[i]);
  const t = Math.min(1, Math.max(0, ab.reduce((s, v, i) => s + v * (p[i] - a[i]), 0) / ab.reduce((s, v) => s + v * v, 0)));
  return distance(p, a.map((v, i) => v + ab[i] * t));
}

const SHOULDER = [0.1715, 1.4223, -0.0281];
const ELBOW = [0.2222, 1.1300, -0.0360];
const WRIST = [0.2680, 0.8820, 0.0160];
const HIP = [0.0859, 0.8852, -0.0051];
const KNEE = [0.0765, 0.4660, -0.0300];
const ANKLE = [0.0785, 0.0660, -0.0420];

const ARM = { of: ['arm', 'forearm'] };
const LEG = { of: ['lowerleg'] };
const QUADS = ['rectus-femoris', 'vastus-lateralis', 'vastus-medialis', 'vastus-intermedius'];
const HAMSTRINGS = ['biceps-femoris-long', 'biceps-femoris-short', 'semitendinosus', 'semimembranosus'];
const HAND_MUSCLES = ['thenar', 'hypothenar', 'interossei'];
const FOOT_MUSCLES = ['extensor-digitorum-brevis', 'abductor-hallucis'];

/**
 * A joint: where it turns, which bones it carries, and how each muscle hands
 * over from the still side to the moving side. `along` is the direction of the
 * limb, and a pair of distances says where along it a muscle starts and
 * finishes going with the moving part. Muscles fanned across the trunk go by
 * how near they are to the bone they pull on instead.
 */
const JOINTS = {
  elbow: {
    pivot: ELBOW, along: [0.171, -0.985, -0.027],
    bones: (n) => (/^(radius|ulna)/.test(n) || HAND.test(n) ? 1 : 0),
    muscle: (m, s) => (['biceps-long', 'biceps-short', 'brachialis'].includes(m.id) ? smooth(-0.02, 0.035, s)
      : /^triceps/.test(m.id) ? smooth(-0.045, -0.005, s)
      : m.id === 'brachioradialis' ? smooth(-0.05, 0.04, s)
      : m.group === 'forearm' || m.id === 'anconeus' ? smooth(-0.04, 0.02, s) : 0),
  },
  wrist: {
    pivot: WRIST, along: [0.15, -0.97, 0.19],
    bones: (n) => (HAND.test(n) ? 1 : 0),
    muscle: (m, s) => (HAND_MUSCLES.includes(m.id) ? 1 : m.group === 'forearm' ? smooth(-0.03, 0.02, s) : 0),
  },
  // The radius turns about a line from its own head to the end of the ulna.
  forearm: {
    pivot: [0.2450, 1.1192, -0.0300], along: [0.034, -0.982, 0.184],
    bones: (n) => (/^radius/.test(n) || HAND.test(n) ? 1 : 0),
    muscle: (m, s) => (HAND_MUSCLES.includes(m.id) ? 1 : m.group === 'forearm' ? smooth(0, 0.22, s) : 0),
  },
  shoulder: {
    pivot: SHOULDER, along: [0.171, -0.985, -0.027],
    bones: (n) => (/^(humerus|radius|ulna)/.test(n) || HAND.test(n) ? 1 : 0),
    muscle: (m, s, p) => {
      if (['biceps-long', 'biceps-short', 'coracobrachialis', 'triceps-long'].includes(m.id)) return smooth(-0.01, 0.08, s);
      if (/^deltoid/.test(m.id)) return smooth(-0.05, 0.075, s);
      if (ARM.of.includes(m.group)) return 1;
      if (m.id === 'pectoralis-major') return 1 - smooth(0.018, 0.1, fromSegment(p, SHOULDER, [0.193, 1.3, -0.031]));
      if (m.id === 'latissimus-dorsi' || m.id === 'teres-major') return 1 - smooth(0.02, 0.13, distance(p, m.insertionPoint));
      if (['supraspinatus', 'infraspinatus', 'teres-minor', 'subscapularis'].includes(m.id)) return 1 - smooth(0.012, 0.07, distance(p, m.insertionPoint));
      return 0;
    },
  },
  hip: {
    pivot: HIP, along: [0, -1, 0],
    bones: (n) => (/^(femur|patella|tibia|fibula)/.test(n) || FOOT.test(n) ? 1 : 0),
    muscle: (m, s, p) => {
      if (LEG.of.includes(m.group)) return 1;
      if (HAMSTRINGS.includes(m.id)) return smooth(0.045, 0.15, s);
      if (['adductor-magnus', 'gracilis'].includes(m.id)) return smooth(0.03, 0.15, s);
      if (['adductor-longus', 'pectineus'].includes(m.id)) return smooth(0.01, 0.1, s);
      if (m.group === 'thigh') return smooth(-0.03, 0.08, s);
      if (m.id === 'gluteus-maximus') return smooth(-0.06, 0.1, s);
      if (['psoas-major', 'iliacus'].includes(m.id)) return smooth(-0.02, 0.06, s);
      if (['tensor-fasciae-latae', 'iliotibial-band'].includes(m.id)) return smooth(-0.05, 0.09, s);
      if (['gluteus-medius', 'gluteus-minimus'].includes(m.id)) return smooth(-0.075, 0.005, s);
      if (m.group === 'hip') return 1 - smooth(0.012, 0.08, distance(p, m.insertionPoint));
      return 0;
    },
  },
  knee: {
    pivot: KNEE, along: [0, -1, 0],
    // The kneecap rides in the quadriceps tendon, half way between the two bones.
    bones: (n) => (/^(tibia|fibula)/.test(n) || FOOT.test(n) ? 1 : /^patella/.test(n) ? 0.55 : 0),
    muscle: (m, s) => (QUADS.includes(m.id) ? smooth(-0.06, 0.05, s)
      : LEG.of.includes(m.group) ? smooth(-0.04, 0.03, s)
      : m.group === 'thigh' || m.id === 'iliotibial-band' ? smooth(-0.035, 0.035, s) : 0),
  },
  ankle: {
    pivot: ANKLE, along: [0, -1, 0],
    bones: (n) => (FOOT.test(n) ? 1 : 0),
    muscle: (m, s) => (FOOT_MUSCLES.includes(m.id) ? 1 : LEG.of.includes(m.group) ? smooth(-0.03, 0.02, s) : 0),
  },
};

const ELBOW_AXIS = [0.989, 0.088, -0.116];
const ANKLE_AXIS = [0.857, -0.362, -0.365];
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
const turn = (joint, axis, from, to = from) => ({ joint, axis, from, to });

/**
 * Each movement turns one joint, or two when the second one makes the first
 * easier to see. `far` is the joint further down the limb. Angles in degrees.
 * `look` is the camera: what to centre on, how much height to show, and how far
 * round from the front to stand.
 */
export const MOVEMENTS = {
  elbowFlexion: { title: 'Elbow flexion', does: 'bend the elbow, bringing the hand toward the shoulder', everyday: 'Lifting a cup to your mouth.', from: 'Arm straight', to: 'Elbow bent', far: turn('elbow', ELBOW_AXIS, 0, -128), look: { at: [0.2, 1.2, 0.08], tall: 0.78, round: 1.0 } },
  elbowExtension: { title: 'Elbow extension', does: 'straighten the elbow', everyday: 'Pushing a heavy door open.', from: 'Elbow bent', to: 'Arm straight', far: turn('elbow', ELBOW_AXIS, -118, 0), look: { at: [0.2, 1.2, 0.05], tall: 0.78, round: 1.95 } },
  wristFlexion: { title: 'Wrist flexion', does: 'bend the wrist toward the palm', everyday: 'Curling your hand around a heavy bag.', from: 'Hand tipped back', to: 'Palm curled toward the forearm', far: turn('wrist', X, 45, -60), near: turn('elbow', ELBOW_AXIS, -80), look: { at: [0.22, 1.13, 0.17], tall: 0.5, round: 1.1 } },
  wristExtension: { title: 'Wrist extension', does: 'bend the wrist back', everyday: 'Holding your hands ready over a keyboard.', from: 'Hand curled forward', to: 'Hand bent back', far: turn('wrist', X, -50, 50), near: turn('elbow', ELBOW_AXIS, -80), look: { at: [0.22, 1.13, 0.17], tall: 0.5, round: 1.3 } },
  pronation: { title: 'Forearm pronation', does: 'turn the forearm so the palm faces down', everyday: 'Pouring from a jug, or resting your palms on a table.', from: 'Palm up', to: 'Palm down', far: turn('forearm', [0.034, -0.982, 0.184], 0, 145), near: turn('elbow', ELBOW_AXIS, -85), look: { at: [0.22, 1.13, 0.17], tall: 0.52, round: 0.75 } },
  supination: { title: 'Forearm supination', does: 'turn the forearm so the palm faces up', everyday: 'Holding out your hand for change.', from: 'Palm down', to: 'Palm up', far: turn('forearm', [0.034, -0.982, 0.184], 145, 0), near: turn('elbow', ELBOW_AXIS, -85), look: { at: [0.22, 1.13, 0.17], tall: 0.52, round: 0.75 } },
  shoulderAbduction: { title: 'Shoulder abduction', does: 'raise the arm away from the body', everyday: 'Reaching out sideways to a shelf.', from: 'Arm by the side', to: 'Arm out to the side', near: turn('shoulder', Z, 0, 64), look: { at: [0.28, 1.2, 0], tall: 1.0, round: 0.3 } },
  shoulderAdduction: { title: 'Shoulder adduction', does: 'pull the arm down to the side', everyday: 'Pulling yourself up to a bar.', from: 'Arm out to the side', to: 'Arm by the side', near: turn('shoulder', Z, 70, 0), look: { at: [0.28, 1.2, 0], tall: 1.0, round: 2.8 } },
  shoulderFlexion: { title: 'Shoulder flexion', does: 'raise the arm in front of the body', everyday: 'Reaching forward to a cupboard.', from: 'Arm by the side', to: 'Arm raised in front', near: turn('shoulder', X, 0, -95), look: { at: [0.15, 1.25, 0.18], tall: 1.0, round: 1.05 } },
  shoulderExtension: { title: 'Shoulder extension', does: 'pull the arm back from in front', everyday: 'Rowing, or starting a lawnmower.', from: 'Arm raised in front', to: 'Arm pulled back', near: turn('shoulder', X, -80, 30), look: { at: [0.15, 1.25, 0.1], tall: 1.05, round: 2.0 } },
  horizontalAdduction: { title: 'Horizontal adduction', does: 'sweep the arm across the chest', everyday: 'Hugging someone, or pushing up from the floor.', from: 'Arm out to the side', to: 'Arm across the chest', far: turn('shoulder', Z, 72), near: turn('shoulder', Y, 6, -78), look: { at: [0.2, 1.3, 0.15], tall: 0.95, round: 0.3 } },
  horizontalAbduction: { title: 'Horizontal abduction', does: 'draw the arm back from in front of the chest', everyday: 'Pulling open a pair of curtains.', from: 'Arm in front of the chest', to: 'Arm drawn back to the side', far: turn('shoulder', Z, 72), near: turn('shoulder', Y, -72, 10), look: { at: [0.2, 1.28, 0.05], tall: 0.95, round: 2.5 } },
  externalRotation: { title: 'Shoulder external rotation', does: 'turn the upper arm outward', everyday: 'Winding up to throw.', from: 'Forearm across the body', to: 'Forearm turned out', far: turn('elbow', ELBOW_AXIS, -88), near: turn('shoulder', Y, -45, 45), look: { at: [0.18, 1.25, 0.1], tall: 0.75, round: 2.45 } },
  internalRotation: { title: 'Shoulder internal rotation', does: 'turn the upper arm inward', everyday: 'Tucking in your shirt.', from: 'Forearm turned out', to: 'Forearm across the body', far: turn('elbow', ELBOW_AXIS, -88), near: turn('shoulder', Y, 45, -45), look: { at: [0.18, 1.25, 0.1], tall: 0.75, round: 0.6 } },
  hipFlexion: { title: 'Hip flexion', does: 'lift the thigh toward the trunk', everyday: 'Stepping up onto a stair.', from: 'Standing', to: 'Knee lifted in front', far: turn('knee', X, 0, 85), near: turn('hip', X, 0, -85), look: { at: [0.08, 0.75, 0.12], tall: 1.25, round: 1.0 } },
  hipExtension: { title: 'Hip extension', does: 'drive the thigh back behind the body', everyday: 'Standing up from a chair, or climbing.', from: 'Thigh forward', to: 'Thigh behind the body', far: turn('knee', X, 35, 10), near: turn('hip', X, -55, 14), look: { at: [0.06, 0.68, 0.05], tall: 1.3, round: 2.05 } },
  hipAbduction: { title: 'Hip abduction', does: 'move the leg out to the side, and keep the pelvis level when you stand on one leg', everyday: 'Stepping sideways out of a car.', from: 'Legs together', to: 'Leg out to the side', near: turn('hip', Z, 0, 38), look: { at: [0.16, 0.62, 0], tall: 1.4, round: 2.7 } },
  hipAdduction: { title: 'Hip adduction', does: 'draw the leg in toward the other one', everyday: 'Gripping a horse, or stopping a ball with the inside of your foot.', from: 'Leg out to the side', to: 'Legs together', near: turn('hip', Z, 36, 0), look: { at: [0.16, 0.62, 0], tall: 1.4, round: 0.3 } },
  hipExternalRotation: { title: 'Hip external rotation', does: 'turn the thigh outward', everyday: 'Sitting with one ankle on the other knee.', from: 'Thigh turned in', to: 'Thigh turned out', far: turn('knee', X, 85), near: turn('hip', Y, -20, 40), look: { at: [0.06, 0.7, -0.05], tall: 1.0, round: 2.6 } },
  kneeExtension: { title: 'Knee extension', does: 'straighten the knee', everyday: 'Standing up, or kicking a ball.', from: 'Knee bent, as if seated', to: 'Leg straight', far: turn('knee', X, 88, 4), near: turn('hip', X, -80), look: { at: [0.08, 0.75, 0.3], tall: 1.05, round: 1.05 } },
  kneeFlexion: { title: 'Knee flexion', does: 'bend the knee, bringing the heel toward the seat', everyday: 'Swinging your leg through as you run.', from: 'Leg straight', to: 'Heel toward the seat', far: turn('knee', X, 0, 112), look: { at: [0.07, 0.5, -0.12], tall: 1.05, round: 2.1 } },
  plantarflexion: { title: 'Plantarflexion', does: 'point the foot down', everyday: 'Rising onto your tiptoes.', from: 'Foot flat', to: 'Toes pointed down', far: turn('ankle', ANKLE_AXIS, -8, 42), floor: false, look: { at: [0.08, 0.24, 0], tall: 0.62, round: 2.0 } },
  dorsiflexion: { title: 'Dorsiflexion', does: 'lift the front of the foot', everyday: 'Clearing the ground with your toes as you walk.', from: 'Toes pointed down', to: 'Toes lifted', far: turn('ankle', ANKLE_AXIS, 30, -20), floor: false, look: { at: [0.08, 0.24, 0], tall: 0.62, round: 0.95 } },
  eversion: { title: 'Ankle eversion', does: 'turn the sole of the foot outward', everyday: 'Staying steady on uneven ground.', from: 'Sole level', to: 'Sole turned outward', far: turn('ankle', Z, -6, 24), floor: false, look: { at: [0.08, 0.24, 0], tall: 0.62, round: 0.75 } },
};

/** The movement each muscle is best known for. The rest have none to show yet. */
const LEADS = {
  elbowFlexion: ['biceps-long', 'biceps-short', 'brachialis', 'brachioradialis'],
  elbowExtension: ['triceps-long', 'triceps-lateral', 'triceps-medial', 'anconeus'],
  wristFlexion: ['flexor-carpi-radialis', 'palmaris-longus', 'flexor-carpi-ulnaris', 'flexor-digitorum-superficialis'],
  wristExtension: ['extensor-carpi-radialis', 'extensor-digitorum', 'extensor-carpi-ulnaris'],
  pronation: ['pronator-teres'],
  supination: ['supinator'],
  shoulderAbduction: ['deltoid-lateral', 'supraspinatus'],
  shoulderAdduction: ['latissimus-dorsi', 'teres-major'],
  shoulderFlexion: ['deltoid-anterior', 'coracobrachialis'],
  horizontalAdduction: ['pectoralis-major'],
  horizontalAbduction: ['deltoid-posterior'],
  externalRotation: ['infraspinatus', 'teres-minor'],
  internalRotation: ['subscapularis'],
  hipFlexion: ['iliacus', 'psoas-major', 'sartorius'],
  hipExtension: ['gluteus-maximus'],
  hipAbduction: ['gluteus-medius', 'gluteus-minimus', 'tensor-fasciae-latae'],
  hipAdduction: ['adductor-longus', 'adductor-magnus', 'gracilis', 'pectineus'],
  hipExternalRotation: ['piriformis', 'obturator-internus', 'quadratus-femoris'],
  kneeExtension: ['rectus-femoris', 'vastus-lateralis', 'vastus-medialis', 'vastus-intermedius'],
  kneeFlexion: ['biceps-femoris-long', 'biceps-femoris-short', 'semitendinosus', 'semimembranosus'],
  plantarflexion: ['gastrocnemius-medial', 'gastrocnemius-lateral', 'soleus', 'achilles-tendon', 'tibialis-posterior', 'flexor-hallucis-longus'],
  dorsiflexion: ['tibialis-anterior', 'extensor-digitorum-longus'],
  eversion: ['peroneus-longus'],
};
export const movementOf = (muscle) => Object.keys(LEADS).find((id) => LEADS[id].includes(muscle)) || null;

const RADIANS = Math.PI / 180;
const mirrored = (v, flip) => (flip ? [-v[0], v[1], v[2]] : v);

export function createRig({ records, skeleton }) {
  let current = null;
  let bent = [];

  /** Load the weights for one movement on one side. Costs a few milliseconds. */
  function prepare(id, side) {
    if (current?.id === id && current.side === side) return current;
    release();
    const movement = MOVEMENTS[id];
    const flip = side === 'left';
    const joints = [movement.far, movement.near].map((part) => part && { ...part, ...JOINTS[part.joint] });
    joints.forEach((joint, i) => {
      if (!joint) return;
      BEND.uBendPivot.value[i].set(...mirrored(joint.pivot, flip));
      // Mirroring a turn keeps its angle but reverses the axis across the mirror.
      const [x, y, z] = joint.axis;
      BEND.uBendAxis.value[i].set(x, flip ? -y : y, flip ? -z : z).normalize();
    });

    const weigh = (geometry, weight) => {
      const position = geometry.getAttribute('position');
      const bend = new Float32Array(position.count * 2);
      let any = false;
      for (let v = 0; v < position.count; v++) {
        const p = [flip ? -position.getX(v) : position.getX(v), position.getY(v), position.getZ(v)];
        joints.forEach((joint, i) => {
          const w = joint ? weight(joint, p) : 0;
          bend[v * 2 + i] = w;
          any ||= w > 0;
        });
      }
      if (any) geometry.setAttribute('bend', new BufferAttribute(bend, 2));
      return any;
    };
    const claim = (mesh, moved) => {
      if (!moved) return;
      // Its resting bounds no longer say where it is drawn.
      const drawn = [mesh, mesh.userData.boundary].filter(Boolean);
      drawn.forEach((m) => { m.frustumCulled = false; });
      bent.push({ geometry: mesh.geometry, drawn });
    };
    const suffix = flip ? '.l' : '.r';
    skeleton.children.filter((m) => m.geometry && m.name.endsWith(suffix)).forEach((mesh) => {
      claim(mesh, weigh(mesh.geometry, (joint) => joint.bones(mesh.name)));
    });
    records.filter((r) => r.side === side).forEach((rec) => {
      const muscle = { id: rec.id, group: rec.group, insertionPoint: mirrored(rec.insertionPoint, flip) };
      claim(rec.mesh, weigh(rec.mesh.geometry, (joint, p) => {
        const s = joint.along.reduce((sum, v, i) => sum + v * (p[i] - joint.pivot[i]), 0);
        return joint.muscle(muscle, s, p);
      }));
    });
    current = { id, side, movement, joints, riding: new Map() };
    return current;
  }

  /** Put the limb `t` of the way (0 to 1) through the prepared movement. */
  function pose(t) {
    if (!current) return;
    current.joints.forEach((joint, i) => {
      BEND.uBendAngle.value[i] = joint ? (joint.from + (joint.to - joint.from) * t) * RADIANS : 0;
    });
  }

  /** Where a point of a muscle has got to, for a marker sitting on it. */
  function follow(rec, point, out = new Vector3()) {
    out.set(...point);
    if (!current || rec.side !== current.side) return out;
    const bend = rec.mesh.geometry.getAttribute('bend');
    if (!bend) return out;
    if (!current.riding.has(point)) {
      const position = rec.mesh.geometry.getAttribute('position');
      let best = Infinity, at = 0;
      for (let v = 0; v < position.count; v++) {
        const d = (position.getX(v) - point[0]) ** 2 + (position.getY(v) - point[1]) ** 2 + (position.getZ(v) - point[2]) ** 2;
        if (d < best) { best = d; at = v; }
      }
      current.riding.set(point, [bend.getX(at), bend.getY(at)]);
    }
    return bendVector(out, current.riding.get(point));
  }

  /**
   * Run `test` with every bent part where it is drawn. The graphics card does
   * the bending, so without this a tap would land on where a limb used to be.
   */
  function whilePosed(test) {
    if (!current) return test();
    const v = new Vector3();
    const rest = bent.map(({ geometry }) => {
      const { boundingSphere, boundingBox } = geometry;
      const position = geometry.getAttribute('position'), bend = geometry.getAttribute('bend');
      const posed = new Float32Array(position.count * 3);
      for (let i = 0; i < position.count; i++) bendVector(v.fromBufferAttribute(position, i), [bend.getX(i), bend.getY(i)]).toArray(posed, i * 3);
      geometry.setAttribute('position', new BufferAttribute(posed, 3));
      geometry.boundingSphere = geometry.boundingBox = null;
      return { geometry, position, boundingSphere, boundingBox };
    });
    try { return test(); } finally {
      rest.forEach(({ geometry, position, boundingSphere, boundingBox }) => {
        geometry.setAttribute('position', position);
        Object.assign(geometry, { boundingSphere, boundingBox });
      });
    }
  }

  /** Back to the anatomical position, with nothing left bent. */
  function release() {
    BEND.uBendAngle.value.fill(0);
    bent.forEach(({ geometry, drawn }) => {
      geometry.deleteAttribute('bend');
      drawn.forEach((m) => { m.frustumCulled = true; });
    });
    bent = [];
    current = null;
  }

  return { prepare, pose, follow, whilePosed, release, get active() { return current; } };
}
