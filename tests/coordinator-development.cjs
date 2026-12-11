// Run with Playwright installed: node tests/coordinator-development.cjs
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
    const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const main = page.locator('#main');
    const nav = name => page.getByRole('combobox', { name: 'Game screen' }).selectOption(name);
    const waitStatus = pattern => page.waitForFunction(pattern =>
      new RegExp(pattern).test(document.getElementById('sd-save-status')?.textContent), pattern);
    const simulate = async week => {
      await nav('Office');
      await main.getByRole('button', { name: 'Simulate Week', exact: true }).click();
      const spotlight = page.locator('#spotlight').getByRole('button', { name: 'Continue Dynasty' });
      if (await spotlight.isVisible()) await spotlight.click();
      await waitStatus('Saved:.*Week ' + week);
    };
    const plans = () => page.evaluate(() => sdDevState().assignments
      .filter(plan => plan.teamId === team().id)
      .map(plan => ({
        ...plan,
        side: SD_DEFENSE.includes(team().roster.find(p => p.id === plan.playerId).pos) ? 'DC' : 'OC'
      })));
    const slots = entries => ['OC', 'DC'].map(side => entries.filter(entry => entry.side === side).length);

    await page.goto('http://127.0.0.1:' + server.address().port);
    await waitStatus('New career ready — saved');
    await nav('Recruiting');
    const search = main.getByRole('textbox', { name: 'Search prospects' });
    const position = main.getByRole('combobox', { name: 'Position' });
    const results = main.locator('#recruiting-board-results .avatar');
    for (const [query, expected] of [[' c ', 'C'], ['Centers', 'C'], ['CB', 'CB'], ['FS', 'FS']]) {
      await search.fill(query);
      const positions = await results.allTextContents();
      assert.ok(positions.length && positions.every(code => code === expected), query);
    }
    await search.fill('');
    await position.selectOption('DT');
    const tackles = await results.allTextContents();
    assert.ok(tackles.length && tackles.every(code => code === 'DT'));
    const needs = main.locator('.sd-needs');
    assert.ok(await needs.getByRole('heading', { name: 'Immediate needs' }).isVisible());
    assert.ok(await needs.getByRole('heading', { name: 'Near-future needs' }).isVisible());
    assert.equal(await needs.getByRole('table').count(), 0);
    const breakdown = needs.getByText('Full position breakdown', { exact: true });
    await breakdown.click();
    assert.ok(await needs.getByRole('columnheader', { name: 'Additional need next year' }).isVisible());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
    await breakdown.click();

    const priority = needs.locator('.sd-need-buttons button').first();
    const priorityPosition = await priority.locator('strong').innerText();
    await search.fill('zzzzzzzz');
    await priority.click();
    assert.equal(await position.inputValue(), priorityPosition);
    assert.equal(await search.inputValue(), '');
    const prioritized = await results.allTextContents();
    assert.ok(prioritized.length && prioritized.every(code => code === priorityPosition));
    await position.selectOption('');

    const projection = await page.evaluate(() => {
      const recruit = S.recruits.find(r => r.pos === 'C');
      const before = recruit.committed;
      const school = { id: team().id, roster: [{ pos: 'C', yr: 4 }, { pos: 'C', yr: 3 }, { pos: 'C', yr: 2 }] };
      try {
        const shortage = () => {
          const row = sdRecruitingPriorities(school).find(row => row.pos === 'C');
          return [row.need, row.futureNeed];
        };
        const beforeCommit = shortage();
        recruit.committed = school.id;
        const afterCommit = shortage();
        school.roster.push({ pos: 'C', yr: 1 });
        return [beforeCommit, afterCommit, shortage()];
      } finally {
        recruit.committed = before;
      }
    });
    assert.deepEqual(projection, [[1, 1], [0, 1], [0, 0]]);

    const starterProjection = await page.evaluate(() => {
      const school = {
        id: team().id,
        roster: [
          { id: 'tackle-senior-a', pos: 'OT', yr: 4, ovr: 92 },
          { id: 'tackle-senior-b', pos: 'OT', yr: 4, ovr: 91 },
          { id: 'tackle-junior', pos: 'OT', yr: 3, ovr: 86 },
          { id: 'tackle-young', pos: 'OT', yr: 1, ovr: 68 }
        ]
      };
      const recruits = S.recruits;
      const prospect = { id: 'tackle-commit', pos: 'OT', committed: school.id, stars: 3, ovr: 88 };
      const project = () => sdRecruitingPriorities(school).find(row => row.pos === 'OT');
      const details = row => [row.first.length, row.second.length, row.starterNeed, row.futureStarterNeed];
      try {
        S.recruits = [prospect];
        const estimated = details(project());
        prospect.scout = 35;
        const scouted = details(project());
        school.roster[2].redshirt = true;
        const redshirt = details(project());
        S.offseason = { year: S.year, portalWeek: 1 };
        const offseason = project();
        return {
          estimated, scouted, redshirt, immediateIsCurrentYear: offseason.firstYear === S.year,
          commitCounts: [offseason.first, offseason.second].map(list => list.filter(p => p.incoming).length)
        };
      } finally {
        S.recruits = recruits;
        delete S.offseason;
      }
    });
    assert.deepEqual(starterProjection, {
      estimated: [3, 2, 1, 1], scouted: [3, 2, 0, 1], redshirt: [3, 3, 0, 0],
      immediateIsCurrentYear: true, commitCounts: [0, 1]
    });

    await simulate(2);
    let active = await plans();
    assert.deepEqual(slots(active), [3, 3]);
    assert.ok(active.every(plan => plan.automated && plan.sessions === 1));

    await nav('Player Development');
    await main.getByText(/Eligible Players/).click();
    await main.getByRole('button', { name: 'Train Player', exact: true }).first().click();
    active = await plans();
    assert.deepEqual(slots(active), [3, 3]);
    const manual = active.find(plan => !plan.automated);
    assert.ok(manual);
    await waitStatus('Saved:.*Week 2');
    await page.reload();
    await waitStatus('Continued:.*Week 2');
    assert.deepEqual(await plans(), active);

    const cappedChoice = await page.evaluate(() => {
      const school = team();
      const assignments = sdDevState().assignments;
      for (const plan of assignments) {
        const player = school.roster.find(p => p.id === plan.playerId);
        if (SD_OFFENSE.includes(player?.pos)) delete plan.automated; // Legacy manual plans.
      }
      return school.roster.find(p =>
        SD_OFFENSE.includes(p.pos) && p.pot > p.ovr && !assignments.some(a => a.playerId === p.id)
      ).id;
    });
    const full = await plans();
    await page.evaluate(id => sdDevAssign(id), cappedChoice);
    assert.deepEqual(await plans(), full);

    // Start each coordinator fixture with one manual plan on their own unit.
    for (const [role, week, expected] of [['OC', 3, [1, 3]], ['DC', 4, [3, 1]]]) {
      const mine = await page.evaluate(role => {
        user().role = role;
        sdDevState().assignments = [];
        const player = team().roster.find(p => sdCanDevelop(p) && p.pot > p.ovr);
        sdDevAssign(player.id);
        return player.id;
      }, role);
      await simulate(week);
      active = await plans();
      assert.deepEqual(slots(active), expected);
      assert.ok(active.every(plan => plan.sessions === 1 && plan.automated === (plan.side !== role)));
      const other = active.find(plan => plan.side !== role);
      await page.evaluate(id => sdDevAssign(id), other.playerId);
      assert.deepEqual(await plans(), active);
      assert.ok(active.some(plan => plan.playerId === mine));
    }

    assert.deepEqual(errors, []);
    console.log('Passed two-season roster forecasts, exact position search, both three-slot AI units, manual priority, coordinator permissions, weekly progress, and IndexedDB reload.');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
