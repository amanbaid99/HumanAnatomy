/**
 * The movement controls: play, pause and drag a muscle's movement, shown on
 * the body itself by motion/rig.js.
 */
import { MOVEMENTS, movementOf } from './motion/rig.js?v=motion-2';

const UP = 1500, HOLD = 350, DOWN = 2000;          // one repetition, in milliseconds
const ease = (k) => (1 - Math.cos(Math.PI * k)) / 2;

/**
 * @param rig       from createRig
 * @param onEngage  the body is about to leave its resting position
 * @param onPose    it has moved; called with 0 (start) to 1 (finish)
 * @param onRelease it is back at rest
 * @param onChange  playing, paused or switched, for buttons elsewhere
 */
export function createMovementController({ rig, onEngage, onPose, onRelease, onChange = () => {} }) {
  const $ = (selector) => document.querySelector(selector);
  const pane = $('#motion-pane'), button = $('#motion-play'), slider = $('#motion-progress'), phase = $('#motion-phase');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let rec = null, id = null, progress = 0, frame = 0;

  const playing = () => pane.dataset.playing === 'true';

  function draw(value) {
    progress = Math.max(0, Math.min(100, value));
    if (rig.active?.id !== id || rig.active.side !== rec.side) {
      rig.prepare(id, rec.side);
      onEngage(MOVEMENTS[id], rec.side);
    }
    rig.pose(progress / 100);
    onPose(progress / 100);
    slider.value = String(Math.round(progress));
    slider.setAttribute('aria-valuetext', `${Math.round(progress)}% from ${MOVEMENTS[id].from.toLowerCase()} to ${MOVEMENTS[id].to.toLowerCase()}`);
  }
  function label() {
    const verb = still.matches ? (progress === 100 ? 'Show the start' : 'Show the finish') : playing() ? 'Pause' : 'Play the movement';
    button.textContent = verb;
    button.setAttribute('aria-pressed', String(playing()));
    if (!playing()) phase.textContent = 'Or drag the slider to move it yourself.';
    onChange();
  }
  function pause() {
    cancelAnimationFrame(frame);
    frame = 0;
    pane.dataset.playing = 'false';
    label();
  }
  function play() {
    if (!id) return;
    if (still.matches) { draw(progress === 100 ? 0 : 100); label(); return; }
    pane.dataset.playing = 'true';
    label();
    // Pick up from wherever the slider was left, on the way to the finish.
    const began = performance.now() - UP * Math.acos(1 - progress / 50) / Math.PI;
    const own = movementOf(rec.id) === id;
    const tick = (now) => {
      const t = Math.max(0, now - began) % (UP + HOLD + DOWN + HOLD);
      const lifting = t < UP + HOLD;
      draw(100 * (t < UP ? ease(t / UP) : lifting ? 1 : t < UP + HOLD + DOWN ? 1 - ease((t - UP - HOLD) / DOWN) : 0));
      const text = !own ? '' : lifting ? `${rec.name} shortens to make the movement.` : `${rec.name} lengthens as it controls the return.`;
      if (phase.textContent !== text) phase.textContent = text;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  }
  /** Back to the resting position, ready to play again. */
  function reset() {
    if (rig.active) { rig.release(); onRelease(); }
    progress = 0;
    slider.value = '0';
    pause();
  }
  function describe() {
    const movement = MOVEMENTS[id];
    $('#motion-title').textContent = movement.title;
    $('#motion-role').textContent = rec.id === 'achilles-tendon' && movementOf(rec.id) === id
      ? 'The Achilles tendon carries the pull of the calf muscles to the heel. It does not contract itself.'
      : movementOf(rec.id) === id ? `${rec.name} helps ${movement.does}.` : `This joint movement: ${movement.does}.`;
    $('#motion-everyday').textContent = movement.everyday;
    $('#motion-from').textContent = movement.from;
    $('#motion-to').textContent = movement.to;
  }

  button.addEventListener('click', () => (playing() ? pause() : play()));
  slider.addEventListener('input', () => { if (id) { pause(); draw(Number(slider.value)); label(); } });
  still.addEventListener('change', pause);

  return {
    play, reset, refresh: onChange,
    /** A muscle was selected: offer the movement it is best known for. */
    update(record) {
      rec = record;
      id = null;
      reset();
      id = rec.side ? movementOf(rec.id) : null;
      pane.hidden = !id;
      $('#peek-motion').hidden = !id;
      if (id) { describe(); label(); }
    },
    /** Play a particular movement, such as the one an exercise uses. */
    demonstrate(movement) {
      if (playing() && id === movement) { pause(); return; }
      if (id !== movement) { reset(); id = movement; pane.hidden = false; describe(); }
      play();
    },
    reveal() { pane.scrollIntoView({ block: 'start', behavior: still.matches ? 'auto' : 'smooth' }); },
    get playing() { return playing() ? id : null; },
  };
}
