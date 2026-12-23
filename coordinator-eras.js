/* Fictional future trends. The calendar selects the era, so a reload cannot reroll it. */
const COORDINATOR_ERAS = [
  { name: 'Spread Era', favored: ['Spread', 'Air Raid', '4-2-5', '3-3-5'], challenged: ['Power Run', '4-4'] },
  { name: 'Multiple Fronts Era', favored: ['RPO', 'Pro Style', '3-4', '4-2-5'], challenged: ['Air Raid', '4-4'] },
  { name: 'Ball Control Era', favored: ['Power Run', 'Option', '4-3', '4-4'], challenged: ['Air Raid', '3-3-5'] },
  { name: 'Tempo Era', favored: ['Spread', 'RPO', '3-3-5', '4-2-5'], challenged: ['Power Run', '4-4'] }
];
const COORDINATOR_ERA_LENGTH = 5;

function coordinatorEra(year = S.year) {
  const index = Math.floor(Math.max(0, year - 2026) / COORDINATOR_ERA_LENGTH);
  return COORDINATOR_ERAS[index % COORDINATOR_ERAS.length];
}

function coachingOverall(staff) {
  if (!staff) return 60;
  if (staff.id !== S.user) return staff.skill;
  const skills = staff.skills || {};
  const level = (skills.Tactician || 0) * 2 + (skills.Developer || 0) +
    (skills.Recruiter || 0) + (skills.CEO || 0);
  return Math.min(99, 60 + level);
}

function coordinatorEraModifier(staff, year = S.year) {
  if (!staff || staff.id === S.user || !coordinatorSchemes(staff.role)?.includes(staff.scheme)) return 0;
  const era = coordinatorEra(year);
  if (era.favored.includes(staff.scheme)) return 1.25;
  if (era.challenged.includes(staff.scheme)) return -.85;
  return 0;
}

function progressCoordinators(state) {
  for (const staff of state.coaches) {
    if (staff.id === state.user || staff.retired || !coordinatorSchemes(staff.role) ||
        staff.lastCoordinatorProgress?.year === state.year) continue;
    const previous = staff.skill;
    staff.age = (staff.age || 45) + 1;
    const change = staff.age <= 40 ? 2 : staff.age <= 47 ? 1 :
      staff.age >= 66 ? -2 : staff.age >= 58 ? -1 : 0;
    staff.skill = Math.max(42, Math.min(97, previous + change));
    staff.lastCoordinatorProgress = { year: state.year, change: staff.skill - previous };
  }
}

function coordinatorEraSummary(staff) {
  if (staff.id === S.user) return 'Rating based on your coaching skills';
  const fit = coordinatorEraModifier(staff);
  const trend = fit > 0 ? 'Era advantage' : fit < 0 ? 'Era disadvantage' : 'Neutral era fit';
  const change = staff.lastCoordinatorProgress?.change;
  return `${trend} · Age ${staff.age}${change ? ' · Last offseason ' + (change > 0 ? '+' : '') + change + ' OVR' : ''}`;
}
