/**
 * Muscle search.
 *
 * People arrive with the names used in a gym or a clinic ("lats", "quads",
 * "ITB"), not the ones printed in an atlas, so those are matched as well.
 */

const EVERYDAY_NAMES = {
  'abs': ['rectus-abdominis', 'external-oblique', 'internal-oblique', 'transversus-abdominis'],
  'six pack': ['rectus-abdominis'],
  'core': ['rectus-abdominis', 'transversus-abdominis', 'external-oblique', 'internal-oblique', 'multifidus', 'erector-spinae'],
  'pecs': ['pectoralis-major', 'pectoralis-minor'],
  'lats': ['latissimus-dorsi'],
  'wings': ['latissimus-dorsi'],
  'traps': ['trapezius-upper', 'trapezius-middle', 'trapezius-lower'],
  'delts': ['deltoid-anterior', 'deltoid-lateral', 'deltoid-posterior'],
  'front delts': ['deltoid-anterior'],
  'side delts': ['deltoid-lateral'],
  'rear delts': ['deltoid-posterior'],
  'boxers muscle': ['serratus-anterior'],
  'upper back': ['trapezius-upper', 'trapezius-middle', 'rhomboid-major', 'rhomboid-minor'],
  'lower back': ['erector-spinae', 'multifidus', 'quadratus-lumborum'],
  'ql': ['quadratus-lumborum'],
  'scm': ['sternocleidomastoid'],
  'glutes': ['gluteus-maximus', 'gluteus-medius', 'gluteus-minimus'],
  'butt': ['gluteus-maximus', 'gluteus-medius', 'gluteus-minimus'],
  'hip flexors': ['iliacus', 'psoas-major', 'rectus-femoris'],
  'iliopsoas': ['iliacus', 'psoas-major'],
  'quads': ['rectus-femoris', 'vastus-lateralis', 'vastus-medialis', 'vastus-intermedius'],
  'vmo': ['vastus-medialis'],
  'hams': ['biceps-femoris-long', 'biceps-femoris-short', 'semitendinosus', 'semimembranosus'],
  'groin': ['adductor-longus', 'adductor-magnus', 'gracilis', 'pectineus'],
  'inner thigh': ['adductor-longus', 'adductor-magnus', 'gracilis', 'pectineus'],
  'outer thigh': ['vastus-lateralis', 'iliotibial-band', 'tensor-fasciae-latae'],
  'it band': ['iliotibial-band'],
  'itb': ['iliotibial-band'],
  'tfl': ['tensor-fasciae-latae'],
  'calves': ['gastrocnemius-medial', 'gastrocnemius-lateral', 'soleus'],
  'fibularis longus': ['peroneus-longus'],
  'peroneals': ['peroneus-longus'],
  'thumb': ['thenar'],
  'little finger': ['hypothenar'],
  'big toe': ['flexor-hallucis-longus', 'abductor-hallucis'],
};

const tidy = (text) => text.toLowerCase().replace(/['’]/g, '').replace(/[\s,.-]+/g, ' ').trim();
/** "obliques" should find "oblique"; "soleus" and "biceps" keep their s. */
const singular = (q) => (q.length > 3 && /[^sui]s$/.test(q) && !q.endsWith('ceps') ? q.slice(0, -1) : q);

/**
 * The best matches for what someone typed, best first, one per muscle rather
 * than one per side.
 */
export function searchMuscles(records, typed, limit = 10) {
  const q = tidy(typed);
  if (q.length < 2) return [];
  const one = singular(q);
  const everyday = Object.entries(EVERYDAY_NAMES);
  const exact = new Map();
  const partial = new Map();
  for (const [name, ids] of everyday) {
    const into = name === q || singular(name) === one ? exact : name.startsWith(q) ? partial : null;
    ids.forEach((id, order) => { if (into && !into.has(id)) into.set(id, order); });
  }

  const seen = new Set();
  const ranked = [];
  for (const rec of records) {
    if (seen.has(rec.id)) continue;
    seen.add(rec.id);
    const name = tidy(rec.name);
    const region = tidy(rec.region);
    const words = `${name} ${region}`;
    // A muscle's name is a better match than a mention in another muscle's action.
    const rank = name === q ? 0
      : exact.has(rec.id) ? 1 + exact.get(rec.id) / 100
      : name.startsWith(one) ? 2
      : partial.has(rec.id) ? 3 + partial.get(rec.id) / 100
      : name.includes(one) ? 4
      : region.includes(one) ? 5
      : q.split(' ').every((word) => words.includes(singular(word))) ? 6
      : tidy(rec.fn).includes(one) ? 7
      : Infinity;
    if (rank < Infinity) ranked.push({ rec, rank });
  }
  // "lats" means one muscle; the other names containing "lat" are only noise.
  const wanted = exact.size ? ranked.filter(({ rank }) => rank < 2) : ranked;
  return wanted.sort((a, b) => a.rank - b.rank).slice(0, limit).map(({ rec }) => rec);
}
