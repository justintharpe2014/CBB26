// Run with node tests/field-play-ai.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = vm.createContext({ addPlayerGameStats() {} });
const file = path.join(__dirname, '../field-play.js');
vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });

const checks = vm.runInContext(`
  const teams = [{ offense: 75, defense: 72, runRate: .46 }, { offense: 72, defense: 74, runRate: .65 }];
  const neutral = { x: 0, y: 0, sprint: false };
  const seedRandom = start => {
    let seed = start;
    return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  };

  function playGame(seed, lookForX) {
    const match = new FieldMatch(teams, lookForX ? 'HC' : 'DC', seedRandom(seed));
    const targets = [new Set(), new Set()];
    const explosive = [0, 0];
    const fieldPass = match.pass.bind(match);
    match.pass = index => {
      if (match.canPass) targets[match.possession].add(index);
      fieldPass(index);
    };
    for (let snap = 0; snap < 100 && match.stage !== 'final'; snap++) {
      const side = match.possession;
      const stats = match.box[side];
      const before = stats.passYards + stats.rushYards;
      match.start(lookForX && side === 0 ? 'pass' : 'defend');
      let released = false;
      while (match.stage === 'live') {
        if (match.userOffense && match.canPass && !released && match.elapsed >= 1.05) {
          match.pass(2);
          released = true;
        }
        const sprint = match.userOffense && match.caught;
        match.tick(.02, { x: 0, y: Number(sprint), sprint });
      }
      if (match.stage === 'point-choice') match.chooseConversion('extra');
      if (stats.passYards + stats.rushYards - before >= 40) explosive[side]++;
    }
    return {
      complete: match.stage === 'final', score: match.score, explosive,
      targets: targets.map(set => [...set]), box: match.box
    };
  }

  function watchRepeatedRoute() {
    const match = new FieldMatch(teams, 'HC', () => .72);
    const sample = [];
    for (let i = 0; i < 3; i++) {
      match.start('pass');
      sample.push(match.shadedRoute);
      for (let frame = 0; frame < 45; frame++) match.tick(.02, neutral);
      const rightSafety = match.defense[10];
      const receiver = match.receivers[2];
      sample.push(rightSafety.x);
      match.pass(2);
      for (let frame = 0; frame < 10; frame++) match.tick(.02, neutral);
      if (rightSafety.y <= receiver.y + 2) return [];
      match.endPlay('Reset fixture', null, 35);
    }
    return sample;
  }

  function openFieldRun() {
    const match = new FieldMatch(teams, 'HC', () => .72);
    match.start('pass');
    // An out-of-position secondary still gives up a long gain.
    for (const player of match.defense) {
      player.x = 3;
      player.y = 22;
    }
    match.pass(2);
    while (match.stage === 'live') {
      match.tick(.02, match.caught ? { x: 0, y: 1, sprint: true } : neutral);
    }
    return match.box[0].passYards;
  }

  function overtimeShootout() {
    const match = new FieldMatch(teams, 'HC', () => .72);
    match.score = [14, 14];
    match.quarter = 5;
    match.overtimeDrives = 3;
    match.possession = 1;
    match.endPlay('Second overtime tied', 25);
    if (!match.overtimeTry || match.spot !== 97 || match.possession !== 0) return false;
    match.start('run');
    match.carrier.y = 100;
    match.tick(.02, neutral);
    if (match.stage === 'final' || match.possession !== 1 || match.score[0] !== 16) return false;
    match.endPlay('Second try failed', null);
    return match.stage === 'final' && match.score[1] === 14 &&
      match.box[0].twoPoint === 1 && match.box[0].td === 0 && match.box[0].rushAtt === 0;
  }

  ({
    cpu: Array.from({ length: 12 }, (_, i) => playGame(41 + i, false)),
    repeated: Array.from({ length: 12 }, (_, i) => playGame(71 + i, true)),
    coverage: watchRepeatedRoute(),
    openFieldYards: openFieldRun(),
    overtimeWorked: overtimeShootout()
  });
`, context);

const sum = (games, fn) => games.reduce((total, game) => total + fn(game), 0);
assert.ok([...checks.cpu, ...checks.repeated].every(game => game.complete));
assert.deepEqual(Array.from(checks.coverage.filter((_, i) => i % 2 === 0)), [-1, -1, 2]);
assert.ok(checks.coverage[5] > checks.coverage[1] + 1);
assert.ok(sum(checks.repeated, game => game.explosive[0]) <= 2);
assert.ok(sum(checks.repeated, game => game.box[0].completions) > 12);
assert.ok(checks.openFieldYards >= 40);
assert.ok(checks.overtimeWorked);
const average = sum(checks.cpu, game => game.score[0] + game.score[1]) / checks.cpu.length;
assert.ok(average >= 12 && average <= 65, 'Average combined CPU score was ' + average);
assert.ok(sum(checks.cpu, game => game.box[1].rushAtt) > sum(checks.cpu, game => game.box[1].passAtt));
assert.ok(new Set(checks.cpu.flatMap(game => game.targets[1])).size >= 3);
assert.ok(sum(checks.cpu, game => game.explosive[0] + game.explosive[1]) <= checks.cpu.length);
console.log('Passed repeat-out coverage, safety leverage, CPU play variety, scoring balance, open-field breakaways, and overtime.');
console.log('Average combined CPU score over', checks.cpu.length, 'games:', average.toFixed(1));
