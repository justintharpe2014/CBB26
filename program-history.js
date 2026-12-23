let programHistorySelection;

function selectProgramHistorySchool(schoolId) {
  programHistorySelection = { coachId: S.user, schoolId };
  openDynastyScreen('Program History');
}

function programHistoryRows(school) {
  const records = new Map((school.history || []).map(season => [season.year, season]));
  const classes = new Map((school.classHistory || []).map(season => [season.year, season]));
  const reputation = new Map((school.reputationHistory || []).map(season => [season.year, season]));
  const seasons = new Map(S.seasonHistory.map(season => [season.year, season]));
  const bowls = new Map(S.postseason.filter(game =>
    game.played && game.phase === 'Bowl' && (game.a === school.id || game.b === school.id)
  ).flatMap(game => {
    if (game.winner === game.a || game.winner === game.b) {
      return [[game.year, game.winner === school.id]];
    }
    if (Number.isFinite(game.sa) && Number.isFinite(game.sb) && game.sa !== game.sb) {
      return [[game.year, (game.sa > game.sb ? game.a : game.b) === school.id]];
    }
    return [];
  }));
  for (const season of seasons.values()) {
    const record = season.results?.find(result => result.team === school.name);
    if (record) records.set(season.year, { ...record, ...records.get(season.year) });
    const bowl = season.bowlGames?.find(game => game.winner === school.name || game.loser === school.name);
    if (bowl && !bowls.has(season.year)) bowls.set(season.year, bowl.winner === school.name);
  }
  const years = new Set([...records.keys(), ...classes.keys(), ...reputation.keys()]);
  return [...years].sort((a, b) => b - a).map(year => {
    const season = seasons.get(year);
    const move = (S.conferenceMoves || []).find(entry => entry.schoolId === school.id && entry.year === year);
    const postseason = [];
    if (season?.conferenceChampions?.some(result => result.team === school.name)) {
      postseason.push('Conference champion');
    }
    if (season?.fcsChampion === school.name) postseason.push('FCS champion');
    if (season?.champion === school.name) {
      postseason.push('National champion');
    } else if (season?.field?.includes(school.name)) {
      const last = season.playoffGames?.filter(game =>
        game.winner === school.name || game.loser === school.name
      ).at(-1);
      postseason.push(last?.round === 'CFP National Championship' ? 'National runner-up'
        : last?.round ? last.round : 'CFP appearance');
    } else if (bowls.has(year)) {
      postseason.push(bowls.get(year) ? 'Bowl win' : 'Bowl loss');
    }

    return {
      year, schoolId: school.id, record: records.get(year), recruiting: classes.get(year),
      reputation: reputation.get(year), previous: reputation.get(year - 1), postseason, move
    };
  });
}

function programSeasonMarkup({ year, schoolId, record, recruiting, reputation, previous, postseason, move }, recaps = true) {
  const change = Number.isFinite(reputation?.rating) && Number.isFinite(previous?.rating)
    ? Math.round((reputation.rating - previous.rating) * 10) / 10 : null;
  const movement = change === null || change === 0 ? '' : ` · ${change > 0 ? '+' : ''}${change.toFixed(1)}`;
  const prestige = Number.isFinite(reputation?.prestige)
    ? `${reputation.prestige}★${previous && previous.prestige !== reputation.prestige ? ` (from ${previous.prestige}★)` : ''}`
    : '';
  const rating = Number.isFinite(reputation?.rating) ? `${reputation.rating.toFixed(1)}/100${movement}` : '';

  return `<article class="card program-season">
    <div class="row office-heading">
      <h3>${year}</h3>
      ${record ? `<strong>${record.w}–${record.l}</strong>` : ''}
    </div>
    ${postseason.length ? `<p class="gold">${postseason.map(esc).join(' · ')}</p>` : ''}
    ${move ? `<p>${esc(move.action)} from ${esc(move.from)} to ${esc(move.to)}</p>` : ''}
    <dl>
      ${Number.isFinite(record?.cw) && Number.isFinite(record?.cl)
        ? `<div><dt>${esc(record.conf || "Conference")}</dt><dd>${record.cw}–${record.cl}</dd></div>` : ''}
      <div><dt>Recruiting class</dt><dd>${recruiting ? `#${recruiting.rank} · ${recruiting.count} signees` : '—'}</dd></div>
      <div><dt>Prestige &amp; reputation</dt><dd>${[prestige, rating].filter(Boolean).join(' · ') || '—'}</dd></div>
    </dl>
    ${record && recaps ? `<button onclick="openDynastySeasonRecap(${schoolId}, ${year})">Season Recap</button>` : ''}
  </article>`;
}

function programHistoryPage(currentSchool) {
  const selectedId = programHistorySelection?.coachId === S.user ? programHistorySelection.schoolId : undefined;
  const school = S.teams.find(t => t.id === selectedId) || currentSchool;
  const rows = programHistoryRows(school);
  const schools = S.teams.slice().sort((a, b) => a.name.localeCompare(b.name));

  return `<div class="program-history">
    <div class="row office-heading">
      <h2>Program History</h2>
      <label>School <select onchange="selectProgramHistorySchool(Number(this.value))">
        ${schools.map(t => `<option value="${t.id}" ${t.id === school.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
      </select></label>
    </div>
    <p>${esc(school.name)}${school.mascot ? ' ' + esc(school.mascot) : ''}${school.homeState ? ' · ' + esc(school.homeState) : ''} · ${esc(school.conf)} · ${school.prestige}★ · ${programReputation(school).toFixed(1)}/100 reputation</p>
    ${leagueDynastyNotebook(currentSchool)}
    ${rows.length ? `<div class="grid">${rows.slice(0, 5).map(programSeasonMarkup).join('')}</div>`
      : '<p>Completed seasons will appear here after the first offseason begins.</p>'}
    ${rows.length > 5 ? `<details class="card office-fold">
      <summary>Earlier seasons · ${rows.length - 5}</summary>
      <div class="grid">${rows.slice(5).map(programSeasonMarkup).join('')}</div>
    </details>` : ''}
  </div>`;
}
