import { ROLES, SPORTS, clamp, getProgram, int, named, newId, skill, sum } from './league.js';

// All money is stored in thousands of dollars. Pay bands are calibrated separately by sport, role, and job tier.
const HEAD_MARKET = { football: [185, 640, 2250, 6500], basketball: [140, 475, 1150, 3200] };
const ASSISTANT_MARKET = { football: [62, 165, 410, 960], basketball: [55, 125, 260, 520] };
export const PAYROLL_SOURCE = {
  memphis: 'https://gotigersgo.com/news/2024/4/2/football-memphis-ryan-silverfield-finalize-new-contract',
  alabama: 'https://rolltide.com/news/2018/7/27/football-alabama-head-coach-nick-sabans-contract-extended-through-the-2025-season',
  arkansas: 'https://www.4029tv.com/article/ryan-silverfields-arkansas-contract/69599704',
  uconn: 'https://uconnhuskies.com/news/2024/7/8/mens-basketball-hurley-and-the-huskies-agree-to-new-contract'
};

export function makeCoach(state, sport, role, tier) {
  const rating = clamp(49 + tier * 9 + int(state, -9, 11), 39, 96);
  return { id: newId(state, 'c'), name: named(state), sport, role, rating, recruit: clamp(rating + int(state, -12, 12), 32, 99),
    development: clamp(rating + int(state, -12, 12), 32, 99), titleCount: 0, wins: 0, seasons: 0, schoolId: null,
    years: 0, salary: 0, guarantee: 50, starts: 0, end: 0 };
}

export function marketPay(school, coach, role) {
  const table = role === 'head' ? HEAD_MARKET : ASSISTANT_MARKET;
  const premium = (role === 'head' ? .017 : .013) * (coach.rating - (53 + school.tier * 8)) +
    Math.min(.27, coach.titleCount * .09);
  const roleShare = ['quarterbacks', 'line', 'develop', 'scouting'].includes(role) ? .56 : 1;
  return Math.round(table[coach.sport][school.tier] * roleShare * clamp(1 + premium, .55, 1.9));
}

export function offerGuide(state, sport, role, coach) {
  const school = state.schools[state.ad.schoolId];
  const market = marketPay(school, coach, role);
  const interest = coach.competing === state.year ? 1.14 : 1;
  return Math.round(market * interest * (1 - skill(state, 'Negotiator') * .035));
}

export function appoint(state, school, coach, role, salary, years, guarantee) {
  coach.schoolId = school.id;
  coach.salary = salary;
  coach.years = years;
  coach.starts = state.year;
  coach.end = state.year + years;
  coach.guarantee = guarantee;
  coach.role = role;
  state.coaches[coach.id] = coach;
  school[coach.sport].staff[role] = coach.id;
}

export const payroll = (state, program) => sum(Object.values(program.staff), id => state.coaches[id]?.salary || 0);
export const available = (state, program) => program.budget - program.spent - payroll(state, program);
export const buyout = (state, coach) => Math.ceil(coach.salary * Math.max(0, coach.end - state.year) * coach.guarantee / 100);

export function addMove(state, sport, action, detail, coachId) {
  state.moves.unshift({ year: state.year, week: state.week, schoolId: state.ad.schoolId, sport, action, detail, coachId });
}

export function interview(state, sport, role, id) {
  const coach = state.coaches[id];
  if (!coach || !eligibleCoach(state, sport, role, coach) || state.interviews[id]) return false;
  state.interviews[id] = true;
  return true;
}

export function eligibleCoach(state, sport, role, coach) {
  if (!ROLES[sport]?.[role] || coach.sport !== sport) return false;
  if (!coach.schoolId) return coach.role === role || role === 'head';
  if (coach.schoolId === state.ad.schoolId) return role === 'head' && coach.role !== 'head';
  return role === 'head' || coach.role === role;
}

export function fireCoach(state, sport, role) {
  if (state.live) return { error: 'Finish the live game before making staff changes.' };
  const team = getProgram(state, sport);
  const coach = state.coaches[team?.staff[role]];
  if (!coach) return { error: 'This role is vacant.' };
  const cost = buyout(state, coach);
  if (available(state, team) + coach.salary < cost) return { error: 'The program cannot cover that buyout.' };
  team.spent += cost;
  delete team.staff[role];
  coach.schoolId = null;
  delete state.retention[coach.id];
  addMove(state, sport, 'Dismissed', coach.name + ' · ' + ROLES[sport][role], coach.id);
  return { cost };
}

