// Run with Playwright installed: node tests/dynasty-stories.cjs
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
    const body = await fs.readFile(path.join(root, file));
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] }).end(body);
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
    const status = regex => page.waitForFunction(regex =>
      new RegExp(regex).test(document.querySelector('#sd-save-status').textContent), regex);
    const close = () => modal.getByRole('button', { name: 'Close', exact: true }).click();
    const accept = () => page.once('dialog', dialog => dialog.accept());
    const saveManager = async () => {
      await page.getByText('Career & Saves', { exact: true }).click();
      await page.getByRole('button', { name: 'Save Slots & Recovery', exact: true }).click();
      await modal.getByRole('heading', { name: 'Save Slots & Recovery' }).waitFor();
    };
    await page.goto('http://127.0.0.1:' + server.address().port);
    await status('New career ready — saved');

    await page.evaluate(() => {
      for (const school of S.teams) delete school.dynastyRosterBaseline;
      save();
    });
    await status('Saved:.*Week 1');
    await page.reload();
    await status('Continued:.*Week 1');
    assert.ok(await page.evaluate(() => team().dynastyRosterBaseline.year === S.year));

    await saveManager();
    await modal.getByLabel('Slot name').first().fill('Opening Day');
    await modal.getByRole('button', { name: 'Save to Slot 1' }).click();
    await modal.getByText('Saved “Opening Day”.', { exact: true }).waitFor();
    await close();

    const fixture = await page.evaluate(() => {
      const school = team();
      const other = S.teams.find(program => program.id !== school.id);
      const back = school.roster.find(p => p.pos === 'HB');
      const tackle = school.roster.find(p => p.pos === 'OT');
      Object.assign(back, { name: 'Mason Story', yr: 2, ovr: back.ovr + 8,
        origin: { stars: 3, rank: 492, year: S.year - 1, schoolId: school.id },
        stats: { games: 12, starts: 10, rushYards: 1240, rushTD: 12 } });
      Object.assign(tackle, { name: 'Jordan Injury', injury: true });
      school.playerStatYear = S.year;
      school.playerStatGames = 12;
      school.wins = 8;
      school.losses = 4;
      const recruit = S.recruits.find(r => recruitEligible(r, school));
      Object.assign(recruit, { name: 'Cole Contested', offer: true, target: true,
        interest: { [school.id]: 100, [other.id]: 105 } });
      render();
      return { id: back.id, year: S.year, school: school.name };
    });
    const inbox = main.locator('.office-inbox');
    assert.ok(await inbox.getByText(/Jordan Injury is injured/).isVisible());
    assert.ok(await inbox.getByText(/Cole Contested is in a close recruiting race/).isVisible());
    await inbox.getByRole('button', { name: 'Open Prospect', exact: true }).click();
    await modal.getByText(/Cole Contested/).first().waitFor();
    await close();

    await nav('Player Stats');
    await main.getByRole('combobox', { name: 'Category', exact: true }).selectOption('Rushing');
    await main.getByRole('button', { name: 'Mason Story', exact: true }).click();
    await modal.getByText(/National #492/).waitFor();
    await modal.getByText(/career rushing yards record/).waitFor();
    assert.ok(await modal.getByRole('table', { name: 'Player career by season' }).isVisible());
    await close();

    await page.evaluate(() => {
      const school = team();
      const rival = S.teams.find(t => t.id !== school.id);
      S.recruits = [];
      S.week = 18;
      S.postseasonState = { year: S.year, stage: 'rollover', field: [school.id, rival.id] };
      S.postseason.push({ year: S.year, week: 17, played: true, phase: 'CFP National Championship',
        winner: rival.id, a: rival.id, b: school.id, sa: 21, sb: 14 });
      tab = 'Office';
      render();
    });
    await main.getByRole('button', { name: 'Start Next Season', exact: true }).click();
    await status('Saved:.*' + (fixture.year + 1) + ' Week 1');
    await main.getByRole('button', { name: 'Season Recap', exact: true }).click();
    await modal.getByRole('heading', { name: fixture.year + ' Season Recap' }).waitFor();
    assert.ok(await modal.getByText(/Mason Story.*10 starts/).isVisible());
    assert.ok(await modal.getByText(/Mason Story.*\+8 OVR/).isVisible());
    assert.ok(await modal.getByText(/Departing seniors/).isVisible());
    await modal.getByRole('button', { name: 'View Career', exact: true }).click();
    await modal.getByRole('heading', { name: 'Mason Story', exact: true }).waitFor();
    await close();
    await nav('Program History');
    await main.getByText('League Notebook', { exact: true }).click();
    await main.getByRole('heading', { name: 'Programs on the Rise', exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);

    // Preserve the completed season as the previous autosave, then damage the latest record.
    await page.evaluate(() => { S.week = 2; save(); });
    await status('Saved:.*Week 2');
    await page.evaluate(() => new Promise((resolve, reject) => {
      const request = indexedDB.open('SaturdayDynastyCareerDB', 1);
      request.onerror = reject;
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('careerSaves', 'readwrite');
        tx.objectStore('careerSaves').put({ slot: 'primary', data: '{', savedAt: Date.now() });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = reject;
      };
    }));
    await page.reload();
    await main.getByRole('heading', { name: 'Career Recovery Needed' }).waitFor();
    await main.getByRole('button', { name: 'Try Another Save' }).click();
    await modal.getByRole('heading', { name: 'Opening Day', exact: true }).waitFor();
    accept();
    await modal.getByRole('button', { name: 'Load Previous Autosave' }).click();
    await status('Loaded:.*' + (fixture.year + 1) + ' Week 1');
    await page.reload();
    await status('Continued:.*' + (fixture.year + 1) + ' Week 1');
    await saveManager();
    accept();
    await modal.getByRole('button', { name: 'Load Slot 1', exact: true }).click();
    await status('Loaded:.*' + fixture.year + ' Week 1');
    await page.reload();
    await status('Continued:.*' + fixture.year + ' Week 1');
    assert.deepEqual(errors, []);
    console.log('Passed older save loading, actionable inbox, player career records, season recap, league trends, named slots, corrupt autosave recovery, and reload.');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; server.close(); });
