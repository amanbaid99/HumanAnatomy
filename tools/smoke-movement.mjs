// The movement guide moves the anatomy itself, and exercises explain how to
// train it. MOVE_VIEW=desktop or phone runs one half, so both can run at once.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let passed = 0;
const errors = [];
const check = (name, ok, detail = '') => { assert.ok(ok, `${name} ${detail}`); passed++; console.log(`  PASS  ${name}`); };
const views = process.env.MOVE_VIEW ? [process.env.MOVE_VIEW] : ['desktop', 'phone'];

async function open(options) {
  const page = await browser.newPage({ deviceScaleFactor: 1, colorScheme: 'light', ...options });
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(process.env.URL || 'http://localhost:8123', { timeout: 60000 });
  await page.waitForFunction(() => !document.querySelector('#loading') || document.querySelector('#loading').classList.contains('gone'));
  return page;
}
const choose = async (page, q) => { await page.fill('#search', q); await page.locator('#results .result').first().click(); };
const slide = (page, v) => page.locator('#motion-progress').evaluate((e, value) => { e.value = value; e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
const frames = (page, n = 3) => page.evaluate((count) => new Promise((done) => { const next = () => (count-- ? requestAnimationFrame(next) : done()); next(); }), n);
/** Share of the model view that changes between two moments, in percent. */
async function changed(page, act) {
  const shot = async () => (await page.locator('#scene canvas').screenshot()).toString('base64');
  await frames(page);
  const before = await shot();
  await act();
  await frames(page);
  const after = await shot();
  return page.evaluate(async (pair) => {
    const [a, b] = await Promise.all(pair.map(async (b64) => {
      const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height).data;
    }));
    let n = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) n++;
    return (n / (a.length / 4)) * 100;
  }, [before, after]);
}

