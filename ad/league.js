import { FIRST_NAMES, LAST_NAMES } from '../basketball/league.js';

export const SPORTS = ['football', 'basketball'];
export const SPORT_NAMES = { football: 'Football', basketball: 'Basketball' };
export const ROLES = {
  football: { head: 'Head coach', offense: 'Offensive coordinator', defense: 'Defensive coordinator',
    quarterbacks: 'Quarterbacks coach', line: 'Line coach', develop: 'Player development' },
  basketball: { head: 'Head coach', offense: 'Offensive assistant', defense: 'Defensive assistant',
    recruit: 'Recruiting assistant', develop: 'Player development', scouting: 'Scouting assistant' }
};
export const CONFERENCES = ['Heartland', 'Summit', 'Atlantic', 'National'];
export const TIERS = ['Small College', 'Rising Division I', 'Established Division I', 'Premier Division I'];
const members = [
  ['Washburn', 'Ferris State', 'Northwest Missouri State', 'Valdosta State', 'Grand Valley State', 'Pittsburg State', 'Colorado Mesa', 'Central Missouri'],
  ['Montana', 'Montana State', 'North Dakota State', 'South Dakota State', 'Maine', 'Eastern Washington', 'Idaho', 'Northern Iowa'],
  ['Memphis', 'Tulane', 'Boise State', 'San Diego State', 'James Madison', 'Appalachian State', 'UAB', 'East Carolina'],
  ['Alabama', 'Ohio State', 'Michigan', 'Texas', 'Kentucky', 'Arkansas', 'South Carolina', 'Florida']
];
export const SCHOOLS = members.flatMap((list, tier) => list.map((name, index) => ({
  id: name.toLowerCase().replaceAll(' ', '-'), name, tier, index, conference: CONFERENCES[tier]
})));
export const SKILLS = {
  Scout: ['Talent Scout', 'See candidates’ ratings sooner and improve your recruiting visits.'],
  Negotiator: ['Negotiator', 'Reduce salary demands and buyout guarantees on new deals.'],
  Fundraiser: ['Fundraiser', 'Increase Booster Night earnings.'],
  Builder: ['Program Builder', 'Reduce facility costs, improve offseason development, and qualify for conference invitations earlier.']
};
export const SEASON_END = 23;
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const sum = (array, fn) => array.reduce((total, item) => total + fn(item), 0);
export function roll(state) {
  state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
  return state.seed / 4294967296;
}
export const int = (state, min, max) => min + Math.floor(roll(state) * (max - min + 1));
export const pick = (state, rows) => rows[int(state, 0, rows.length - 1)];
export function nameFor(index) {
  return FIRST_NAMES[index % FIRST_NAMES.length] + ' ' + LAST_NAMES[(index * 7 + Math.floor(index / FIRST_NAMES.length)) % LAST_NAMES.length];
}
export const named = state => pick(state, FIRST_NAMES) + ' ' + pick(state, LAST_NAMES);
export const getProgram = (state, sport, id = state.ad.schoolId) => state.schools[id]?.[sport];
export const skill = (state, key) => state.ad.skills[key] || 0;
export const newId = (state, prefix) => prefix + ++state.serial;

export function shuffled(state, rows) {
  const copy = rows.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = int(state, 0, i);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
