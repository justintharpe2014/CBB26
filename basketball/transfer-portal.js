import { ROSTER_LIMIT } from './league.js';
import { coachEffect } from './coach-skills.js';
import { applyRecruitContact, priorityKeys, programCanRecruit, prospectHash, schoolFit } from './recruiting-rules.js';

export const PORTAL_WEEKS = 4;
export const portalHours = state => 100 + coachEffect(state.coach, 'hours');
export const portalRoom = (school, portal) => Math.max(0, ROSTER_LIMIT - school.roster.filter(p => p.year < 4).length -
  school.signingClass.length - portal.players.filter(p => p.signedTo === school.id).length +
  portal.players.filter(p => p.source === school.id && p.signedTo).length);

export function openPortal(state) {
  if (state.phase !== 'offseason' || state.portal) return false;
  const teams = Object.values(state.teams);
  const players = [];
  for (const school of teams) {
    const candidates = school.roster.filter(p => p.year < 4 && p.stats.minutes / Math.max(1, p.stats.games) < 21)
      .sort((a, b) => a.stats.minutes - b.stats.minutes || b.overall - a.overall);
    for (const p of candidates.filter(player => prospectHash(player.id + ':' + state.year) % 8 < 3).slice(0, 2)) {
      const stars = p.overall >= 83 ? 5 : p.overall >= 73 ? 4 : p.overall >= 62 ? 3 : 2;
      players.push({ ...p, source: school.id, stars, expected: p.overall, scout: 0, interest: 8, offered: false });
    }
  }
  players.sort((a, b) => b.overall - a.overall).forEach((p, index) => { p.rank = index + 1; });
  state.portal = { week: 1, hours: portalHours(state), players, closed: false };
  return true;
}

export function portalAvailable(state, player) {
  return !player.signedTo && player.source !== state.coach.schoolId &&
    (player.offered || player.targeted || player.scout || player.interest > 8 || programCanRecruit(state.teams[state.coach.schoolId], player));
}

export function portalAction(state, id, action, pitch) {
  const portal = state.portal;
  const player = portal?.players.find(p => p.id === id);
  if (state.phase !== 'offseason' || portal?.closed || !player || !portalAvailable(state, player)) return false;
  const school = state.teams[state.coach.schoolId];
  if (action === 'target') {
    player.targeted = !player.targeted;
    return true;
  }
  if (action === 'offer') {
    if (!player.offered && (!portalRoom(school, portal) || portal.players.filter(p => p.offered && !p.signedTo).length >= portalRoom(school, portal) + 2)) return false;
    player.offered = !player.offered;
    return true;
  }
  return applyRecruitContact(state, school, player, action, pitch, 'portal:' + portal.week, portal);
}

export function advancePortal(state) {
  const portal = state.portal;
  if (state.phase !== 'offseason' || !portal || portal.closed) return false;
  if (portal.week < PORTAL_WEEKS) {
    portal.week++;
    portal.hours = portalHours(state);
    return true;
  }
  const schools = Object.values(state.teams);
  const ours = state.teams[state.coach.schoolId];
  const slots = new Map(schools.map(school => [school.id, portalRoom(school, portal)]));
  for (const p of portal.players) {
    const hint = priorityKeys(p)[0];
    const candidates = schools.filter(s => s.id !== p.source && s.id !== ours.id && slots.get(s.id) > 0 &&
      Math.abs(state.teams[p.source].tier - s.tier) <= 1 && programCanRecruit(s, p) && prospectHash(p.id + s.id) % 100 < 9);
    const offers = candidates.map(s => ({ id: s.id, value: schoolFit(s, p, state)[hint] * .37 + prospectHash(p.id + ':' + s.id) % 27 }));
    if (p.offered && slots.get(ours.id) && p.interest >= 42) {
      offers.push({ id: ours.id, value: p.interest + schoolFit(ours, p, state)[hint] * .27 });
    }
    const best = offers.sort((a, b) => b.value - a.value)[0];
    if (!best) continue;
    p.signedTo = best.id;
    slots.set(best.id, slots.get(best.id) - 1);
    slots.set(p.source, slots.get(p.source) + 1);
  }
  portal.closed = true;
  return true;
}
