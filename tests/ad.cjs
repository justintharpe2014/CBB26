const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.jpg': 'image/jpeg' };
const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const file = path.join(root, url.pathname, url.pathname.endsWith('/') ? 'index.html' : '');
  try {
    if (!file.startsWith(root + path.sep) || !mime[path.extname(file)]) throw Error('Not found');
    response.writeHead(200, { 'Content-Type': mime[path.extname(file)] }).end(await fs.readFile(file));
  } catch {
    response.writeHead(404).end();
  }
});

async function engine() {
  const d = await import('../ad/dynasty.js');
  const g = await import('../ad/games.js');
  const staff = await import('../ad/staff.js');
  const league = await import('../ad/league.js');
  const s = d.createDynasty({ name: 'Test AD', schoolId: 'washburn', mode: 'simulation', seed: 41 });
  const school = s.schools.washburn;
  assert.throws(() => d.createDynasty({ name: 'Test', schoolId: 'alabama' }));
  const comparison = { sport: 'football', rating: 96, titleCount: 6 };
  assert.ok(staff.marketPay(s.schools.alabama, comparison, 'head') > staff.marketPay(s.schools.memphis, comparison, 'head') * 2);
  assert.ok(staff.marketPay(s.schools.alabama, comparison, 'head') > staff.marketPay(s.schools.alabama, comparison, 'defense'));
  assert.equal(d.upgrade(s, 'Scout'), true);
  assert.equal(d.upgrade(s, 'Scout'), false);
  assert.equal(d.upgrade(s, 'Builder'), true);
  const arcade = d.createDynasty({ name: 'Fast Test', schoolId: 'maine', mode: 'arcade', seed: 42 });
  for (let i = 0; i < 4; i++) assert.ok(d.upgrade(arcade, 'Fundraiser'));
  assert.ok(!d.upgrade(arcade, 'Fundraiser'));

  assert.ok(d.beginBooster(s));
  assert.ok(!d.beginBooster(s));
  const round = school.booster;
  assert.ok(d.boosterPitch(s, round.hosts[0], 0));
  assert.ok(!d.boosterPitch(s, round.hosts[0], 0));
  assert.ok(d.boosterPitch(s, round.hosts[1], 1));
  assert.ok(d.boosterPitch(s, round.hosts[2], 2));
  const raised = school.purse;
  assert.ok(raised > 300);
  assert.ok(!d.allocate(s, 'football', raised + 1));
  const football = school.football.budget;
  const basketball = school.basketball.budget;
  assert.ok(d.allocate(s, 'football', 200));
  assert.ok(d.allocate(s, 'basketball', raised - 200));
  assert.equal(school.purse, 0);
  assert.equal(school.football.budget, football + 200);
  assert.equal(school.basketball.budget, basketball + raised - 200);
  assert.ok(d.invest(s, 'basketball'));
  assert.ok(d.beginVisit(s, 'basketball'));
  assert.ok(d.recruitVisit(s, 'basketball', school.basketball.visit.priority));
  assert.ok(!d.recruitVisit(s, 'basketball', school.basketball.visit.priority));
  const visitor = school.basketball.visit.player;

  const coach = s.coaches[school.football.staff.defense];
  const cost = staff.buyout(s, coach);
  const spent = school.football.spent;
  assert.equal(staff.fireCoach(s, 'football', 'defense').cost, cost);
  assert.equal(school.football.spent, spent + cost);
  const candidate = Object.values(s.coaches).find(c => !c.schoolId && c.sport === 'football' && c.role === 'defense');
  assert.ok(staff.interview(s, 'football', 'defense', candidate.id));
  assert.ok(staff.negotiate(s, 'football', 'defense', candidate.id, 1, 3, 55).error);
  assert.ok(staff.negotiate(s, 'football', 'defense', candidate.id, 999999, 3, 55).error);
  assert.equal(staff.negotiate(s, 'football', 'defense', candidate.id, candidate.counter.salary, 3, 55).coach.id, candidate.id);
  assert.equal(school.football.staff.defense, candidate.id);
  assert.ok(staff.available(s, school.football) >= 0);

  const match = g.localGames(s).find(game => game.week === 1);
  assert.ok(g.startLive(s, match.id));
  assert.equal(d.advance(s), false);
  assert.ok(staff.fireCoach(s, 'football', 'defense').error);
  assert.ok(g.liveCall(s, 'attack', 0));
  assert.ok(!g.liveCall(s, 'attack', 0));
  const resumed = JSON.parse(JSON.stringify(s));
  for (const state of [s, resumed]) while (state.live) assert.ok(g.liveCall(state, 'balanced', state.live.cursor));
  assert.deepEqual(match.result, resumed.games.find(game => game.id === match.id).result);
  assert.equal(match.result.calls.length, 8);
  assert.ok(d.advance(s));
  assert.equal(school.football.wins + school.football.losses, 1);

  for (const sport of league.SPORTS) for (const t of Object.values(s.schools)) {
    const regular = s.games.filter(game => game.sport === sport && (game.home === t.id || game.away === t.id));
    assert.equal(regular.length, sport === 'football' ? 12 : 28);
    assert.ok(regular.every(game => game.home !== game.away));
  }
  const baseline = { ...s.ad.tenures[0].baseline };
  function strengthen() {
    const current = s.schools[s.ad.schoolId];
    for (const sport of league.SPORTS) for (const p of current[sport].roster) p.rating = 99;
  }
  function finish() {
    while (s.phase === 'season') assert.ok(d.advance(s));
    for (const sport of league.SPORTS) {
      assert.equal(s.games.filter(game => game.sport === sport && game.type === 'Championship' && game.result).length, 2);
      assert.equal(new Set(s.games.map(game => game.id)).size, s.games.length);
    }
  }
  strengthen();
  finish();
  assert.deepEqual(s.ad.seasons[0].baseline, baseline);
  assert.equal(d.advance(s), false);
  assert.ok(d.legacyBoard(s).find(row => row.id === 'user').results > 0);
  if (visitor) assert.ok(school.basketball.visit.committed);
  assert.ok(d.nextSeason(s));
  if (visitor) assert.ok(school.basketball.roster.some(player => player.id === visitor.id));
  for (let tier = 0; tier < 3; tier++) {
    strengthen();
    finish();
    const offer = s.ad.jobs.find(job => job.tier > tier);
    assert.ok(offer, 'Expected a promotion opportunity after season ' + s.year);
    assert.ok(d.nextSeason(s, offer.schoolId));
    assert.equal(s.schools[s.ad.schoolId].tier, tier + 1);
  }
  strengthen();
  finish();
  const rebuild = s.ad.jobs.find(job => job.tier === 0);
  assert.ok(rebuild);
  const premier = s.ad.schoolId;
  assert.ok(d.nextSeason(s, rebuild.schoolId));
  assert.equal(s.ad.salary, rebuild.salary);
  assert.ok(s.ad.tenures.some(t => t.schoolId === premier && t.end));
  assert.equal(s.ad.tenures.at(-1).schoolId, rebuild.schoolId);
  const assigned = Object.values(s.schools).flatMap(t => league.SPORTS.flatMap(sp => Object.values(t[sp].staff)));
  assert.equal(new Set(assigned).size, assigned.length);
  console.log('Passed contracts, budgets, fundraising, recruiting, both seasons and postseasons, live save and replay, all-time scoring, three promotions, and a return to a small school.');
}

