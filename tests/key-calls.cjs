// Run with Playwright installed: node tests/postseason.cjs
// Set CHROMIUM_PATH to use an installed Chromium instead of Playwright's browser.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer(async (req, res) => {
  const file = new URL(req.url, 'http://localhost').pathname.replace(/^\//, '') || 'index.html';
  if (file === 'favicon.ico') {
    res.writeHead(204).end();
    return;
  }
  if (!/^[\w.-]+$/.test(file) || !mime[path.extname(file)]) {
    res.writeHead(404).end();
    return;
  }
  try {
    const content = await fs.readFile(path.join(root, file));
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] }).end(content);
  } catch {
    res.writeHead(404).end();
  }
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium' });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:' + server.address().port);
    const waitStatus = pattern => page.waitForFunction(pattern =>
      new RegExp(pattern).test(document.getElementById('sd-save-status')?.textContent), pattern);
    await waitStatus('New career ready — saved');
    await page.getByRole('button', { name: 'Game Plan', exact:true }).click();
    await page.locator('#gpKeyCalls').check();
    await page.getByRole('button', { name: 'Save Game Plan', exact:true }).click();
    const prepare = async defense => page.evaluate(defense => {
      if (defense) user().role = 'DC';
      const school = team();
      const game = S.games.find(g => g.week === S.week && [g.a,g.b].includes(school.id));
      game.rivalry = 'Test rivalry';
      const original = projectedGameScores;
      projectedGameScores = g => g === game
        ? (g.a === school.id ? [21, defense ? 17 : 24] : [defense ? 17 : 24, 21])
        : original(g);
    }, defense);
    const simulate = () => page.getByRole('button', { name: 'Simulate Week', exact:true }).click();
    const modal = page.locator('#modal');
    await prepare(false);
    await simulate();
    assert.ok(await modal.getByText(/A field goal sends the game to overtime/).isVisible());
    for (let i = 0; i < 2; i++) await page.keyboard.press('Escape');
    assert.ok(await modal.isVisible());
    assert.equal(await page.evaluate(() => S.games.filter(game => game.played).length), 0);
    await waitStatus('Saved:.*Week 1');
    const before = await page.evaluate(() => S.keyCall);
    await page.reload();
    await waitStatus('Continued:.*Week 1');
    assert.ok(await modal.getByText(/A field goal sends the game to overtime/).isVisible());
    assert.deepEqual(await page.evaluate(() => S.keyCall), before);
    await page.evaluate(() => { S.keyCall.roll = 0; });
    await modal.getByRole('button', {name:/Go for the touchdown/}).click();
    await waitStatus('Saved:.*Week 2');
    assert.ok(await page.evaluate(({a,b}) => {
      const played = S.games.find(g => g.a === a && g.b === b && g.week === 1);
      return played.winner === team().id && played.keyCall.success && !S.keyCall &&
        (played.a === team().id ? played.sa : played.sb) === 28 &&
        S.teams.every(t => t.unitStats.games === 1);
    }, before));
    const spotlight = page.locator('#spotlight').getByRole('button',{name:'Continue Dynasty'});
    if (await spotlight.isVisible()) await spotlight.click();
    await prepare(true);
    await simulate();
    assert.ok(await modal.getByText(/Their offense has the ball/).isVisible());
    await page.evaluate(() => { S.keyCall.roll = 99; });
    await modal.getByRole('button', {name:/Play coverage/}).click();
    await waitStatus('Saved:.*Week 3');
    assert.ok(await page.evaluate(() => {
      const game = S.games.find(g => g.week === 2 && g.keyCall);
      return game && !game.keyCall.success && game.winner !== team().id &&
        (game.a === team().id ? game.sb : game.sa) === 24;
    }));
    const goals = await page.evaluate(() => {
      const t = team(), u = user();
      const ad = sdADState(t);
      const before = ad.expectation;
      t.history.push({w:12}, {w:11}, {w:10});
      sdEvaluateAD(t, {w:10}, S.year - 1);
      S.sdGoalSeasonStats ||= {};
      S.sdGoalSeasonStats[(S.year - 1) + ':' + t.id] = {offenseRank:33, defenseRank:26, ppg:32, papg:19};
      delete u.sdMilestones;
      delete u.goals;
      sdGoalsPanel();
      const old = u.sdMilestones;
      const annual = u.goals.goals;
      old.goals.forEach(g => {g.completed = true; g.completedYear = S.year;});
      S.year++;
      sdGoalsPanel();
      return {before, next:ad.expectation, annual, old, renewed:u.sdMilestones, archived:u.sdMilestoneHistory.at(-1)};
    });
    assert.equal(goals.next, goals.before + 1);
    assert.equal(goals.annual.find(g => g.id === 'wins').target, goals.next);
    assert.equal(goals.annual.find(g => g.id === 'defensivePPG').target, 18);
    assert.equal(goals.old.goals[0].id, 'defenseMilestone');
    assert.equal(goals.renewed.startedYear, goals.old.startedYear + 1);
    assert.deepEqual(goals.archived, goals.old);
    assert.deepEqual(errors, []);
    console.log('Passed late-game offense and defense, required interaction, IndexedDB resume, one-time scoring, and adaptive AD goals.');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
