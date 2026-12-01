/* Legacy points are calibrated for an exceptional full coaching career. */

const LEGACY_HISTORICAL_SEASONS = 28;
let legacyView = 'all';

function legacyHeadSeasons(coach) {
  if (Number.isFinite(coach.legacyHeadSeasons)) return coach.legacyHeadSeasons;
  if (coach.careerResume?.length) return coach.careerResume.filter(season => season.role === 'HC').length;

  // Older CPU careers did not distinguish seasons spent as a coordinator.
  const games = (coach.career.wins || 0) + (coach.career.losses || 0);
  const historical = (coach.baseline?.wins || 0) + (coach.baseline?.losses || 0);
  return Math.max(0, Math.floor((games - historical) / 14));
}

function scoreCoach(coach) {
  const { wins = 0, titles = 0, conferenceTitles = 0, playoffWins = 0, top5 = 0, no1 = 0, fiveStars = 0 } = coach.career;
  const historicalGames = (coach.baseline?.wins || 0) + (coach.baseline?.losses || 0);
  const years = Math.min(LEGACY_HISTORICAL_SEASONS,
    legacyHeadSeasons(coach) + Math.floor(historicalGames / 12));
  const achievements = wins * 10 + titles * 550 + conferenceTitles * 100
    + playoffWins * 25 + Math.min(400, top5 * 15 + no1 * 20 + fiveStars * 3);
  return Math.round(achievements * (.45 + .55 * years / LEGACY_HISTORICAL_SEASONS) + years * 160);
}

function legacyStandings() {
  const historical = legends.map(([name, wins, losses, titles, seasons]) => ({
    id: 'legend:' + name, name, legend: true, career: { wins, losses, titles },
    legacyHeadSeasons: seasons
  }));
  const headCoaches = S.coaches.filter(coach => coach.role === 'HC' || legacyHeadSeasons(coach) > 0);
  return [...historical, ...headCoaches]
    .map(coach => ({ coach, score: scoreCoach(coach) }))
    .sort((a, b) => b.score - a.score
      || Number(b.coach.legend === true) - Number(a.coach.legend === true)
      || b.coach.career.titles - a.coach.career.titles
      || b.coach.career.wins - a.coach.career.wins
      || a.coach.name.localeCompare(b.coach.name));
}

function startLegacySeason() {
  const coach = user();
  if (S.legacySeasonStart?.year === S.year || coach.role !== 'HC') return;
  const standings = legacyStandings();
  const rank = standings.findIndex(row => row.coach.id === S.user) + 1;
  S.legacySeasonStart = {
    year: S.year, rank,
    legendsAhead: standings.slice(0, rank - 1).filter(row => row.coach.legend === true).map(row => row.coach.name)
  };
}

function recordLegacySeason() {
  const start = S.legacySeasonStart;
  if (start?.year !== S.year || S.legacyHistory?.at(-1)?.year === S.year) return;

  const standings = legacyStandings();
  const rank = standings.findIndex(row => row.coach.id === S.user) + 1;
  if (!rank) return;
  const passed = standings.slice(rank).filter(row => start.legendsAhead.includes(row.coach.name) &&
    row.coach.legend === true).map(row => row.coach.name);
  (S.legacyHistory ||= []).push({ year: S.year, from: start.rank, to: rank, passed });
  if (passed.length) addNews(`Hall of Fame: You passed ${passed.join(', ')} and finished the season at #${rank} all-time.`);
}

function legacyMovement(from, to) {
  if (to < from) return 'Up ' + (from - to);
  if (to > from) return 'Down ' + (to - from);
  return 'No change';
}

function legacyHistoryMarkup() {
  const seasons = S.legacyHistory || [];
  if (!seasons.length) return '';
  return `<details class="card office-fold"><summary>Hall of Fame career progress</summary>
    <ul>${seasons.slice().reverse().map(season => `
      <li>${season.year} · #${season.to} all-time · ${legacyMovement(season.from, season.to)}
        ${season.passed.length ? ' · Passed ' + esc(season.passed.join(', ')) : ''}</li>`
    ).join('')}</ul>
  </details>`;
}

function hallOfFameMarkup() {
  const all = legacyStandings();
  const index = all.findIndex(row => row.coach.id === S.user);
  const own = all[index];
  const next = index > 0 ? all[index - 1] : null;
  const last = S.legacyHistory?.at(-1);
  const start = S.legacySeasonStart;
  const tracking = start?.year === S.year && !S.ended;
  const movement = tracking ? legacyMovement(start.rank, index + 1) + ' this season'
    : last ? legacyMovement(last.from, last.to) + ' in ' + last.year : '';
  const active = row => !row.coach.legend && !row.coach.retired
    && S.teams[row.coach.teamId]?.coach === row.coach.id;
  const shown = legacyView === 'active' ? all.filter(active) : all;
  const table = (rows, offset = 0) => `<section><table>
    <thead><tr><th>Rank</th><th>Coach</th><th>W–L</th><th>Titles</th><th>Points</th></tr></thead>
    <tbody>${rows.map(({ coach, score }, i) => {
      const label = coach.legend === true ? 'Historical legend' : coach.retired ? 'Retired'
        : S.teams[coach.teamId]?.name || 'Free agent';
      return `<tr ${coach.id === S.user ? 'class="office-own-row"' : ''}><td>${offset + i + 1}</td>
        <td>${esc(coach.name)}<br><small>${esc(label)}</small></td>
        <td>${coach.career.wins}–${coach.career.losses}</td><td>${coach.career.titles}</td>
        <td>${score.toLocaleString()}</td></tr>`;
    }).join('')}</tbody></table></section>`;

  return `<h2>Coaching Hall of Fame</h2>
    <div class="card">
      ${own ? `<h3>Your rank · #${index + 1} all-time</h3>
        <p>${own.score.toLocaleString()} legacy points${movement ? ' · ' + movement : ''}</p>
        <p>${next ? (next.score - own.score + 1).toLocaleString() + ' points to pass ' + esc(next.coach.name)
          : 'You lead the all-time leaderboard.'}</p>`
        : '<p>Earn a head coaching job to join the leaderboard.</p>'}
    </div>
    <div class="row">
      <button class="${legacyView === 'all' ? 'active' : ''}" aria-pressed="${legacyView === 'all'}" onclick="legacyView='all';render()">All-time</button>
      <button class="${legacyView === 'active' ? 'active' : ''}" aria-pressed="${legacyView === 'active'}" onclick="legacyView='active';render()">Active coaches</button>
    </div>
    ${table(shown.slice(0, 25))}
    ${shown.length > 25 ? `<details class="card office-fold"><summary>Remaining coaches</summary>
      ${table(shown.slice(25), 25)}</details>` : ''}
    ${legacyHistoryMarkup()}
    <details class="card office-fold"><summary>How legacy points work</summary>
      <p>Wins, titles, and sustained head coaching success carry the most weight. Recruiting bonuses are capped.
        Historical legends have fixed points based on their recorded wins, national titles, and tenure.</p>
    </details>`;
}
