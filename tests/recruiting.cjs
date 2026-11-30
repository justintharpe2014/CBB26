// Run with node tests/recruiting.cjs. Uses the production script order.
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
assert.equal(run('S.recruits.length'), 3500);
const times = Array.from({ length: 3 }, () => run(`
  (() => {
    const start = performance.now();
    recruitWeek();
    return Math.round(performance.now() - start);
  })()
`));
assert.equal(run(`
  S.recruits.every(r => S.teams.every(t =>
    recruitEligible(r, t) || (!Object.hasOwn(r.interest, t.id) && !r.sdBoosted?.[t.id])
  ))
`), true);
assert.equal(run('recruitingClassCounts().every(count => count <= ANNUAL_SIGNING_LIMIT)'), true);
assert.equal(run('!S.recruits.some(r => r.committed === team().id && !r.offer)'), true);
assert.equal(run(`
  S.recruits.every(r => {
    if (r.committed === null) return true;
    const school = S.teams[r.committed];
    r.committed = null;
    const eligible = recruitEligible(r, school);
    r.committed = school.id;
    return eligible;
  })
`), true);

assert.equal(run(`
  (() => {
    const school = team();
    const r = S.recruits.find(r => r.committed === null && !recruitEligible(r, school));
    if (!r) return false;
    const hours = S.hours;
    recruitAction(r.id, 'Pitch');
    offer(r.id);
    assign(r.id, 'oc');
    if (S.hours !== hours || r.offer || r.assigned || Object.hasOwn(r.interest, school.id)) return false;
    // Legacy actions can remain on a saved recruit without bypassing eligibility.
    r.assigned = 'oc';
    r.target = r.offer = r.visit = true;
    r.interest[school.id] = 10000;
    const leader = recruitingLeader(r, school, recruitingClassCounts(), { skill: 0, staffBonuses: S.teams.map(() => 0) });
    if (leader.id === school.id || r.interest[school.id] !== 10000) return false;
    if (recruitInterestLabel(r, school) !== 'Not considering your program') return false;
    r.committed = school.id;
    return recruitEligible(r, school);
  })()
`), true);

assert.equal(run(`
  (() => {
    const r = S.recruits.find(r => r.stars === 5);
    r.committed = null;
    for (const t of S.teams) t.reputation = 10;
    for (let sample = 0; sample < 100; sample++) {
      r.id = 'unsigned-' + sample;
      if (!S.teams.some(t => recruitEligible(r, t))) {
        return recruitingLeader(r, team(), recruitingClassCounts()).id === null;
      }
    }
    return false;
  })()
`), true);

assert.equal(run(`
  (() => {
    const school = team();
    const r = S.recruits.find(r => r.stars === 3 && r.committed === null);
    const previous = influence(r, school);
    const originalBonus = sdBonus;
    const originalRandom = Math.random;
    const originalSave = save;
    let saved;
    try {
      sdBonus = (school, effect, pos) => effect === 'influence' ? 0.5 : originalBonus(school, effect, pos);
      Math.random = () => 0;
      save = () => { saved = r.interest[school.id]; };
      recruitAction(r.id, 'Contact');
    } finally {
      sdBonus = originalBonus;
      Math.random = originalRandom;
      save = originalSave;
    }
    return saved === previous + 6 && r.interest[school.id] === saved;
  })()
`), true);

assert.equal(run(`
  (() => {
    const [rising, falling] = S.teams;
    rising.reputation = 40;
    rising.prestige = 2;
    rising.wins = 12;
    falling.reputation = 85;
    falling.prestige = 5;
    falling.losses = 12;
    const season = {
      year: S.year, field: [rising.name], champion: rising.name,
      conferenceChampions: [{ team: rising.name }]
    };
    updateProgramReputations(season);
    updateProgramReputations(season);
    return rising.reputation === 45 && rising.prestige === 3 && falling.reputation === 80 &&
      falling.prestige === 4 && rising.reputationHistory.length === 1 &&
      falling.reputationHistory.length === 1;
  })()
`), true);

assert.equal(run(`
  (() => {
    const school = team();
    const coach = user();
    school.prestige = 4;
    for (const t of S.teams) t.history.push({ year: S.year, w: 3, l: 9 });
    school.history.push({ year: S.year, w: 7, l: 5 });
    coach.careerResume = [{ year: S.year - 1, role: 'HC', wins: 5, losses: 7 }];
    const staff = S.teams.map(t => t.coach);
    const originalRandom = Math.random;
    Math.random = () => originalRandom() / 100;
    try {
      carousel();
    } finally {
      Math.random = originalRandom;
    }
    return S.careerOffers.length > 0 && S.careerOffers.length <= 5 &&
      S.careerOffers.every(offer => offer.role === 'HC' &&
        S.teams[offer.teamId].prestige < school.prestige &&
        S.teams[offer.teamId].coach !== staff[offer.teamId]);
  })()
`), true);

console.log('Recruiting eligibility, legacy actions, and 3,500-prospect weekly performance passed.');
console.log('Weekly times in milliseconds (first week, then two warm weeks):', times.join(', '));
