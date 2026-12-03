import { coachEffect } from './coach-skills.js';
import { offseasonRoster } from './offseason-roster.js';
import { applyRecruitContact, priorityKeys, programCanRecruit, prospectHash, schoolFit } from './recruiting-rules.js';

export const PORTAL_WEEKS = 4;
export const portalHours = state => 100 + coachEffect(state.coach, 'hours');
export const portalRoom = (school, portal) => offseasonRoster(school, portal).open;

function portalProspect(player, schoolId) {
  const stars = player.overall >= 83 ? 5 : player.overall >= 73 ? 4 : player.overall >= 62 ? 3 : 2;
  return { ...player, source: schoolId, stars, expected: player.overall, scout: 0, interest: 8, offered: false };
}

function rankProspects(players) {
  players.sort((a, b) => b.overall - a.overall).forEach((p, index) => { p.rank = index + 1; });
}

function availableSlots(state) {
  return new Map(Object.values(state.teams).map(school => [school.id, portalRoom(school, state.portal)]));
}

function resolveProspect(state, player, slots, schools) {
  const coachSchool = state.coach.schoolId;
  const source = state.teams[player.source];
  const priority = priorityKeys(player)[0];
  const candidates = schools.filter(school => school.id !== player.source && school.id !== coachSchool && slots.get(school.id) > 0 &&
    Math.abs(source.tier - school.tier) <= 1 && programCanRecruit(school, player) && prospectHash(player.id + school.id) % 100 < 9);
  const offers = candidates.map(school => ({ id: school.id,
    value: schoolFit(school, player, state)[priority] * .37 + prospectHash(player.id + ':' + school.id) % 27 }));
  if (player.source !== coachSchool && player.offered && slots.get(coachSchool) > 0 && player.interest >= 42) {
    offers.push({ id: coachSchool, value: player.interest + schoolFit(state.teams[coachSchool], player, state)[priority] * .27 });
  }
  const best = offers.sort((a, b) => b.value - a.value)[0];
  if (!best) return false;
  player.signedTo = best.id;
  slots.set(best.id, slots.get(best.id) - 1);
  if (!player.released && player.source !== state.portal.schoolId) {
    slots.set(player.source, slots.get(player.source) + 1);
  }
  return true;
}

export function upgradeOpenPortal(state) {
  if (state.phase !== 'offseason' || !state.portal || state.portal.closed || state.portal.schoolId) return false;
  state.portal.schoolId = state.coach.schoolId;
  return true;
}

export function openPortal(state) {
  if (state.phase !== 'offseason' || state.portal) return false;
  const players = [];
  for (const school of Object.values(state.teams)) {
    const candidates = school.roster.filter(p => p.year < 4 && !p.released && p.stats.minutes / Math.max(1, p.stats.games) < 21)
      .sort((a, b) => a.stats.minutes - b.stats.minutes || b.overall - a.overall);
    const entering = candidates.filter(p => prospectHash(p.id + ':' + state.year) % 8 < 3).slice(0, 2);
    players.push(...entering.map(p => portalProspect(p, school.id)));
    players.push(...school.roster.filter(p => p.released).map(p => portalProspect(p, school.id)));
  }
  rankProspects(players);
  state.portal = { week: 1, hours: portalHours(state), players, closed: false, schoolId: state.coach.schoolId };
  return true;
}

export function releasePlayer(state, id) {
  if (state.phase !== 'offseason') return false;
  upgradeOpenPortal(state);
  const school = state.teams[state.coach.schoolId];
  const player = offseasonRoster(school, state.portal).returning.find(p => p.id === id);
  if (!player) return false;

  player.released = true;
  const archive = school.seasons.find(season => season.year === state.year)?.roster.find(p => p.id === id);
  if (archive) archive.released = true;
  for (const [pos, playerId] of Object.entries(school.starters)) {
    if (playerId === id) delete school.starters[pos];
  }
  if (school.training) school.training = school.training.filter(plan => plan.id !== id);

  if (state.portal) {
    const prospect = state.portal.players.find(p => p.id === id);
    if (prospect) prospect.released = true;
    else if (!state.portal.closed) {
      state.portal.players.push(portalProspect(player, school.id));
      rankProspects(state.portal.players);
    }
  }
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
  upgradeOpenPortal(state);
  const school = state.teams[state.coach.schoolId];
  if (action === 'target') {
    player.targeted = !player.targeted;
    return true;
  }
  if (action === 'offer') {
    const room = portalRoom(school, portal);
    if (!player.offered && (!room || portal.players.filter(p => p.offered && !p.signedTo).length >= room + 2)) return false;
    player.offered = !player.offered;
    return true;
  }
  return applyRecruitContact(state, school, player, action, pitch, 'portal:' + portal.week, portal);
}

export function advancePortal(state) {
  const portal = state.portal;
  if (state.phase !== 'offseason' || !portal || portal.closed) return false;
  upgradeOpenPortal(state);
  if (portal.week < PORTAL_WEEKS) {
    portal.week++;
    portal.hours = portalHours(state);
    return true;
  }
  const schools = Object.values(state.teams);
  const slots = availableSlots(state);
  for (const player of portal.players) {
    if (!player.signedTo) resolveProspect(state, player, slots, schools);
  }

  // Incoming commitments fill the available scholarships before unsigned players can return.
  const school = state.teams[portal.schoolId];
  const archive = school.seasons.find(season => season.year === state.year);
  for (const player of portal.players.filter(p => p.source === school.id && !p.signedTo && !p.released)) {
    if (slots.get(school.id) > 0) {
      player.returned = true;
      slots.set(school.id, slots.get(school.id) - 1);
    } else {
      const seasonPlayer = archive?.roster.find(p => p.id === player.id);
      if (seasonPlayer) seasonPlayer.portalDeparture = true;
    }
  }
  portal.closed = true;
  return true;
}