try {
  if (views.includes('desktop')) {
    const page = await open({ viewport: { width: 1100, height: 700 }, reducedMotion: 'reduce' });
    // One muscle for each joint and direction the rig can turn.
    for (const [q, title] of [
      ['Biceps brachii, long', 'Elbow flexion'], ['Triceps brachii, long', 'Elbow extension'], ['Flexor carpi radialis', 'Wrist flexion'],
      ['Pronator teres', 'Forearm pronation'], ['Deltoid, lateral', 'Shoulder abduction'], ['Latissimus dorsi', 'Shoulder adduction'],
      ['Pectoralis major', 'Horizontal adduction'], ['Infraspinatus', 'Shoulder external rotation'], ['Gluteus maximus', 'Hip extension'],
      ['Gluteus medius', 'Hip abduction'], ['Iliacus', 'Hip flexion'], ['Rectus femoris', 'Knee extension'],
      ['Semitendinosus', 'Knee flexion'], ['Soleus', 'Plantarflexion'], ['Tibialis anterior', 'Dorsiflexion'],
      ['Trapezius, upper', 'Shoulder blade elevation'], ['Rhomboid major', 'Shoulder blade retraction'], ['Serratus anterior', 'Shoulder blade upward rotation'],
      ['Rectus abdominis', 'Trunk flexion'], ['Quadratus lumborum', 'Side bending'], ['External oblique', 'Trunk rotation, to the other side'],
      ['Splenius capitis', 'Neck extension'], ['Sternocleidomastoid', 'Neck rotation'],
      ['Flexor digitorum superficialis', 'Finger flexion'], ['Interossei', 'Finger abduction'], ['Thenar eminence', 'Opposition'],
      ['Flexor hallucis longus', 'Toe flexion'], ['Extensor digitorum brevis', 'Toe extension'], ['Abductor hallucis', 'Big toe abduction'],
      ['Intercostals', 'Breathing in'], ['Transversus abdominis', 'Breathing out hard'],
    ]) {
      await choose(page, q);
      check(`${q} offers ${title.toLowerCase()}`, await page.isVisible('#motion-pane') && (await page.textContent('#motion-title')) === title);
      await slide(page, 0);
      const share = await changed(page, () => slide(page, 100));
      check(`${title.toLowerCase()} moves the body`, share > 0.7, `${share.toFixed(2)}% of the view changed`);
    }

    await choose(page, 'Biceps brachii, long');
    const text = await page.textContent('#motion-role');
    check('the guide says what the muscle does', text.includes('bend the elbow'));
    await page.locator('#motion-progress').focus();
    await page.keyboard.press('ArrowRight');
    check('the slider works from the keyboard', (await page.inputValue('#motion-progress')) === '1');
    check('the slider describes the position', (await page.locator('#motion-progress').getAttribute('aria-valuetext')).includes('arm straight to elbow bent'));
    await page.click('#motion-play');
    check('reduced motion jumps to the finish instead of playing', (await page.inputValue('#motion-progress')) === '100' && (await page.textContent('#motion-play')) === 'Show the start');

    // The raised forearm is drawn by the graphics card; a tap has to find it there.
    await slide(page, 70);
    await frames(page, 4);
    const ends = await page.evaluate(() => ['#label-insertion', '#scene canvas'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }));
    const [label] = ends;
    await page.mouse.click(label[0] - 40, label[1] - 6);
    await frames(page);
    check('a tap finds a limb where it has moved to', (await page.textContent('#d-region')) === 'Forearm', await page.textContent('#d-name'));
    check('choosing another muscle returns the body to rest', (await page.inputValue('#motion-progress')) === '0');

    await choose(page, 'Soleus');
    await slide(page, 60);
    await page.click('#quiz-start');
    check('starting a quiz puts the body back', (await page.locator('#motion-pane').getAttribute('data-playing')) === 'false' && (await page.inputValue('#motion-progress')) === '0');
    await page.click('#quiz-exit');
    await choose(page, 'Platysma');
    check('a muscle with no movement offers none', await page.isHidden('#motion-pane'));
    check('and says why it has no exercise', (await page.textContent('#exercise-note')).includes('isn’t trained') && await page.isHidden('#exercise-advice'));

    await choose(page, 'Semitendinosus');
    const names = await page.locator('.exercise-name').allTextContents();
    check('exercises are listed for the muscle', names.includes('Romanian deadlift') && names.includes('Leg curl'), names.join());
    const curl = page.locator('.exercise', { hasText: 'Leg curl' });
    await curl.locator('summary').click();
    check('an exercise explains how to do it', (await curl.locator('li').count()) === 3 && (await curl.locator('.exercise-avoid').textContent()).startsWith('Avoid: '));
    await page.locator('.exercise', { hasText: 'Romanian deadlift' }).locator('summary').click();
    await page.locator('.exercise-watch[data-movement="hipExtension"]').first().click();
    check('an exercise shows its own movement', (await page.textContent('#motion-title')) === 'Hip extension' && (await page.inputValue('#motion-progress')) === '100');
    await page.close();

    // Full motion, for the playback itself.
    const live = await open({ viewport: { width: 700, height: 500 }, reducedMotion: 'no-preference' });
    await live.click('#panel-toggle');
    await choose(live, 'Soleus');
    await live.click('#motion-play');
    await live.waitForFunction(() => Number(document.querySelector('#motion-progress').value) > 20);
    check('playing moves through the movement', (await live.textContent('#motion-play')) === 'Pause' && (await live.textContent('#motion-phase')).includes('Soleus'));
    await live.waitForFunction(() => document.querySelector('#motion-phase').textContent.includes('lengthens'));
    check('the return is shown as the muscle lengthening', true);
    await live.waitForFunction(() => document.querySelector('#motion-phase').textContent.includes('shortens'));
    check('it repeats until paused', (await live.locator('#motion-pane').getAttribute('data-playing')) === 'true');
    await live.click('#motion-play');
    const at = await live.inputValue('#motion-progress');
    await live.waitForTimeout(300);
    check('pause holds the position', (await live.inputValue('#motion-progress')) === at && (await live.textContent('#motion-play')) === 'Play the movement');
    await live.close();
  }

  if (views.includes('phone')) {
    const page = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    await page.click('#panel-toggle');
    await choose(page, 'Rectus femoris');
    await page.click('#panel-toggle');
    check('phone: the card offers movement and exercises', await page.isVisible('#peek-motion') && await page.isVisible('#peek-exercises'));
    const tops = await page.locator('.peek-actions button:visible').evaluateAll((b) => b.map((e) => { const r = document.createRange(); r.selectNodeContents(e); return Math.round(r.getBoundingClientRect().top); }));
    check('phone: the card’s actions line up', new Set(tops).size === 1, tops.join());
    await page.click('#peek-motion');
    check('phone: movement opens and starts', await page.locator('#panel').evaluate((e) => e.classList.contains('open')) && (await page.inputValue('#motion-progress')) === '100');
    await page.waitForFunction(() => document.querySelector('#motion-title').getBoundingClientRect().top >= document.querySelector('#panel-toggle').getBoundingClientRect().bottom - 1);
    const view = await page.evaluate(() => { const s = document.querySelector('#scene').getBoundingClientRect(), p = document.querySelector('#panel').getBoundingClientRect(); return { height: s.height, clear: s.bottom <= p.top }; });
    check('phone: the body stays in view above the controls', view.height > 230 && view.clear, JSON.stringify(view));
    const track = await page.locator('#motion-progress').boundingBox();
    await page.touchscreen.tap(track.x + track.width * 0.4, track.y + track.height / 2);
    const value = Number(await page.inputValue('#motion-progress'));
    check('phone: touch can move it', value > 25 && value < 55, String(value));
    await page.click('#panel-toggle');
    check('phone: closing the sheet puts the body back', (await page.inputValue('#motion-progress')) === '0');
    await page.click('#peek-exercises');
    await page.waitForFunction(() => { const r = document.querySelector('#exercise-title').getBoundingClientRect(); return r.top >= document.querySelector('#panel-toggle').getBoundingClientRect().bottom - 1 && r.top < innerHeight - 100; });
    check('phone: exercises open at the exercises', await page.locator('.exercise').first().isVisible());
    check('phone: nothing scrolls sideways', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#panel').scrollWidth <= document.querySelector('#panel').clientWidth));
    await page.close();
  }
  check('no browser errors', errors.length === 0, errors.join('\n'));
  console.log(`\n${passed} movement and exercise checks passed`);
} finally { await browser.close(); }
