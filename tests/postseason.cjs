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

async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });

    const nav = name => page.getByRole('combobox', { name: 'Game screen' }).selectOption(name);
    const dismissSpotlight = async () => {
      const button = page.locator('#spotlight').getByRole('button', { name: 'Continue Dynasty' });
      if (await button.isVisible()) await button.click();
    };
    const snapshot = () => page.evaluate(() => ({
      year: S.year,
      week: S.week,
      state: S.postseasonState,
      offseason: S.offseason,
      results: S.postseason.filter(game => game.year === S.year),
      seasonCount: S.seasonHistory.length,
      reputation: S.teams.map(t => [programReputation(t), t.prestige, t.reputationHistory || []]),
      titles: S.champions.filter(entry => entry.year === S.year),
      userTitles: user().career.titles,
      units: S.teams.map(t => t.unitStats || null),
      stats: S.teams.map(t => [t.wins, t.losses, t.roster.reduce((sum, p) => sum + p.stats.games, 0)]),
      awards: S.coaches.reduce((totals, coach) => totals.map((value, index) =>
        value + coach.career[['conferenceTitles', 'bowlWins', 'playoffWins', 'titles'][index]], 0), [0, 0, 0, 0])
    }));
    const stored = async () => {
      await page.waitForFunction(() => /saved|continued/i.test(document.querySelector('#sd-save-status').textContent));
    };
    const reload = async () => {
      await stored();
      await page.reload();
      await page.waitForFunction(() => /Continued:/.test(document.querySelector('#sd-save-status')?.textContent));
    };
    const sim = async (label, force) => {
      if (force) {
        await page.evaluate(direction => {
          const original = expected;
          expected = t => original(t) + (t.id === team().id ? direction * 1000 : 0);
          window.restoreTestRating = () => { expected = original; };
        }, force);
      }
      await page.getByRole('button', { name: label, exact: true }).click();
      if (force) await page.evaluate(() => window.restoreTestRating());
      await dismissSpotlight();
    };
    const completeOffseason = async () => {
      const before = await snapshot();
      assert.equal(before.offseason.year, before.year);
      await reload();
      assert.deepEqual((await snapshot()).offseason, before.offseason);
      assert.ok(await page.getByText(/training results.*returning players/).isVisible());
      await nav('Staff Market');
      const firstHire = page.locator('button[onclick*="sdHire"]').first();
      assert.ok(await firstHire.isEnabled());
      const previousCoach = await page.evaluate(() => team().oc);
      await firstHire.click();
      assert.notEqual(await page.evaluate(() => team().oc), previousCoach);
      const begin = page.getByRole('button', { name: 'Open transfer portal', exact: true });
      assert.equal(await begin.count(), 1);
      page.once('dialog', dialog => dialog.accept());
      await begin.click();
      await page.evaluate(({ year, week }) => advance(year, week, 'offseason'), before);
      assert.equal((await snapshot()).offseason.portalWeek, 1);
      await reload();
      assert.equal((await snapshot()).offseason.portalWeek, 1);
      for (let week = 1; week <= 4; week++) {
        assert.equal((await snapshot()).offseason.portalWeek, week);
        await page.getByRole('button', { name: 'Sim Portal Week', exact: true }).click();
        await page.evaluate(({ year, week, portalWeek }) => advance(year, week, 'portal-' + portalWeek),
          { year: before.year, week: before.week, portalWeek: week });
      }
      const after = await snapshot();
      assert.equal(after.offseason, undefined);
      assert.equal(after.week, 1);
      assert.equal(after.seasonCount, before.seasonCount);
      assert.deepEqual(after.units, before.units);
      await nav('Staff Market');
      assert.ok(await page.locator('button[onclick*="sdHire"]').first().isDisabled());
      await nav('Office');
    };
    const regularSeason = async () => {
      // Advance the real calendar and bias only the human team's result to
      // make qualification deterministic on a randomly generated schedule.
      await page.evaluate(() => {
        const original = expected;
        expected = t => original(t) + (t.id === team().id ? 1000 : 0);
        try {
          while (S.week <= 12) advance();
        } finally {
          expected = original;
        }
      });
      await dismissSpotlight();
    };
    function checkWeek(before, after, phase, count) {
      assert.equal(after.year, before.year);
      assert.equal(after.week, before.week + 1);
      assert.equal(after.seasonCount, before.seasonCount);
      const games = after.results.slice(before.results.length);
      assert.equal(games.filter(game => game.phase === phase).length, count);
      assert.ok(games.every(game => game.played && game.week === before.week && game.sa !== game.sb));
      assert.equal(new Set(after.results.map(game => game.id)).size, after.results.length);
      const participants = games.flatMap(game => [game.a, game.b]);
      assert.equal(new Set(participants).size, participants.length);
      for (const [teamId, stats] of after.stats.entries()) {
        const game = games.find(game => game.a === teamId || game.b === teamId);
        const previous = before.stats[teamId];
        const unit = before.units[teamId];
        if (game) {
          assert.deepEqual(after.units[teamId], {
            year: before.year,
            games: unit.games + 1,
            pf: unit.pf + (game.a === teamId ? game.sa : game.sb),
            pa: unit.pa + (game.a === teamId ? game.sb : game.sa)
          });
        } else {
          assert.deepEqual(after.units[teamId], unit);
        }
        const scored = game?.boxScore?.[game.a === teamId ? 0 : 1];
        assert.deepEqual(stats, [
          previous[0] + Number(game?.winner === teamId),
          previous[1] + Number(!!game && game.winner !== teamId),
          previous[2] + (scored?.playersUsed || 0)
        ]);
      }
      assert.deepEqual(after.awards, before.awards.map((value, index) => value + [
        games.filter(game => game.phase === 'conference').length,
        games.filter(game => game.phase === 'Bowl').length,
        games.filter(game => game.phase.startsWith('CFP')).length,
        games.filter(game => game.phase === 'CFP National Championship').length
      ][index]));
    }

    await page.goto('http://127.0.0.1:' + server.address().port);
    await stored();
    assert.equal(await page.locator('#modal').count(), 1);
    assert.equal(await page.locator('#spotlight').count(), 1);
    assert.match(await page.locator('script').last().getAttribute('src'), /startup\.js/);
    const careerMenu = page.locator('#sd-save-controls > summary');
    await careerMenu.click();
    await page.getByRole('button', { name: 'New Dynasty', exact: true }).click();
    assert.ok(await page.locator('#modal').isVisible());
    await page.locator('#modal').getByRole('button', { name: /close|cancel/i }).click();
    assert.ok(!(await page.locator('#modal').isVisible()));
    assert.equal(await page.locator('#sd-save-controls[open]').count(), 0);

    const startingReputation = (await snapshot()).reputation;
    assert.equal(await page.evaluate(() => S.recruits.length), 3500);
    await regularSeason();
    console.log('First regular season simulated.');
    let before = await snapshot();
    assert.equal(before.week, 13);
    assert.equal(before.state.stage, 'conference');
    assert.deepEqual(before.results, []);
    assert.deepEqual(before.reputation, startingReputation);
    // A legacy Week 13 save had no postseason state.
    const regularUnits = before.units;
    await page.evaluate(() => {
      delete S.postseasonState;
      for (const t of S.teams) delete t.unitStats;
      save();
    });
    await reload();
    before = await snapshot();
    assert.equal(before.state.stage, 'conference');
    assert.equal(before.state.fixtures.filter(game => game.phase === 'conference').length, 10);
    assert.deepEqual(before.units, regularUnits);

    await sim('Sim Week · Conference Championships');
    let current = await snapshot();
    checkWeek(before, current, 'conference', 10);
    assert.equal(current.state.field.length, 12);
    const heisman = await page.evaluate(() => S.management.awards.filter(award => award.year === S.year));
    assert.equal(heisman.length, 1);
    assert.ok(!['C', 'OG', 'OT', 'K', 'P'].includes(heisman[0].pos) && heisman[0].line);
    assert.equal(new Set(current.state.field).size, 12);
    assert.deepEqual(await page.evaluate(() => {
      const ranking = S.teams.filter(school => !isFcsSchool(school)).sort((a, b) => b.wins - a.wins || expected(b) - expected(a));
      const champs = new Set(S.postseason.filter(g => g.year === S.year && g.phase === 'conference').map(g => g.winner));
      const auto = ranking.filter(t => champs.has(t.id)).slice(0, 5);
      const field = new Set(auto);
      for (const t of ranking) {
        if (field.size === 12) break;
        field.add(t);
      }
      return ranking.filter(t => field.has(t)).map(t => t.id);
    }), current.state.field);
    assert.equal(new Set(current.state.fixtures.filter(g => g.phase === 'Bowl').map(g => g.week)).size, 4);
    assert.deepEqual(current.state.fixtures.filter(g => g.phase === 'CFP First Round').map(g => [g.a, g.b]),
      [0, 1, 2, 3].map(i => [current.state.field[i + 4], current.state.field[11 - i]]));

    await page.evaluate(({ year, week }) => { advance(year, week); endSeason(); }, before);
    assert.deepEqual(await snapshot(), current);
    await reload();
    assert.deepEqual(await snapshot(), current);
    console.log('Conference championships, selection, and reload verified.');
    await nav('My Postseason');
    assert.ok(await page.getByText('Selection and seeds', { exact: true }).isVisible());
    assert.ok(await page.getByText('Bowl Schedule & Results', { exact: true }).isVisible());

    await nav('Depth Chart');
    await page.getByRole('button', { name: 'Start', exact: true }).first().click();
    assert.equal(await page.evaluate(() => Object.keys(S.management.depth).length), 1);
    await nav('Player Development');
    await page.locator('summary').filter({ hasText: 'Eligible Players' }).click();
    await page.getByRole('button', { name: 'Train Player', exact: true }).first().click();
    const training = await page.evaluate(() => S.management.development.assignments[0].sessions);
    await nav('Recruiting');
    await page.locator('button[onclick^="showRecruit("]').first().click();
    assert.ok(await page.locator('#modal').isVisible());
    await page.locator('#modal').getByRole('button', { name: 'Scout', exact: true }).click();
    assert.ok(await page.evaluate(() => S.hours < 600));
    await page.locator('#modal').getByRole('button', { name: 'Close', exact: true }).click();
    await nav('Office');
    await page.getByRole('button', { name: 'Game Plan', exact: true }).click();
    await page.locator('#gpTempo').selectOption('Fast');
    await page.getByRole('button', { name: 'Save Game Plan', exact: true }).click();
    assert.ok(!(await page.locator('#modal').isVisible()));
    assert.equal(await page.evaluate(() => user().gamePlan.tempo), 'Fast');

    const rounds = [
      ['Sim Week · CFP First Round', 'CFP First Round', 4],
      ['Sim Week · CFP Quarterfinals', 'CFP Quarterfinal', 4],
      ['Sim Week · CFP Semifinals', 'CFP Semifinal', 2],
      ['Sim Week · National Championship', 'CFP National Championship', 1]
    ];
    for (const [label, phase, count] of rounds) {
      before = await snapshot();
      await sim(label, 1);
      current = await snapshot();
      checkWeek(before, current, phase, count);
      if (phase === 'CFP First Round') {
        assert.equal(await page.evaluate(() => S.management.development.assignments[0].sessions), training + 1);
        const winners = current.results.filter(g => g.phase === phase).map(g => g.winner);
        assert.deepEqual(current.state.fixtures.filter(g => g.phase === 'CFP Quarterfinal').map(g => [g.a, g.b]),
          current.state.field.slice(0, 4).map((id, i) => [id, winners[3 - i]]));
      }
      if (phase === 'CFP Quarterfinal') {
        await reload();
        assert.deepEqual(await snapshot(), current);
        assert.equal(await page.evaluate(() => user().gamePlan.tempo), 'Fast');
      }
    }

    assert.equal(current.state.stage, 'rollover');
    assert.equal(current.titles.length, 1);
    assert.equal(current.userTitles, 1);
    await reload();
    assert.deepEqual(await snapshot(), current);
    const playerSeason = await page.evaluate(() => schoolSeasonPlayerStats(team(), S.year).players.map(packPlayerStats));
    await nav('Awards');
    assert.ok(await page.getByRole('heading', { name: 'Heisman Trophy', exact: true }).isVisible());
    assert.ok(await page.getByText(heisman[0].line, { exact: true }).first().isVisible());
    await nav('Office');
    const championStaff = await page.evaluate(() => [team().oc, team().dc]);
    await page.getByRole('button', { name: 'Coordinator Contracts', exact: true }).click();
    assert.equal(await page.getByText(/First year together/).count(), 2);
    const extensionYear = current.year + 2;
    const extend = page.getByRole('button', { name: 'Extend DC through ' + extensionYear, exact: true });
    await extend.click();
    const signed = page.getByText('Extension signed through ' + extensionYear, { exact: true });
    assert.ok(await signed.isVisible());
    assert.equal(await extend.count(), 0);
    await reload();
    await page.getByRole('button', { name: 'Coordinator Contracts', exact: true }).click();
    assert.ok(await signed.isVisible());
    await nav('Office');
    await sim('Start Next Season');
    assert.deepEqual(await page.evaluate(() => [team().oc, team().dc]), championStaff);
    const rollover = await snapshot();
    assert.equal(rollover.year, current.year + 1);
    assert.equal(rollover.week, 1);
    assert.equal(rollover.seasonCount, 1);
    assert.equal(rollover.state, undefined);
    const checkReputation = (previous, next, year, historyLength) => {
      assert.ok(next.reputation.some(([rating], teamId) => rating !== previous.reputation[teamId][0]));
      for (const [teamId, [rating, prestige, history]] of next.reputation.entries()) {
        assert.ok(rating >= 10 && rating <= 100);
        assert.ok(Math.abs(rating - previous.reputation[teamId][0]) <= 5.01);
        assert.equal(prestige, rating >= 85 ? 5 : rating >= 65 ? 4 : rating >= 45 ? 3 : rating >= 25 ? 2 : 1);
        assert.equal(history.length, historyLength);
        assert.deepEqual(history.at(-1), { year, rating, prestige });
      }
    };
    checkReputation(current, rollover, current.year, 1);
    await reload();
    assert.deepEqual((await snapshot()).reputation, rollover.reputation);
    assert.deepEqual(rollover.awards, current.awards);
    assert.deepEqual(await page.evaluate(year => team().playerStatHistory.find(season => season.year === year).players, current.year), playerSeason);
    assert.ok(await page.evaluate(() => team().roster.every(p => p.stats.games === 0)));
    await nav('Player Stats');
    await page.getByRole('combobox', { name: 'Season', exact: true }).selectOption(String(current.year));
    assert.ok(await page.locator('table[aria-label="Passing statistics"] tbody tr').first().isVisible());
    assert.ok(await page.getByText(/team games tracked/).isVisible());
    await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption('Defense');
    await page.getByRole('combobox', { name: 'School', exact: true }).selectOption('-1');
    assert.equal(await page.locator('table[aria-label="Defense statistics"] tbody tr').count(), 25);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await nav('Office');
    assert.ok(await page.evaluate(() => {
      const season = S.seasonHistory.at(-1);
      return season.playoffGames.length === 11 && season.champion === team().name &&
        team().roster.some(p => p.growthYear === season.year) &&
        S.teams.every(t => t.classHistory.at(-1).count <= ANNUAL_SIGNING_LIMIT) &&
        team().classHistory.at(-1).count === 0 && user().simSeasons === 1;
    }));

    await completeOffseason();
    console.log('Championship, popup controls, first rollover, and offseason stages verified.');
    await regularSeason();
    await sim('Sim Week · Conference Championships');
    let eliminationWeek;
    for (const [label, phase, count] of rounds) {
      before = await snapshot();
      const played = await page.evaluate(() => {
        const game = upcomingPostseasonGame(team().id);
        return game?.stage === postseasonStage().id && game.phase.startsWith('CFP');
      });
      await sim(label, -1);
      current = await snapshot();
      checkWeek(before, current, phase, count);
      if (played) {
        await nav('My Postseason');
        assert.ok(await page.getByText(/Your school was eliminated from the CFP/).isVisible());
        assert.equal(eliminationWeek, undefined);
        eliminationWeek = before.week;
        await reload();
        assert.deepEqual(await snapshot(), current);
      }
    }
    assert.ok(eliminationWeek === 14 || eliminationWeek === 15);
    assert.equal(current.userTitles, 1);
    assert.equal(current.titles.length, 1);
    await page.evaluate(() => { window.retirementFixture = JSON.stringify(S); });
    await sim('Start Next Season');
    assert.equal(await page.evaluate(() => team().dc), championStaff[1]);
    assert.deepEqual(await page.evaluate(id => S.coachingTree.find(entry => entry.coachId === id)
      .seasons.map(season => season.nationalTitle), championStaff[1]), [true, false]);
    const secondRollover = await snapshot();
    assert.equal(secondRollover.seasonCount, 2);
    assert.equal(secondRollover.year, rollover.year + 1);
    checkReputation(current, secondRollover, current.year, 2);
    assert.equal(await page.evaluate(() => audit().passed), true);
    await nav('My Postseason');
    assert.ok(await page.getByText('Past Seasons', { exact: true }).isVisible());
    await page.evaluate(() => {
      S = JSON.parse(window.retirementFixture);
      user().simSeasons = 34;
      tab = 'Office';
      render();
    });
    await sim('Start Next Season');
    assert.equal(await page.evaluate(() => S.ended && user().retired && user().simSeasons === 35), true);
    assert.equal(await page.getByRole('button', { name: 'Start Next Season', exact: true }).count(), 0);
    const retirement = await snapshot();
    assert.ok(retirement.reputation.every(([, , history]) => history.length === 2));
    await page.evaluate(() => endSeason());
    assert.deepEqual(await snapshot(), retirement);
    assert.deepEqual(errors, []);
    console.log('Passed: two seasons, player stat archives, Heisman, CFP seeding and rounds, championship, elimination, coordinator retention, bowls, weekly management, IndexedDB, popups, rollover, and retirement.');
  } finally {
    await browser.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => server.close());
