const STAT_VIEWS = {
  Passing: { positions: ['QB'], metric: 'passYards', columns: [['CMP', 'completions'], ['ATT', 'passAtt'], ['YDS', 'passYards'], ['TD', 'passTD'], ['INT', 'passINT']] },
  Rushing: { positions: ['QB', 'HB', 'FB'], metric: 'rushYards', columns: [['CAR', 'rushAtt'], ['YDS', 'rushYards'], ['TD', 'rushTD']] },
  Receiving: { positions: ['WR', 'TE', 'HB', 'FB'], metric: 'recYards', columns: [['TGT', 'targets'], ['REC', 'receptions'], ['YDS', 'recYards'], ['TD', 'recTD']] },
  Defense: { positions: PLAYER_STAT_DEFENSE, metric: 'tackles', columns: [['TKL', 'tackles'], ['TFL', 'tfl'], ['SACK', 'sacks'], ['INT', 'interceptions']] },
  Kicking: { positions: ['K'], metric: 'fgMade', columns: [['FGM', 'fgMade'], ['FGA', 'fgAtt'], ['XPM', 'xpMade'], ['XPA', 'xpAtt']] },
  Punting: { positions: ['P'], metric: 'puntYards', columns: [['PUNTS', 'punts'], ['YDS', 'puntYards']] },
  Blocking: { positions: ['OT', 'OG', 'C'], metric: 'starts', columns: [['SACKS ALLOWED', 'sacksAllowed']] }
};

let playerStatsYear = null;
let playerStatsSchool = null;
let playerStatsCategory = 'Passing';

function playerStatsMarkup(school) {
  const years = [...new Set([S.year, ...S.seasonHistory.map(season => season.year)])].sort((a, b) => b - a);
  const year = years.includes(playerStatsYear) ? playerStatsYear : years[0];
  const schoolId = playerStatsSchool ?? school.id;
  const national = schoolId === -1;
  const programs = national ? S.teams : [S.teams[schoolId] || school];
  const view = STAT_VIEWS[playerStatsCategory];
  const season = programs.map(program => ({ program, ...schoolSeasonPlayerStats(program, year) }));
  const rows = season.flatMap(({ program, players }) => players.filter(p =>
    view.positions.includes(playerStatPosition(p.pos)) || view.columns.some(([, key]) => p.stats[key])
  ).map(p => ({ ...p, school: program.name }))).sort((a, b) =>
    (b.stats[view.metric] || 0) - (a.stats[view.metric] || 0) ||
    (b.stats.starts || 0) - (a.stats.starts || 0) ||
    a.name.localeCompare(b.name)
  );
  const [coverage] = season;
  return `<h2>Player Stats</h2>
    <div class="row">
      <label>Season <select onchange="playerStatsYear=Number(this.value);render()">
        ${years.map(option => `<option value="${option}" ${option === year ? 'selected' : ''}>${option}</option>`).join('')}
      </select></label>
      <label>School <select onchange="playerStatsSchool=Number(this.value);render()">
        <option value="-1" ${national ? 'selected' : ''}>National leaders</option>
        ${S.teams.slice().sort((a,b) => a.name.localeCompare(b.name)).map(program =>
          `<option value="${program.id}" ${!national && program.id === programs[0].id ? 'selected' : ''}>${esc(program.name)}</option>`
        ).join('')}
      </select></label>
      <label>Category <select onchange="playerStatsCategory=this.value;render()">
        ${Object.keys(STAT_VIEWS).map(category =>
          `<option ${category === playerStatsCategory ? 'selected' : ''}>${category}</option>`
        ).join('')}
      </select></label>
    </div>
    ${!national && coverage.games ? `<p class="muted">${coverage.games} of ${coverage.totalGames} team games tracked</p>` : ''}
    ${rows.length ? `<section>
      <table class="player-stats-table" aria-label="${esc(playerStatsCategory)} statistics">
        <thead><tr><th scope="col">Player</th><th scope="col">G</th><th scope="col">GS</th>
          ${view.columns.map(([label]) => `<th scope="col">${label}</th>`).join('')}</tr></thead>
        <tbody>${(national ? rows.slice(0, 25) : rows).map(p => `<tr>
          <th scope="row">${dynastyPlayerButton(p.id, p.name)}<br><small>${esc(p.pos)}${national ? ' · ' + esc(p.school) : ''}</small></th>
          <td data-stat="G">${p.stats.games}</td><td data-stat="GS">${p.stats.starts || 0}</td>
          ${view.columns.map(([label, key]) => `<td data-stat="${label}">${(p.stats[key] || 0).toLocaleString()}</td>`).join('')}
        </tr>`).join('')}</tbody>
      </table>
    </section>` : `<p>${season.some(entry => entry.games)
      ? 'No players have recorded stats in this category.'
      : year < S.year || S.ended ? 'Player stats were unavailable for this season.' : 'Player stats will appear after your next simulated game.'}</p>`}`;
}

function heismanFinalistsMarkup(finalists) {
  return `<ol>${finalists.map(entry => `<li>
    <strong>${esc(entry.name)}</strong> · ${esc(entry.pos)} · ${esc(entry.school)} (${entry.wins}–${entry.losses})
    <br><small>${esc(entry.line)}</small>
  </li>`).join('')}</ol>`;
}

function heismanAwardsMarkup() {
  const winners = sdInit().awards.slice().reverse();
  const winner = winners.find(award => award.year === S.year);
  const votingOpen = S.week <= 13 && !S.ended && !winner;
  const watch = votingOpen ? heismanBallot() : [];
  return `<h2>Heisman Trophy</h2>
    ${votingOpen ? `<div class="card">
      <h3>Heisman Watch</h3>
      <p class="muted">Production and team record drive the vote after conference championships.</p>
      ${watch.length ? heismanFinalistsMarkup(watch) : '<p>Contenders will appear after games are played.</p>'}
    </div>` : ''}
    <h3>Heisman Winners</h3>
    ${winners.length ? winners.map(award => `<div class="card">
      <h3>${award.year} · ${esc(award.name)}</h3>
      <p>${esc(award.pos)} · ${esc(award.school)}${award.line ? ' · ' + award.wins + '–' + award.losses : ''}</p>
      ${award.line ? `<p>${esc(award.line)}</p>` : '<p class="muted">Season stat line unavailable</p>'}
      ${award.finalists?.length > 1 ? `<details><summary>Final ballot</summary>${heismanFinalistsMarkup(award.finalists)}</details>` : ''}
    </div>`).join('') : '<p>No Heisman winners recorded yet.</p>'}`;
}
