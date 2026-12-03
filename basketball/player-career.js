import { coachEffect } from './coach-skills.js';
import { offseasonRoster } from './offseason-roster.js';

export const ATTRIBUTES = ['shooting', 'finishing', 'passing', 'defense', 'rebounding'];
export const PLAYER_STATS = ['games', 'starts', 'minutes', 'points', 'rebounds', 'assists', 'steals', 'blocks', 'turnovers',
  'fgm', 'fga', 'threes', 'threeAtt', 'ftm', 'fta'];
export const TRAINING_SLOTS = 3;
export const TRAINING_GROUPS = {
  Offense: ['shooting', 'finishing', 'passing'],
  Defense: ['defense', 'rebounding']
};
const NEEDS = { PG: 3, SG: 3, SF: 3, PF: 3, C: 3 };
const sum = (players, pos, predicate) => players.filter(player => player.pos === pos && predicate(player)).length;
export const statSheet = () => Object.fromEntries(PLAYER_STATS.map(stat => [stat, 0]));

export function recruitingNeeds(state, school) {
  const currentClass = state.recruits.filter(player => player.signedTo === school.id || player.committedTo === school.id);
  const { returning, incoming } = offseasonRoster(school, state.portal);
  return Object.entries(NEEDS).map(([pos, target]) => {
    const remaining = sum(returning, pos, () => true) + sum(currentClass, pos, () => true) + sum(incoming, pos, () => true);
    const nextOpenings = sum(returning, pos, p => p.year === 3) + sum(incoming, pos, p => p.year === 3);
    const immediate = Math.max(0, target - remaining);
    return { pos, immediate, future: Math.max(0, target - remaining + nextOpenings) - immediate };
  });
}

export function trainingPlans(school) {
  return (school.training || []).filter(plan => school.roster.some(p => p.id === plan.id && p.overall < p.potential));
}

export function setTraining(state, id, group, focus) {
  const school = state.teams[state.coach.schoolId];
  if (state.phase === 'offseason' || state.courtside || !Object.hasOwn(TRAINING_GROUPS, group)) return false;
  const rosterPlayer = school.roster.find(p => p.id === id && p.overall < p.potential);
  if (!rosterPlayer || !TRAINING_GROUPS[group].includes(focus)) return false;
  const plans = trainingPlans(school);
  const existing = plans.find(plan => plan.id === id);
  if (existing?.group === group && existing.focus === focus && !existing.auto) return false;
  const onUnit = plans.filter(plan => plan.group === group && plan.id !== id);
  const replace = onUnit.find(plan => plan.auto);
  if (onUnit.length >= TRAINING_SLOTS && !replace) return false;
  school.training = plans.filter(plan => plan !== existing && (onUnit.length < TRAINING_SLOTS || plan !== replace));
  school.training.push({ id, group, focus, auto: false, progress: existing?.focus === focus ? existing.progress : 0 });
  return true;
}

export function removeTraining(state, id) {
  const school = state.teams[state.coach.schoolId];
  if (state.phase === 'offseason' || state.courtside || !school.training?.some(plan => plan.id === id)) return false;
  school.training = school.training.filter(plan => plan.id !== id);
  return true;
}

export function setAutoTraining(state, enabled) {
  if (state.phase === 'offseason' || state.courtside) return false;
  const school = state.teams[state.coach.schoolId];
  school.autoTraining = enabled;
  if (!enabled) school.training = trainingPlans(school).filter(plan => !plan.auto);
  return true;
}

function fillTraining(school, plans) {
  const candidates = school.roster.filter(p => p.overall < p.potential)
    .sort((a, b) => (b.potential - b.overall) - (a.potential - a.overall) || a.year - b.year);
  const assigned = new Set(plans.map(plan => plan.id));
  for (const [group, focuses] of Object.entries(TRAINING_GROUPS)) {
    const open = TRAINING_SLOTS - plans.filter(plan => plan.group === group).length;
    for (const p of candidates.filter(player => !assigned.has(player.id)).slice(0, open)) {
      const focus = focuses.reduce((lowest, rating) => p.ratings[rating] < p.ratings[lowest] ? rating : lowest);
      plans.push({ id: p.id, group, focus, auto: true, progress: 0 });
      assigned.add(p.id);
    }
  }
}

