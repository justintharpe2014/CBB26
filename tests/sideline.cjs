// Run with Playwright installed: node tests/sideline.cjs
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
    const callPlays = () => page.getByRole('button', { name: 'Call 10 Plays', exact: true }).click();
    const finish = () => modal.getByRole('button', { name: 'Finish Game', exact: true }).click();
    const staff = () => modal.getByRole('button', { name: 'Sim Remaining Plays', exact: true }).click();
    const choices = modal.locator('.sideline-choices button');
    const waitStatus = pattern => page.waitForFunction(pattern =>
      new RegExp(pattern).test(document.getElementById('sd-save-status')?.textContent), pattern);
    const dismissSpotlight = async () => {
      const button = page.locator('#spotlight').getByRole('button', { name: 'Continue Dynasty' });
      if (await button.isVisible()) await button.click();
    };
    const recorded = week => page.evaluate(week => S.games.find(g =>
      g.week === week && (g.a === team().id || g.b === team().id)), week);

    await page.goto('http://127.0.0.1:' + server.address().port);
    await waitStatus('New career ready — saved');
    const decisions = await page.evaluate(() => {
      const moment = { defense: false, roll: 50, spot: 11, down: 4, distance: 4, finish: 0, extraYards: 0, kicker: 80, edge: 0, look: 0 };
      const options = sidelineOptions(moment);
      return ['run', 'quick', 'kick'].map(id => sidelineOutcome(moment, options.find(o => o.id === id)).points);
    });
    assert.deepEqual(decisions, [0, 7, 3]);

    await callPlays();
    assert.ok(await modal.getByRole('heading', { name: 'Sideline · Play 1 of 10' }).isVisible());
    assert.ok(await modal.getByText(/Q1.*12:20.*3rd/).isVisible());
    assert.ok(await modal.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth));
    const goalLine = await page.evaluate(() => {
      const index = S.sideline.moments.findIndex(moment => !moment.defense);
      Object.assign(S.sideline.moments[index], { spot: 1, distance: 1, roll: 0 });
      return index;
    });
    for (let index = 0; index < 10; index++) {
      assert.ok(await modal.getByRole('heading', { name: `Sideline · Play ${index + 1} of 10` }).isVisible());
      await choices.nth(index === goalLine ? 0 : index % 3).click();
      if (index === 3) {
        await page.evaluate(() => { chooseSidelinePlay(3, 0); advance(); });
        await waitStatus('Saved:.*Week 1');
        const beforeReload = await page.evaluate(() => S.sideline);
        assert.equal(beforeReload.calls.length, 4);
        assert.equal(await page.evaluate(() => S.games.filter(g => g.played).length), 0);
        await page.reload();
        await waitStatus('Continued:.*Week 1');
        assert.deepEqual(await page.evaluate(() => S.sideline), beforeReload);
      }
    }

    assert.ok(await modal.getByRole('heading', { name: 'Sideline Final', exact: true }).isVisible());
    const final = await page.evaluate(() => S.sideline);
    assert.equal(final.calls.filter(call => call.defense).length, 5);
    assert.ok(final.calls.every(call => !call.auto));
    assert.notEqual(final.scores[0], final.scores[1]);
    await finish();
    await waitStatus('Saved:.*Week 2');
    const played = await recorded(1);
    assert.deepEqual([played.sa, played.sb], final.scores);
    assert.deepEqual(played.sideline.calls, final.calls);
    assert.equal(played.sideline.calls[goalLine].touchdown, 'run');
    assert.ok(played.boxScore[final.ours].rushTD >= 1);
    for (const [i, box] of played.boxScore.entries()) {
      assert.ok(box.fg >= final.calls.filter(call => call.offense === i && call.points === 3).length);
      assert.ok(box.td >= final.calls.filter(call => call.offense === i && call.points === 7).length);
    }
    assert.ok(await page.evaluate(() => !S.sideline && S.teams.every(t => t.unitStats.games === 1)));
    await dismissSpotlight();
    await main.getByText(/Latest result/).click();
    await main.getByText('Sideline recap · 10 plays', { exact: true }).click();
    assert.ok(await main.getByText(final.calls[0].result, { exact: false }).first().isVisible());

    await page.getByRole('button', { name: 'Simulate Week', exact: true }).click();
    await waitStatus('Saved:.*Week 3');
    assert.ok(!(await recorded(2)).sideline);
    assert.ok(!(await modal.isVisible()));
    await dismissSpotlight();

    for (const [role, defense, week] of [['OC', false, 3], ['DC', true, 4]]) {
      await page.evaluate(role => { user().role = role; render(); }, role);
      await callPlays();
      assert.ok(await page.evaluate(defense => S.sideline.moments.every(m => m.defense === defense), defense));
      await choices.first().click();
      await staff();
      assert.equal(await modal.getByRole('button', { name: 'Finish Game', exact: true }).count(), 1);
      await finish();
      await waitStatus(`Saved:.*Week ${week + 1}`);
      const game = await recorded(week);
      assert.equal(game.sideline.calls.length, 10);
      assert.equal(game.sideline.calls.filter(call => call.auto).length, 9);
      assert.ok(game.sideline.calls.every(call => call.defense === defense));
      await dismissSpotlight();
    }

    const fixture = await page.evaluate(() => {
      user().role = 'HC';
      const school = team();
      const opponent = S.teams.find(t => t.id !== school.id);
      S.week = 16;
      S.postseasonState = { year: S.year, stage: 'semifinal', field: [], fixtures: [] };
      addPostseasonGame(S.postseasonState, 'championship', school.id, opponent.id, 'CFP National Championship', 0);
      render();
      return { year: S.year, matchup: S.postseasonState.fixtures[0].id };
    });
    assert.equal(await page.getByRole('button', { name: 'Call 10 Plays', exact: true }).count(), 0);
    await page.evaluate(() => { S.week = 17; S.postseasonState.stage = 'championship'; render(); });
    await callPlays();
    await staff();
    await finish();
    await waitStatus('Saved:.*Week 18');
    await page.evaluate(({ year }) => { finishSideline(year, 17); advance(year, 17, null); }, fixture);
    const championship = await page.evaluate(({ matchup }) => ({
      game: S.postseason.find(g => g.id === matchup),
      count: S.postseason.filter(g => g.id === matchup).length,
      titles: S.champions.filter(title => title.year === S.year).length,
      stage: S.postseasonState.stage
    }), fixture);
    assert.equal(championship.count, 1);
    assert.equal(championship.titles, 1);
    assert.equal(championship.stage, 'rollover');
    assert.equal(championship.game.sideline.calls.length, 10);
    assert.deepEqual(errors, []);
    console.log('Passed 10 manual calls, offense and defense choices, stale-action guards, resume, quick sim, coordinator roles, auto-finish, and a one-time championship result.');
  } finally {
    await browser.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => server.close());