async function browser() {
  const live = process.env.AD_TEST_URL;
  if (!live) await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const app = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await app.newPage({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: Boolean(live) });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(live || 'http://127.0.0.1:' + server.address().port + '/ad/');
    assert.equal(await page.title(), 'Athletic Director Dynasty');
    await page.getByLabel('AD name').fill('Director Morgan');
    await page.getByRole('button', { name: 'Begin AD Career' }).click();
    await page.getByText('Saved', { exact: true }).waitFor();
    const nav = page.getByRole('combobox', { name: 'Dynasty screen' });
    const modal = page.getByRole('dialog');
    const go = name => nav.selectOption(name);
    await go('Budget');
    await page.getByRole('button', { name: 'Meet the Boosters' }).click();
    for (let i = 1; i <= 3; i++) {
      await modal.getByText('Meeting ' + i + ' of 3').waitFor();
      await modal.getByRole('button', { name: 'Pitch a community game' }).click();
    }
    await modal.waitFor({ state: 'hidden' });
    await page.getByLabel('Amount ($k)').fill('100');
    await page.getByRole('button', { name: 'Allocate Funds' }).click();
    await page.getByText('Booster funds allocated.').waitFor();
    await go('Staff');
    const row = page.getByRole('listitem').filter({ hasText: 'Defensive coordinator' });
    await row.getByRole('button', { name: 'Contract', exact: true }).click();
    await modal.getByRole('button', { name: 'Dismiss Coach' }).click();
    await modal.getByRole('button', { name: 'Confirm Dismissal' }).click();
    await row.getByRole('button', { name: 'Search' }).click();
    await page.getByRole('button', { name: 'Candidate', exact: true }).first().click();
    await modal.getByRole('button', { name: 'Interview Candidate' }).click();
    await modal.getByRole('button', { name: 'Make Contract Offer' }).click();
    await page.getByText(/Contract accepted by/).waitFor();
    await go('Office');
    await page.getByRole('button', { name: 'Sideline', exact: true }).click();
    await modal.getByRole('button', { name: /Take a deep shot/ }).click();
    await page.getByText('Saved', { exact: true }).waitFor();
    await page.reload();
    await page.getByRole('button', { name: 'Resume Game' }).click();
    await modal.getByText('Call 2 of 8 · On defense').waitFor();
    await modal.getByRole('button', { name: 'Let Staff Finish' }).click();
    await modal.getByRole('heading', { name: 'Football final' }).waitFor();
    await modal.getByRole('button', { name: 'Close' }).click();
    for (let week = 1; week <= 5; week++) await page.getByRole('button', { name: 'Sim Week' }).click();
    await page.getByRole('button', { name: 'Courtside', exact: true }).first().click();
    await modal.getByRole('button', { name: /Run pick-and-roll/ }).click();
    await modal.getByRole('button', { name: 'Let Staff Finish' }).click();
    await modal.getByRole('heading', { name: 'Basketball final' }).waitFor();
    await modal.getByRole('button', { name: 'Close' }).click();
    await page.screenshot({ path: '/tmp/athletic-director-dynasty-office.png' });
    await go('Career');
    await page.getByRole('heading', { name: 'All-Time AD Leaderboard' }).waitFor();
    await page.getByRole('button', { name: /Upgrade ·/ }).first().click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await go('Programs');
    await page.getByRole('table', { name: 'Team roster' }).waitFor();
    assert.deepEqual(errors, []);
    console.log('Passed mobile career, fundraising, allocation, firing and hiring, both live game modes, reload, skill upgrades, leaderboard, and roster.');
  } finally { await app.close(); server.close(); }
}

engine().then(browser).catch(error => { console.error(error); process.exitCode = 1; server.close(); });
