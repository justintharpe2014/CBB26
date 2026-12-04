import { CONFERENCES, ROLES, SCHOOLS, SKILLS, SPORTS, SEASON_END, clamp, int, getProgram, nameFor, named, newId, pick, skill, sum } from './league.js';
import { addMove, appoint, available, makeCoach, marketPay, openRetention, processPoaches, refreshMarket, staffReview } from './staff.js';
import { buildPostseason, localGames, makeSchedule, opponent, quickGame, standings, weekGames } from './games.js';

const PROGRAM_BUDGETS = { football: [1250, 3500, 8900, 19750], basketball: [900, 2250, 5650, 14200] };
const DIRECTOR_PAY = [190, 390, 720, 1450];
const playerRoles = { football: ['QB', 'RB', 'WR', 'DL', 'LB', 'DB', 'OL'], basketball: ['PG', 'SG', 'SF', 'PF', 'C'] };
const DONORS = {
  results: ['Winning', 'Wants clear evidence a program can compete.'],
  access: ['Community', 'Values affordable seats and events open to local fans.'],
  athletes: ['Development', 'Wants better player development and training resources.']
};
export const PITCHES = {
  results: 'Show the postseason plan', access: 'Pitch a community game', athletes: 'Show the athlete development plan'
};
export const RECRUIT_PITCHES = { minutes: 'Early playing time', development: 'Player development', winning: 'Winning program' };
const initialRecord = () => ({ wins: 0, losses: 0, confWins: 0, confTitle: false, title: false, playoff: false, playoffWins: 0 });

function athlete(state, sport, rating, year) {
  return { id: newId(state, 'p'), name: named(state), rating, year, pos: pick(state, playerRoles[sport]),
    potential: clamp(rating + int(state, 5, 19), rating, 99), games: 0, points: 0 };
}

function form(school) {
  const result = {};
  SPORTS.forEach(sport => {
    const history = school[sport].history.slice(-3);
    result[sport] = history.length ? sum(history, row => row.wins) / history.length :
      (sport === 'football' ? [4, 5, 6, 8] : [10, 13, 16, 20])[school.tier];
  });
  return result;
}

function newTenure(state, school) {
  const prior = form(school);
  const budget = sum(SPORTS, s => school[s].budget);
  return { schoolId: school.id, start: state.year, baseline: { ...prior, budget, tier: school.tier, reputation: school.reputation } };
}

export function annualGoals(school, year) {
  return Object.fromEntries(SPORTS.map(sport => {
    const history = school[sport].history.filter(row => row.year < year).slice(-3);
    const typical = (sport === 'football' ? [4, 5, 6, 8] : [10, 13, 16, 20])[school.tier];
    const average = history.length ? sum(history, row => row.wins) / history.length : typical;
    const wins = Math.round(typical * .4 + average * .6);
    const bid = school.tier >= 3 || history.filter(row => row.playoff).length >= 2;
    return [sport, { wins, bid }];
  }));
}

export function createDynasty({ name, schoolId, mode, seed = Date.now() }) {
  if (!SCHOOLS.some(s => s.id === schoolId && s.tier < 2) || !name?.trim()) throw Error('Choose your name and an eligible starting school.');
  const state = {
    version: 1, year: 2026, week: 1, phase: 'season', seed: seed >>> 0, serial: 0, schools: {}, coaches: {},
    ad: { name: name.trim().slice(0, 32), schoolId, mode: mode === 'arcade' ? 'arcade' : 'simulation', salary: 0,
      experience: 0, points: 2, skills: {}, seasons: [], tenures: [], jobs: [] },
    directors: {}, moves: [], interviews: {}, retention: {}, games: [], live: null
  };
  for (const info of SCHOOLS) {
    const school = { ...info, purse: 0, reputation: 38 + info.tier * 15 + int(state, -5, 5),
      approval: 65, booster: null, invitation: false, promotions: [], directorId: 'ad-' + info.id };
    state.schools[school.id] = school;
    state.directors[school.directorId] = { name: nameFor(info.index + info.tier * 8 + 121), schoolId: school.id, seasons: [],
      end: 2045 + info.index + info.tier * 2, start: 2026 };
    for (const sport of SPORTS) {
      const program = { budget: PROGRAM_BUDGETS[sport][info.tier], spent: 0, facility: 0,
        roster: Array.from({ length: sport === 'football' ? 16 : 10 },
          (_, i) => athlete(state, sport, 47 + info.tier * 9 + int(state, -6, 8), i % 4 + 1)),
        staff: {}, history: [], recruiting: 0, visit: null, promotion: false, scheduled: false, ...initialRecord() };
      school[sport] = program;
      for (const role of Object.keys(ROLES[sport])) {
        const coach = makeCoach(state, sport, role, info.tier);
        appoint(state, school, coach, role, marketPay(school, coach, role), 2 + (info.index + Number(role === 'head')) % 3, 55);
      }
    }
  }
  const school = state.schools[schoolId];
  delete state.directors[school.directorId];
  school.directorId = 'user';
  state.ad.salary = DIRECTOR_PAY[school.tier];
  state.ad.tenures.push(newTenure(state, school));
  refreshMarket(state);
  makeSchedule(state);
  state.ad.startRank = legacyBoard(state).find(row => row.id === 'user').rank;
  return state;
}

