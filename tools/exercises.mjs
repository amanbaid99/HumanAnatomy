// Checks the exercise catalogue: every id is real, every muscle has an answer,
// and every entry is complete. Needs no browser.
import assert from 'node:assert/strict';
import { MUSCLES } from '../src/anatomy/muscles.js';
import { EXERCISES, EXERCISE_NOTES, exercisesFor } from '../src/exercises.js';

const ids = new Set(MUSCLES.map((m) => m.id));
const source = (await import('node:fs')).readFileSync(new URL('../src/motion/rig.js', import.meta.url), 'utf8');
const movements = new Set([...source.matchAll(/^ {2}(\w+): \{ title: /gm)].map((m) => m[1]));
assert.ok(movements.size > 20, 'movements are found in rig.js');
assert.equal(new Set(EXERCISES.map((e) => e.id)).size, EXERCISES.length, 'exercise ids are unique');
for (const e of EXERCISES) {
  assert.ok(e.name && e.kit && e.watch && e.steps.length === 3, `${e.id} is complete`);
  assert.ok(e.works.length, `${e.id} is chosen for something`);
  for (const m of [...e.works, ...e.also]) assert.ok(ids.has(m), `${e.id} names a real muscle: ${m}`);
  assert.equal(new Set([...e.works, ...e.also]).size, e.works.length + e.also.length, `${e.id} lists each muscle once`);
  assert.ok(!e.movement || movements.has(e.movement), `${e.id} uses a real movement: ${e.movement}`);
}
for (const id of Object.keys(EXERCISE_NOTES)) assert.ok(ids.has(id), `note for a real muscle: ${id}`);
const bare = MUSCLES.filter((m) => { const x = exercisesFor(m.id); return !x.main.length && !x.also.length && !x.note; });
assert.deepEqual(bare.map((m) => m.id), [], 'every muscle has an exercise or a reason it has none');
const led = MUSCLES.filter((m) => exercisesFor(m.id).main.length).length;
console.log(`${EXERCISES.length} exercises checked; ${led} of ${MUSCLES.length} structures have one chosen for them`);
