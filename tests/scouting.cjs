// Run with Playwright installed: node tests/scouting.cjs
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
    const close = () => modal.getByRole('button', { name: 'Close', exact: true }).click();
    const stats = () => modal.locator('.scout-report dd').allTextContents();
    const offer = name => main.locator('#recruiting-board-results .card').filter({ hasText: name })
      .getByRole('button', { name: 'Full Recruiting Card' }).click();
    await page.goto('http://127.0.0.1:' + server.address().port);
    await waitStatus('New career ready — saved');

    const setup = await page.evaluate(() => {
      const school = team();
      const [gem, bust] = S.recruits.filter(r => r.stars === 3 && r.pos === 'QB');
      Object.assign(gem, { name: 'Forecast Quarterback', ovr: 70, pot: 95, dev: 'Elite' });
      Object.assign(bust, { name: 'Question Quarterback', ovr: 48, pot: 54, dev: 'Normal' });
      for (let i = 0; schoolPriorityKeys(gem)[0] !== 'playingTime'; i++) gem.scoutingKey = 'priority-fixture-' + i;
      for (const player of school.roster.filter(p => p.pos === 'QB')) player.yr = 4;
      const before = schoolGradeProfile(school).grades.prestige;
      school.reputation = 90;
      const after = schoolGradeProfile(school).grades.prestige;
      const random = Math.random;
      let initial;
      try {
        Math.random = () => 0;
        initial = influence(gem, school);
      } finally {
        Math.random = random;
      }
      return { school: school.name, gem: gem.id, identity: scoutingIdentity(gem), bust: bust.id, before, after, initial,
        expected: school.prestige * 5 + (gem.home === 'AR' && school.name.includes('Arkansas') ? 15 : 0) + schoolPitchBonus(gem, school) };
    });
    assert.ok(setup.after > setup.before);
    assert.equal(setup.initial, setup.expected);
    await nav('School Grades');
    assert.ok(await main.getByRole('heading', { name: 'School Grades', exact: true }).isVisible());
    assert.ok(await main.getByText(setup.school, { exact: false }).first().isVisible());
    assert.ok(await main.getByRole('heading', { name: 'Championship contender', exact: true }).isVisible());
    await nav('Recruiting');
    const search = main.getByRole('textbox', { name: 'Search prospects' });
    await search.fill('Forecast Quarterback');
    await offer('Forecast Quarterback');
    const pitch = modal.getByRole('button', { name: /^Pitch School Grade/ });
    const pitchGrade = modal.getByRole('combobox', { name: 'School grade to pitch' });
    const fit = modal.getByText('School Fit', { exact: true });
    await fit.click();
    assert.equal(await modal.locator('details .scout-ratings').getByText('Unknown', { exact: true }).count(), 3);
    assert.equal(await pitch.count(), 0);
    assert.equal(await page.evaluate(id => { pitchRecruitGrade(id, 'playingTime'); return S.hours; }, setup.gem), 600);
    assert.equal((await stats()).filter(value => value === '—').length, 6);
    assert.equal(await modal.getByText('Gem', { exact: true }).count(), 0);
    const scout = modal.getByRole('button', { name: 'Scout', exact: true });
    await scout.click();
    assert.ok(await modal.getByText('Priority 1 · Playing time', { exact: true }).isVisible());
    assert.ok(await modal.getByText(/playing time · 0 projected ahead · 1 starting spot/).isVisible());
    assert.equal(await modal.locator('details .scout-ratings').getByText('Unknown', { exact: true }).count(), 2);
    assert.equal((await stats()).filter(value => /^\d+$/.test(value)).length, 3);
    await scout.click();
    assert.equal((await stats()).filter(value => /^\d+$/.test(value)).length, 6);
    assert.equal(await modal.getByText('Gem', { exact: true }).count(), 0);
    await scout.click();
    const skillRatings = await stats();
    assert.ok(await modal.getByText('Gem', { exact: true }).isVisible());
    assert.equal(await modal.locator('details .scout-ratings dd').count(), 3);
    const afterThree = await page.evaluate(id => {
      const before = S.hours;
      recruitAction(id, 'Scout');
      return { spent: 600 - before, unchanged: S.hours === before };
    }, setup.gem);
    assert.deepEqual(afterThree, { spent: 30, unchanged: true });
    assert.equal(await pitchGrade.locator('option').count(), 11);
    assert.match(await pitchGrade.locator('option[value="playingTime"]').textContent(), /Playing time · A\+ · \+18 bonus/);
    await pitchGrade.selectOption('playingTime');
    await pitch.click();
    assert.match(await modal.getByRole('status').innerText(), /Playing time \(A\+\).*18 priority bonus/s);
    assert.ok(await pitch.isDisabled());
    const highSchoolPitch = await page.evaluate(({ id, startingInterest }) => {
      const school = team(), recruit = S.recruits.find(r => r.id === id);
      const result = recruit.gradePitches[school.id];
      const profile = schoolGradeProfile(school);
      const unmatched = SCHOOL_PITCH_GRADES.find(key => !schoolPriorityKeys(recruit).includes(key));
      const unrelatedBonus = evaluateSchoolPitch(recruit, profile, unmatched).bonus;
      const secondaryBonus = evaluateSchoolPitch(recruit, profile, schoolPriorityKeys(recruit)[1]).bonus;
      const before = S.hours;
      pitchRecruitGrade(id, 'playingTime');
      return { grade: result.grade, bonus: result.bonus, saved: recruit.interest[school.id] - startingInterest === result.gain,
        hours: before, unchanged: S.hours === before, unrelatedBonus, secondaryBonus };
    }, { id: setup.gem, startingInterest: setup.initial });
    assert.deepEqual({ ...highSchoolPitch, secondaryBonus: highSchoolPitch.secondaryBonus < highSchoolPitch.bonus },
      { grade: 'A+', bonus: 18, saved: true, hours: 545, unchanged: true, unrelatedBonus: 0, secondaryBonus: true });
    await close();
    assert.ok(await main.getByText('Gem', { exact: true }).isVisible());
    await search.fill('Question Quarterback');
    await offer('Question Quarterback');
    for (let i = 0; i < 3; i++) await scout.click();
    assert.ok(await modal.getByText('Bust', { exact: true }).isVisible());
    await close();
    await waitStatus('Saved:.*Week 1$');
    await page.reload();
    await waitStatus('Continued:.*Week 1$');
    await nav('Recruiting');
    await search.fill('Forecast Quarterback');
    await offer('Forecast Quarterback');
    assert.deepEqual(await stats(), skillRatings);
    assert.ok(await pitch.isDisabled());
    assert.match(await modal.getByRole('status').innerText(), /18 priority bonus/);
    await close();

    const year = await page.evaluate(id => {
      const school = team();
      const other = S.teams.find(t => t.id !== school.id);
      const recruit = S.recruits.find(r => r.id === id);
      recruit.committed = school.id;
      S.recruits = [recruit];
      S.week = 18;
      S.postseasonState = { year: S.year, stage: 'rollover', field: [school.id, other.id] };
      S.postseason.push({ year: S.year, week: 17, played: true, a: school.id, b: other.id, winner: other.id,
        phase: 'CFP National Championship', sa: 21, sb: 24 });
      return S.year;
    }, setup.gem);
    await nav('Office');
    await main.getByRole('button', { name: 'Start Next Season', exact: true }).click();
    await waitStatus('Saved:.*' + (year + 1) + ' Week 1$');
    const signed = await page.evaluate(id => {
      const player = team().roster.find(p => p.scoutingKey === id);
      return { overall: player.ovr, attributes: SCOUTING_GROUPS.QB.skills.map(skill => String(scoutingAttribute(player, skill))) };
    }, setup.identity);
    assert.deepEqual(signed, { overall: 70, attributes: skillRatings });

    const { portalIds, outgoing } = await page.evaluate(() => {
      const school = team();
      const source = S.teams.find(t => t.id !== school.id);
      const [gem, bust] = source.roster.filter(player => player.pos === 'WR');
      Object.assign(gem, { name: 'Portal Upside', yr: 2, ovr: 73, pot: 98, dev: 'Elite' });
      Object.assign(bust, { name: 'Portal Ceiling', yr: 2, ovr: 72, pot: 74, dev: 'Normal' });
      sdInit().transfers = [gem, bust].map(p => ({
        id: p.id, name: p.name, pos: p.pos, ovr: p.ovr, from: source.id, to: null, year: S.year, cost: 30
      }));
      const outbound = school.roster.find(p => p.pos === 'WR');
      sdInit().transfers.push({
        id: outbound.id, name: outbound.name, pos: outbound.pos, ovr: outbound.ovr,
        from: school.id, to: null, year: S.year, cost: 30
      });
      return { portalIds: [gem.id, bust.id], outgoing: outbound.id };
    });
    page.once('dialog', dialog => dialog.accept());
    await main.getByRole('button', { name: 'Open transfer portal', exact: true }).click();
    const transfer = name => main.locator('article.card').filter({ hasText: name })
      .getByRole('button', { name: 'Scouting Report', exact: true }).click();
    await main.getByText('Full position breakdown', { exact: true }).click();
    assert.ok(await main.getByText(/^In portal ·/).isVisible());
    await main.getByRole('button', { name: 'Find C transfers', exact: true }).click();
    const portalPosition = main.getByRole('combobox', { name: 'Position', exact: true });
    assert.equal(await portalPosition.inputValue(), 'C');
    assert.ok(await main.getByText('No transfers available for this selection.').isVisible());
    await portalPosition.selectOption('WR');
    await transfer('Portal Upside');
    assert.equal((await stats()).filter(value => value === '—').length, 6);
    const portalScout = modal.getByRole('button', { name: /^Scout ·/ });
    for (let i = 0; i < 3; i++) await portalScout.click();
    assert.ok(await modal.getByText('Gem', { exact: true }).isVisible());
    const portalRatings = await stats();
    await close();
    await transfer('Portal Ceiling');
    for (let i = 0; i < 3; i++) await portalScout.click();
    assert.ok(await modal.getByText('Bust', { exact: true }).isVisible());
    await close();
    assert.ok(await page.evaluate(ids => ids.every(id => {
      const entry = S.management.transfers.find(p => p.id === id);
      return entry.scouting[team().id] === 100 && !entry.pursuit;
    }), portalIds));
    await waitStatus('Saved:.*' + (year + 1) + ' Week 1$');
    await page.reload();
    await waitStatus('Continued:.*' + (year + 1) + ' Week 1$');
    await nav('Transfer Portal');
    await transfer('Portal Upside');
    assert.deepEqual(await stats(), portalRatings);
    assert.ok(await modal.getByText('Gem', { exact: true }).isVisible());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
    await close();
    await page.evaluate(() => { user().role = 'DC'; render(); });
    assert.equal(await main.getByText(/Portal Upside/).count(), 0);
    await page.evaluate(() => {
      user().role = 'HC';
      team().nil = 1500;
      S.offseason.portalWeek = 4;
      render();
    });
    const portalGem = main.locator('article.card').filter({ hasText: 'Portal Upside' });
    await transfer('Portal Upside');
    assert.equal(await pitchGrade.locator('option').count(), 11);
    assert.ok(await modal.getByText(new RegExp((year + 1) + ' playing time · .* · 3 starting spots')).isVisible());
    const portalHoursBefore = await page.evaluate(() => S.hours);
    await pitch.click();
    assert.match(await modal.getByRole('status').innerText(), /priority bonus/);
    assert.ok(await pitch.isDisabled());
    assert.ok(await page.evaluate(id => {
      const bid = S.management.transfers.find(entry => entry.id === id).pursuit[team().id];
      return bid.interest === bid.pitch.gain && bid.lastWeek === 4;
    }, portalIds[0]));
    assert.equal(await page.evaluate(() => S.hours), portalHoursBefore - 25);
    await close();
    assert.ok(await portalGem.getByRole('button', { name: 'Contacted', exact: true }).isDisabled());
    await page.evaluate(() => { Math.random = () => .5; });
    await page.evaluate(id => {
      const outbound = S.management.transfers.find(p => p.id === id);
      const destination = S.teams.find(t => t.id !== outbound.from && t.roster.length < 95 && t.nil >= outbound.cost);
      outbound.pursuit = { [destination.id]: { interest: 100, lastWeek: 4 } };
    }, outgoing);
    await main.getByRole('button', { name: 'Sim Portal Week', exact: true }).click();
    const moved = await page.evaluate(({ id, outgoing }) => {
      const entry = S.management.transfers.find(p => p.id === id);
      const player = team().roster.find(p => p.id === id);
      const row = sdRecruitingPriorities(team()).find(row => row.pos === 'WR');
      return { signed: entry.to === team().id && !!player, gone: !S.teams[entry.from].roster.some(p => p.id === id),
        forecastUpdated: row.first.filter(p => p.id === id).length === 1 && !row.first.some(p => p.id === outgoing),
        attrs: SCOUTING_GROUPS.WR.skills.map(skill => String(scoutingAttribute(player, skill))) };
    }, { id: portalIds[0], outgoing });
    assert.deepEqual(moved, { signed: true, gone: true, forecastUpdated: true, attrs: portalRatings });
    assert.deepEqual(errors, []);
    console.log('Passed school grades, hidden priorities, targeted recruiting and portal pitches, once-per-week guards, signing ratings, and IndexedDB reload.');
  } finally {
    await browser.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => server.close());
