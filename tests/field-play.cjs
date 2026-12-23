// Run after npm --prefix mobile run build. Requires Playwright and Chromium.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');

const root = path.join(__dirname, '../mobile/www');
const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
const server = http.createServer(async (req, res) => {
  const name = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
  if (!/^[\w.-]+$/.test(name) || !types[path.extname(name)]) return res.writeHead(404).end();
  try {
    const body = await fs.readFile(path.join(root, name));
    res.writeHead(200, { 'Content-Type': types[path.extname(name)] }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});

async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const page = await browser.newPage({ viewport: { width: 390, height: 740 }, isMobile: true, hasTouch: true });
  const errors = [];
  const outbound = [];
  page.on('pageerror', error => errors.push(error.message));
  const origin = 'http://127.0.0.1:' + server.address().port;
  await page.route('**/*', route => {
    if (route.request().url().startsWith(origin + '/')) return route.continue();
    outbound.push(route.request().url());
    return route.abort();
  });
  await page.addInitScript(() => {
    window.backup = {};
    window.Capacitor = {
      getPlatform: () => 'ios',
      Plugins: {
        Filesystem: { writeFile: ({ path, data, directory, encoding }) => {
          window.backup = { filename: path, data, directory, encoding };
          return Promise.resolve({ uri: 'file:///cache/' + path });
        } },
        Share: { share: ({ files }) => { window.backup.files = files; return Promise.resolve(); } }
      }
    };
  });

  try {
    await page.goto(origin);
    await page.waitForFunction(() => document.querySelector('#sd-save-status').textContent.includes('New career ready'));
    const engine = await page.evaluate(() => {
      const school = { offense: 75, defense: 75 };
      const m = new FieldMatch([school, school], 'HC', () => .66);
      const lineup = [m.offense.length, m.defense.length];
      m.start('run');
      const startY = m.carrier.y;
      m.tick(.1, { x: 0, y: 0 });
      const ranUpfield = m.carrier.y > startY;
      const before = m.carrier.x;
      m.tick(.1, { x: -1, y: 0, sprint: true });
      const ran = m.carrier.x < before;
      m.endPlay('First down fixture', null, 35);
      const first = m.down === 1 && m.line === 45;
      m.start('pass');
      const snapY = m.carrier.y;
      for (let i = 0; i < 25; i++) m.tick(.04, { x: 0, y: 1 });
      const droppedBack = m.carrier.y < snapY - 2 && m.canPass;
      m.pass(3);
      const target = m.throwing.target.index;
      const threwToTightEnd = m.throwing.target.pos === 'TE';
      m.throwing.elapsed = m.throwing.duration;
      m.tick(.028, { x: 0, y: 0 });
      const caught = m.carrier.index === target;
      m.carrier.y = 100;
      m.tick(.028, { x: 0, y: 0 });
      const hadChoice = m.stage === 'point-choice' && m.score[0] === 6;
      m.chooseConversion('extra');
      const scored = hadChoice && m.score[0] === 7 && m.box[0].xpMade === 1 &&
        m.box[0].passTD === 1 && m.box[0].passAtt === 1;
      m.start('defend');
      m.switchDefender();
      m.tackle();
      const defending = m.controlled === m.defense[m.selected] && m.tackleTime > 0;
      m.clock = 1;
      m.quarter = 4;
      m.score = [7, 7];
      m.endPlay('End regulation fixture', 25);
      const overtime = m.quarter === 5 && m.spot === 75;
      m.random = () => .2;
      m.start('kick');
      m.endPlay('Opponent possession fixture', 25);
      const gainOnHandoff = [.1, .9].map(random => {
        const run = new FieldMatch([school, school], 'HC', () => random);
        run.start('run');
        while (run.stage === 'live') run.tick(.02, { x: 0, y: 0 });
        return run.box[0].rushYards;
      });
      return { lineup, ran, ranUpfield, gainOnHandoff, first, droppedBack, threwToTightEnd, caught, scored,
        defending, overtime, final: m.stage === 'final' && m.score[0] === 10 };
    });
    assert.deepEqual(engine.lineup, [11, 11]);
    assert.ok(engine.gainOnHandoff.every(gain => gain > 0));
    for (const feature of ['ran', 'ranUpfield', 'first', 'droppedBack', 'threwToTightEnd', 'caught', 'scored',
      'defending', 'overtime', 'final']) assert.equal(engine[feature], true, feature);

    const fixture = await page.evaluate(() => {
      const saved = currentUserGame();
      user().role = 'HC';
      saved.playStyle = 'sideline';
      const matchSetup = FieldMatch.prototype.setup;
      FieldMatch.prototype.setup = function () {
        matchSetup.call(this);
        window.match = this;
      };
      const passTo = FieldMatch.prototype.pass;
      FieldMatch.prototype.pass = function (index) {
        passTo.call(this, index);
        if (this.throwing?.target === this.receivers[index]) window.chosenReceiver = index;
      };
      render();
      return { teamId: team().id, a: saved.a, b: saved.b, week: S.week };
    });
    await page.getByRole('button', { name: 'Play on the Field', exact: true }).tap();
    const modal = page.locator('.field-dialog');
    await modal.getByRole('heading', { name: 'On the Field' }).waitFor();
    await modal.getByText('Q1 · 1:45', { exact: true }).waitFor();
    await page.waitForFunction(() => {
      const canvas = document.querySelector('.field-canvas');
      return canvas?.width && canvas.height && canvas.getContext('2d').getImageData(10, 10, 1, 1).data[3] === 255;
    });
    assert.equal(await modal.evaluate(el => el.scrollWidth), 390);
    const client = await page.context().newCDPSession(page);
    const launchPass = () => modal.getByRole('button', { name: 'Pass', exact: true }).tap();
    await launchPass();
    await page.waitForFunction(() => match.carrier.y < match.carrier.homeY - 2);
    const targets = Object.fromEntries(await Promise.all(['A', 'B', 'X', 'Y'].map(async key => [
      key, await modal.getByRole('button', { name: 'Pass to receiver ' + key }).boundingBox()
    ])));
    assert.ok(targets.Y.y < targets.X.y && targets.X.y === targets.B.y && targets.A.y > targets.B.y);
    assert.ok(targets.X.x < targets.Y.x && targets.Y.x === targets.A.x && targets.B.x > targets.Y.x);
    assert.ok(Object.values(targets).every(box => box.width >= 48 && box.height >= 48 && box.y + box.height <= 712));
    const bottom = targets.A;
    const touch = { x: bottom.x + bottom.width / 2, y: bottom.y + bottom.height / 2 };
    const scrollState = () => page.evaluate(() => ({
      page: scrollY, field: document.querySelector('.field-dialog').scrollTop,
      viewport: visualViewport.offsetTop
    }));
    const beforeSwipe = await scrollState();
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...touch, y: touch.y - 60 }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    assert.deepEqual(await scrollState(), beforeSwipe);

    await modal.getByRole('button', { name: 'Pass to receiver Y' }).tap();
    assert.equal(await page.evaluate(() => window.chosenReceiver), 3);
    await page.evaluate(() => { match.setup(); window.chosenReceiver = null; });
    await launchPass();
    await modal.getByRole('button', { name: 'Quick Pass' }).tap();
    assert.ok(await page.evaluate(() => Number.isInteger(window.chosenReceiver)));
    await page.evaluate(() => { match.setup(); window.chosenReceiver = null; });
    await launchPass();
    const marker = await page.evaluate(() => {
      const canvas = document.querySelector('.field-canvas');
      const bounds = canvas.getBoundingClientRect();
      const target = drawField(canvas, match, performance.now())[0];
      return { x: bounds.left + target.x * bounds.width / canvas.width,
        y: bounds.top + target.y * bounds.height / canvas.height };
    });
    await page.touchscreen.tap(marker.x, marker.y);
    assert.equal(await page.evaluate(() => window.chosenReceiver), 0);
    page.once('dialog', dialog => dialog.accept());
    await modal.getByRole('button', { name: 'Exit', exact: true }).tap();
    await page.waitForFunction(() => !document.documentElement.classList.contains('field-match-open'));
    assert.equal(await page.evaluate(() => S.week), fixture.week);

    const simulatedScore = () => page.evaluate(() => {
      const random = Math.random;
      try {
        Math.random = () => .41;
        return projectedGameScores(currentUserGame());
      } finally {
        Math.random = random;
      }
    });
    const originalProjection = await simulatedScore();
    await page.getByRole('button', { name: 'Quarter Length · 1:45', exact: true }).tap();
    const slider = page.getByRole('slider', { name: 'Quarter length', exact: true });
    await slider.press('End');
    assert.equal(await slider.getAttribute('aria-valuetext'), '5:00');
    await slider.press('Home');
    assert.equal(await slider.getAttribute('aria-valuetext'), '1:00');
    for (let i = 0; i < 6; i++) await slider.press('ArrowRight');
    assert.equal(await slider.getAttribute('aria-valuetext'), '2:30');
    await page.getByRole('button', { name: 'Save Quarter Length', exact: true }).tap();
    await page.getByRole('button', { name: 'Quarter Length · 2:30', exact: true }).waitFor();
    assert.deepEqual(await simulatedScore(), originalProjection);

    await page.getByRole('button', { name: 'Play on the Field', exact: true }).tap();
    await modal.getByText('Q1 · 2:30', { exact: true }).waitFor();
    await page.evaluate(() => {
      match.clock = 1;
      match.endPlay('End of first quarter fixture', null);
    });
    await modal.getByText('Q2 · 2:30', { exact: true }).waitFor();
    await page.evaluate(() => {
      match.spot = 98;
      match.line = 100;
      match.quarter = 4;
      match.clock = 3;
      match.setup();
    });
    await modal.getByRole('button', { name: 'Run', exact: true }).tap();
    const joystick = await modal.locator('.field-stick').boundingBox();
    const x = joystick.x + joystick.width / 2;
    const y = joystick.y + 7;
    const startedAt = await page.evaluate(() => match.carrier.y);
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await page.waitForFunction(start => match.carrier.y > start + 1, startedAt);
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

    // Fast-forward the live runner so the ordinary end-of-play and season save paths run.
    await page.evaluate(() => {
      match.clock = 0;
      match.carrier.y = 100;
      match.tick(.01, { x: 0, y: 0 });
    });
    const afterTouchdown = await page.evaluate(() => ({
      points: match.score[0], stage: match.stage, clock: match.clock
    }));
    assert.equal(afterTouchdown.points, 6);
    assert.equal(afterTouchdown.stage, 'point-choice');
    await modal.getByRole('button', { name: 'Kick Extra Point', exact: true }).waitFor();
    await modal.getByRole('button', { name: 'Go for Two', exact: true }).tap();
    await modal.getByText('2-PT TRY · OPP 3', { exact: true }).waitFor();
    await modal.getByRole('button', { name: 'Run', exact: true }).tap();
    await page.evaluate(() => {
      match.carrier.y = 100;
      match.tick(.01, { x: 0, y: 0 });
    });
    assert.equal(await page.evaluate(() => match.clock), afterTouchdown.clock);
    await modal.getByRole('button', { name: 'Save Result & Advance' }).tap();
    await page.waitForFunction(week => S.week === week, fixture.week + 1);
    await page.waitForFunction(() => document.querySelector('#sd-save-status').textContent.includes('Saved:'));
    const result = () => page.evaluate(({ a, b, week, teamId }) => {
      const game = S.games.find(g => g.a === a && g.b === b && g.week === week);
      const own = Number(teamId === game.b);
      return { played: game.played, points: [game.sa, game.sb][own], rushes: game.boxScore[own].rushAtt,
        rushingTD: game.boxScore[own].rushTD, twoPoint: game.boxScore[own].twoPoint,
        extraPointAttempts: game.boxScore[own].xpAtt, weeksAdvanced: S.week - week };
    }, fixture);
    const expected = { played: true, points: 8, rushes: 1, rushingTD: 1, twoPoint: 1, extraPointAttempts: 0, weeksAdvanced: 1 };
    assert.deepEqual(await result(), expected);

    await page.reload();
    await page.waitForFunction(() => document.querySelector('#sd-save-status').textContent.includes('Continued:'));
    assert.deepEqual(await result(), expected);
    await page.getByRole('button', { name: 'Quarter Length · 2:30', exact: true }).waitFor();
    await page.getByText('Career & Saves', { exact: true }).tap();
    await page.getByRole('button', { name: 'Export Backup', exact: true }).tap();
    await page.waitForFunction(() => window.backup.files?.length === 1);
    const backup = await page.evaluate(() => ({
      week: JSON.parse(backup.data).week, directory: backup.directory,
      shared: backup.files[0].endsWith('/' + backup.filename)
    }));
    assert.deepEqual(backup, { week: fixture.week + 1, directory: 'CACHE', shared: true });
    await page.evaluate(() => {
      const school = { offense: 72, defense: 74, lineup: playerStatLineup(team()) };
      const opponent = { offense: 74, defense: 72 };
      const match = new FieldMatch([school, opponent], 'DC', () => .7);
      match.possession = 1;
      match.setup();
      match.cpuPlayCall = () => 'pass';
      match.start('defend');
      match.nextReadAt = 6;
      match.carrier.y = match.spot - 6.3;
      const linebacker = match.controlled;
      match.manualDefender = linebacker;
      linebacker.y = match.carrier.y + 2.4;
      for (const defender of match.defense) {
        if (defender !== linebacker) defender.x = 5;
      }
      window.sackFixture = { match, linebacker };
      showFieldMatch(document.getElementById('modal'), match, () => {});
    });
    await modal.getByRole('button', { name: 'Sack QB', exact: true }).tap();
    await modal.getByText(/Sack by .* · -6 yd/).waitFor();
    assert.equal(await page.evaluate(() => {
      const { match, linebacker } = sackFixture;
      return match.lines[0].get(linebacker.player).sacks;
    }), 1);

    assert.deepEqual(outbound, []);
    assert.deepEqual(errors, []);
    console.log('Passed on-field controls, mobile sack button, quarter length and rollover, independent sim scoring, play rules, season save and reload, and native backup bridge.');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; server.close(); });
