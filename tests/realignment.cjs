// Uses the production script order and drives two or more seasons at every conference level.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const context = vm.createContext({
  console: { info() {}, warn() {} },
  document: { addEventListener() {} },
  alert() {},
  performance
});
context.window = context;
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
for (const [, file] of html.matchAll(/<script src="\.\/([^"?]+)[^"]*"/g)) {
  if (file !== 'startup.js') vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
}
const run = script => vm.runInContext(script, context);
run(`
  let seed = 2026;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  S = create();
  save = () => {};
  spotlight = () => {};
  const mover = S.teams.find(school => school.name === 'Montana');
  const rivals = ['Akron', 'Virginia', 'Purdue'].map(name => S.teams.find(school => school.name === name));
  // The same program needs to assemble a promotion resume at each new level.
  const members = Object.fromEntries(CONFERENCE_LADDER.flat().map(conf =>
    [conf, S.teams.filter(school => school.conf === conf).length]));
  function finishRegularSeason(winner, struggler) {
    for (const school of S.teams) school.wins = school.losses = school.cwins = school.closses = 0;
    for (const game of S.games) {
      const ids = [game.a, game.b];
      game.winner = ids.includes(winner.id) ? winner.id : ids.includes(struggler.id)
        ? ids.find(id => id !== struggler.id) : ids[Math.random() < .5 ? 0 : 1];
      game.played = true;
      [game.sa, game.sb] = game.winner === game.a ? [28, 14] : [14, 28];
      for (const id of ids) {
        const school = S.teams[id], won = game.winner === id;
        school[won ? 'wins' : 'losses']++;
        if (game.conference) school[won ? 'cwins' : 'closses']++;
      }
    }
    S.week = 13;
    const year = S.year;
    initializePostseason();
    while (S.postseasonState.stage !== 'rollover') {
      simulatePostseasonWeek();
      S.week++;
    }
    S.recruits = [];
    endSeason();
    if (S.year !== year + 1) throw new Error('Rollover failed');
  }
`);

assert.equal(run('S.teams.filter(isFcsSchool).length'), 20);
assert.equal(run('audit().passed'), true);
assert.equal(run(`S.teams.filter(isFcsSchool).every(school => {
  const games = S.games.filter(g => g.a === school.id || g.b === school.id);
  return games.length === 12 && games.filter(g => g.conference).length === 9 &&
    new Set(games.map(g => g.a === school.id ? g.b : g.a)).size === 12;
})`), true);

for (const [level, years] of [[0, 2], [1, 2], [2, 2]]) {
  for (let i = 0; i < years; i++) {
    run(`finishRegularSeason(mover, rivals[${level}]);`);
    assert.equal(run(`conferenceLevel(mover.conf)`), level + Number(i === years - 1));
    assert.equal(run(`Object.entries(members).every(([conf, size]) =>
      S.teams.filter(school => school.conf === conf).length === size)`), true);
    assert.equal(run(`audit().passed`), true);
    assert.equal(run(`S.seasonHistory.at(-1).playoffGames.length`), 11);
    assert.equal(run(`S.postseason.filter(g => g.year === S.year - 1 && g.phase === 'FCS Championship').length`), 1);
    assert.equal(run(`S.seasonHistory.at(-1).field.includes(mover.name)`), level !== 0);
    assert.equal(run(`S.seasonHistory.at(-1).bowlGames.some(g => [g.winner, g.loser].includes(mover.name))`), false);
  }
}
assert.equal(run(`S.conferenceMoves.filter(move => move.schoolId === mover.id).length`), 3);
assert.equal(run('S.teams.every((school, i) => school.id === i)'), true);
assert.equal(run(`
  const young = c(mover.oc), older = c(mover.dc), me = user();
  young.age = 35; young.skill = 70; delete young.lastCoordinatorProgress;
  older.age = 65; older.skill = 70; delete older.lastCoordinatorProgress;
  const myRating = coachingOverall(me);
  const mySkill = me.skill;
  young.scheme = 'Power Run';
  const spread = coordinatorEraModifier(young, 2026);
  const control = coordinatorEraModifier(young, 2036);
  progressCoordinators(S);
  progressCoordinators(S);
  me.skills.Tactician++;
  spread < 0 && control > 0 && young.skill === 72 && older.skill === 68 &&
    me.skill === mySkill && coachingOverall(me) === myRating + 2 && coordinatorEraModifier(me, 2026) === 0;
`), true);

run(`
  S = create();
  S.teams = S.teams.filter(school => !isFcsSchool(school));
  S.coaches = S.coaches.filter(staff => staff.teamId < S.teams.length);
  delete S.fcsExpansion;
  schedule(S);
  const original = S.teams.length;
  finishRegularSeason(team(), S.teams[0]);
`);
assert.equal(run('S.teams.length'), run('original') + 20);
assert.equal(run('S.seasonHistory.at(-1).fcsChampion === undefined'), true);
assert.equal(run('audit().passed'), true);
console.log('Passed six seasons of FCS-to-Big Ten promotion, relegation, scheduling, legacy expansion, postseason separation and AI coach progression.');
