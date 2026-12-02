// Run with node tests/player-stats.cjs. Uses the production script order.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');

const root = path.resolve(__dirname, '..');
const context = vm.createContext({
  console: { info() {}, warn() {} }, document: { addEventListener() {} }, alert() {}, performance
});
context.window = context;
const scripts = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
  .replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script src="\.\/([^"?]+)[^"]*"/g);
for (const [, file] of scripts) {
  if (file !== 'startup.js') vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
}
const run = source => vm.runInContext(source, context);
run(`
  let seed = 2031;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  S = create();
  save = () => {};
  spotlight = () => {};
  S.year = 2031;
  S.week = 5;
  const home = team();
  const away = S.teams.find(school => school.id !== home.id);
  const year = S.year;
  const sum = (school, stat) => school.roster.reduce((total, p) => total + (p.stats[stat] || 0), 0);
  const lowerRated = player('QB', 4, 72);
  const higherRated = Object.assign(player('QB', 2, 92), { ovr: 99, redshirt: true });
  lowerRated.stats = { games: 9, yards: 800, td: 8 };
  home.roster.push(lowerRated, higherRated);
  sdInit().depth[home.id + ':QB'] = lowerRated.id;
`);
assert.equal(run('schoolSeasonPlayerStats(home, year).players.length'), 0);

assert.equal(run(`
  Array.from({ length: 101 }, (_, score) => score).filter(score => score !== 1).every(score => {
    const s = footballScoring(score);
    return score === s.td * 6 + s.fg * 3 + s.safeties * 2 + s.twoPoint * 2 + s.xpMade &&
      s.xpMade <= s.xpAtt && s.xpAtt + s.twoPoint === s.td;
  })
`), true);

run(`
  const previousScores = projectedGameScores;
  projectedGameScores = () => [31, 17];
  const game = { a: home.id, b: away.id, week: S.week, phase: 'regular' };
  simGame(game);
  projectedGameScores = previousScores;
`);
assert.equal(run('lowerRated.stats.games === 1 && lowerRated.stats.starts === 1 && lowerRated.stats.passAtt > 0 && !Object.hasOwn(lowerRated.stats, "yards")'), true);
assert.equal(run('higherRated.stats.games'), 0);
assert.equal(run(`
  [home, away].every((school, i) => {
    const box = game.boxScore[i], other = game.boxScore[1 - i];
    return box.playersUsed === sum(school, 'games') &&
      sum(school, 'passAtt') === box.passAtt && sum(school, 'targets') === box.passAtt &&
      sum(school, 'receptions') === box.completions && sum(school, 'recYards') === box.passYards &&
      sum(school, 'recTD') === box.passTD && sum(school, 'rushTD') + sum(school, 'passTD') === box.td &&
      sum(school, 'rushAtt') === box.rushAtt && sum(school, 'rushYards') === box.rushYards &&
      sum(school, 'sacks') === other.sacks && sum(school, 'interceptions') === other.passINT &&
      sum(school, 'fgMade') === box.fg && sum(school, 'xpMade') === box.xpMade;
  })
`), true);
assert.throws(() => run('simGame(game)'), /Duplicate game simulation/);
assert.equal(run('recordPlayerGameStats(game); lowerRated.stats.games'), 1);
assert.equal(run('home.playerStatGames'), 1);

run(`
  const starterStatLine = JSON.stringify(lowerRated.stats);
  const nextSeason = () => {
    const field = S.teams.slice(0, 12).map(school => school.id);
    S.recruits = [];
    S.week = 18;
    S.postseasonState = { year, stage: 'rollover', field };
    S.postseason.push({ year, phase: 'CFP National Championship', a: home.id, b: away.id, winner: home.id });
    endSeason();
  };
  nextSeason();
`);
assert.equal(run('S.year'), 2032);
assert.equal(run('home.roster.some(p => p.id === lowerRated.id)'), false);
assert.equal(run('home.roster.every(p => p.stats.games === 0)'), true);
assert.equal(run(`
  (() => {
    const stored = schoolSeasonPlayerStats(home, year);
    const saved = stored.players.find(p => p.id === lowerRated.id).stats;
    return stored.games === 1 && JSON.stringify(saved) === starterStatLine;
  })()
`), true);
assert.equal(run(`
  (() => {
    const serialized = JSON.stringify(S);
    S = JSON.parse(serialized);
    return schoolSeasonPlayerStats(S.teams[home.id], year).players.some(p => p.id === lowerRated.id);
  })()
`), true);

const ballot = run(`
  (() => {
    const stronger = team();
    const weaker = S.teams.find(school => school.id !== stronger.id);
    const setTeam = (school, wins) => Object.assign(school, {
      wins, losses: 12 - wins, playerStatYear: S.year, playerStatGames: 12, playerStatVotingGames: 12
    });
    setTeam(stronger, 11);
    setTeam(weaker, 4);
    const qbLine = { games: 12, starts: 12, passYards: 3300, passTD: 29, passINT: 6 };
    const winner = Object.assign(player('QB', 3, 63), { name: 'Winning QB', ovr: 67, stats: { ...qbLine } });
    const challenger = Object.assign(player('QB', 3, 98), { name: 'Losing QB', ovr: 98, stats: { ...qbLine } });
    const guard = Object.assign(player('OG', 4, 98), {
      name: 'Elite Guard', ovr: 99, stats: { games: 12, starts: 12, passYards: 8000, passTD: 100, sacks: 55 }
    });
    const smallSample = Object.assign(player('HB', 2, 91), { stats: { games: 2, rushYards: 900, rushTD: 12 } });
    stronger.roster.push(winner, guard, smallSample);
    weaker.roster.push(challenger);
    const ordered = heismanBallot(true).map(candidate => candidate.name).join(',');
    challenger.stats.passYards += 1500;
    challenger.stats.passTD += 14;
    const exceptionalLossRecord = heismanBallot(true)[0].name;
    Object.assign(challenger.stats, qbLine);
    const edge = Object.assign(player('DE', 3, 83), {
      name: 'Dominant DE', stats: { games: 12, tackles: 92, tfl: 27, sacks: 22 }
    });
    stronger.roster.push(edge);
    const defensiveLeader = heismanBallot(true)[0].name;
    stronger.roster.pop();
    const hc = c(stronger.coach);
    const before = hc.career.heisman || 0;
    sdInit().awards.push({ year: S.year - 1, name: 'Archived winner', pos: 'OG' });
    sdHonors(S.year);
    sdHonors(S.year);
    const awards = sdInit().awards.filter(award => award.year === S.year);
    return JSON.stringify({ ordered, exceptionalLossRecord, defensiveLeader, winner: awards[0].name, line: awards[0].line,
      awards: awards.length, credit: (hc.career.heisman || 0) - before,
      archived: sdInit().awards.find(award => award.year === S.year - 1).name });
  })()
`);
const result = JSON.parse(ballot);
assert.equal(result.ordered, 'Winning QB,Losing QB');
assert.equal(result.exceptionalLossRecord, 'Losing QB');
assert.equal(result.defensiveLeader, 'Dominant DE');
assert.equal(result.winner, 'Winning QB');
assert.match(result.line, /3,300 pass yds/);
assert.equal(result.awards, 1);
assert.equal(result.credit, 1);
assert.equal(result.archived, 'Archived winner');
console.log('Passed scoring math, roster usage, box-score reconciliation, season archives and reset, and performance-and-team-based Heisman voting.');
