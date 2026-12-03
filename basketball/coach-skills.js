const GROUPS = { Guards: ['PG', 'SG'], Wings: ['SF'], Bigs: ['PF', 'C'] };

export const SKILL_TREES = {
  Recruiter: { effects: { scout: 1, influence: 1 } },
  Motivator: { effects: { practice: 2, growth: .35 } },
  Tactician: { effects: { execution: .6 } },
  'Elite Recruiter': { parents: ['Recruiter'], effects: { scout: 1, influence: 1, hours: 3 } },
  'Master Motivator': { parents: ['Motivator'], effects: { practice: 2, growth: .45 } },
  'Scheme Guru': { parents: ['Tactician'], effects: { execution: .8 } },
  Strategist: { parents: ['Recruiter', 'Tactician'], effects: { influence: 1, execution: .4 } },
  'Talent Developer': { parents: ['Recruiter', 'Motivator'], effects: { influence: 1, growth: .4 } },
  Architect: { parents: ['Motivator', 'Tactician'], effects: { practice: 2, execution: .4 } },
  'Program Builder': { leadership: true, effects: { hours: 5, practice: 1, execution: .4 } }
};
export const SKILL_GROUPS = Object.keys(GROUPS);
export const COACH_EFFECTS = {
  scout: 'Fewer hours per scout', influence: 'More interest per contact and pitch',
  practice: 'More development progress per round', growth: 'More offseason growth',
  execution: 'Higher game ratings', hours: 'Extra weekly recruiting hours when any group is upgraded'
};
const MAX_TIER = 4;
const XP_PER_LEVEL = 100;
const INITIAL_POINTS = 12;

export function coachProgress(coach) {
  if (coach.progress) return coach.progress;
  const progress = { mode: 'simulation', xp: 0, points: INITIAL_POINTS, tiers: {}, spent: {}, rewards: [] };
  for (const season of coach.seasons) {
    grantExperience(progress, (season.wins + season.losses) * 4 + 35);
    grantSeasonPoints(progress, season);
  }
  return progress;
}

export function initializeSkills(coach, mode) {
  coach.progress = coachProgress(coach);
  if (mode === 'arcade') coach.progress.mode = 'arcade';
}

export const coachLevel = progress => Math.floor(progress.xp / XP_PER_LEVEL) + 1;
export const skillTier = (progress, tree, group) => progress.tiers[tree]?.[group] || 0;

export function upgradeInfo(progress, tree, group) {
  const config = SKILL_TREES[tree];
  if (!Object.hasOwn(SKILL_TREES, tree) || !SKILL_GROUPS.includes(group)) return null;
  const tier = skillTier(progress, tree, group);
  const arcade = progress.mode === 'arcade';
  const cost = arcade ? 0 : (config.parents || config.leadership ? 12 : 5) + tier * 4;
  const requirement = config.leadership ? 'Level 10 and 65 CP invested'
    : config.parents ? 'Level 5 and 20 CP invested in each parent tree' : '';
  const invested = Object.values(progress.spent).reduce((sum, spent) => sum + spent, 0);
  const unlocked = arcade || (config.leadership ? coachLevel(progress) >= 10 && invested >= 65
    : !config.parents || (coachLevel(progress) >= 5 && config.parents.every(parent => (progress.spent[parent] || 0) >= 20)));
  return { tier, cost, requirement, unlocked, available: tier < MAX_TIER && unlocked && progress.points >= cost };
}

export function upgradeCoach(coach, tree, group) {
  const progress = coachProgress(coach);
  const upgrade = upgradeInfo(progress, tree, group);
  if (!upgrade?.available) return false;
  coach.progress = progress;
  (progress.tiers[tree] ||= {})[group] = upgrade.tier + 1;
  progress.points -= upgrade.cost;
  progress.spent[tree] = (progress.spent[tree] || 0) + upgrade.cost;
  return true;
}

export function maxArcadeSkills(coach) {
  const progress = coachProgress(coach);
  if (progress.mode !== 'arcade') return false;
  coach.progress = progress;
  for (const tree of Object.keys(SKILL_TREES)) {
    progress.tiers[tree] = Object.fromEntries(SKILL_GROUPS.map(group => [group, MAX_TIER]));
  }
  return true;
}

export function coachEffect(coach, effect, pos) {
  const progress = coach.progress;
  if (!progress) return 0;
  const group = SKILL_GROUPS.find(key => GROUPS[key].includes(pos));
  let effectValue = 0;
  for (const [tree, tiers] of Object.entries(progress.tiers)) {
    const bonus = SKILL_TREES[tree]?.effects[effect] || 0;
    const level = group ? tiers[group] || 0 : Math.max(0, ...Object.values(tiers));
    effectValue += bonus * level;
  }
  return effectValue;
}

function grantExperience(progress, xp) {
  const before = coachLevel(progress);
  progress.xp += xp;
  progress.points += (coachLevel(progress) - before) * 5;
}

function grantSeasonPoints(progress, season) {
  if (progress.rewards.some(reward => reward.year === season.year)) return;
  const points = 3 + (season.wins >= 24 ? 3 : season.wins >= 18 ? 2 : season.wins >= 14 ? 1 : 0) +
    (season.conferenceTitle ? 2 : 0) + (season.nationalBid ? 2 : 0) + (season.champion ? 4 : 0);
  progress.points += points;
  progress.rewards.push({ year: season.year, points });
}

export function awardRoundExperience(coach, games, wins) {
  initializeSkills(coach);
  grantExperience(coach.progress, games * 4 + wins * 3 + 2);
}

export function awardSeasonProgress(coach, season) {
  initializeSkills(coach);
  if (coach.progress.rewards.some(reward => reward.year === season.year)) return;
  grantExperience(coach.progress, 35);
  grantSeasonPoints(coach.progress, season);
}