export const level = ad => 1 + Math.floor(ad.experience / 100);
export function earn(state, xp) {
  const before = level(state.ad);
  state.ad.experience += xp;
  state.ad.points += level(state.ad) - before;
}

export function upgrade(state, tree) {
  if (!Object.hasOwn(SKILLS, tree)) return false;
  const tier = skill(state, tree);
  const arcade = state.ad.mode === 'arcade';
  const cost = 1 + tier;
  if (tier >= 4 || (!arcade && (state.ad.points < cost || level(state.ad) < tier * 2 + 1))) return false;
  if (!arcade) state.ad.points -= cost;
  state.ad.skills[tree] = tier + 1;
  return true;
}

export function beginBooster(state) {
  const school = state.schools[state.ad.schoolId];
  if (school.booster?.year === state.year) return false;
  const names = Object.keys(DONORS);
  const first = int(state, 0, 2);
  school.booster = { year: state.year, index: 0, hosts: names.map((_, i) => names[(first + i) % 3]), results: [] };
  return true;
}

export function boosterMoment(state) {
  const school = state.schools[state.ad.schoolId];
  const round = school.booster;
  if (round?.year !== state.year || round.index >= 3) return null;
  const key = round.hosts[round.index];
  return { index: round.index, donor: DONORS[key][0], clue: DONORS[key][1] };
}

export function boosterPitch(state, chosen, step) {
  const school = state.schools[state.ad.schoolId];
  const round = school.booster;
  if (!boosterMoment(state) || !Object.hasOwn(PITCHES, chosen) || step !== round.index) return false;
  const target = round.hosts[round.index];
  const fit = chosen === target;
  const evidence = target === 'results' ? Number(school.football.wins >= 5 || school.basketball.wins >= 10)
    : target === 'access' ? Number(school.football.promotion || school.basketball.promotion)
      : Number(school.football.facility + school.basketball.facility > 0);
  const amount = Math.round(([130, 255, 525, 950][school.tier] + school.reputation * 2) * (fit ? 1 : .4) *
    (1 + .08 * skill(state, 'Fundraiser') + (fit ? .16 * evidence : 0)));
  round.results.push({ donor: DONORS[target][0], amount, fit });
  round.index++;
  school.purse += amount;
  if (round.index === 3) {
    earn(state, 35);
    addMove(state, 'department', 'Booster Night', sum(round.results, result => result.amount) + 'k raised');
  }
  return true;
}

export function delegateBooster(state) {
  if (!beginBooster(state)) return false;
  for (let step = 0; step < 3; step++) boosterPitch(state, 'results', step);
  return true;
}

export function allocate(state, sport, amount) {
  const school = state.schools[state.ad.schoolId];
  if (!SPORTS.includes(sport) || !Number.isInteger(amount) || amount <= 0 || amount > school.purse) return false;
  school.purse -= amount;
  school[sport].budget += amount;
  addMove(state, sport, 'Booster allocation', amount + 'k allocated');
  return true;
}

export function projectPrice(state, sport, project) {
  const school = state.schools[state.ad.schoolId];
  const team = school[sport];
  if (project === 'facility') return Math.round(([340, 620, 1150, 2200][school.tier] * (1 + team.facility * .65)) *
    (1 - skill(state, 'Builder') * .055));
  return project === 'visit' ? [70, 125, 235, 450][school.tier] : 0;
}

