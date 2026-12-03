// Run with Playwright installed: node tests/arcade-skills.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer(async (req, res) => {
  const file = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
  if (file === 'favicon.ico') return res.writeHead(204).end();
  if (!/^[\w.-]+$/.test(file) || !mime[path.extname(file)]) return res.writeHead(404).end();
  try {
    const content = await fs.readFile(path.join(root, file));
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] }).end(content);
  } catch {
    res.writeHead(404).end();
  }
});

async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const main = page.locator('#main');
    const modal = page.locator('#modal');
    const nav = name => page.getByRole('combobox', { name: 'Game screen' }).selectOption(name);
    const waitStatus = pattern => page.waitForFunction(pattern =>
      new RegExp(pattern).test(document.getElementById('sd-save-status')?.textContent), pattern);
    const recruiter = main.locator('details[data-ability-section="Recruiter"]');
    const visionary = main.locator('details[data-ability-section="Visionary"]');
    const basicRecruiter = main.locator("button[onclick=\"upgrade('Recruiter')\"]");
    const maxAll = main.getByRole('button', { name: 'Max All Skills', exact: true });
    const maxed = main.getByRole('button', { name: 'All Skills Maxed', exact: true });

    await page.goto('http://127.0.0.1:' + server.address().port);
    await waitStatus('New career ready — saved');
    await nav('Skills');
    assert.equal(await maxAll.count(), 0);
    const initialCP = await page.evaluate(() => user().points);
    const protectedCareer = await page.evaluate(() => {
      maxArcadeSkills();
      return { points: user().points, tiers: Object.keys(sdCoachInit(user()).tiers).length };
    });
    assert.deepEqual(protectedCareer, { points: initialCP, tiers: 0 });
    await basicRecruiter.click();
    assert.equal(await page.evaluate(() => user().points), initialCP - 1);
    await recruiter.locator('summary').click();
    const paidTier = recruiter.getByRole('button', { name: 'Upgrade · 10 CP', exact: true }).first();
    assert.ok(await paidTier.isDisabled());
    await page.evaluate(() => { user().points = 10; render(); });
    await paidTier.click();
    assert.deepEqual(await page.evaluate(() => [user().points, sdCoachInit(user()).spent.Recruiter,
      sdTier(user(), 'Recruiter', 'QB'), sdScoutingCost(user(), 'QB')]), [0, 10, 1, 8]);
    const persuasion = recruiter.locator('p').filter({ hasText: 'Recruiting persuasion' }).first();
    assert.ok(await persuasion.isVisible());
    assert.match(await persuasion.innerText(), /Planned/);

    await page.locator('#sd-save-controls > summary').click();
    await page.getByRole('button', { name: 'New Dynasty', exact: true }).click();
    await modal.locator('#careerMode').selectOption('arcade');
    await modal.locator('#careerRole').selectOption('OC');
    page.once('dialog', dialog => dialog.accept());
    await modal.getByRole('button', { name: 'Begin Coaching Career', exact: true }).click();
    await waitStatus('Saved:.*Week 1$');
    await page.evaluate(() => { user().points = 0; render(); });
    await nav('Skills');
    assert.ok(await main.getByText(/Unlimited Coach Points/).isVisible());
    assert.equal(await page.evaluate(() => S.mode), 'arcade');
    assert.ok(await basicRecruiter.isEnabled());
    await basicRecruiter.click();
    assert.equal(await page.evaluate(() => user().skills.Recruiter), 1);
    await visionary.locator('summary').click();
    await visionary.getByRole('button', { name: 'Unlock Visionary', exact: true }).click();
    assert.ok(await visionary.getByText(/Extra offseason growth/).first().isVisible());
    const clickFree = visionary.getByRole('button', { name: 'Upgrade · Free', exact: true }).first();
    for (let i = 0; i < 4; i++) {
      await clickFree.click();
      assert.equal(await page.evaluate(() => sdTier(user(), 'Visionary', 'Planning')), i + 1);
    }
    assert.equal(await page.evaluate(() => user().points), 0);
    assert.equal(await page.evaluate(() => sdUnlockRequirements(c(team().dc), 'Visionary').cost), 40);
    await maxAll.click();
    assert.ok(await maxed.isDisabled());
    assert.deepEqual(await page.evaluate(() => ({
      ranks: Object.values(user().skills),
      coachLevel: user().level,
      points: user().points,
      audit: sdCoachAbilityAudit(user()).passed,
      tiers: sdCoachAbilityAudit(user()).purchasedTiers
    })), { ranks: [5, 5, 5, 5], coachLevel: 1, points: 0, audit: true, tiers: 352 });
    await waitStatus('Saved:.*Week 1$');
    await page.reload();
    await waitStatus('Continued:.*Week 1$');
    await nav('Skills');
    assert.ok(await maxed.isDisabled());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
    await nav('Office');
    await main.getByRole('button', { name: 'Simulate Week', exact: true }).click();
    await waitStatus('Saved:.*Week 2$');
    assert.equal(await page.evaluate(() => S.hours), 975);
    assert.deepEqual(errors, []);
    console.log('Passed Simulation costs, Arcade career setup, free tiers, max-all, player-only eligibility, linked scouting, IndexedDB reload, and an Arcade week at max skills.');
  } finally {
    await browser.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => server.close());
