// Run with Playwright installed: node tests/basketball.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '../basketball');
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.jpg': 'image/jpeg' };
const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = pathname === '/basketball/' ? 'index.html' : pathname.replace(/^\/basketball\//, '');
  if (!/^(?:assets\/)?[\w.-]+$/.test(file) || !mime[path.extname(file)]) return res.writeHead(404).end();
  try {
    const contents = await fs.readFile(path.join(root, file));
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] }).end(contents);
  } catch {
    res.writeHead(404).end();
  }
});

async function engine() {
  const sim = await import('../basketball/simulation.js');
  const programs = await import('../basketball/programs.js');
  const schoolId = sim.startingSchools('II').find(s => s.name === 'Washburn').id;
  assert.throws(() => sim.createCareer({ coach: 'Coach Green', schoolId: 'duke' }), /eligible/);
  assert.ok(sim.startingSchools('I').length >= 12);
  const state = sim.createCareer({ coach: 'Coach Green', schoolId, seed: 41 });
  const school = sim.currentSchool(state);
  for (const t of Object.values(state.teams)) {
    const games = sim.schoolSchedule(state, t.id);
    assert.equal(games.length, 28, t.name);
    for (let week = 1; week <= 14; week++) assert.equal(games.filter(g => g.week === week).length, 2, t.name);
    const divisional = games.filter(g => state.teams[g.a === t.id ? g.b : g.a].conference === t.conference);
    assert.equal(divisional.length, t.division === 'II' ? 10 : 14);
  }
  for (const p of school.roster) {
    p.overall = 91;
    p.ratings = { shooting: 91, finishing: 91, passing: 91, defense: 91, rebounding: 91 };
  }
  const recruit = state.recruits.find(p => sim.recruitAvailable(state, p));
  recruit.competition = [];
  const lost = state.recruits.find(p => p !== recruit && sim.recruitAvailable(state, p));
  const rival = Object.values(state.teams).find(t => t.id !== schoolId && t.division === 'II');
  lost.competition = [{ schoolId: rival.id, interest: 76 }];
  assert.ok(sim.recruitAction(state, lost.id, 'offer'));
  assert.ok(sim.recruitAction(state, recruit.id, 'scout'));
  assert.ok(sim.recruitAction(state, recruit.id, 'pitch', recruit.priority));
  assert.equal(sim.recruitAction(state, recruit.id, 'pitch', recruit.priority), false);
  assert.ok(sim.recruitAction(state, recruit.id, 'offer'));
  assert.equal(state.hours, 75);
  assert.ok(sim.advance(state));
  assert.equal(state.week, 2);
  assert.equal(state.hours, 120);
  for (const game of sim.schoolSchedule(state, schoolId).filter(g => g.result)) {
    game.result.box.forEach((box, side) => {
      assert.equal(box.reduce((sum, row) => sum + row.points, 0), game.result.scores[side]);
      assert.equal(box.reduce((sum, row) => sum + row.minutes, 0), 200 + 25 * game.result.overtime);
    });
  }

  recruit.interest = 100;
  while (state.phase === 'regular' && state.week <= 5) assert.ok(sim.advance(state));
  assert.equal(recruit.committedTo, schoolId);
  assert.equal(lost.committedTo, rival.id);
  assert.equal(sim.recruitAvailable(state, recruit), false);
  assert.equal(sim.recruitAvailable(state, lost), false);
  assert.equal(sim.recruitAction(state, recruit.id, 'contact'), false);
  assert.equal(state.recruitingNews.find(entry => entry.id === lost.id).schoolId, rival.id);
  while (state.phase === 'regular') assert.ok(sim.advance(state));
  const semi = sim.currentGames(state).find(g => g.bracket === school.conference && [g.a, g.b].includes(schoolId));
  assert.ok(semi, 'A dominant team reaches its conference tournament');
  const eliminated = structuredClone(state);
  const weakSchool = sim.currentSchool(eliminated);
  for (const p of weakSchool.roster) {
    p.overall = 35;
    for (const rating of Object.keys(p.ratings)) p.ratings[rating] = 35;
  }
  assert.ok(sim.startCourtside(eliminated, semi.id));
  while (sim.courtsideMoment(eliminated)) {
    const upcoming = sim.courtsideMoment(eliminated);
    assert.ok(sim.callCourtside(eliminated, sim.COURTSIDE_CALLS[upcoming.kind][1].id, eliminated.courtside.calls.length));
  }
  assert.ok(sim.finishCourtside(eliminated, semi.id));
  assert.notEqual(eliminated.games.find(game => game.id === semi.id).result.winner, schoolId);
  assert.ok(sim.advance(eliminated));
  assert.ok(!sim.currentGames(eliminated).some(game => [game.a, game.b].includes(schoolId)));
  while (eliminated.phase !== 'offseason') assert.ok(sim.advance(eliminated));
  assert.equal(eliminated.coach.seasons[0].conferenceTitle, false);
  assert.equal(eliminated.coach.seasons[0].champion, false);
  assert.ok(sim.startCourtside(state, semi.id));
  const moment = sim.courtsideMoment(state);
  assert.ok(sim.callCourtside(state, sim.COURTSIDE_CALLS[moment.kind][0].id, 0));
  assert.equal(sim.advance(state), false);
  assert.equal(sim.callCourtside(state, sim.COURTSIDE_CALLS[moment.kind][0].id, 0), false);
  const midway = JSON.parse(JSON.stringify(state));
  for (const pending of [state, midway]) {
    assert.ok(sim.simCourtside(pending, 1));
    assert.equal(pending.courtside.calls.filter(call => call.kind === 'offense').length, 4);
    assert.equal(pending.courtside.calls.filter(call => call.kind === 'defense').length, 4);
    assert.equal(pending.courtside.calls.filter(call => !call.staff).length, 1);
    assert.ok(sim.finishCourtside(pending, semi.id));
    assert.equal(sim.finishCourtside(pending, semi.id), false);
  }
  assert.deepEqual(semi.result, midway.games.find(game => game.id === semi.id).result);
  for (const [side, id] of [semi.a, semi.b].entries()) {
    const box = semi.result.box[side];
    assert.equal(box.reduce((total, row) => total + row.points, 0), semi.result.scores[side], id);
    assert.equal(box.reduce((total, row) => total + row.minutes, 0), 200 + 25 * semi.result.overtime, id);
  }
  const wins = school.wins;
  const gamesPlayed = school.roster.reduce((sum, p) => sum + p.stats.games, 0);
  assert.ok(sim.advance(state));
  assert.equal(school.wins, wins);
  assert.equal(school.roster.reduce((sum, p) => sum + p.stats.games, 0), gamesPlayed);
  assert.ok(sim.currentGames(state).some(g => g.bracket === school.conference && [g.a, g.b].includes(semi.result.winner)));
  while (state.phase !== 'offseason') assert.ok(sim.advance(state));
  assert.equal(state.brackets['national-I'].field.length, 32);
  assert.equal(state.brackets['national-II'].field.length, 16);
  assert.ok(state.history[0].honors.I && state.history[0].honors.II);
  assert.ok(state.coach.seasons[0].wins >= 22);
  assert.equal(state.coach.seasons[0].champion, true);
  assert.equal(recruit.signedTo, schoolId);
  assert.equal(lost.signedTo, rival.id);
  const completed = school.seasons[0];
  assert.equal(completed.signing.players.filter(p => p.id === recruit.id).length, 1);
  assert.ok(completed.signing.rank > 0);
  assert.ok(completed.metWins && completed.metPostseason);
  assert.ok(school.adApproval >= 85);
  assert.ok(programs.athleticDirectorGoals(school, 2027).wins > completed.goals.wins);
  assert.ok(programs.schoolRecords(school, 2027).every(r => r.value > 0 && r.year === 2026));
  assert.ok(Object.values(state.teams).some(t => !t.seasons[0].nationalBid));
  assert.equal(sim.advance(state), false);
  assert.equal(state.history.length, 1);
  assert.equal(sim.startNextSeason(state, 'duke'), false);
  const promotion = state.offers.find(id => state.teams[id].tier === 1);
  assert.ok(promotion, 'A dominant Division II coach earns a low-major offer');
  const restored = JSON.parse(JSON.stringify(state));
  const retained = JSON.parse(JSON.stringify(state));
  assert.ok(sim.startNextSeason(retained));
  assert.equal(retained.hours, 130);
  assert.ok(sim.startNextSeason(restored, promotion));
  assert.equal(sim.currentSchool(restored).division, 'I');
  assert.equal(sim.currentSchool(restored).tier, 1);
  assert.ok(restored.teams[schoolId].roster.some(p => p.id === recruit.id && p.stats.games === 0));
  assert.equal(restored.teams[schoolId].seasons[0].year, 2026);
  while (restored.phase !== 'offseason') assert.ok(sim.advance(restored));
  assert.equal(restored.history.length, 2);
  assert.ok(restored.teams[promotion].seasons.length === 2);
  const ids = Object.values(restored.teams).flatMap(t => t.roster.map(p => p.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(Object.values(restored.teams).every(t => t.roster.length <= 15));
  console.log('Passed two seasons, 28-game schedules, on-court calls, saved games, bracket progression without duplication, elimination, titles, signing ranks, AD goals, program records, and Division II to I promotion.');
}

async function browser() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const app = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await app.newPage({ viewport: { width: 360, height: 760 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:' + server.address().port + '/basketball/');
    await page.getByRole('button', { name: /Begin Coaching Career/ }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
    await page.screenshot({ path: '/tmp/cbb-basketball-mobile-welcome.png' });
    await page.getByRole('radio', { name: /Division I Start at/ }).check();
    assert.ok(await page.locator('[name=school] option[value=maine]').count());
    assert.equal(await page.locator('[name=school] option[value=duke]').count(), 0);
    await page.getByRole('radio', { name: /Division II Work/ }).check();
    await page.getByLabel('Starting school').selectOption('washburn');
    await page.getByLabel('Coach name').fill('Coach Green');
    await page.getByRole('button', { name: /Begin Coaching Career/ }).click();
    await page.getByText('Saved', { exact: true }).waitFor();
    assert.ok(await page.getByRole('heading', { name: 'Washburn', exact: true }).isVisible());
    assert.ok(await page.getByText(/Division II · Week 1/).isVisible());
    const nav = view => page.getByRole('combobox', { name: 'Dynasty screen' }).selectOption(view);
    await nav('Roster');
    const pg = page.getByRole('combobox', { name: 'PG starter', exact: true });
    const backup = await pg.locator('option:not([disabled])').last().getAttribute('value');
    await pg.selectOption(backup);
    assert.equal(await pg.inputValue(), backup);
    await nav('Recruiting');
    await page.getByRole('button', { name: 'Scout Card', exact: true }).first().click();
    const recruitName = await page.getByRole('dialog').getByRole('heading').textContent();
    await page.getByRole('button', { name: /Scout · 10h/ }).click();
    assert.ok(await page.getByText(/50% scouted/).isVisible());
    await page.getByRole('button', { name: /Pitch · 35h/ }).click();
    assert.ok(await page.getByRole('button', { name: 'Pitched this round', exact: true }).isDisabled());
    await page.getByRole('button', { name: 'Offer Scholarship', exact: true }).click();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await nav('Office');
    await page.getByRole('heading', { name: 'AD expectations' }).waitFor();
    await page.getByRole('button', { name: 'Coach Game', exact: true }).first().click();
    const modal = page.getByRole('dialog');
    await modal.getByText(/Call 1 of 8/).waitFor();
    await modal.locator('.call-options button').first().click();
    await modal.getByText(/Call 2 of 8/).waitFor();
    await page.getByText('Saved', { exact: true }).waitFor();
    await page.reload();
    await modal.getByText(/Call 2 of 8/).waitFor();
    assert.ok(await modal.getByText(/Previous call/).isVisible());
    await page.screenshot({ path: '/tmp/cbb-basketball-mobile-courtside.png' });
    await modal.getByRole('button', { name: 'Close', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: /^Sim Week/ }).count(), 0);
    await page.getByRole('button', { name: 'Resume Courtside' }).click();
    await modal.getByRole('button', { name: 'Sim Remaining Calls' }).click();
    await modal.getByRole('button', { name: 'Finish Game & View Box Score' }).click();
    assert.ok(await modal.getByText('Courtside calls · 8', { exact: true }).isVisible());
    await modal.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: /^Sim Week/ }).click();
    await page.getByText('Saved', { exact: true }).waitFor();
    await page.getByRole('button', { name: /^[WL] \d/ }).first().click();
    assert.equal(await page.locator('dialog table').count(), 2);
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.reload();
    await page.getByText('Career loaded', { exact: true }).waitFor();
    assert.ok(await page.getByText(/Division II · Week 2/).isVisible());
    assert.ok(await page.getByText(/#\d+ scoring offense/).isVisible());
    await page.screenshot({ path: '/tmp/cbb-basketball-mobile-office.png' });
    await nav('Program History');
    await page.getByRole('heading', { name: 'Single-season records' }).waitFor();
    assert.ok(await page.getByText(/^\d+ points$/).isVisible());
    await page.getByLabel('Program', { exact: true }).selectOption('maine');
    assert.ok(await page.getByText('Maine · Division I', { exact: true }).isVisible());
    await nav('Roster');
    assert.equal(await pg.inputValue(), backup);
    await nav('Recruiting');
    assert.ok(await page.getByText(/1 offers/).isVisible());
    await page.getByRole('button', { name: 'Committed & Signed' }).click();
    assert.ok(await page.getByText('No verbal commitments yet.').isVisible());
    await nav('Rankings');
    await page.getByRole('button', { name: 'Signing Class Rankings' }).click();
    assert.ok(await page.getByText('The first rankings will appear on Signing Day.').isVisible());
    await page.getByRole('button', { name: 'Prospects', exact: true }).click();
    await page.getByRole('button', { name: 'Show Offers' }).click();
    await page.getByRole('button', { name: 'Scout Card', exact: true }).click();
    for (let count = 0; count < 6; count++) await modal.getByRole('button', { name: /Contact · 20h/ }).click();
    await modal.getByRole('button', { name: 'Close', exact: true }).click();
    await nav('Office');
    for (let week = 2; week <= 5; week++) await page.getByRole('button', { name: /^Sim Week/ }).click();
    await nav('Recruiting');
    assert.ok(await page.getByText('0 matching prospects').isVisible());
    await page.getByRole('button', { name: 'Committed & Signed' }).click();
    const commitment = page.getByRole('listitem').filter({ hasText: recruitName })
      .filter({ has: page.getByText('Committed', { exact: true }) });
    assert.ok(await commitment.isVisible());
    assert.ok(await page.getByText('Committed', { exact: true }).isVisible());
    await nav('Office');
    for (let week = 6; week <= 14; week++) await page.getByRole('button', { name: /^Sim Week/ }).click();
    for (let round = 0; round < 7; round++) await page.getByRole('button', { name: /^Sim Round/ }).click();
    await page.getByText('Saved', { exact: true }).waitFor();
    await page.reload();
    await page.getByRole('button', { name: /Review Offseason/ }).waitFor();
    await nav('Recruiting');
    await page.getByRole('heading', { name: /Signed Class/ }).waitFor();
    const signee = page.getByRole('listitem').filter({ hasText: recruitName })
      .filter({ has: page.getByText('Signed', { exact: true }) });
    assert.ok(await signee.isVisible());
    await page.getByRole('button', { name: 'Class Rankings', exact: true }).click();
    assert.ok(await page.getByRole('table', { name: 'Signing class rankings' }).getByRole('row', { name: /Washburn/ }).isVisible());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
    assert.deepEqual(errors, []);
    console.log('Passed 360 px UI, starting choices, rotations, scouting and pitching, Courtside and Signing Day IndexedDB reloads, box scores, program records, signed recruits, and class rankings.');
  } finally {
    await app.close();
    server.close();
  }
}

engine().then(browser).catch(error => { console.error(error); process.exitCode = 1; server.close(); });
