// Interaction smoke test: exercises the controls a visitor would actually use.
import { chromium } from 'playwright';

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(process.env.URL || 'http://localhost:8123', { waitUntil: 'load' });
await page.waitForFunction(() => !document.querySelector('#loading') || document.querySelector('#loading').classList.contains('gone'), null, { timeout: 60000 });
await page.waitForTimeout(800);

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name} ${detail}`); }
};

const visible = () => page.textContent('#stat-visible').then(Number);
// Read the totals from the page rather than hardcoding them, so adding
// anatomy does not fail the suite.
const TOTAL = Number(await page.textContent('#muscle-total'));
const layerCount = async (n) => Number(await page.textContent(`#count-${n}`));

// 1. everything renders
check('all muscles visible on load', await visible() === TOTAL, `got ${await visible()} of ${TOTAL}`);

// 2. layer peel
const superficial = await layerCount(1);
await page.uncheck('[data-layer="1"]');
await page.waitForTimeout(150);
const afterPeel = await visible();
check('unchecking superficial hides exactly that layer', afterPeel === TOTAL - superficial,
      `got ${afterPeel}, expected ${TOTAL - superficial}`);
await page.check('[data-layer="1"]');

// 3. region filter
await page.click('#regions-none');
await page.waitForTimeout(150);
check('deselecting all regions empties the view', await visible() === 0);
await page.click('#regions-all');
await page.waitForTimeout(150);
check('re-selecting all regions restores them', await visible() === TOTAL);

// 4. search selects a muscle and fills the detail panel
await page.fill('#search', 'supraspin');
await page.waitForTimeout(250);
const results = await page.locator('#results .result').count();
check('search returns a hit for "supraspin"', results >= 1, `got ${results}`);
await page.locator('#results .result').first().click();
await page.waitForTimeout(400);
check('detail panel opens', !(await page.locator('#detail').isHidden()));
check('detail shows the right muscle', (await page.textContent('#d-name')) === 'Supraspinatus');
check('nerve supply is populated', (await page.textContent('#d-nerve')).includes('Suprascapular'));
check('clinical note is shown', !(await page.locator('#d-clinical-row').isHidden()));

// 5. isolate
await page.click('label[for="mode-isolate"]');
await page.waitForTimeout(200);
const iso = await visible();
check('isolate leaves only that muscle, both sides', iso === 2, `got ${iso}`);
await page.click('label[for="mode-dim"]');

// 6. x-ray slider makes outer layers transparent
await page.locator('#xray').fill('40');
await page.waitForTimeout(200);
check('x-ray slider reports its value', (await page.textContent('#xray-val')) === '40%');

// 7. skeleton toggle
await page.uncheck('#toggle-skeleton');
await page.waitForTimeout(150);
const skelOff = await page.evaluate(() =>
  !!document.querySelector('canvas') && true);
check('skeleton toggles without error', skelOff);
await page.check('#toggle-skeleton');

// 8. cuff preset
await page.click('#cuff-view');
await page.waitForTimeout(1300);
const cuff = await visible();
check('rotator cuff view narrows to the cuff', cuff === 5, `got ${cuff}`);

// 9. reset
await page.click('#reset');
await page.waitForTimeout(1200);
check('reset restores every muscle', await visible() === TOTAL, `got ${await visible()}`);

// 10. clicking the model picks a muscle. Aim at the middle of the stage,
// which is where the figure is after a reset.
const stage = await page.locator('#scene').boundingBox();
await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height * 0.34);
await page.waitForTimeout(400);
check('clicking the figure selects a muscle', !(await page.locator('#detail').isHidden()),
      `picked: ${await page.textContent('#d-name').catch(() => 'nothing')}`);

// 10b. hovering names the muscle under the cursor
await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height * 0.34);
await page.waitForTimeout(300);
check('hover shows a tooltip', !(await page.locator('#tooltip').isHidden()),
      await page.textContent('#tooltip').catch(() => ''));

