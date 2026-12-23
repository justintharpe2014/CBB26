// Run with node tests/field-player-skills.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = vm.createContext({});
for (const name of ['scouting.js', 'player-stats.js', 'field-play.js']) {
  const file = path.join(__dirname, '..', name);
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
}

const checks = vm.runInContext(`
  const offensePositions = ['QB', 'HB', 'WR', 'WR', 'WR', 'OT', 'OG', 'C', 'OG', 'OT', 'TE'];
  const defensePositions = ['DE', 'DT', 'DT', 'DE', 'OLB', 'MLB', 'OLB', 'CB', 'CB', 'FS', 'SS'];
  function roster(prefix) {
    const lineup = {};
    for (const [index, pos] of [...offensePositions, ...defensePositions, 'K', 'P'].entries()) {
      (lineup[pos] ||= []).push({ pos, ovr: 76, id: prefix + index, name: prefix + ' ' + pos });
    }
    return { offense: 76, defense: 76, lineup };
  }

  const home = roster('home');
  const away = roster('away');
  const realMatch = new FieldMatch([home, away], 'HC', () => .7);
  const athletes = [...realMatch.offense, ...realMatch.defense];
  const authentic = athletes.every(p =>
    Object.entries(p.ratings).every(([name, rating]) => rating === scoutingAttribute(p.player, name)));
  const allStarters = new Set(athletes.map(p => p.player?.id)).size === 22 &&
    athletes.every(p => p.player && Object.keys(p.ratings).length >= 3);

  const realScouting = scoutingAttribute;
  scoutingAttribute = (p, skill) => p.fixed?.[skill] ?? (p.fixed ? 70 : realScouting(p, skill));
  const neutral = { x: 0, y: 0, sprint: false };
  function fixture(own, foe, random = .7) {
    const teams = [roster('own'), roster('foe')];
    for (const [side, patches] of [own, foe].entries()) {
      for (const [position, stats] of Object.entries(patches)) {
        teams[side].lineup[position][0].fixed = stats;
      }
    }
    return new FieldMatch(teams, 'HC', () => random);
  }

  function routeDistance(attributes, atBreak) {
    const match = fixture({ WR: attributes }, {});
    match.start('pass');
    const receiver = match.receivers[0];
    if (atBreak) receiver.y = match.spot + 8;
    const before = { x: receiver.x, y: receiver.y };
    for (let i = 0; i < 34; i++) match.moveReceiver(receiver, 0, .02);
    return atBreak ? receiver.x - before.x : receiver.y - before.y;
  }

  const speedster = routeDistance({ Speed: 98, Acceleration: 96, Release: 70 }, false);
  const slower = routeDistance({ Speed: 62, Acceleration: 62, Release: 70 }, false);
  const sharpCut = routeDistance({ Speed: 76, Acceleration: 76, 'Route running': 96 }, true);
  const roundedCut = routeDistance({ Speed: 76, Acceleration: 76, 'Route running': 51 }, true);
  const cleanRelease = routeDistance({ Speed: 76, Acceleration: 76, Release: 96 }, false);
  const slowRelease = routeDistance({ Speed: 76, Acceleration: 76, Release: 48 }, false);

  function verticalRoute(overall) {
    const match = fixture({}, {});
    const rosterPlayer = match.teams[0].lineup.WR[1];
    rosterPlayer.ovr = overall;
    rosterPlayer.fixed = { Speed: overall, Acceleration: overall };
    match.ratings.delete(rosterPlayer);
    match.setup();
    match.start('pass');
    const receiver = match.receivers[1];
    for (let i = 0; i < 140; i++) match.moveReceiver(receiver, 1, .02);
    return { yards: receiver.y - match.spot, straight: receiver.x === receiver.homeX };
  }

  function quarterback(attributes) {
    const match = fixture({ QB: attributes }, {});
    match.start('pass');
    match.receivers[0].y = match.spot + 23;
    match.pass(0);
    return { flight: match.throwing.duration, miss: match.throwing.inaccurate };
  }

  function lineRush(passBlock, passRush) {
    const match = fixture({ OT: { 'Pass block': passBlock, Strength: 75 } },
      { DE: { 'Pass rush': passRush, Strength: 75 } });
    match.start('pass');
    match.elapsed = 1.6;
    const blocker = match.offense[5];
    const defender = match.defense[0];
    defender.x = blocker.x;
    defender.y = blocker.y;
    const before = fieldDistance(defender, match.carrier);
    match.movePursuer(defender, [blocker], true, .24);
    return before - fieldDistance(defender, match.carrier);
  }

  function manCoverage(rating) {
    const match = fixture({}, { CB: { 'Man coverage': rating, Speed: 76 } });
    match.start('pass');
    match.zoneCoverage = false;
    match.singleHigh = false;
    const defender = match.defense[7];
    const target = match.receivers[0];
    target.y = match.spot + 10;
    for (let i = 0; i < 20; i++) match.moveCoverage(defender, .02);
    return fieldDistance(defender, target);
  }

  function breakTackle(power) {
    const match = fixture({ HB: { Power: power, Carrying: power, Elusiveness: 60 } }, { MLB: { Tackling: 70 } }, .09);
    match.start('run');
    for (const defender of match.defense) defender.x = 2;
    const tackler = match.defense[5];
    tackler.x = match.carrier.x;
    tackler.y = match.carrier.y + .6;
    return !match.tackleCarrier(null) && tackler.recoverAt > 0;
  }

  function blitz(released = false) {
    const match = fixture({ MLB: { Speed: 83, Acceleration: 86, Tackling: 82 } },
      { QB: { Awareness: 77, Power: 65, Carrying: 68 } });
    match.possession = 1;
    match.setup();
    match.cpuPlayCall = () => 'pass';
    match.start('defend');
    const linebacker = match.controlled;
    let frames = 0;
    while (match.stage === 'live' && !match.throwing && !match.canDiveAtQuarterback && frames++ < 120) {
      match.tick(.02, { x: 0, y: -1, sprint: true });
    }
    if (!match.canDiveAtQuarterback || linebacker.pos !== 'MLB') return false;
    if (released) {
      match.pass(0);
      const flight = match.throwing;
      match.tackle();
      match.tick(.02, neutral);
      return flight === match.throwing && flight.elapsed > 0 && match.box[1].sacks === 0 &&
        match.box[1].passAtt === 1 && !match.lines[0].get(linebacker.player).sacks;
    }
    // The QB reaches a scheduled read while the MLB dives from the stick release.
    match.nextReadAt = match.elapsed + .12;
    match.tackle();
    for (let i = 0; i < 20 && match.stage === 'live'; i++) match.tick(.02, neutral);
    const line = match.lines[0].get(linebacker.player);
    return match.stage === 'ready' && match.down === 2 && match.spot < 25 &&
      match.message.includes('Sack by ' + linebacker.player.name) &&
      line.sacks === 1 && line.tackles === 1 && line.tfl === 1 &&
      match.box[1].sacks === 1 && match.box[1].passAtt === 0 && match.box[1].rushAtt === 0;
  }

  function pointAfter(choice, success, random) {
    const match = fixture({}, {}, random);
    match.start('run');
    match.carrier.y = 100;
    match.tick(.02, neutral);
    const clock = match.clock;
    const offered = match.stage === 'point-choice' && match.score[0] === 6;
    match.chooseConversion(choice);
    if (choice === 'two') {
      match.start('run');
      if (success) {
        match.carrier.y = 100;
        match.tick(.02, neutral);
      } else {
        match.endPlay('Stopped short', null);
      }
    }
    return [offered, match.score[0], match.box[0].td, match.box[0].rushAtt, match.box[0].xpAtt,
      match.box[0].twoPointAtt, match.box[0].twoPoint, match.clock === clock, match.possession === 1];
  }

  ({
    authentic, allStarters, speedster, slower, sharpCut, roundedCut, cleanRelease, slowRelease,
    fastVertical: verticalRoute(98), slowVertical: verticalRoute(62),
    bigArm: quarterback({ 'Throw power': 97, 'Deep accuracy': 95, 'Short accuracy': 75 }),
    weakArm: quarterback({ 'Throw power': 48, 'Deep accuracy': 52, 'Short accuracy': 75 }),
    strongBlock: lineRush(95, 73), weakBlock: lineRush(45, 73), eliteRush: lineRush(75, 95),
    weakRush: lineRush(75, 45), tightCoverage: manCoverage(97), looseCoverage: manCoverage(50),
    userSack: blitz(), livePass: blitz(true),
    strongBackBreaks: breakTackle(98), weakBackBreaks: breakTackle(52),
    kickMade: pointAfter('extra', true, .5), kickMissed: pointAfter('extra', false, .999),
    tryMade: pointAfter('two', true, .5), tryFailed: pointAfter('two', false, .5)
  });
`, context);

