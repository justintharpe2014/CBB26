// Run with node tests/legacy-balance.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');

const root = path.resolve(__dirname, '..');
const context = vm.createContext({
  console: { info() {}, warn() {} },
  document: { addEventListener() {} },
  alert() {},
  performance
});
context.window = context;
const scripts = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
  .replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script src="\.\/([^"?]+)[^"]*"/g);
for (const [, file] of scripts) {
  if (file !== 'startup.js') {
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
  }
}

const run = code => vm.runInContext(code, context);
run(`
  let seed = 2026;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  S = create();
  save = () => {};
  showRecruit = () => {};
  spotlight = () => {};
`);

assert.equal(run(`
  legacyStandings().slice(0, 4).map(row => row.coach.name).join(', ')
`), 'Nick Saban, Bear Bryant, Bobby Bowden, Tom Osborne');

assert.equal(run(`
  (() => {
    const byName = name => legacyStandings().find(row => row.coach.name === name).score;
    const career = (seasons, wins, titles, conferenceTitles, playoffWins) => scoreCoach({
      legacyHeadSeasons: seasons,
      career: {wins, titles, conferenceTitles, playoffWins, top5: seasons, no1: seasons, fiveStars: seasons * 10}
    });
    const short = career(12, 204, 12, 12, 48);
    return short < byName('Nick Saban') && short > byName('Bobby Bowden') &&
      career(25, 260, 4, 9, 18) < byName('Nick Saban') &&
      career(32, 330, 7, 12, 25) > byName('Nick Saban');
  })()
`), true);

assert.equal(run(`
  (() => {
    startLegacySeason();
    const hc = user();
    hc.legacyHeadSeasons = 32;
    Object.assign(hc.career, { wins: 330, titles: 7, conferenceTitles: 12, playoffWins: 25 });
    recordLegacySeason();
    recordLegacySeason();
    const row = S.legacyHistory[0];
    return S.legacyHistory.length === 1 && row.to === 1 && row.passed.length === 4 &&
      legacyStandings()[0].coach.id === S.user && legacyStandings()[1].coach.name === 'Nick Saban';
  })()
`), true);

assert.equal(run(`
  (() => {
    S = create();
    const school = team();
    const rival = S.teams.find(t => t.id !== school.id);
    const recruit = (name, target) => ({
      ...S.recruits.find(r => r.stars === 3), id: name, name, target, committed: null
    });
    S.recruits = [recruit('Weekly target', true), recruit('Untracked player', false)];
    sdRecruitStrategy().mode = 'manual';
    const choose = recruitingLeader;
    const random = Math.random;
    try {
      recruitingLeader = () => ({id: rival.id, score: 100});
      Math.random = () => .01;
      recruitWeek();
      recruitWeek();
      if (S.recruitingLosses.length !== 1 || S.recruitingLosses[0].name !== 'Weekly target' ||
          !S.news.some(n => n.includes('Weekly target committed to ' + rival.name))) return false;
      S.recruits.push(recruit('Signing day target', true));
      S.week = 18;
      S.postseasonState = {year: S.year, stage: 'rollover', field: [school.id, ...S.teams.filter(t => t.id !== school.id).slice(0, 11).map(t => t.id)]};
      S.postseason.push({year: S.year, phase: 'CFP National Championship', winner: rival.id, a: rival.id, b: school.id});
      endSeason();
      const loss = S.recruitingLosses.at(-1);
      const history = programHistoryRows(school);
      return S.recruitingLosses.length === 2 && loss.name === 'Signing day target' &&
        loss.signingDay && !S.recruits.some(r => r.name === loss.name) && S.year === loss.year + 1 &&
        history.length === 1 && history[0].year === loss.year &&
        history[0].recruiting.count === 0 && history[0].reputation.rating === school.reputation &&
        history[0].postseason.includes('National runner-up');
    } finally {
      recruitingLeader = choose;
      Math.random = random;
    }
  })()
`), true);

const balance = run(`
  (() => {
    const home = team();
    const away = S.teams.find(t => t.id !== home.id);
    const originalUnitStrength = unitStrength, originalExpected = expected;
    try {
      unitStrength = t => t === home ? 80 : 71;
      expected = t => t === home ? 80 : 70;
      const odds = phase => {
        seed = 824;
        let wins = 0;
        for (let i = 0; i < 10000; i++) {
          const [a,b] = projectedGameScores({a:home.id,b:away.id,phase});
          wins += a > b ? 1 : a === b ? .5 : 0;
        }
        return wins / 10000;
      };
      return { standard: odds('regular'), playoff: odds('CFP Semifinal') };
    } finally {
      unitStrength = originalUnitStrength;
      expected = originalExpected;
    }
  })()
`);
assert.ok(balance.playoff < balance.standard && balance.playoff > .5);
console.log('Passed legend order, career scoring, rank movement, weekly and signing-day recruit losses, and program history at rollover.');
console.log('Seeded favorite win rate for the same matchup:', balance);
