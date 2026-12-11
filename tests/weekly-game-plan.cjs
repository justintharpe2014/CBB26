// Run with Playwright installed: node tests/weekly-game-plan.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer(async (request, response) => {
  const file = new URL(request.url, 'http://localhost').pathname.slice(1) || 'index.html';
  if (file === 'favicon.ico') return response.writeHead(204).end();
  if (!/^[\w.-]+$/.test(file) || !mime[path.extname(file)]) return response.writeHead(404).end();
  try {
    const body = await fs.readFile(path.join(root, file));
    response.writeHead(200, { 'Content-Type': mime[path.extname(file)] }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});

async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:' + server.address().port);
    const status = pattern => page.waitForFunction(pattern =>
      new RegExp(pattern).test(document.getElementById('sd-save-status').textContent), pattern);
    await status('New career ready — saved');
    const modal = page.locator('#modal');
    const scout = () => page.getByRole('button', { name: 'Scouting Report', exact: true }).click();
    const dismiss = async () => {
      const spotlight = page.locator('#spotlight').getByRole('button', { name: 'Continue Dynasty' });
      if (await spotlight.isVisible()) await spotlight.click();
    };
    const mode = page.getByLabel("This game's mode");
    const sim = () => page.getByRole('button', { name: 'Simulate Week', exact: true }).click();

    const planCheck = await page.evaluate(() => {
      const coach = user();
      const school = team();
      const game = currentUserGame();
      const side = Number(game.b === school.id);
      const opponent = S.teams[side ? game.a : game.b];
      const original = coach.gamePlan;
      const originalRatings = school.roster.map(p => p.ovr);
      const random = Math.random;
      const plays = () => gameStatOffense({
        school, opponent, lineup: playerStatLineup(school), lines: new Map(), points: 24, margin: 0,
        featured: { td: 0, fg: 0, rushTD: 0, passTD: 0 }, random: () => .41, roll: (min, max) => Math.floor((min + max) / 2)
      });
      try {
        Math.random = () => .5;
        for (const p of school.roster) {
          if (['WR', 'QB'].includes(p.pos)) p.ovr = 40;
          if (['OT', 'OG', 'C', 'TE', 'HB'].includes(p.pos)) p.ovr = 96;
        }
        coach.gamePlan = { runPass: 0, tempo: 'Slow', aggression: 'Balanced', blitz: 40, coverage: 'Balanced' };
        const passing = { points: projectedGameScores(game)[side], stats: plays() };
        coach.gamePlan = { ...coach.gamePlan, runPass: 100, tempo: 'Fast' };
        const running = { points: projectedGameScores(game)[side], stats: plays() };
        coach.role = 'OC';
        const restrictedDefense = weekGamePlan(school, 'DC') === null;
        coach.role = 'DC';
        const restrictedOffense = weekGamePlan(school, 'OC') === null;
        return { passing, running, restrictedOffense, restrictedDefense };
      } finally {
        coach.role = 'HC';
        coach.gamePlan = original;
        school.roster.forEach((p, i) => { p.ovr = originalRatings[i]; });
        Math.random = random;
      }
    });
    assert.ok(planCheck.restrictedDefense && planCheck.restrictedOffense);
    assert.ok(planCheck.running.points > planCheck.passing.points);
    assert.ok(planCheck.running.stats.rushAtt - planCheck.passing.stats.rushAtt >= 15);
    const plays = box => box.rushAtt + box.passAtt + box.sacks;
    assert.equal(plays(planCheck.running.stats) - plays(planCheck.passing.stats), 10);

    await scout();
    await modal.getByText(/Early scouting is based on the lineups/).waitFor();
    assert.ok(await modal.evaluate(el => el.scrollWidth <= el.clientWidth));
    await modal.getByRole('button', { name: 'Adjust Game Plan', exact: true }).click();
    await modal.locator('#gpTempo').selectOption('Fast');
    await modal.locator('#gpCoverage').selectOption('Zone');
    await modal.locator('#gpKeyCalls').check();
    await modal.getByRole('button', { name: 'Save Game Plan', exact: true }).click();
    await mode.selectOption('sim');
    await status('Saved:.*Week 1');
    await page.reload();
    await status('Continued:.*Week 1');
    assert.equal(await mode.inputValue(), 'sim');

    await page.evaluate(() => {
      const baseline = projectedGameScores;
      projectedGameScores = game => {
        if (currentUserGame() !== game) return baseline(game);
        return game.a === team().id ? [21, 24] : [24, 21];
      };
      currentUserGame().rivalry = 'Test rivalry';
    });
    await sim();
    await status('Saved:.*Week 2');
    assert.ok(await page.evaluate(() => S.games.find(g => g.week === 1 && [g.a, g.b].includes(team().id)).played && !S.keyCall));
    await dismiss();
    assert.equal(await mode.inputValue(), 'default');
    await scout();
    await modal.getByText(/Last 1 game[\s\S]*yards allowed per rush/).waitFor();
    await modal.getByRole('button', { name: 'Close', exact: true }).click();

    await mode.selectOption('moments');
    await page.evaluate(() => { delete currentUserGame().rivalry; });
    await sim();
    await modal.getByText(/A field goal sends the game to overtime/).waitFor();
    await modal.getByRole('button', { name: /Go for the touchdown/ }).click();
    await status('Saved:.*Week 3');
    await dismiss();
    await mode.selectOption('sideline');
    await sim();
    await modal.getByRole('heading', { name: 'Sideline · Play 1 of 10' }).waitFor();
    await modal.getByRole('button', { name: 'Sim Remaining Plays', exact: true }).click();
    await modal.getByRole('button', { name: 'Finish Game', exact: true }).click();
    await status('Saved:.*Week 4');
    assert.deepEqual(await page.evaluate(() => S.games.filter(g => [g.a, g.b].includes(team().id) && g.played)
      .map(g => [g.week, g.playStyle, Boolean(g.keyCall), Boolean(g.sideline)])), [
      [1, 'sim', false, false], [2, 'moments', true, false], [3, 'sideline', false, true]
    ]);
    assert.deepEqual(errors, []);
    console.log('Passed matchup scoring, actual play counts, role limits, scouting before and after games, per-game modes, and mobile save/reload.');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
