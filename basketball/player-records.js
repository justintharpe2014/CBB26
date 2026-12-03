export const PLAYER_RECORDS = {
  points: 'Points', rebounds: 'Rebounds', assists: 'Assists', steals: 'Steals',
  blocks: 'Blocks', threes: 'Made threes'
};
const RECORD_FIELDS = Object.keys(PLAYER_RECORDS);

export function collectGameHighs(player, stats, opponent) {
  const high = player.high ||= {};
  for (const stat of RECORD_FIELDS) {
    if ((stats[stat] || 0) <= (high[stat] || 0)) continue;
    high[stat] = stats[stat];
    (player.highOpponents ||= {})[stat] = opponent;
  }
}

export function playerRecords(state, { division = '', span = 'career', stat = 'points' } = {}) {
  if (!Object.hasOwn(PLAYER_RECORDS, stat) || !['career', 'season', 'game'].includes(span)) return [];
  const entries = new Map();
  function add(player, school, year) {
    if (!player.id || !player.stats.games) return;
    const value = span === 'game' ? player.high?.[stat] : player.stats[stat];
    const key = span === 'season' ? player.id + ':' + school.id + ':' + year : player.id;
    if (span === 'career') {
      const row = entries.get(key) || { id: player.id, name: player.name, schools: new Set(), value: 0, from: year, year };
      row.schools.add(school.name);
      row.value += value || 0;
      row.from = Math.min(row.from, year);
      row.year = Math.max(row.year, year);
      entries.set(key, row);
    } else if (value > (entries.get(key)?.value || 0) ||
        (span === 'game' && value > 0 && value === entries.get(key)?.value &&
          !entries.get(key).opponent && player.highOpponents?.[stat])) {
      entries.set(key, { id: player.id, name: player.name, schools: new Set([school.name]), value, from: year, year,
        opponent: span === 'game' ? player.highOpponents?.[stat] : undefined });
    }
  }

  for (const school of Object.values(state.teams)) {
    if (division && school.division !== division) continue;
    const years = new Set();
    for (const season of school.seasons) {
      if (years.has(season.year)) continue;
      years.add(season.year);
      for (const player of season.roster) add(player, school, season.year);
    }
    if (!years.has(state.year)) {
      for (const player of school.roster) add(player, school, state.year);
    }
  }

  // Older saves can still provide current-season highs from their stored user-team box scores.
  if (span === 'game') for (const game of state.games) {
    game.result?.box?.forEach((players, index) => {
      const school = state.teams[index ? game.b : game.a];
      if (division && school.division !== division) return;
      const opponent = index ? game.a : game.b;
      for (const p of players) add({ ...p, stats: p, high: p, highOpponents: { [stat]: opponent } }, school, state.year);
    });
  }
  return [...entries.values()].filter(row => row.value > 0).sort((a, b) => b.value - a.value ||
    a.year - b.year || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
