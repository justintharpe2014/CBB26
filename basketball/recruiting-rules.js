import { coachEffect } from './coach-skills.js';
import { offseasonRoster } from './offseason-roster.js';

export const RECRUIT_COSTS = { scout: 10, contact: 20, pitch: 25 };
export const RECRUIT_PRIORITIES = {
  minutes: 'Playing time', development: 'Player development', prestige: 'Program prestige',
  tradition: 'Program tradition', contender: 'Championship contender', exposure: 'Brand exposure',
  conference: 'Conference prestige', staff: 'Coach prestige', stability: 'Coaching stability',
  resources: 'Recruiting resources', fit: 'Scheme fit'
};
const KEYS = Object.keys(RECRUIT_PRIORITIES);
const clamp = value => Math.max(0, Math.min(100, Math.round(value)));
const mean = rows => rows.length ? rows.reduce((total, number) => total + number, 0) / rows.length : 0;

export function prospectHash(value) {
  let hash = 2166136261;
  for (const ch of String(value)) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  return hash >>> 0;
}

export function openRecruitment(player) {
  const chance = [0, 100, 100, 28, 10, 3][player.stars] ?? 100;
  return prospectHash(player.id + ':open') % 100 < chance;
}

export function programCanRecruit(school, player) {
  const reach = Math.max(school.prestige, [31, 38, 52, 65, 77][school.tier]);
  const base = [0, 0, 0, 35, 56, 78][player.stars] || 0;
  const flexible = prospectHash(player.id + ':reach') % 4 === 0 ? 9 : 0;
  return openRecruitment(player) || reach >= base - flexible;
}

export function priorityKeys(player) {
  const seed = prospectHash(player.id + ':priorities');
  const primary = player.priority || KEYS[seed % KEYS.length];
  const index = KEYS.indexOf(primary);
  return [primary, KEYS[(index + 1 + seed % 4) % KEYS.length], KEYS[(index + 6 + seed % 4) % KEYS.length]];
}

export function revealedPriorities(player) {
  return priorityKeys(player).slice(0, player.scout >= 100 ? 3 : player.scout >= 70 ? 2 : player.scout >= 35 ? 1 : 0);
}

export function schoolFit(school, player, state) {
  const recent = school.seasons.slice(-4);
  const bids = recent.filter(row => row.nationalBid).length;
  const titles = recent.filter(row => row.champion).length;
  const league = state ? Object.values(state.teams).filter(t => t.conference === school.conference) : [school];
  const coached = state?.coach.schoolId === school.id ? state.coach.seasons : recent;
  const successes = coached.filter(row => row.conferenceTitle || row.champion).length;
  const approval = school.adApproval ?? 70;
  const talent = mean(school.roster.map(p => p.overall).sort((a, b) => b - a).slice(0, 7));
  const rate = school.wins + school.losses ? school.wins / (school.wins + school.losses) : school.prestige / 100;
  const depth = state?.phase === 'offseason' ? offseasonRoster(school, state.portal) : null;
  const players = depth ? [...depth.returning, ...depth.incoming, ...school.signingClass] : school.roster.filter(p => p.year < 4);
  const available = player ? players.filter(p => p.pos === player.pos && p.overall >= player.expected).length : 0;
  const attack = school.plan.offense === 'Shoot threes' ? 'shooting' : school.plan.offense === 'Attack the paint' ? 'finishing' : 'passing';
  const defense = school.plan.defense === 'Protect the rim' && ['PF', 'C'].includes(player?.pos) ? 'rebounding' : 'defense';
  const fit = player ? player.ratings[attack] * .64 + player.ratings[defense] * .36 + 11 : 75;
  return Object.fromEntries(Object.entries({
    minutes: 97 - available * 15,
    development: 54 + school.tier * 4 + mean(school.roster.map(p => (p.development || 0) + (p.offseasonGain || 0))) * 5 +
      (state?.coach.schoolId === school.id ? coachEffect(state.coach, 'growth', player?.pos) * 3 : 0),
    prestige: 22 + school.prestige * .8,
    tradition: 25 + school.prestige * .67 + titles * 5 + recent.filter(row => row.conferenceTitle).length * 2,
    contender: 14 + talent * .61 + rate * 27 + bids * 2,
    exposure: 29 + school.prestige * .61 + bids * 3 + titles * 4,
    conference: 29 + mean(league.map(t => t.prestige)) * .71,
    staff: 46 + recent.length * 2 + successes * 5 + school.tier * 5,
    stability: 26 + approval * .66 + Math.min(7, recent.length * 2),
    resources: 43 + school.prestige * .4 + approval * .15 + (approval >= 85 ? 4 : 0),
    fit
  }).map(([key, value]) => [key, clamp(value)]));
}

export function letter(value) {
  const band = Math.floor(clamp(value) / 5);
  return ['F', 'F', 'F', 'F', 'F', 'F', 'F', 'F', 'D−', 'D', 'D+', 'C−', 'C', 'C+', 'B−', 'B', 'B+', 'A−', 'A', 'A+', 'A+'][band];
}

export function pitchDetails(state, school, player, key, profile = schoolFit(school, player, state)) {
  const rank = revealedPriorities(player).indexOf(key);
  const grade = profile[key];
  const bonus = Math.round(Math.max(0, grade - 55) * ([.45, .30, .20][rank] || 0));
  return { bonus, grade: letter(grade), influence: 12 + bonus + coachEffect(state.coach, 'influence', player.pos) };
}

export function recruitingCost(state, player, action) {
  return action === 'scout' ? Math.max(2, RECRUIT_COSTS.scout - coachEffect(state.coach, 'scout', player.pos)) : RECRUIT_COSTS[action];
}

export function applyRecruitContact(state, school, player, action, pitch, period, budget) {
  const cost = recruitingCost(state, player, action);
  if (!cost || budget.hours < cost) return false;
  if (action === 'scout') {
    if (player.scout >= 100) return false;
    player.scout = Math.min(100, player.scout + 35);
  } else if (action === 'pitch') {
    if (player.scout < 35 || player.lastPitch === period || !Object.hasOwn(RECRUIT_PRIORITIES, pitch)) return false;
    const details = pitchDetails(state, school, player, pitch);
    player.lastPitch = period;
    player.pitchReport = { key: pitch, ...details };
    player.interest += details.influence;
  } else {
    player.interest += 8 + coachEffect(state.coach, 'influence', player.pos);
  }
  budget.hours -= cost;
  return true;
}