export function invest(state, sport) {
  const team = getProgram(state, sport);
  if (!team || team.facility >= 5) return false;
  const cost = projectPrice(state, sport, 'facility');
  if (available(state, team) < cost) return false;
  team.spent += cost; team.facility++;
  addMove(state, sport, 'Facility opened', 'Training facility upgraded to level ' + team.facility);
  earn(state, 15);
  return true;
}

export function beginVisit(state, sport) {
  const team = getProgram(state, sport);
  if (state.phase !== 'season' || !team || team.visit) return false;
  const cost = projectPrice(state, sport, 'visit');
  if (available(state, team) < cost) return false;
  team.spent += cost;
  team.visit = { name: named(state), pos: pick(state, playerRoles[sport]), priority: pick(state, Object.keys(RECRUIT_PITCHES)), resolved: false };
  return true;
}

export function recruitVisit(state, sport, pitch) {
  const team = getProgram(state, sport);
  const visit = team?.visit;
  if (state.phase !== 'season' || !visit || visit.resolved || !Object.hasOwn(RECRUIT_PITCHES, pitch)) return false;
  const school = state.schools[state.ad.schoolId];
  const staff = state.coaches[team.staff.recruit || team.staff.head];
  const match = pitch === visit.priority;
  const fit = pitch === 'minutes' ? 21 - team.roster.filter(p => p.pos === visit.pos && p.year < 4).length * 3
    : pitch === 'development' ? 7 + team.facility * 3 : 5 + Math.round(team.wins / 2);
  const chance = 18 + (staff?.recruit || 45) * .38 + fit + (match ? 22 : 0) + skill(state, 'Scout') * 3;
  const success = int(state, 0, 99) < chance;
  visit.resolved = true;
  visit.committed = success;
  if (success) {
    const player = athlete(state, sport, 55 + school.tier * 9 + int(state, 0, 7), 1);
    visit.player = { ...player, name: visit.name, pos: visit.pos };
    earn(state, 18);
  }
  addMove(state, sport, success ? 'Committed' : 'Recruit passed', visit.name + ' · ' + visit.pos);
  return true;
}

export function marketGame(state, sport) {
  const team = getProgram(state, sport);
  const school = state.schools[state.ad.schoolId];
  const game = localGames(state).find(g => !g.result && g.home === school.id && g.sport === sport && g.week >= state.week && g.week < state.week + 4);
  const cost = [65, 125, 230, 420][school.tier];
  if (!team || !game || team.promotion || available(state, team) < cost) return false;
  team.spent += cost; team.promotion = true; game.promoted = true;
  addMove(state, sport, 'Homecoming promotion', 'Week ' + game.week + ' vs. ' + state.schools[game.away].name);
  return true;
}

export function scheduleDeal(state, sport, type) {
  const team = getProgram(state, sport);
  const school = state.schools[state.ad.schoolId];
  if (state.phase !== 'season' || !team || team.scheduled || !['guarantee', 'home'].includes(type)) return false;
  const game = localGames(state).find(g => g.sport === sport && g.type === 'Nonconference' && !g.promoted && !g.result &&
    g.week >= state.week && g.id !== state.live?.gameId && (type === 'guarantee' ? g.home === school.id : g.away === school.id));
  if (!game) return false;
  const value = [105, 180, 310, 600][school.tier];
  if (type === 'home' && available(state, team) < value) return false;
  [game.home, game.away] = [game.away, game.home];
  team.scheduled = true;
  if (type === 'guarantee') team.budget += value;
  else team.spent += value;
  addMove(state, sport, type === 'guarantee' ? 'Road guarantee' : 'Home game bought',
    state.schools[opponent(state, game)].name + ' · Week ' + game.week);
  return true;
}