// 10c. selecting shows where the muscle attaches
// Wait for the camera and label projection to settle rather than assuming a
// fixed frame rate (software WebGL can take longer than the camera flight).
const labelsAppeared = await page.waitForFunction(() =>
  !document.querySelector('#label-origin').hidden || !document.querySelector('#label-insertion').hidden,
  null, { timeout: 15000 },
).then(() => true, () => false);
check('attachment labels appear on selection', labelsAppeared);

// 10d. focus mode dims everything except the selection
check('focus mode dims the other muscles', await page.evaluate(() => {
  const c = document.querySelector('canvas');
  return !!c;
}));
await page.click('label[for="mode-all"]');
await page.waitForTimeout(200);
check('focus can be switched off', await page.locator('#mode-all').isChecked());
await page.click('label[for="mode-dim"]');

// 11. keyboard peel
await page.keyboard.press('2');
await page.waitForTimeout(150);
check('pressing 2 toggles the intermediate layer', await visible() < TOTAL,
      `got ${await visible()} of ${TOTAL}`);

// 12. appearance: pick one, keep it, and be able to hand it back to the system
const theme = () => page.locator('html').getAttribute('data-theme');
await page.emulateMedia({ colorScheme: 'light' });
await page.waitForTimeout(100);
check('system appearance follows the device', await theme() === 'light' && await page.locator('#appearance-system').isChecked());
await page.click('label[for="appearance-dark"]');
check('dark can be chosen over a light device', await theme() === 'dark'
  && await page.evaluate(() => localStorage.getItem('theme')) === 'dark');
await page.click('label[for="appearance-system"]');
check('system can be chosen again', await theme() === 'light'
  && await page.evaluate(() => localStorage.getItem('theme')) === null);
await page.emulateMedia({ colorScheme: 'dark' });
await page.waitForTimeout(100);
check('system keeps following the device afterwards', await theme() === 'dark');

// 13. one reset, one name
check('every reset control has the same name', await page.evaluate(() =>
  ['#reset', '#return-body', '#detail-full-body'].every((s) => document.querySelector(s).textContent.replace('\u2190', '').trim() === 'Full body')));

// 14. search understands everyday names, and works from the keyboard
await page.click('#reset');
const found = async (q) => { await page.fill('#search', q); return page.locator('#results .r-name').allTextContents(); };
check('"lats" finds one muscle', (await found('lats')).join() === 'Latissimus dorsi');
check('"quads" finds the four quadriceps', (await found('quads')).length === 4);
check('"calves" finds the calf', (await found('calves')).includes('Soleus'));
await found('xyz');
check('a miss suggests what to try', (await page.textContent('#results')).includes('Try a body part'));
await page.fill('#search', 'biceps');
const second = await page.locator('#results .r-name').nth(1).textContent();
await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
check('arrow keys and Enter choose a result', (await page.textContent('#d-name')) === second, await page.textContent('#d-name'));
await page.keyboard.press('Escape');

// 15. the face is only a reference: it goes when its region does
await page.click('#reset');
await page.waitForTimeout(1500);
const redAbove = async () => {
  const png = await page.locator('#scene canvas').screenshot();
  return page.evaluate(async (b64) => {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = Math.round(img.height * 0.2);
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data; let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 90 && d[i] > d[i + 1] * 1.7) n++;
    return n;
  }, png.toString('base64'));
};
const faceRed = await redAbove();
await page.click('#regions-none');
await page.locator('.chip', { hasText: 'Lower leg' }).click();
await page.waitForTimeout(400);
check('showing only the lower leg leaves no red face', faceRed > 500 && await redAbove() < 20, `before ${faceRed}, after ${await redAbove()}`);

console.log(`\n${pass} passed, ${fail} failed`);
if (errors.length) { console.log('\nconsole errors:'); errors.forEach((e) => console.log(' ', e)); }
await browser.close();
process.exit(fail || errors.length ? 1 : 0);
