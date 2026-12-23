/* Conference membership is stored on the school. IDs never change. */
const FCS_CONFERENCES = {
  'Big Sky': ['Cal Poly', 'Eastern Washington', 'Idaho', 'Idaho State', 'Montana', 'Montana State',
    'Northern Arizona', 'Northern Colorado', 'Portland State', 'Weber State'],
  'Missouri Valley': ['Illinois State', 'Indiana State', 'Murray State', 'North Dakota', 'Northern Iowa',
    'South Dakota', 'South Dakota State', 'Southern Illinois', 'Youngstown State', 'Heartland State']
};
const CUSTOM_FCS_SLOT = 'Heartland State';
const CONFERENCE_LADDER = [
  Object.keys(FCS_CONFERENCES),
  ['American', 'Sun Belt', 'MAC', 'Mountain West', 'Pac-12', 'CUSA'],
  ['ACC', 'Big 12'],
  ['Big Ten', 'SEC']
];
const CONFERENCE_LEVELS = ['FCS', 'G6', 'Power Conferences', 'Big Ten / SEC'];

function conferenceLevel(conference) {
  return CONFERENCE_LADDER.findIndex(level => level.includes(conference));
}

function isFcsSchool(school) {
  return conferenceLevel(school.conf) === 0;
}

function addFcsPrograms(state) {
  if (state.fcsExpansion) return;
  for (const [conf, names] of Object.entries(FCS_CONFERENCES)) {
    for (const name of names) {
      const established = ['Montana', 'Montana State', 'South Dakota State', 'South Dakota', 'Idaho', 'North Dakota'].includes(name);
      addSchool(state, name, conf, established ? 2 : 1, 46);
    }
  }
  state.fcsExpansion = true;
}

function startingPrograms() {
  return [
    ...Object.entries(groups).flatMap(([conf, names]) => names.split(',').map(name => ({ name, conf }))),
    ...Object.entries(FCS_CONFERENCES).flatMap(([conf, names]) => names.map(name => ({ name, conf })))
  ];
}

// Round robin inside each FCS conference, followed by three cross-conference games.
// Exchanges preserve the number of members in every conference.
function addFcsSchedule(state) {
  const pools = Object.keys(FCS_CONFERENCES).map(conf => shuffle(state.teams.filter(t => t.conf === conf)));
  if (!pools[0].length) return;
  const add = (week, a, b) => state.games.push({
    week, a: a.id, b: b.id, played: false, conference: a.conf === b.conf,
    phase: 'regular', rivalry: rivalryName(a.name, b.name)
  });
  for (const pool of pools) {
    const rotation = [...pool];
    for (let week = 1; week < pool.length; week++) {
      for (let i = 0; i < pool.length / 2; i++) {
        const a = rotation[i], b = rotation[pool.length - 1 - i];
        add(week, ...(week % 2 ? [a, b] : [b, a]));
      }
      rotation.splice(1, 0, rotation.pop());
    }
  }
  const [west, east] = pools;
  for (let week = west.length; week <= 12; week++) {
    west.forEach((a, i) => {
      const b = east[(i + week - west.length) % east.length];
      add(week, ...((i + week) % 2 ? [a, b] : [b, a]));
    });
  }
  state.games.sort((a, b) => a.week - b.week);
}

function realignConferences(state) {
  if (state.realignmentYear === state.year) return;
  state.realignmentYear = state.year;
  const recent = school => {
    const seasons = school.history.slice(-3).filter(row => row.conf === school.conf);
    if (seasons.length < 2 || seasons.at(-1).year !== state.year) return null;
    const wins = seasons.reduce((total, season) => total + season.regularWins, 0);
    return { pct: wins / (12 * seasons.length), latest: seasons.at(-1).regularWins, seasons: seasons.length };
  };
  const candidates = CONFERENCE_LADDER.map(level => state.teams.filter(school => level.includes(school.conf))
    .map(school => ({ school, form: recent(school) })).filter(entry => entry.form));
  const used = new Set();
  const moves = state.conferenceMoves ||= [];
  // One exchange per boundary per year. Reserve the upper invites first.
  for (let level = 2; level >= 0; level--) {
    const reputationFloor = [34, 51, 66][level];
    const rising = candidates[level].filter(({ school, form }) =>
      !used.has(school.id) && form.pct >= (level === 2 ? .72 : .67) &&
      form.latest >= (level === 2 ? 10 : 9) && programReputation(school) >= reputationFloor)
      .sort((a, b) => b.form.pct - a.form.pct || programReputation(b.school) - programReputation(a.school))[0];
    const falling = candidates[level + 1].filter(({ school, form }) =>
      !used.has(school.id) && form.pct <= .36 && form.latest <= 5)
      .sort((a, b) => a.form.pct - b.form.pct || programReputation(a.school) - programReputation(b.school))[0];
    if (!rising || !falling) continue;

    const exchange = [[rising, falling, 'Promoted'], [falling, rising, 'Relegated']];
    const batch = exchange.map(([{ school, form }, other, action]) => ({
      year: state.year + 1, schoolId: school.id, from: school.conf, to: other.school.conf,
      action, winRate: Math.round(form.pct * 100), seasons: form.seasons
    }));
    for (const move of batch) {
      state.teams[move.schoolId].conf = move.to;
      used.add(move.schoolId);
      moves.push(move);
      if (move.schoolId === user().teamId) addNews(conferenceMoveMessage(move));
    }
  }
}

function conferenceMoveMessage(move) {
  return `${S.teams[move.schoolId].name} ${move.action === 'Promoted' ? 'earned an invite' : 'was relegated'} to ${move.to} from ${move.from}.`;
}

function conferenceRealignmentMarkup(school) {
  const recent = (S.conferenceMoves || []).slice().reverse();
  return `<details class="card office-fold">
    <summary>Conference Ladder</summary>
    <p>FCS → G6 → ACC or Big 12 → Big Ten or SEC</p>
    <p>After each season, rising programs can trade places with struggling programs one level up.
      The league reviews two to three seasons in the same conference. At most one pair moves per level each year.</p>
    <p>Promotion starts at nine wins in the latest season and a 67% recent win rate. A Big Ten or SEC invite
      starts at ten wins and 72%. Reputation and an available spot also matter.</p>
    <p>${esc(school.name)} · ${esc(school.conf)} · ${esc(CONFERENCE_LEVELS[conferenceLevel(school.conf)] || 'Independent')}</p>
    ${recent.length ? `<ul>${recent.slice(0, 12).map(move =>
      `<li>${move.year} · ${esc(conferenceMoveMessage(move))} ${move.winRate}% wins over ${move.seasons} seasons.</li>`).join('')}</ul>`
      : '<p>No conference moves yet.</p>'}
  </details>`;
}
