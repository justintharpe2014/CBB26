import { SCHOOLS, POSITIONS, ROSTER_LIMIT, REGULAR_WEEKS, TIERS, GAME_PLANS, FIRST_NAMES, LAST_NAMES } from './league.js';
import { athleticDirectorGoals, postseasonGoalMet, weeklyRecruitingHours } from './programs.js';
import { awardRoundExperience, awardSeasonProgress, coachEffect, initializeSkills } from './coach-skills.js';
import { ATTRIBUTES, PLAYER_STATS, developPlayers, snapshotPlayer, statSheet } from './player-career.js';
import { applyRecruitContact, priorityKeys, programCanRecruit, RECRUIT_PRIORITIES, schoolFit } from './recruiting-rules.js';
import { advancePortal } from './transfer-portal.js';
import { offseasonRoster } from './offseason-roster.js';
import { changeCoachingJobs, initializeLeagueCoaches } from './hall-of-fame.js';
import { collectGameHighs } from './player-records.js';
export { RECRUIT_COSTS, RECRUIT_PRIORITIES, letter, schoolFit } from './recruiting-rules.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const average = values => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
const DEFAULT_PLAN = { pace: 'Balanced', offense: 'Balanced', defense: 'Balanced' };
const emptyRecord = () => ({ wins: 0, losses: 0, cw: 0, cl: 0, pf: 0, pa: 0 });

function random(state) {
  state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
  return state.seed / 4294967296;
}
const int = (state, min, max) => Math.floor(random(state) * (max - min + 1)) + min;
const pick = (state, values) => values[int(state, 0, values.length - 1)];
const shortId = (state, prefix) => prefix + (++state.serial);
const teamOf = (state, id) => state.teams[id];

