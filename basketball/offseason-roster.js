import { ROSTER_LIMIT } from './league.js';

export function offseasonRoster(school, portal) {
  const transfers = portal?.players || [];
  const departures = new Set(transfers.filter(p => p.source === school.id &&
    (p.signedTo || (portal.schoolId === school.id && !p.returned))).map(p => p.id));
  const incoming = transfers.filter(p => p.signedTo === school.id);
  const returning = school.roster.filter(p => p.year < 4 && !p.released && !departures.has(p.id));
  const open = Math.max(0, ROSTER_LIMIT - returning.length - school.signingClass.length - incoming.length);
  return { returning, incoming, open };
}