function annualResult(state, school) {
  const director = school.directorId === 'user' ? state.ad : state.directors[school.directorId];
  const previous = director.seasons.filter(s => s.schoolId === school.id).at(-1);
  const tenure = state.ad.tenures.at(-1);
  const baseline = school.directorId === 'user' ? tenure.baseline : previous?.baseline || form(school);
  const targets = annualGoals(school, state.year);
  const finished = {};
  for (const sport of SPORTS) {
    const p = school[sport];
    finished[sport] = { ...Object.fromEntries(Object.keys(initialRecord()).map(key => [key, p[key]])),
      budget: p.budget, coachId: p.staff.head, facility: p.facility };
    p.history.push({ ...finished[sport], year: state.year, directorId: school.directorId });
    const head = state.coaches[p.staff.head];
    if (head) head.seasons++;
  }
  const success = finished.football.wins * 6 + finished.basketball.wins * 3 +
    sum(SPORTS, s => (finished[s].title ? 160 + school.tier * 30 : 0) +
      (finished[s].confTitle ? 35 : 0) + finished[s].playoffWins * 15);
  const lift = clamp((finished.football.wins - baseline.football) * 12 + (finished.basketball.wins - baseline.basketball) * 6, -90, 180);
  const record = { year: state.year, schoolId: school.id, baseline, targets, ...finished, lift, success,
    legacyStartRank: school.directorId === 'user' ? state.ad.startRank : undefined };
  director.seasons.push(record);
  const goals = SPORTS.filter(sport => finished[sport].wins >= targets[sport].wins &&
    (!targets[sport].bid || finished[sport].playoff)).length;
  school.approval = clamp(school.approval + (goals === 2 ? 7 : goals === 1 ? 1 : -11) + (success >= 240 ? 4 : 0), 0, 100);
  school.reputation = clamp(school.reputation + (goals === 2 ? 2 : goals ? 1 : -2) + (success >= 300 ? 1 : 0), 25, 99);
  return record;
}

const historical = [
  ['Marion Hayes', 'Dynasty legend', 24200], ['Evelyn Cole', 'Dynasty legend', 19500],
  ['Wesley Moore', 'Dynasty legend', 15400], ['Diane Reed', 'Dynasty legend', 12100]
];

export function legacyBoard(state) {
  const rows = [...historical.map(([name, school, points]) => ({ name, school, points, historical: true })),
    ...Object.entries({ ...state.directors, user: state.ad }).map(([id, ad]) => {
      const years = ad.seasons.length;
      const built = sum(ad.seasons, s => s.lift);
      const results = sum(ad.seasons, s => s.success);
      const legacy = sum(ad.seasons.filter(s => state.year >= s.year + 4), s => {
        const school = state.schools[s.schoolId];
        return school.football.history.some(row => row.year === s.year + 3 && row.directorId !== id && row.wins >= s.football.wins) &&
          school.basketball.history.some(row => row.year === s.year + 3 && row.directorId !== id && row.wins >= s.basketball.wins) ? 38 : 0;
      });
      const live = state.phase === 'season' && ad.schoolId && state.schools[ad.schoolId].directorId === id
        ? state.schools[ad.schoolId].football.wins * 3 + state.schools[ad.schoolId].basketball.wins : 0;
      const points = Math.round((results + built + legacy) * (.45 + .55 * Math.min(28, years) / 28) + years * 75 + live);
      return { id, name: ad.name, school: state.schools[ad.schoolId]?.name || 'Retired', points, built, results, legacy, years };
    })];
  return rows.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name)).map((row, i) => ({ ...row, rank: i + 1 }));
}

function jobMarket(state) {
  const school = state.schools[state.ad.schoolId];
  const record = state.ad.seasons.at(-1);
  const merit = sum(state.ad.seasons, season => (season.football.title ? 3 : 0) + (season.basketball.title ? 3 : 0) +
    (season.lift >= 25 ? 2 : 0) + Number(season.football.playoff && season.basketball.playoff));
  const previouslyHeld = Math.max(...state.ad.tenures.map(tenure => tenure.baseline.tier), school.tier);
  const top = clamp(Math.max(previouslyHeld, Math.min(school.tier + 1, Math.floor(merit / 3))), 0, 3);
  return Object.values(state.schools).filter(s => s.id !== school.id && s.tier <= top)
    .sort((a, b) => a.approval - b.approval)
    .reduce((rows, s) => {
      if (rows.filter(row => row.tier === s.tier).length < 2) {
        rows.push({ schoolId: s.id, tier: s.tier, salary: Math.round(DIRECTOR_PAY[s.tier] *
          (1 + Math.min(.55, merit * .015) + (s.tier < school.tier ? .22 : 0))), uplift: Math.max(0, record.lift) });
      }
      return rows;
    }, []).sort((a, b) => b.tier - a.tier);
}