export function negotiate(state, sport, role, id, salary, years, guarantee) {
  if (state.live) return { error: 'Finish the live game before making staff changes.' };
  const school = state.schools[state.ad.schoolId];
  const team = school[sport];
  const coach = state.coaches[id];
  const current = team?.staff[role] === id;
  if (!coach || !ROLES[sport]?.[role] || (!current && !eligibleCoach(state, sport, role, coach))) return { error: 'This coach is unavailable.' };
  if (!current && team.staff[role]) return { error: 'Vacate the position before hiring.' };
  const maxGuarantee = 100;
  const minGuarantee = 45 - skill(state, 'Negotiator') * 5;
  if (![salary, years, guarantee].every(Number.isInteger) || salary < 1 || years < 1 || years > 6 ||
      guarantee < minGuarantee || guarantee > maxGuarantee) return { error: 'Choose valid contract terms.' };
  const internal = coach.schoolId === school.id;
  const reserve = internal ? coach.salary : 0;
  if (available(state, team) + reserve < salary) return { error: 'This contract exceeds the available budget.' };

  const guide = offerGuide(state, sport, role, coach);
  const incumbent = coach.schoolId && !internal && coach.end > state.year;
  const floor = Math.max(incumbent ? Math.max(guide, Math.round(coach.salary * (role === coach.role ? 1.11 : .98))) : guide,
    current ? state.retention[id]?.salary || 0 : 0);
  const loyalty = (years - 3) * .025 + (guarantee - 55) * .0025;
  const demand = Math.ceil(floor * (1 - loyalty));
  const asking = current ? Math.max(demand, state.retention[id]?.salary || 0) : demand;
  if (salary < asking) {
    coach.counter = { salary: asking, year: state.year };
    return { error: 'Offer declined. Their counter is now on the candidate card.' };
  }

  if (coach.schoolId) {
    const former = state.schools[coach.schoolId];
    delete former[sport].staff[coach.role];
    if (former.id !== school.id) {
      const interim = makeCoach(state, sport, coach.role, former.tier);
      appoint(state, former, interim, interim.role, marketPay(former, interim, interim.role), 1, 45);
    }
  }
  appoint(state, school, coach, role, salary, years, guarantee);
  delete state.retention[id];
  delete coach.counter;
  addMove(state, sport, current ? 'Extended' : internal ? 'Promoted' : 'Hired', coach.name + ' · ' + ROLES[sport][role], id);
  return { coach };
}

export function refreshMarket(state) {
  const schools = Object.values(state.schools);
  const tier = state.schools[state.ad.schoolId].tier;
  for (const sport of SPORTS) for (const role of Object.keys(ROLES[sport])) {
    const free = Object.values(state.coaches).filter(c => !c.schoolId && c.sport === sport && c.role === role);
    for (let i = free.length; i < 8; i++) {
      const coach = makeCoach(state, sport, role, clamp(tier + i % 3 - 1, 0, 3));
      if (i % 3 === 2) coach.competing = state.year;
      state.coaches[coach.id] = coach;
    }
    for (const school of schools) {
      if (school.id === state.ad.schoolId || school[sport].staff[role]) continue;
      const coach = makeCoach(state, sport, role, school.tier);
      appoint(state, school, coach, role, marketPay(school, coach, role), 3, 55);
    }
  }
}

export function staffReview(state) {
  const schools = Object.values(state.schools);
  for (const school of schools) for (const sport of SPORTS) {
    const team = school[sport];
    const head = state.coaches[team.staff.head];
    for (const [role, id] of Object.entries(team.staff)) {
      const coach = state.coaches[id];
      if (coach.end <= state.year) {
        coach.schoolId = null;
        delete team.staff[role];
        if (school.id === state.ad.schoolId) addMove(state, sport, 'Contract expired', coach.name, id);
      } else if (head === coach && school.id !== state.ad.schoolId && team.losses > team.wins * 2 && coach.end <= state.year + 1) {
        coach.schoolId = null;
        delete team.staff.head;
      }
    }
  }
}

export function openRetention(state) {
  const school = state.schools[state.ad.schoolId];
  for (const sport of SPORTS) {
    const team = school[sport];
    if (team.wins < (sport === 'football' ? 8 : 17)) continue;
    const bidder = Object.values(state.schools).find(s => s.id !== school.id && s.tier >= school.tier && s[sport].staff.head);
    if (!bidder) continue;
    const candidate = Object.values(team.staff).map(id => state.coaches[id])
      .filter(coach => coach.role !== 'head' && coach.rating >= 66).sort((a, b) => b.rating - a.rating)[0];
    if (candidate && int(state, 0, 99) < 55) state.retention[candidate.id] = {
      bidder: bidder.id, salary: Math.max(Math.round(candidate.salary * 1.2), marketPay(school, candidate, candidate.role))
    };
  }
}

export function processPoaches(state) {
  for (const [id, bid] of Object.entries(state.retention)) {
    const coach = state.coaches[id];
    if (coach.schoolId !== state.ad.schoolId) continue;
    const school = state.schools[bid.bidder];
    const old = state.coaches[school[coach.sport].staff.head];
    if (old) old.schoolId = null;
    delete state.schools[coach.schoolId][coach.sport].staff[coach.role];
    appoint(state, school, coach, 'head', marketPay(school, coach, 'head'), 4, 60);
    addMove(state, coach.sport, 'Departed', coach.name + ' · Head coach at ' + school.name, id);
  }
  state.retention = {};
}