assert.ok(checks.authentic && checks.allStarters);
assert.ok(checks.speedster > checks.slower + .7);
assert.ok(checks.sharpCut > checks.roundedCut + .55);
assert.ok(checks.cleanRelease > checks.slowRelease + .11);
assert.ok(checks.fastVertical.straight && checks.fastVertical.yards > 23);
assert.ok(checks.fastVertical.yards > checks.slowVertical.yards + 4);
assert.ok(checks.bigArm.flight < checks.weakArm.flight);
assert.ok(checks.bigArm.miss < checks.weakArm.miss);
assert.ok(checks.strongBlock < checks.weakBlock && checks.eliteRush > checks.weakRush);
assert.ok(checks.tightCoverage < checks.looseCoverage);
assert.ok(checks.strongBackBreaks && !checks.weakBackBreaks);
assert.equal(checks.userSack, true);
assert.equal(checks.livePass, true);
assert.deepEqual(Array.from(checks.kickMade), [true, 7, 1, 1, 1, 0, 0, true, true]);
assert.deepEqual(Array.from(checks.kickMissed), [true, 6, 1, 1, 1, 0, 0, true, true]);
assert.deepEqual(Array.from(checks.tryMade), [true, 8, 1, 1, 0, 1, 1, true, true]);
assert.deepEqual(Array.from(checks.tryFailed), [true, 6, 1, 1, 0, 1, 0, true, true]);
console.log('Passed all 22 starter ratings, speed and route separation, quarterback arm and accuracy, blocking and rush, coverage, tackle breaks, manual MLB sacks, live passes and both point-after options.');
