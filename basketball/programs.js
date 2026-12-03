const clamp = (value, floor, ceiling) => Math.min(ceiling, Math.max(floor, value));
const RECORDS = { points: 'points', rebounds: 'rebounds', assists: 'assists' };

export function athleticDirectorGoals(school, year) {
  const archived = school.seasons.find(season => season.year === year);
  if (archived?.goals) return archived.goals;

  const recent = school.seasons.filter(season => season.year < year).slice(-3);
  const typical = [14, 14, 17, 19, 22][school.tier];
  const average = recent.length ? recent.reduce((sum, season) => sum + season.wins, 0) / recent.length : typical;
  const wins = clamp(Math.round(typical * .55 + average * .45), 12, 26);
  const postseason = school.tier >= 4 || recent.filter(season => season.nationalWins > 0).length >= 2
    ? 'nationalWin'
    : school.tier >= 2 || recent.filter(season => season.nationalBid).length >= 2 ? 'nationalBid' : 'conferenceBid';
  const classBase = [18, 46, 32, 21, 12][school.tier];
  const classRanks = recent.flatMap(season => season.signing?.rank ? [season.signing.rank] : []);
  const classAverage = classRanks.length ? classRanks.reduce((sum, rank) => sum + rank, 0) / classRanks.length : classBase;
  const classRank = clamp(Math.round(classBase * .6 + classAverage * .4), 5, school.division === 'II' ? 22 : 56);
  return { wins, postseason, classRank };
}

export const postseasonGoalLabel = {
  conferenceBid: 'Make the conference tournament',
  nationalBid: 'Earn a national tournament bid',
  nationalWin: 'Win a national tournament game'
};

export function postseasonGoalMet(goal, outcome) {
  if (goal === 'nationalWin') return outcome.nationalWins > 0;
  return goal === 'nationalBid' ? outcome.nationalBid : outcome.conferenceBid;
}

export function weeklyRecruitingHours(school) {
  return 120 + ((school.adApproval ?? 70) >= 85 ? 10 : 0);
}

export function schoolRecords(school, currentYear, includeCurrent = false) {
  const seasons = school.seasons.filter(row => row.year < currentYear || includeCurrent);
  const records = Object.entries(RECORDS).map(([key, label]) => ({ key, label, value: 0 }));
  const visit = (roster, year) => {
    for (const player of roster) for (const record of records) {
      const value = player.stats?.[record.key] || 0;
      if (value > record.value) Object.assign(record, { value, year, name: player.name, playerId: player.id });
    }
  };
  for (const season of seasons) visit(season.roster, season.year);
  if (includeCurrent && !seasons.some(row => row.year === currentYear)) visit(school.roster, currentYear);
  return records;
}

export function recordChase(school, year) {
  if (school.seasons.some(row => row.year === year)) return null;
  const records = schoolRecords(school, year);
  const close = [];
  for (const old of records) {
    if (!old.value) continue;
    const leader = school.roster.reduce((best, player) =>
      !best || player.stats[old.key] > best.stats[old.key] ? player : best, null);
    if (!leader?.stats[old.key]) continue;
    const difference = old.value - leader.stats[old.key];
    if (difference <= (old.key === 'points' ? 40 : 18)) close.push({ ...old, leader: leader.name, difference });
  }
  return close.sort((a, b) => Math.abs(a.difference) - Math.abs(b.difference))[0] || null;
}
