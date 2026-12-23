function trackCoordinator(staff, school, year = S.year) {
  const tree = S.coachingTree ||= [];
  let entry = tree.find(item => item.coachId === staff.id);
  if (!entry) {
    entry = { coachId: staff.id, assignments: [], seasons: [], moves: [], games: [] };
    tree.push(entry);
  }
  if (!entry.assignments.some(item => item.schoolId === school.id && item.role === staff.role)) {
    entry.assignments.push({ schoolId: school.id, role: staff.role, year });
  }
  return entry;
}

function trackCurrentCoordinators() {
  const school = team();
  if (!school || user().role !== 'HC' || school.coach !== S.user) return;
  for (const slot of ['oc', 'dc']) {
    const staff = c(school[slot]);
    if (staff) trackCoordinator(staff, school);
  }
}

function recordCoachingTreeSeason(school, season) {
  if (school.coach !== S.user || user().role !== 'HC') return;
  for (const slot of ['oc', 'dc']) {
    const staff = c(school[slot]);
    if (!staff) continue;
    const entry = trackCoordinator(staff, school);
    entry.seasons.push({
      year: season.year, schoolId: school.id, wins: school.wins, losses: school.losses,
      conferenceTitle: season.conferenceChampions.some(result => result.team === school.name),
      playoff: season.field.includes(school.name),
      nationalTitle: season.champion === school.name
    });
  }
}

function coachingTreeRole(role) {
  return { HC: 'head coach', OC: 'offensive coordinator', DC: 'defensive coordinator' }[role];
}

function recordCoordinatorDeparture(staff, origin, destination, role, reason) {
  if (staff.coordinatorExtension && staff.coordinatorExtension.schoolId === origin?.id) {
    delete staff.coordinatorExtension;
  }
  const leftUser = origin?.coach === S.user && ['OC', 'DC'].includes(staff.role);
  const entry = leftUser ? trackCoordinator(staff, origin) : S.coachingTree?.find(item => item.coachId === staff.id);
  if (!entry) return;
  entry.moves.push({
    year: S.year, from: origin?.id, to: destination?.id, role, reason
  });
  if (leftUser) {
    const message = destination
      ? `${staff.name} left ${origin.name} to become ${coachingTreeRole(role)} at ${destination.name}.`
      : `${staff.name} left ${origin.name} as ${coachingTreeRole(staff.role)} (${reason}).`;
    addNews(message);
    sdInit().staffMoves.push(`${S.year}: ${message}`);
  }
}

function formerCoordinatorMatchup(game) {
  const school = team();
  if (!game || !school || (game.a !== school.id && game.b !== school.id)) return null;
  const opponent = S.teams[game.a === school.id ? game.b : game.a];
  const staff = c(opponent.coach);
  if (!staff || staff.retired || staff.role !== 'HC') return null;
  const entry = S.coachingTree?.find(item => item.coachId === staff.id);
  return entry ? { entry, staff, opponent } : null;
}

function recordCoachingTreeGame(game) {
  const matchup = formerCoordinatorMatchup(game);
  if (!matchup) return;
  const { entry, staff, opponent } = matchup;
  const home = game.a === team().id;
  const ours = home ? game.sa : game.sb;
  const theirs = home ? game.sb : game.sa;
  entry.games.push({
    year: S.year, week: game.week, schoolId: team().id, opponentId: opponent.id,
    phase: game.phase, ours, theirs
  });
  addNews(`Coaching Tree Matchup: ${team().name} ${ours}–${theirs} ${opponent.name}, led by former coordinator ${staff.name}.`);
}

function coachingTreeProgramRecord(staff, school) {
  const seasons = school.history.filter(season => season.coachId === staff.id);
  const totals = seasons.reduce((record, season) => [record[0] + season.w, record[1] + season.l], [0, 0]);
  return seasons.length ? totals.join('–') + ' across ' + seasons.length + ' completed season' + (seasons.length === 1 ? '' : 's') : '';
}

function coachingTreeMarkup() {
  const schoolName = id => S.teams[id]?.name || 'Unknown school';
  const entries = S.coachingTree || [];
  return `<h2>Coaching Tree</h2>
    ${entries.length ? entries.map(entry => {
      const staff = c(entry.coachId);
      if (!staff) return '';
      const record = staff.career;
      const current = staff.retired ? (entry.moves.at(-1)?.reason === 'dismissed' ? 'Dismissed' : 'Retired')
        : staff.teamId == null ? 'Available'
        : `${coachingTreeRole(staff.role)} at ${schoolName(staff.teamId)}`;
      const wins = entry.games.filter(game => game.ours > game.theirs).length;
      const programs = S.teams.filter(school => school.history.some(season => season.coachId === staff.id));
      return `<div class="card">
        <h3>${esc(staff.name)}</h3>
        <p>${esc(current)} · Career ${record.wins}–${record.losses} · ${record.titles} national titles</p>
        <p>${entry.assignments.map(item =>
          esc(`${coachingTreeRole(item.role)} at ${schoolName(item.schoolId)} from ${item.year}`)
        ).join(' · ')}</p>
        ${programs.length ? `<details><summary>Head coaching stops</summary>${programs.map(school => `<p>
          <button onclick="selectProgramHistorySchool(${school.id})">${esc(school.name)}</button> · ${coachingTreeProgramRecord(staff, school)}</p>`).join('')}</details>` : ''}
        <details>
          <summary>Seasons together and career moves</summary>
          ${entry.seasons.map(season => `<p>${season.year} · ${esc(schoolName(season.schoolId))} ·
            ${season.wins}–${season.losses}${season.conferenceTitle ? ' · Conference champions' : ''}
            ${season.playoff ? ' · CFP' : ''}${season.nationalTitle ? ' · National champions' : ''}</p>`).join('')}
          ${entry.moves.map(move => `<p>${move.year} · ${esc(move.to != null
            ? `${coachingTreeRole(move.role)} at ${schoolName(move.to)}`
            : move.reason)}</p>`).join('')}
        </details>
        ${entry.games.length ? `<details>
          <summary>Head-to-head · ${wins}–${entry.games.length - wins}</summary>
          ${entry.games.map(game => `<p>${game.year} · ${esc(schoolName(game.opponentId))} ·
            ${game.ours}–${game.theirs} · ${esc(game.phase === 'regular' ? 'Week ' + game.week : game.phase || 'Postseason')}</p>`).join('')}
        </details>` : ''}
      </div>`;
    }).join('') : '<p>Your coordinators will appear here when you become a head coach.</p>'}`;
}