function shuffle(state, values) {
  const result = values.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = int(state, 0, i);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function athlete(state, pos, overall, year = 1) {
  const archetype = {
    PG: [2, -1, 7, 0, -8], SG: [7, 1, 0, -1, -7], SF: [1, 4, -1, 3, -3],
    PF: [-4, 5, -3, 2, 5], C: [-8, 4, -4, 3, 8]
  }[pos];
  return {
    id: shortId(state, 'p'), name: pick(state, FIRST_NAMES) + ' ' + pick(state, LAST_NAMES), pos, year,
    overall, potential: clamp(overall + int(state, 5, 21) + (year === 1 ? 2 : 0), overall, 99),
    ratings: Object.fromEntries(ATTRIBUTES.map((key, i) => [key, clamp(overall + archetype[i] + int(state, -7, 7), 32, 99)])),
    stats: statSheet()
  };
}

export function startingSchools(division) {
  return SCHOOLS.filter(school => school.division === division && school.tier <= 1);
}

export function createCareer({ coach, schoolId, mode, seed = Date.now() }) {
  const starter = SCHOOLS.find(school => school.id === schoolId && school.tier <= 1);
  if (!starter || typeof coach !== 'string' || !coach.trim()) throw new Error('Choose a coach name and an eligible starting school.');
  const state = {
    version: 1, year: 2026, week: 1, phase: 'regular', round: 0, serial: 0,
    seed: Number(seed) >>> 0, coach: { name: coach.trim().slice(0, 36), schoolId, seasons: [] },
    teams: {}, games: [], brackets: {}, recruits: [], hours: 120, offers: [], history: []
  };
  initializeSkills(state.coach, mode);
  for (const school of SCHOOLS) {
    const base = [57, 63, 69, 75, 81][school.tier];
    state.teams[school.id] = {
      ...school, prestige: [35, 43, 56, 69, 84][school.tier] + int(state, -4, 4),
      ...emptyRecord(), plan: { ...DEFAULT_PLAN }, starters: {},
      roster: Array.from({ length: 13 }, (_, i) =>
        athlete(state, POSITIONS[i % 5], clamp(base + int(state, -9, 9), 40, 96), i % 4 + 1)),
      seasons: [], signingClass: []
    };
  }
  initializeLeagueCoaches(state);
  state.games = makeSchedule(state);
  state.recruits = makeRecruitClass(state);
  return state;
}

export function currentSchool(state) {
  return teamOf(state, state.coach.schoolId);
}

function roundRobin(values) {
  const order = values.slice();
  return Array.from({ length: order.length - 1 }, () => {
    const pairs = order.slice(0, order.length / 2).map((value, index) => [value, order.at(-1 - index)]);
    order.splice(1, 0, order.pop());
    return pairs;
  });
}

function makeGame(state, a, b, phase, week, neutral = false, bracket = null) {
  return { id: shortId(state, 'g'), a, b, phase, week, neutral, bracket, result: null };
}

function leagues(state) {
  const grouped = {};
  for (const school of Object.values(state.teams)) (grouped[school.conference] ||= []).push(school.id);
  return grouped;
}

function makeSchedule(state) {
  const groups = leagues(state);
  const games = [];
  for (const division of ['II', 'I']) {
    const conferences = Object.values(groups).filter(ids => teamOf(state, ids[0]).division === division)
      .map(ids => shuffle(state, ids));
    const cross = roundRobin(conferences);
    const nonconference = REGULAR_WEEKS * 2 - (conferences[0].length - 1) * 2;
    for (let date = 0; date < nonconference; date++) {
      const shift = Math.floor(date / cross.length);
      for (const [a, b] of cross[date % cross.length]) {
        a.forEach((school, slot) => {
          const opponent = b[(slot + shift) % b.length];
          const home = (date + slot) % 2 === 0;
          games.push(makeGame(state, home ? school : opponent, home ? opponent : school, 'regular', Math.floor(date / 2) + 1));
        });
      }
    }
    for (const conference of conferences) {
      const rounds = roundRobin(conference);
      for (let date = 0; date < rounds.length * 2; date++) {
        rounds[date % rounds.length].forEach(([a, b], slot) => {
          const flip = (date % rounds.length + slot) % 2 !== Number(date >= rounds.length);
          games.push(makeGame(state, flip ? b : a, flip ? a : b, 'regular', Math.floor((date + nonconference) / 2) + 1));
        });
      }
    }
  }
  return games;
}

export function rotation(school) {
  const used = new Set();
  const starters = POSITIONS.map(pos => {
    const exact = school.roster.filter(p => p.pos === pos && !used.has(p.id)).sort((a, b) => b.overall - a.overall);
    const player = exact.find(p => p.id === school.starters[pos]) || exact[0] ||
      school.roster.filter(p => !used.has(p.id)).sort((a, b) => b.overall - a.overall)[0];
    if (player) used.add(player.id);
    return player;
  }).filter(Boolean);
  const bench = school.roster.filter(p => !used.has(p.id)).sort((a, b) => b.overall - a.overall).slice(0, 5);
  const starterMinutes = bench.length ? 30 : 40;
  return [...starters.map(p => ({ p, minutes: starterMinutes })), ...bench.map((p, index) => ({
    p, minutes: Math.floor(50 / bench.length) + Number(index < 50 % bench.length)
  }))];
}

export function setStarter(state, pos, playerId) {
  const school = currentSchool(state);
  if (!POSITIONS.includes(pos) || !school.roster.some(p => p.id === playerId && p.pos === pos)) return false;
  school.starters[pos] = playerId;
  return true;
}

export function setPlan(state, setting, value) {
  if (!GAME_PLANS[setting]?.includes(value)) return false;
  currentSchool(state).plan[setting] = value;
  return true;
}

export function teamRating(school) {
  return Math.round(average(rotation(school).slice(0, 5).map(({ p }) => p.overall)));
}

function weighted(state, lineup, key, exclude) {
  const choices = lineup.filter(row => row.p.id !== exclude);
  const weights = choices.map(row => row.minutes * (key ? row.p.ratings[key] / 65 : 1));
  let target = random(state) * weights.reduce((sum, value) => sum + value, 0);
  for (let i = 0; i < choices.length; i++) {
    target -= weights[i];
    if (target < 0) return choices[i];
  }
  return choices.at(-1);
}

function lineupForGame(state, school) {
  return rotation(school).map(({ p, minutes }, index) => {
    const bonus = school.id === state.coach.schoolId ? coachEffect(state.coach, 'execution', p.pos) : 0;
    const ratings = Object.fromEntries(ATTRIBUTES.map(key => [key, Math.min(99, p.ratings[key] + bonus)]));
    return { p: { ...p, ratings }, minutes, stats: { ...statSheet(), games: 1, starts: Number(index < 5), minutes } };
  });
}

export const COURTSIDE_CALLS = {
  offense: [
    { id: 'drive', label: 'Attack the rim', context: 'Get a finisher going downhill. Best against a perimeter-focused defense.' },
    { id: 'screen', label: 'Pick and roll', context: 'Use passing and spacing to cut turnover risk against pressure.' },
    { id: 'three', label: 'Run a three-point set', context: 'Put the ball in a shooter’s hands for a higher-value attempt.' }
  ],
  defense: [
    { id: 'pack', label: 'Pack the paint', context: 'Protect the rim and give up more space on the perimeter.' },
    { id: 'switch', label: 'Switch screens', context: 'Contest perimeter attempts while risking a mismatch inside.' },
    { id: 'press', label: 'Pressure the ball', context: 'Force turnovers. Aggressive pressure raises the chance of a foul.' }
  ]
};

function prepareGame(state, game) {
  const teams = [teamOf(state, game.a), teamOf(state, game.b)];
  const plans = teams.map(t => ({ ...t.plan }));
  const lineups = teams.map(school => lineupForGame(state, school));
  const defense = lineups.map(rows => average(rows.slice(0, 5).map(row => row.p.ratings.defense)));
  const trips = int(state, 63, 72) + plans.reduce((sum, plan) => sum + (plan.pace === 'Fast' ? 4 : plan.pace === 'Slow' ? -4 : 0), 0);
  return { plans, lineups, defense, trips, cursor: 0, overtime: 0, scores: [0, 0] };
}

function playPossession(state, game, run, side, call, extra = false) {
  const our = run.lineups[side], their = run.lineups[1 - side];
  const plan = run.plans[side], counter = run.plans[1 - side];
  const opponentDefense = run.defense[1 - side];
  const home = !game.neutral && side === 0 ? .018 : 0;
  const defenseCall = call === 'press' || call === 'pack' || call === 'switch';
  const press = defenseCall ? call === 'press' : counter.defense === 'Pressure the ball';
  const pack = defenseCall ? call === 'pack' : counter.defense === 'Protect the rim';
  const shooter = weighted(state, our, call === 'three' ? 'shooting' : 'finishing');
  const p = shooter.p;
  const turnover = clamp(.16 + (opponentDefense - p.ratings.passing) * .002 + (press ? .032 : 0)
    + (call === 'press' ? .032 : call === 'screen' ? -.034 : 0), .07, .32);
  if (!extra && random(state) < turnover) {
    shooter.stats.turnovers++;
    if (random(state) < .67) {
      const defender = weighted(state, their, 'defense');
      defender.stats.steals++;
      return defender.p.name + ' forces a steal.';
    }
    return p.name + ' turns it over.';
  }
  const three = call === 'three' || (call !== 'drive' && random(state) < clamp(.34 +
    (plan.offense === 'Shoot threes' ? .18 : plan.offense === 'Attack the paint' ? -.16 : 0) +
    (p.pos === 'C' ? -.17 : p.pos === 'SG' ? .08 : 0), .07, .63));
  const key = three ? 'shooting' : 'finishing';
  const coverage = (pack ? (three ? (defenseCall ? .044 : 0) : defenseCall ? -.06 : -.045) : 0)
    + (call === 'switch' ? (three ? -.061 : .032) : 0);
  const execution = (call === 'drive' ? .047 : call === 'three' ? .04 : call === 'screen' ? .029 : 0);
  const chance = clamp((three ? .35 : .51) + (p.ratings[key] - opponentDefense) * .0055 + home
    + coverage + execution, .18, .76);
  if (!extra && random(state) < (three ? .055 : .16) + (press ? .014 : 0) + (call === 'press' ? .038 : 0)) {
    const attempts = three ? 3 : 2;
    let makes = 0;
    for (let shot = 0; shot < attempts; shot++) {
      shooter.stats.fta++;
      if (random(state) < clamp(.72 + (p.ratings.shooting - 65) * .005, .49, .92)) {
        shooter.stats.ftm++;
        shooter.stats.points++;
        run.scores[side]++;
        makes++;
      }
    }
    return p.name + ' draws a foul and hits ' + makes + ' of ' + attempts + ' free throws.';
  }

  shooter.stats.fga++;
  if (three) shooter.stats.threeAtt++;
  if (random(state) < chance) {
    const points = three ? 3 : 2;
    shooter.stats.fgm++;
    if (three) shooter.stats.threes++;
    shooter.stats.points += points;
    run.scores[side] += points;
    if (random(state) < (three ? .69 : .54)) {
      const passer = weighted(state, our, 'passing', p.id);
      if (passer) passer.stats.assists++;
    }
    return p.name + (three ? ' hits the three.' : ' scores for two.');
  }
  if (!three && random(state) < .10) {
    const defender = weighted(state, their, 'defense');
    defender.stats.blocks++;
  }
  const offensiveRebound = !extra && random(state) < .22;
  const rebounder = weighted(state, offensiveRebound ? our : their, 'rebounding');
  rebounder.stats.rebounds++;
  if (offensiveRebound) return 'Second chance. ' + playPossession(state, game, run, side, null, true);
  return p.name + (three ? ' misses from three.' : ' misses the shot.');
}

function playUntil(state, game, run, target) {
  while (run.cursor < target) playPossession(state, game, run, run.cursor++ % 2);
}

function finishGameRun(state, game, run) {
  playUntil(state, game, run, run.trips * 2);
  while (run.scores[0] === run.scores[1]) {
    run.overtime++;
    run.lineups.forEach(rows => rows.slice(0, 5).forEach(row => { row.stats.minutes += 5; }));
    for (let trip = 0; trip < 8; trip++) {
      playPossession(state, game, run, 0);
      playPossession(state, game, run, 1);
    }
  }
}

function recordGame(state, game, run) {
  if (game.result) return game.result;
  const { scores, overtime, lineups } = run;
  const winner = scores[0] > scores[1] ? game.a : game.b;
  const teams = [teamOf(state, game.a), teamOf(state, game.b)];
  const tracked = teams.some(t => t.id === state.coach.schoolId);
  const box = tracked ? lineups.map(rows => rows.map(({ p, stats }) => ({ id: p.id, name: p.name, pos: p.pos, ...stats }))) : undefined;
  game.result = { scores, winner, overtime, box, ...(run.calls ? { calls: run.calls } : {}) };
  teams.forEach((school, i) => {
    const won = school.id === winner;
    const conference = game.phase === 'regular' && school.conference === teams[1 - i].conference;
    school.wins += Number(won);
    school.losses += Number(!won);
    if (conference) {
      school.cw += Number(won);
      school.cl += Number(!won);
    }
    school.pf += scores[i];
    school.pa += scores[1 - i];
    const players = new Map(school.roster.map(p => [p.id, p]));
    for (const { p, stats } of lineups[i]) {
      const live = players.get(p.id);
      if (live) {
        for (const field of PLAYER_STATS) live.stats[field] = (live.stats[field] || 0) + (stats[field] || 0);
        collectGameHighs(live, stats, teams[1 - i].id);
      }
    }
  });
  return game.result;
}

function simulateGame(state, game) {
  if (game.result) return game.result;
  const run = prepareGame(state, game);
  finishGameRun(state, game, run);
  return recordGame(state, game, run);
}

export function startCourtside(state, gameId) {
  if (state.courtside) return false;
  const game = currentGames(state).find(g => g.id === gameId &&
    [g.a, g.b].includes(state.coach.schoolId));
  if (!game) return false;

  const run = prepareGame(state, game);
  const ours = Number(game.b === state.coach.schoolId);
  const slots = [.13, .24, .36, .46, .59, .72, .85, .985].map((fraction, index) =>
    Math.floor(fraction * run.trips) * 2 + (index % 2));
  Object.assign(run, { gameId, ours, slots, calls: [] });
  state.courtside = run;
  playUntil(state, game, run, slots[0]);
  return true;
}

export function courtsideMoment(state) {
  const run = state.courtside;
  if (!run || run.calls.length === run.slots.length) return null;
  const side = run.cursor % 2;
  const elapsed = Math.round(run.cursor / (run.trips * 2) * 2400);
  const half = elapsed < 1200 ? 1 : 2;
  const seconds = Math.max(1, half * 1200 - elapsed);
  return { side, kind: side === run.ours ? 'offense' : 'defense', half,
    clock: Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') };
}

export function callCourtside(state, choice, step, staff = false) {
  const run = state.courtside;
  if (!run || run.calls.length !== step) return false;
  const moment = courtsideMoment(state);
  const option = moment && COURTSIDE_CALLS[moment.kind].find(call => call.id === choice);
  const game = state.games.find(g => g.id === run.gameId && !g.result);
  if (!game || !option) return false;

  const result = playPossession(state, game, run, moment.side, option.id);
  run.cursor++;
  run.calls.push({ label: option.label, kind: moment.kind, half: moment.half, clock: moment.clock, result, staff });
  if (run.calls.length === run.slots.length) finishGameRun(state, game, run);
  else playUntil(state, game, run, run.slots[run.calls.length]);
  return true;
}

export function simCourtside(state, step) {
  const run = state.courtside;
  if (!run || run.calls.length !== step || step === run.slots.length) return false;
  const plan = run.plans[run.ours];
  const offense = plan.offense === 'Shoot threes' ? 'three' : plan.offense === 'Attack the paint' ? 'drive' : 'screen';
  const defense = plan.defense === 'Pressure the ball' ? 'press' : plan.defense === 'Protect the rim' ? 'pack' : 'switch';
  while (run.calls.length < run.slots.length) {
    const moment = courtsideMoment(state);
    if (!callCourtside(state, moment.kind === 'offense' ? offense : defense, run.calls.length, true)) return false;
  }
  return true;
}

export function finishCourtside(state, id) {
  const run = state.courtside;
  if (!run || run.gameId !== id || run.calls.length !== run.slots.length) return false;
  const game = currentGames(state).find(g => g.id === id);
  if (!game) return false;
  recordGame(state, game, run);
  delete state.courtside;
  return true;
}

export function standings(state, division, conference = '') {
  const teams = Object.values(state.teams).filter(t => t.division === division && (!conference || t.conference === conference));
  const rank = school => {
    const games = school.wins + school.losses;
    return games ? (school.wins / games) * 65 + school.wins * .65 + (school.pf - school.pa) / games * .4 + teamRating(school) * .35
      : teamRating(school) + school.prestige / 10;
  };
  return teams.map(school => ({ school, value: rank(school) })).sort((a, b) => {
    if (conference) {
      const aRate = a.school.cw / Math.max(1, a.school.cw + a.school.cl);
      const bRate = b.school.cw / Math.max(1, b.school.cw + b.school.cl);
      if (aRate !== bRate) return bRate - aRate;
    }
    return b.value - a.value || a.school.name.localeCompare(b.school.name);
  }).map(row => row.school);
}

function seededOrder(size) {
  let order = [1, 2];
  for (let n = 4; n <= size; n *= 2) order = order.flatMap(seed => [seed, n + 1 - seed]);
  return order;
}

function scheduleBracketRound(state, bracket, ordered) {
  const games = [];
  for (let i = 0; i < ordered.length; i += 2) {
    const game = makeGame(state, ordered[i], ordered[i + 1], bracket.type, state.round, true, bracket.id);
    state.games.push(game);
    games.push(game.id);
  }
  bracket.rounds.push(games);
}

function createBracket(state, id, label, type, teams) {
  const field = teams.map((school, index) => ({ schoolId: school.id, seed: index + 1 }));
  const bracket = { id, label, type, field, rounds: [], winner: null };
  state.brackets[id] = bracket;
  scheduleBracketRound(state, bracket, seededOrder(teams.length).map(seed => field[seed - 1].schoolId));
}

function startConferenceTournaments(state) {
  state.phase = 'conference';
  state.round = 1;
  for (const [conference, ids] of Object.entries(leagues(state))) {
    const seeded = standings(state, teamOf(state, ids[0]).division, conference).slice(0, 4);
    createBracket(state, conference, conference + ' Tournament', 'conference', seeded);
  }
}

function startNationalTournaments(state) {
  state.phase = 'national';
  state.round = 1;
  for (const [division, size] of [['II', 16], ['I', 32]]) {
    const ranked = standings(state, division);
    const automatic = new Set(Object.values(state.brackets).filter(bracket =>
      bracket.type === 'conference' && teamOf(state, bracket.winner)?.division === division).map(bracket => bracket.winner));
    const field = new Set([...new Set([...automatic, ...ranked.map(school => school.id)])].slice(0, size));
    createBracket(state, 'national-' + division, 'Division ' + division + ' National Tournament', 'national',
      ranked.filter(school => field.has(school.id)));
  }
}

export function schoolSchedule(state, schoolId = state.coach.schoolId) {
  return state.games.filter(game => game.a === schoolId || game.b === schoolId);
}

export function phaseLabel(state) {
  if (state.phase === 'regular') return 'Week ' + state.week;
  if (state.phase === 'conference') return state.round === 1 ? 'Conference semifinals' : 'Conference championships';
  if (state.phase === 'national') {
    const games = state.games.filter(game => game.phase === 'national' && game.week === state.round && !game.result);
    const size = Math.max(2, ...['I', 'II'].map(division => games.filter(g => g.bracket === 'national-' + division).length * 2));
    return { 32: 'Round of 32', 16: 'Sweet Sixteen', 8: 'Elite Eight', 4: 'National semifinals', 2: 'National championship' }[size];
  }
  return 'Offseason';
}

function roundGames(state) {
  const date = state.phase === 'regular' ? state.week : state.round;
  return state.games.filter(game => game.phase === state.phase && game.week === date);
}

export function currentGames(state) {
  return roundGames(state).filter(game => !game.result);
}

export function advance(state) {
  if (state.phase === 'offseason' || state.courtside) return false;
  const games = roundGames(state);
  if (!games.length) return false;
  for (const game of games) simulateGame(state, game);
  const school = currentSchool(state);
  const ourGames = games.filter(game => game.a === school.id || game.b === school.id);
  if (ourGames.length) awardRoundExperience(state.coach, ourGames.length, ourGames.filter(game => game.result.winner === school.id).length);
  developPlayers(state, school, ourGames.length);
  settleRecruiting(state);
  state.hours = weeklyRecruitingHours(school) + coachEffect(state.coach, 'hours');
  if (state.phase === 'regular') {
    if (state.week === REGULAR_WEEKS) startConferenceTournaments(state);
    else state.week++;
    return true;
  }

  state.round++;
  for (const bracket of Object.values(state.brackets).filter(b => b.type === state.phase && !b.winner)) {
    const winners = games.filter(game => game.bracket === bracket.id).map(game => game.result.winner);
    if (winners.length === 1) bracket.winner = winners[0];
    else if (winners.length) scheduleBracketRound(state, bracket, winners);
  }
  if (!Object.values(state.brackets).some(b => b.type === state.phase && !b.winner)) {
    if (state.phase === 'conference') startNationalTournaments(state);
    else finishSeason(state);
  }
  return true;
}

function makeRecruitClass(state) {
  const programs = Object.values(state.teams);
  return Array.from({ length: 405 }, (_, index) => {
    const stars = index < 12 ? 5 : index < 48 ? 4 : index < 145 ? 3 : index < 300 ? 2 : 1;
    const expected = 42 + stars * 8;
    const overall = clamp(expected + int(state, -9, 9), 40, 94);
    const player = athlete(state, pick(state, POSITIONS), overall);
    const eligibility = programs.filter(t => programCanRecruit(t, { ...player, stars }));
    const competition = shuffle(state, eligibility).slice(0, 5).map(t => ({ schoolId: t.id, interest: int(state, 26, 54) + t.tier * 4 }));
    return { ...player, stars, expected, rank: index + 1, competition, priority: pick(state, Object.keys(RECRUIT_PRIORITIES)),
      scout: 0, interest: 8, offered: false, pitched: '', lastPitch: '', signedTo: null };
  });
}

export function recruitAvailable(state, recruit) {
  return !recruit.signedTo && !recruit.committedTo && (recruit.offered || recruit.targeted || recruit.scout > 0 ||
    recruit.interest > 8 || programCanRecruit(currentSchool(state), recruit));
}

export function remainingScholarships(state) {
  return Math.max(0, classCapacity(currentSchool(state)) - state.recruits.filter(p => p.committedTo === state.coach.schoolId).length);
}

export function recruitVerdict(recruit) {
  const upside = recruit.source
    ? recruit.potential - recruit.overall - [0, 14, 10, 6][recruit.year]
    : (recruit.overall - recruit.expected) * .8 + (recruit.potential - recruit.overall - 13) * .3;
  return upside >= 6 ? 'Gem' : upside <= -6 ? 'Bust' : 'As expected';
}

export function recruitAction(state, id, action, pitch) {
  const recruit = state.recruits.find(p => p.id === id);
  if (!recruit || state.phase === 'offseason' || !recruitAvailable(state, recruit)) return false;
  const school = currentSchool(state);
  if (action === 'target') {
    recruit.targeted = !recruit.targeted;
    return true;
  }
  if (action === 'offer') {
    if (!recruit.offered && state.recruits.filter(p => p.offered && recruitAvailable(state, p)).length >= remainingScholarships(state) + 2) return false;
    recruit.offered = !recruit.offered;
    return true;
  }
  const slot = state.phase + ':' + (state.phase === 'regular' ? state.week : state.round);
  return applyRecruitContact(state, school, recruit, action, pitch, slot, state);
}

const classCapacity = school => ROSTER_LIMIT - school.roster.filter(p => p.year < 4).length;
const scholarshipSlots = state => new Map(Object.values(state.teams).map(school => [school.id, classCapacity(school)]));

function signingCandidates(state, recruit, school, slots) {
  const bids = recruit.competition.filter(bid => bid.schoolId !== school.id && slots.get(bid.schoolId) > 0);
  if (recruit.offered && slots.get(school.id) > 0) {
    const grades = schoolFit(school, recruit, state);
    const [primary, secondary, third] = priorityKeys(recruit);
    bids.push({ schoolId: school.id, interest: recruit.interest + 14 + (grades[primary] * .55 +
      grades[secondary] * .28 + grades[third] * .17) * .22 });
  }
  return bids.sort((a, b) => b.interest - a.interest);
}

function recruitingNotice(state, recruit, schoolId, status) {
  if (!recruit.offered && !recruit.targeted && schoolId !== state.coach.schoolId) return;
  const news = state.recruitingNews ||= [];
  news.unshift({ id: recruit.id, year: state.year, name: recruit.name, schoolId, status });
  if (news.length > 16) news.pop();
}

function settleRecruiting(state) {
  if (state.phase === 'regular' && state.week < 5) return;
  const school = currentSchool(state);
  const slots = scholarshipSlots(state);
  for (const recruit of state.recruits) {
    if (recruit.committedTo) slots.set(recruit.committedTo, slots.get(recruit.committedTo) - 1);
  }
  for (const recruit of state.recruits) {
    if ((!recruit.offered && !recruit.targeted) || recruit.committedTo || recruit.signedTo) continue;
    const [winner, runnerUp] = signingCandidates(state, recruit, school, slots);
    if (!winner || winner.interest < (winner.schoolId === school.id ? 75 : 54) ||
        winner.interest - (runnerUp?.interest || 0) < 8) continue;
    recruit.committedTo = winner.schoolId;
    slots.set(winner.schoolId, slots.get(winner.schoolId) - 1);
    recruitingNotice(state, recruit, winner.schoolId, 'Committed');
  }
}

function signClasses(state) {
  const user = currentSchool(state);
  const programs = Object.values(state.teams);
  const slots = scholarshipSlots(state);
  for (const school of programs) school.signingClass = [];

  function sign(recruit, schoolId) {
    slots.set(schoolId, slots.get(schoolId) - 1);
    recruit.signedTo = schoolId;
    teamOf(state, schoolId).signingClass.push({
      id: recruit.id, name: recruit.name, pos: recruit.pos, stars: recruit.stars, overall: recruit.overall, rank: recruit.rank
    });
    if (!recruit.committedTo) recruitingNotice(state, recruit, schoolId, 'Signed');
  }

  for (const recruit of state.recruits) {
    if (recruit.committedTo && slots.get(recruit.committedTo) > 0) sign(recruit, recruit.committedTo);
  }
  for (const recruit of state.recruits) {
    if (recruit.signedTo) continue;
    const winner = signingCandidates(state, recruit, user, slots)[0];
    if (winner) sign(recruit, winner.schoolId);
  }

  for (const division of ['I', 'II']) {
    const classes = programs.filter(school => school.division === division)
      .map(school => ({ school, points: school.signingClass.reduce((sum, p) => sum + p.stars ** 2, 0) }))
      .sort((a, b) => b.points - a.points || a.school.name.localeCompare(b.school.name));
    classes.forEach(({ school, points }, index) => {
      const previous = classes[index - 1];
      school.classRank = { rank: points ? previous?.points === points ? previous.school.classRank.rank : index + 1 : null, points };
    });
  }
}

export function careerTier(state) {
  const school = currentSchool(state);
  const seasons = state.coach.seasons;
  const divisionOne = seasons.filter(year => year.division === 'I');
  const winning = list => list.filter(year => year.wins >= 18);
  const tournament = list => list.filter(year => year.nationalWins >= 1);
  if (school.tier >= 4 || (divisionOne.length >= 4 && winning(divisionOne).length >= 3 &&
      divisionOne.some(year => year.nationalWins >= 3 && year.tier >= 2))) return 4;
  if (school.tier >= 3 || (divisionOne.length >= 2 && winning(divisionOne).length >= 2 &&
      (tournament(divisionOne).length || divisionOne.some(year => year.conferenceTitle)))) return 3;
  if (school.tier >= 2 || winning(divisionOne).length >= 1) return 2;
  if (school.tier >= 1 || winning(seasons).length >= 2 || seasons.some(year => year.champion || (year.wins >= 22 && year.conferenceTitle))) return 1;
  return 0;
}

export function nextCareerGoal(state) {
  return [
    'Win at least 18 games in each of two seasons, win the D-II title, or win 22 games and your conference tournament to draw low-major D-I interest.',
    'Win 18 games in a Division I season to qualify for mid-major jobs.',
    'Win 18 games in two D-I seasons and earn a conference title or a national tournament win to draw high-major interest.',
    'Coach four D-I seasons, win 18 games three times, and win three national tournament games in one season at a mid-major or above.',
    'You’re eligible for premier Division I jobs. Build a title-winning program or take on another rebuild.'
  ][careerTier(state)];
}

function finishSeason(state) {
  initializeLeagueCoaches(state);
  const school = currentSchool(state);
  const ourBracket = state.brackets['national-' + school.division];
  const season = {
    year: state.year, schoolId: school.id, name: school.name, division: school.division, tier: school.tier,
    wins: school.wins, losses: school.losses, nationalWins: state.games.filter(g => g.phase === 'national' && g.result.winner === school.id).length,
    nationalBid: ourBracket.field.some(seed => seed.schoolId === school.id),
    conferenceTitle: state.brackets[school.conference].winner === school.id, champion: ourBracket.winner === school.id
  };
  awardSeasonProgress(state.coach, season);
  state.coach.seasons.push(season);
  const honors = {};
  for (const division of ['II', 'I']) {
    const candidates = Object.values(state.teams).filter(t => t.division === division).flatMap(t =>
      t.roster.filter(p => p.stats.games >= 18).map(p => ({
        school: t.name, id: p.id, name: p.name, pos: p.pos, ppg: p.stats.points / p.stats.games,
        score: (p.stats.points + p.stats.rebounds * .72 + p.stats.assists * 1.45 + (p.stats.steals + p.stats.blocks) * 1.6) / p.stats.games
          + t.wins / Math.max(1, t.wins + t.losses) * 5
      })));
    honors[division] = candidates.sort((a, b) => b.score - a.score)[0];
  }
  state.history.push({ year: state.year, champions: {
    I: teamOf(state, state.brackets['national-I'].winner).name,
    II: teamOf(state, state.brackets['national-II'].winner).name
  }, honors });
  signClasses(state);
  for (const t of Object.values(state.teams)) {
    const bracket = state.brackets['national-' + t.division];
    const conference = state.brackets[t.conference];
    const outcome = {
      conferenceBid: conference.field.some(seed => seed.schoolId === t.id),
      conferenceTitle: conference.winner === t.id,
      nationalBid: bracket.field.some(seed => seed.schoolId === t.id),
      nationalWins: state.games.filter(g => g.phase === 'national' && g.result.winner === t.id).length,
      champion: bracket.winner === t.id
    };
    const goals = athleticDirectorGoals(t, state.year);
    const metWins = t.wins >= goals.wins;
    const metPostseason = postseasonGoalMet(goals.postseason, outcome);
    const metClassRank = Boolean(t.classRank.rank && t.classRank.rank <= goals.classRank);
    t.adApproval = clamp((t.adApproval ?? 70) + (metWins ? 7 : -7) + (metPostseason ? 5 : -4) +
      (metClassRank ? 3 : -3) + (outcome.champion ? 6 : 0), 0, 100);
    t.prestige = clamp(t.prestige + clamp(Math.round((t.wins / Math.max(1, t.wins + t.losses) - .5) * 10) +
      (outcome.champion ? 3 : 0), -4, 6), 20, 99);
    t.seasons.push({ year: state.year, wins: t.wins, losses: t.losses, coachId: state.coachingLeague.assignments[t.id], ...outcome, goals,
      adApproval: t.adApproval, metWins, metPostseason, metClassRank, prestige: t.prestige,
      signing: { ...t.classRank, players: t.signingClass }, roster: t.roster.map(snapshotPlayer)
    });
  }
  const ceiling = Math.min(careerTier(state), school.tier + 1);
  state.offers = Object.values(state.teams).filter(t => t.id !== school.id && t.tier <= ceiling && t.tier >= Math.max(0, school.tier - 1))
    .filter(t => t.wins < 19 || t.tier < ceiling)
    .sort((a, b) => b.tier - a.tier || a.wins - b.wins || b.prestige - a.prestige).slice(0, 5).map(t => t.id);
  state.phase = 'offseason';
  state.round = 0;
}

export function startNextSeason(state, schoolId = state.coach.schoolId) {
  if (state.phase !== 'offseason' || (schoolId !== state.coach.schoolId && !state.offers.includes(schoolId))) return false;
  if (state.portal && !state.portal.closed) return false;
  changeCoachingJobs(state, schoolId);
  const recruits = new Map(state.recruits.map(p => [p.id, p]));
  const transfers = (state.portal?.players || []).filter(p => p.signedTo);
  const incoming = new Map();
  for (const p of transfers) {
    const rosterPlayer = teamOf(state, p.source).roster.find(player => player.id === p.id);
    if (!incoming.has(p.signedTo)) incoming.set(p.signedTo, []);
    incoming.get(p.signedTo).push(rosterPlayer);
  }
  const previous = state.coach.schoolId;
  for (const school of Object.values(state.teams)) {
    const veterans = [...offseasonRoster(school, state.portal).returning,
      ...(incoming.get(school.id) || [])];
    const returning = veterans.map(p => {
      const bonus = school.id === previous ? Math.round(coachEffect(state.coach, 'growth', p.pos)) : 0;
      const gain = clamp(int(state, 1, 4) + Number(p.stats.minutes > 400) + bonus, 0, Math.max(0, p.potential - p.overall));
      return { ...p, year: p.year + 1, overall: p.overall + gain,
        ratings: Object.fromEntries(ATTRIBUTES.map(key => [key, clamp(p.ratings[key] + gain, 32, 99)])), stats: statSheet(),
        offseasonGain: gain, development: 0, high: undefined, highOpponents: undefined, released: undefined, trainingLog: [] };
    });
    for (const signee of school.signingClass) {
      const recruit = recruits.get(signee.id);
      returning.push({ id: recruit.id, name: recruit.name, pos: recruit.pos, overall: recruit.overall, potential: recruit.potential,
        ratings: { ...recruit.ratings }, year: 1, stats: statSheet(), entry: { type: 'recruit', stars: recruit.stars } });
    }
    while (returning.length < 12) {
      const pos = POSITIONS.find(pos => !returning.some(p => p.pos === pos)) || POSITIONS[returning.length % 5];
      returning.push(athlete(state, pos, int(state, 43, 52) + school.tier * 3));
    }
    Object.assign(school, emptyRecord(), { roster: returning, training: (school.training || []).filter(plan =>
      returning.some(p => p.id === plan.id && p.overall < p.potential)) });
  }
  state.coach.schoolId = schoolId;
  state.year++;
  state.week = 1;
  state.phase = 'regular';
  state.hours = weeklyRecruitingHours(currentSchool(state)) + coachEffect(state.coach, 'hours');
  state.offers = [];
  state.brackets = {};
  state.games = makeSchedule(state);
  state.recruits = makeRecruitClass(state);
  delete state.portal;
  return true;
}
