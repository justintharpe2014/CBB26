// Run with Playwright installed: node tests/recruiting-classes.cjs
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
    const board = name => main.getByRole('button', { name, exact: true }).click();
    const results = main.locator('#recruiting-board-results');
    await page.goto('http://127.0.0.1:' + server.address().port);
    await waitStatus('New career ready — saved');
    const fixture = await page.evaluate(() => {
      const home = team();
      const rival = S.teams.find(t => t.id !== home.id);
      const [mine, theirs, open] = S.recruits.filter(r => r.stars === 3).slice(0, 3);
      Object.assign(mine, { name: 'Class Fixture Local', committed: home.id, target: true, offer: true });
      Object.assign(theirs, { name: 'Class Fixture Rival', committed: rival.id, target: true, offer: true });
      Object.assign(open, { name: 'Class Fixture Open', target: true, offer: true });
      home.classHistory.push({ year: S.year - 1, rank: 41, count: 19 });

      // Keep goals from a legacy save while adding the new objective.
      const goals = sdGoalInit(user());
      goals.goals = goals.goals.filter(goal => goal.id !== 'recruitingRank');
      goals.awarded.push('wins');
      const updated = sdGoalInit(user());
      return {
        school: home.name, mine: mine.id, open: open.id, year: S.year,
        target: updated.goals.find(goal => goal.id === 'recruitingRank').target,
        priorAwardPreserved: updated.awarded.includes('wins')
      };
    });
    assert.ok(fixture.priorAwardPreserved);

    await nav('Recruiting');
    await main.getByRole('textbox', { name: 'Search prospects' }).fill('Class Fixture');
    for (const view of ['All', 'Targets', 'Offers']) {
      await board(view);
      assert.ok(await results.getByText('Class Fixture Open', { exact: true }).isVisible(), view);
      assert.equal(await results.getByText('Class Fixture Local', { exact: true }).count(), 0, view);
      assert.equal(await results.getByText('Class Fixture Rival', { exact: true }).count(), 0, view);
    }
    await board('Committed');
    assert.ok(await results.getByText('Class Fixture Local', { exact: true }).isVisible());
    assert.ok(await results.getByText('Committed to ' + fixture.school, { exact: false }).isVisible());
    assert.equal(await results.getByText('Class Fixture Rival', { exact: true }).count(), 0);
    assert.equal(await results.getByText('Class Fixture Open', { exact: true }).count(), 0);

    await results.getByRole('button', { name: 'Full Recruiting Card' }).click();
    assert.equal(await page.locator('#modal').getByRole('button', { name: 'Scout' }).count(), 0);
    await page.locator('#modal').getByRole('button', { name: 'Close', exact: true }).click();
    const scoutingProtected = await page.evaluate(id => {
      const before = S.hours;
      recruitAction(id, 'Scout');
      return S.hours === before;
    }, fixture.mine);
    assert.ok(scoutingProtected);

    await nav('Rankings');
    await main.getByRole('button', { name: 'Recruiting Classes', exact: true }).click();
    assert.ok(await main.getByText('Current AD goal · Top ' + fixture.target + ' nationally').isVisible());
    assert.equal(await main.getByText(/AD goal · Top .* · Met/).count(), 0);

    await page.evaluate(({ mine, open }) => {
      const school = team();
      const rival = S.teams.find(t => t.id !== school.id);
      const awardXP = sdAwardXP;
      window.recruitingGoalAwards = [];
      sdAwardXP = (coach, amount, reason) => {
        if (coach.id === S.user && reason?.endsWith('in National Recruiting')) {
          recruitingGoalAwards.push(amount);
        }
        return awardXP(coach, amount, reason);
      };
      const kept = S.recruits.find(r => r.id === mine);
      const unsigned = S.recruits.find(r => r.id === open);
      unsigned.offer = false;
      S.recruits = [kept, unsigned];
      S.week = 18;
      S.postseasonState = {
        year: S.year, stage: 'rollover',
        field: [school.id, ...S.teams.filter(t => t.id !== school.id).slice(0, 11).map(t => t.id)]
      };
      S.postseason.push({
        year: S.year, week: 17, played: true, phase: 'CFP National Championship',
        winner: rival.id, a: rival.id, b: school.id, sa: 21, sb: 14
      });
    }, fixture);
    await nav('Office');
    await main.getByRole('button', { name: 'Start Next Season', exact: true }).click();
    await waitStatus('Saved:.*' + (fixture.year + 1) + ' Week 1');
    const final = await page.evaluate(() => {
      return { record: team().classHistory.at(-1), awarded: recruitingGoalAwards };
    });
    assert.deepEqual(final.record.goal, { target: fixture.target, met: true });
    assert.deepEqual(final.awarded, [160]);
    assert.equal(final.record.count, 1);
    assert.equal(final.record.points, 9);
    assert.equal(final.record.signees[0].name, 'Class Fixture Local');

    await page.reload();
    await waitStatus('Continued:');
    await nav('Rankings');
    await main.getByRole('button', { name: 'Recruiting Classes', exact: true }).click();
    const year = main.getByRole('combobox', { name: 'Signing class' });
    assert.equal(await year.inputValue(), String(fixture.year));
    assert.ok(await main.getByText('AD goal · Top ' + fixture.target + ' · Met', { exact: true }).isVisible());
    await main.getByText('National signing class standings', { exact: true }).click();
    const schoolRow = await main.locator('.office-own-row td').allTextContents();
    assert.deepEqual(schoolRow, [String(final.record.rank), fixture.school, '1', '0', '0', '9']);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
    await year.selectOption(String(fixture.year - 1));
    assert.ok(await main.getByText(fixture.school + ' · #41 nationally', { exact: true }).isVisible());

    await nav('Recruiting');
    if (!(await results.getByText(/signed class/).count())) await board('Committed');
    assert.ok(await results.getByText('Signed with ' + fixture.school, { exact: false }).isVisible());
    const missed = await page.evaluate(() => {
      const coach = user();
      const state = sdGoalInit(coach);
      const target = state.goals.find(goal => goal.id === 'recruitingRank').target;
      coach.sdADConfidence = 65;
      const beforeXP = coach.xp;
      const emptyClass = { year: S.year, rank: 1, count: 0 };
      sdGradeRecruitingClass(team(), emptyClass);
      sdGradeRecruitingClass(team(), emptyClass);
      return {
        target, goal: emptyClass.goal, confidence: coach.sdADConfidence, xp: coach.xp - beforeXP,
        results: state.results.filter(result => result.id === 'recruitingRank').map(result => result.completed)
      };
    });
    assert.deepEqual(missed.goal, { target: missed.target, met: false });
    assert.equal(missed.confidence, 63);
    assert.equal(missed.xp, 0);
    assert.deepEqual(missed.results, [false]);
    assert.deepEqual(errors, []);
    console.log('Passed active-board exclusions, signing labels, AD goals met and missed, one-time grading, historical recaps, and IndexedDB reload.');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => server.close());
