// Run with Playwright installed and CHROMIUM_PATH set if using system Chromium.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer(async (req, res) => {
  const file = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
  if (file === 'favicon.ico') return res.writeHead(204).end();
  const type = types[path.extname(file)];
  if (!/^[\w.-]+$/.test(file) || !type) return res.writeHead(404).end();
  try {
    const content = await fs.readFile(path.join(root, file));
    res.writeHead(200, { 'Content-Type': type }).end(content);
  } catch {
    res.writeHead(404).end();
  }
});

async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    const saved = () => page.waitForFunction(() => /saved|continued/i.test(document.querySelector('#sd-save-status')?.textContent));
    const nav = name => page.getByRole('combobox', { name: 'Game screen' }).selectOption(name);
    await saved();
    await page.getByText('Career & Saves', { exact: true }).click();
    await page.getByRole('button', { name: 'New Dynasty', exact: true }).click();
    const modal = page.locator('#modal');
    await modal.getByLabel('Starting school').selectOption('create-school');
    await modal.getByLabel('School name').fill('Ozark Tech');
    await modal.getByLabel('Mascot').fill('Copperheads');
    await modal.getByLabel('Home state').selectOption('MO');
    await modal.getByRole('button', { name: 'Begin Coaching Career' }).click();
    await saved();
    const school = await page.evaluate(() => ({
      id: team().id, name: team().name, conf: team().conf, mascot: team().mascot, home: team().homeState,
      role: user().role, prestige: team().prestige
    }));
    assert.deepEqual({ ...school, id: undefined }, {
      id: undefined, name: 'Ozark Tech', conf: 'Missouri Valley', mascot: 'Copperheads', home: 'MO', role: 'OC', prestige: 1
    });

    await nav('Recruiting');
    await page.getByRole('button', { name: 'Create Recruit' }).click();
    assert.equal(await modal.getByLabel('Position').locator('option').filter({ hasText: /^DT$/ }).count(), 0);
    await modal.getByLabel('Recruit name').fill('Jordan Copper');
    await modal.getByLabel('Position').selectOption('C');
    await modal.getByLabel('Home state').selectOption('MO');
    await modal.getByRole('button', { name: 'Add to Recruiting Board' }).click();
    await modal.getByRole('heading', { name: 'Jordan Copper · C' }).waitFor();
    await modal.getByRole('button', { name: 'Offer scholarship' }).click();
    await modal.getByRole('button', { name: 'Close', exact: true }).click();
    const prospect = await page.evaluate(() => S.recruits.find(r => r.created));
    assert.equal(prospect.committed, null);
    assert.equal(prospect.offer, true);
    assert.equal(await page.evaluate(() => S.recruits.every((r, i) => r.rank === i + 1)), true);

    await page.getByRole('button', { name: 'Delegation', exact: true }).click();
    await modal.getByLabel('Delegate weekly recruiting').check();
    await modal.getByLabel('Weekly hours limit').selectOption('30');
    await modal.getByLabel('Priority 1', { exact: true }).selectOption('retain:' + prospect.id);
    await modal.getByLabel('Priority 2', { exact: true }).selectOption('position:QB');
    await modal.getByRole('button', { name: 'Save Delegation Plan' }).click();
    await saved();
    await page.reload();
    await saved();
    assert.equal(await page.evaluate(() => team().id), school.id);
    assert.equal(await page.evaluate(() => recruitingDelegationPlan().slots.length), 2);

    await page.evaluate(() => {
      S.hours = 20;
      runRecruitingDelegation(team());
      runRecruitingDelegation(team());
    });
    assert.equal(await page.evaluate(() => S.hours), 0);
    assert.deepEqual(await page.evaluate(() => recruitingDelegationPlan().last.entries.map(entry => entry.message.match(/(\d+) hours/)[1])), ['10', '10']);
    assert.equal(await page.evaluate(id => S.recruits.find(r => r.id === id).interest[team().id] > 0, prospect.id), true);

    await page.evaluate(id => {
      const r = S.recruits.find(r => r.id === id);
      r.committed = S.teams.find(s => s.name === 'Montana').id;
      finishRecruitingDelegation(team());
      S.week++;
      tab = 'Office';
      save();
    }, prospect.id);
    await page.getByRole('button', { name: 'Recruiting Delegation' }).click();
    await modal.getByText(/Jordan Copper.*Chose Montana/).waitFor();
    await modal.getByRole('button', { name: 'Close', exact: true }).click();
    await nav('Schools');
    await page.getByText('Conference Ladder', { exact: true }).click();
    assert.ok(await page.getByText('FCS → G6 → ACC or Big 12 → Big Ten or SEC').isVisible());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.deepEqual(errors, []);
    console.log('Passed mobile school creation, recruit creation and offers, side-of-ball rules, saved delegation, weekly budget, duplicate protection and Office alerts.');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch(error => {
  console.error(error);
  server.close();
  process.exitCode = 1;
});