export function developPlayers(state, school, games) {
  if (!games) return;
  const plans = trainingPlans(school);
  if (school.autoTraining !== false) fillTraining(school, plans);
  school.training = plans;
  for (const plan of plans) {
    const p = school.roster.find(player => player.id === plan.id);
    plan.progress += 14 + (p.stats.minutes > p.stats.games * 15 ? 4 : 0) + coachEffect(state.coach, 'practice', p.pos);
    const threshold = p.overall >= 85 ? 84 : 60;
    if (plan.progress < threshold) continue;
    plan.progress -= threshold;
    p.overall++;
    p.ratings[plan.focus] = Math.min(99, p.ratings[plan.focus] + 2);
    p.development = (p.development || 0) + 1;
    (p.trainingLog ||= []).push({ year: state.year, focus: plan.focus, overall: p.overall });
  }
}

export function snapshotPlayer(p) {
  return {
    id: p.id, name: p.name, pos: p.pos, year: p.year, overall: p.overall, potential: p.potential,
    stats: { ...p.stats }, entry: p.entry, high: p.high && { ...p.high }, highOpponents: p.highOpponents && { ...p.highOpponents },
    development: p.development || 0,
    offseasonGain: p.offseasonGain, trainingLog: p.trainingLog?.map(event => ({ ...event }))
  };
}

export function playerCareer(state, id) {
  const seasons = [];
  for (const school of Object.values(state.teams)) {
    for (const archive of school.seasons) {
      const p = archive.roster.find(player => player.id === id);
      if (p) seasons.push({ ...p, season: archive.year, school, champion: archive.champion, conferenceTitle: archive.conferenceTitle });
    }
    const active = school.roster.find(player => player.id === id);
    if (active && !seasons.some(row => row.season === state.year && row.school.id === school.id)) {
      seasons.push({ ...active, season: state.year, school, active: true });
    }
  }
  seasons.sort((a, b) => a.season - b.season);
  const latest = seasons.at(-1);
  if (!latest) return null;
  const active = state.teams[latest.school.id].roster.find(p => p.id === id);
  const totals = statSheet();
  const story = [];
  const put = (season, detail) => story.push({ season, detail });
  const first = seasons[0];
  if (first.entry?.type === 'recruit') put(first.season, `Joined ${first.school.name} as a ${first.entry.stars}-star signee.`);
  else put(first.season, `First tracked season at ${first.school.name}.`);
  seasons.forEach((row, index) => {
    const prior = seasons[index - 1];
    const previousPoints = totals.points;
    for (const stat of PLAYER_STATS) totals[stat] += row.stats[stat] || 0;
    if (prior && prior.school.id !== row.school.id) put(row.season, `Transferred from ${prior.school.name} to ${row.school.name}.`);
    if (row.offseasonGain > 0) put(row.season, `Gained ${row.offseasonGain} OVR in the offseason.`);
    if (row.development > 0) {
      const focuses = [...new Set((row.trainingLog || []).map(event => event.focus))];
      put(row.season, `Gained ${row.development} OVR in focused practice${focuses.length ? ' on ' + focuses.join(', ') : ''}.`);
    }
    if (row.stats.starts >= 5 && prior?.stats.games >= 8 && prior.stats.starts === 0) {
      put(row.season, 'Earned a starting role after a season off the bench.');
    }
    for (const threshold of [500, 1000, 1500, 2000]) {
      if (previousPoints < threshold && totals.points >= threshold) put(row.season, 'Reached ' + threshold + ' career points.');
    }
    if (prior && (row.stats.games >= 8) && row.stats.points / row.stats.games >= (prior.stats.points / Math.max(1, prior.stats.games)) + 5) {
      put(row.season, 'Breakout year with at least five more points per game than the prior season.');
    }
    if (row.champion || row.conferenceTitle) put(row.season, row.champion ? 'Won the national championship.' : 'Won the conference championship.');
    const honor = state.history.find(year => year.year === row.season)?.honors[row.school.division];
    if (honor?.id === id || (!honor?.id && honor?.name === row.name && honor.school === row.school.name)) {
      put(row.season, 'Named Division ' + row.school.division + ' Player of the Year.');
    }
    if (row.released) put(row.season, 'Released by ' + row.school.name + ' in the offseason.');
    if (row.portalDeparture) put(row.season, 'Left ' + row.school.name + ' through the transfer portal.');
  });
  if (!active && latest.year === 4) put(latest.season, 'Graduated after completing college eligibility.');
  const high = Math.max(0, ...seasons.map(row => row.high?.points || 0));
  const current = latest.season === state.year && active ? active : latest;
  return { player: current, seasons, totals, story: story.reverse(), high, school: latest.school };
}
