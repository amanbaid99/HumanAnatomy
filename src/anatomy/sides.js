/**
 * The side of the body, front or back, a muscle is framed from.
 *
 * Usually that is the half of the body its middle lies in. The arms hang a
 * little behind the midline and the forearms are turned palm-in, though, so for
 * these the middle points at the wrong side. tools/muscle-sides.mjs measures
 * this against the meshes.
 */
const SEEN_FROM = {
  front: ['deltoid-anterior', 'deltoid-lateral', 'coracobrachialis', 'subscapularis', 'serratus-anterior',
    'biceps-long', 'biceps-short', 'brachialis', 'brachioradialis', 'pronator-teres', 'longus-colli', 'omohyoid',
    'psoas-major', 'extensor-digitorum-longus', 'peroneus-longus'],
  back: ['extensor-digitorum', 'interossei', 'flexor-hallucis-longus'],
};
export function seenFrom(id, centreZ) {
  if (SEEN_FROM.front.includes(id)) return 'front';
  if (SEEN_FROM.back.includes(id)) return 'back';
  return centreZ >= 0 ? 'front' : 'back';
}