export function advance(state) {
  if (state.phase !== 'season' || state.live) return false;
  const school = state.schools[state.ad.schoolId];
  const games = weekGames(state);
  for (const game of games) {
    quickGame(state, game);
    if (game.promoted) {
      const home = state.schools[game.home][game.sport];
      const crowd = game.result.winner === game.home ? 1.65 : 1.25;
      home.budget += Math.round([95, 175, 345, 625][state.schools[game.home].tier] * crowd);
    }
  }
  if (games.some(g => g.home === school.id || g.away === school.id)) {
    earn(state, 8 + games.filter(g => g.result?.winner === school.id).length * 4);
  }
  buildPostseason(state, state.week);
  if (state.week < SEASON_END) { state.week++; return true; }
  for (const candidate of Object.values(state.schools)) annualResult(state, candidate);
  const record = state.ad.seasons.at(-1);
  earn(state, 45 + Number(record.lift > 0) * 30 + sum(SPORTS, sport => record[sport].title ? 40 : 0));
  if (school.tier < 3 && school.reputation >= [47, 63, 79][school.tier] - skill(state, 'Builder') &&
      school.football.history.slice(-3).filter(r => r.playoff).length >= 2 &&
      school.basketball.history.slice(-3).filter(r => r.playoff).length >= 2) school.invitation = true;
  state.ad.jobs = jobMarket(state);
  openRetention(state);
  state.phase = 'offseason';
  return true;
}

export function acceptConference(state) {
  const school = state.schools[state.ad.schoolId];
  if (state.phase !== 'offseason' || !school.invitation || school.tier >= 3) return false;
  school.tier++;
  school.conference = CONFERENCES[school.tier];
  school.invitation = false;
  school.promotions.push(state.year);
  addMove(state, 'department', 'Conference move', 'Joined the ' + school.conference + ' Conference');
  earn(state, 60);
  return true;
}

export function nextSeason(state, id = state.ad.schoolId) {
  if (state.phase !== 'offseason') return false;
  const old = state.schools[state.ad.schoolId];
  const school = state.schools[id];
  const offer = state.ad.jobs.find(job => job.schoolId === id);
  if (!school || (id !== old.id && !offer) || (id === old.id && old.approval <= 25 && state.ad.jobs.length)) return false;
  processPoaches(state);
  state.year++;
  staffReview(state);
  if (offer) {
    const incumbent = school.directorId;
    state.directors[incumbent].schoolId = old.id;
    old.directorId = incumbent;
    school.directorId = 'user';
    state.ad.tenures.at(-1).end = state.year - 1;
    state.ad.schoolId = id;
    state.ad.salary = offer.salary;
    state.ad.tenures.push(newTenure(state, school));
    addMove(state, 'department', 'Accepted AD job', school.name);
  }
  for (const campus of Object.values(state.schools)) {
    const director = state.directors[campus.directorId];
    if (director && director.end <= state.year) {
      director.schoolId = null;
      campus.directorId = 'ad-' + campus.id + '-' + state.year;
      state.directors[campus.directorId] = { name: nameFor(campus.index + campus.tier * 8 + state.year), schoolId: campus.id,
        seasons: [], end: state.year + 19 + campus.index, start: state.year };
    }
    for (const sport of SPORTS) {
      const team = campus[sport];
      const prior = team.history.at(-1);
      const coach = state.coaches[team.staff.develop];
      team.roster = team.roster.filter(p => p.year < 4).map(p => {
        const gain = int(state, 1, 3) + (coach?.development >= 66 ? 1 : 0) + Number(team.facility >= 2)
          + (campus.id === old.id ? Number(skill(state, 'Builder') >= 2) : 0);
        return { ...p, year: p.year + 1, rating: Math.min(p.potential, p.rating + gain), games: 0, points: 0 };
      });
      if (team.visit?.committed) team.roster.push(team.visit.player);
      const target = sport === 'football' ? 16 : 10;
      while (team.roster.length < target) {
        const recruiter = state.coaches[team.staff.recruit || team.staff.head];
        const quality = 46 + campus.tier * 9 + Math.floor((recruiter?.recruit || 50) / 18) + int(state, -7, 5);
        team.roster.push(athlete(state, sport, quality, 1));
      }
      Object.assign(team, initialRecord(), { budget: PROGRAM_BUDGETS[sport][campus.tier] + prior.wins * [22, 40, 75, 125][campus.tier],
        spent: 0, visit: null, promotion: false, scheduled: false });
    }
  }
  state.week = 1; state.phase = 'season'; state.interviews = {}; state.ad.jobs = [];
  refreshMarket(state);
  makeSchedule(state);
  state.ad.startRank = legacyBoard(state).find(row => row.id === 'user').rank;
  return true;
}
