/* Office and weekly rankings, derived from saved game results. */

const OFFICE_RANKINGS = {
  poll: 'National Top 25',
  offense: 'Scoring offense',
  defense: 'Scoring defense'
};
let officeRankingView = 'poll';

function officeSeasonGames() {
  return [...S.games, ...S.postseason.filter(game => game.year === S.year)]
    .filter(game => game.played && Number.isFinite(game.sa) && Number.isFinite(game.sb));
}

function weeklyRankingHistory(games = officeSeasonGames()) {
  const totals = new Map(S.teams.map(school => [school.id, {
    school, wins: 0, losses: 0, pf: 0, pa: 0
  }]));
  const weeks = new Map();
  for (const game of games) {
    if (!weeks.has(game.week)) weeks.set(game.week, []);
    weeks.get(game.week).push(game);
  }

  return [...weeks].sort(([a], [b]) => a - b).map(([week, fixtures]) => {
    for (const game of fixtures) {
      for (const [id, pf, pa] of [[game.a, game.sa, game.sb], [game.b, game.sb, game.sa]]) {
        const row = totals.get(id);
        row.pf += pf;
        row.pa += pa;
        row.wins += Number(pf > pa);
        row.losses += Number(pf < pa);
      }
    }

    const eligible = [...totals.values()].filter(row => row.wins + row.losses)
      .map(row => {
        const count = row.wins + row.losses;
        return { ...row, pct: row.wins / count, ppg: row.pf / count, papg: row.pa / count };
      });
    const byName = (a, b) => a.school.name.localeCompare(b.school.name);
    const byPoll = (a, b) => b.pct - a.pct || b.wins - a.wins ||
      (b.ppg - b.papg) - (a.ppg - a.papg) || byName(a, b);
    const poll = eligible.filter(row => !isFcsSchool(row.school)).sort(byPoll).slice(0, 25);
    const fcsPoll = eligible.filter(row => isFcsSchool(row.school)).sort(byPoll).slice(0, 25);
    const offense = eligible.slice().sort((a, b) => b.ppg - a.ppg || byName(a, b));
    const defense = eligible.slice().sort((a, b) => a.papg - b.papg || byName(a, b));
    const ranks = new Map(eligible.map(row => [row.school.id, { ...row }]));
    for (const [metric, rows] of Object.entries({ poll: [...poll, ...fcsPoll], offense, defense })) {
      rows.forEach((row, i) => { ranks.get(row.school.id)[metric] = i + 1 - (metric === 'poll' && isFcsSchool(row.school) ? poll.length : 0); });
    }
    return { week, ranks, poll, fcsPoll, offense, defense };
  });
}

function rankMovement(current, previous, metric) {
  if (!previous) return '';
  if (!current?.[metric]) return previous[metric] ? 'Out of Top 25' : '';
  if (!previous[metric]) return 'New to Top 25';
  const change = previous[metric] - current[metric];
  return change ? (change > 0 ? 'Up ' : 'Down ') + Math.abs(change) : 'No change';
}

function showOfficeRankings(metric) {
  const fromOffice = tab === 'Office';
  officeRankingView = metric;
  tab = 'Rankings';
  render();
  if (fromOffice) {
    window.scrollTo(0, 0);
    document.getElementById('rankings-title').focus({ preventScroll: true });
  }
}

function officeRankSummary(history, school, role) {
  const current = history.at(-1)?.ranks.get(school.id);
  const previous = history.at(-2)?.ranks.get(school.id);
  const order = role === 'OC' ? ['offense', 'poll', 'defense']
    : role === 'DC' ? ['defense', 'poll', 'offense'] : ['poll', 'offense', 'defense'];

  return `<div class="card office-ranking">
    <h2>Weekly Rankings</h2>
    ${order.map(metric => {
      const rank = current?.[metric] ? '#' + current[metric] : current && metric === 'poll' ? 'Unranked' : '—';
      const stat = current && metric !== 'poll'
        ? (metric === 'offense' ? current.ppg.toFixed(1) + ' PPG' : current.papg.toFixed(1) + ' allowed per game')
        : '';
      const movement = rankMovement(current, previous, metric);
      return `<button class="office-rank-row" onclick="showOfficeRankings('${metric}')">
        <span>${metric === "poll" && isFcsSchool(school) ? "FCS Top 25" : OFFICE_RANKINGS[metric]}<small>${stat}</small></span>
        <span><strong>${rank}</strong><small>${movement}</small></span>
      </button>`;
    }).join('')}
  </div>`;
}

function rankingHistoryRows(history, schoolId) {
  return history.map(({ week, ranks }) => {
    const row = ranks.get(schoolId);
    if (!row) return `<tr><td>${week}</td><td>—</td><td>—</td><td>—</td></tr>`;
    return `<tr><td>${week}</td><td>${row.poll ? '#' + row.poll : 'Unranked'}</td>
      <td>#${row.offense}<br><small>${row.ppg.toFixed(1)} PPG</small></td>
      <td>#${row.defense}<br><small>${row.papg.toFixed(1)} allowed</small></td></tr>`;
  }).join('');
}

function filterNationalRankings(query) {
  const search = query.trim().toLowerCase();
  let matches = 0;
  for (const row of document.querySelectorAll('#national-ranking-rows tr')) {
    row.hidden = !row.dataset.school.toLowerCase().includes(search);
    if (!row.hidden) matches++;
  }
  document.getElementById('national-ranking-empty').hidden = matches > 0;
}

function officeRankingsPage(school) {
  if (officeRankingView === 'recruiting') return recruitingRankingsMarkup(school);
  const history = weeklyRankingHistory().reverse();
  const [current, previous] = history;
  const metric = officeRankingView;
  const own = current?.ranks.get(school.id);
  const change = rankMovement(own, previous?.ranks.get(school.id), metric);
  const fcsPoll = metric === 'poll' && isFcsSchool(school);
  const rankingLabel = fcsPoll ? 'FCS Top 25' : OFFICE_RANKINGS[metric];
  const formatStat = row => metric === 'poll' ? row.wins + '–' + row.losses
    : (metric === 'offense' ? row.ppg : row.papg).toFixed(1);
  const ownStatLabel = metric === 'poll' ? ''
    : metric === 'offense' ? ' points per game' : ' points allowed per game';
  const historyHeading = '<thead><tr><th>Week</th><th>Poll</th><th>Offense</th><th>Defense</th></tr></thead>';

  return `<div class="rankings-page">
    <div class="row office-heading">
      <h2 id="rankings-title" tabindex="-1">Weekly Rankings</h2>
      <div class="row">
        <button onclick="showOfficeRankings('recruiting')">Recruiting Classes</button>
        <button onclick="tab='Office';render();window.scrollTo(0,0)">Back to Office</button>
      </div>
    </div>
    ${!current ? '<p>Rankings begin after the first games are played.</p>' : `
      <section>
        <div class="row office-heading">
          <h3>${esc(school.name)} · Week ${current.week}</h3>
          <label>View <select onchange="showOfficeRankings(this.value)">
            ${Object.entries(OFFICE_RANKINGS).map(([id, label]) =>
              `<option value="${id}" ${id === metric ? 'selected' : ''}>${id === 'poll' && isFcsSchool(school) ? 'FCS Top 25' : label}</option>`).join('')}
          </select></label>
        </div>
        ${own ? `<p><strong>${own[metric] ? '#' + own[metric] : 'Unranked'}</strong>
          · ${formatStat(own)}${ownStatLabel}${change ? ' · ' + change : ''}</p>` : ''}
        <h3>Recent weeks</h3>
        <div class="ranking-history-wrap">
          <table aria-label="Recent team rankings">${historyHeading}<tbody>
            ${rankingHistoryRows(history.slice(0, 3), school.id)}
          </tbody></table>
        </div>
        ${history.length > 3 ? `<details class="ranking-disclosure">
          <summary>Earlier weeks</summary>
          <div class="ranking-history-wrap">
            <table aria-label="Earlier team rankings">${historyHeading}<tbody>
              ${rankingHistoryRows(history.slice(3), school.id)}
            </tbody></table>
          </div>
        </details>` : ''}
      </section>
      <details class="card ranking-disclosure">
        <summary>Full national rankings · ${rankingLabel}</summary>
        <label>Find a school <input type="search" oninput="filterNationalRankings(this.value)"></label>
        ${metric === 'poll' ? '<p class="muted">Teams are ranked by win percentage, then wins and scoring margin per game.</p>' : ''}
        <p id="national-ranking-empty" hidden>No schools match your search.</p>
        <div class="ranking-history-wrap">
          <table aria-label="National rankings">
            <thead><tr><th>Rank</th><th>School</th><th>${metric === 'poll' ? 'Record' : 'Points / game'}</th><th>Change</th></tr></thead>
            <tbody id="national-ranking-rows">${(fcsPoll ? current.fcsPoll : current[metric]).map((row, i) => `
              <tr data-school="${esc(row.school.name)}" ${row.school.id === school.id ? 'class="office-own-row"' : ''}>
                <td>${i + 1}</td><td>${esc(row.school.name)}</td><td>${formatStat(row)}</td>
                <td>${rankMovement(current.ranks.get(row.school.id), previous?.ranks.get(row.school.id), metric) || '—'}</td>
              </tr>`).join('')}</tbody>
          </table>
        </div>
      </details>`}
  </div>`;
}

function officeDashboard(school, coach) {
  trackDynastyRoster(school);
  const games = officeSeasonGames();
  const rankings = weeklyRankingHistory(games);
  const completed = games.filter(game => game.a === school.id || game.b === school.id)
    .sort((a, b) => b.week - a.week);
  const resultLabel = game => {
    const home = game.a === school.id;
    const ours = home ? game.sa : game.sb;
    const theirs = home ? game.sb : game.sa;
    return `${ours > theirs ? 'W' : 'L'} ${ours}–${theirs} vs. ${esc(S.teams[home ? game.b : game.a].name)}`;
  };
  const role = coachingTreeRole(coach.role);
  const lastLoss = S.recruitingLosses?.at(-1);
  const recentLoss = lastLoss?.school === school.name &&
    ((lastLoss.year === S.year && lastLoss.week >= S.week - 1) ||
      (currentOffseason() && lastLoss.year === S.year - 1 && lastLoss.signingDay));

  return `<div class="office-dash">
    <div class="row office-heading">
      <div><h2>${esc(school.name)} Office</h2><small>${esc(coach.name)} · ${esc(role)} · ${esc(school.conf)} · ${school.wins}–${school.losses}</small></div>
      <button onclick="sdGamePlan()">Game Plan</button>
    </div>
    ${seasonAdvanceCard(currentOffseason() || S.ended ? '' : officeMatchupMarkup(school, rankings))}
    ${officeDynastyInbox(school, coach)}
    ${completed.length ? `<details class="card office-fold">
      <summary>Latest result · ${resultLabel(completed[0])}</summary>
      <ul>${completed.map(game => {
        const side = Number(game.b === school.id);
        const box = game.boxScore?.[side];
        const opposing = game.boxScore?.[1 - side];
        let stats = '';
        if (box && coach.role !== 'DC') stats += `<small class="weekly-result">Offense · ${box.rushAtt} rushes, ${box.passAtt} passes · ${box.rushYards + box.passYards} yards</small>`;
        if (opposing && coach.role !== 'OC') stats += `<small class="weekly-result">Defense · ${opposing.sacks} sacks · ${opposing.rushYards + opposing.passYards} yards allowed</small>`;
        return `<li>${esc(game.phase === 'regular' ? 'Week ' + game.week : game.phase === 'conference' ? 'Conference championship' : game.phase || 'Week ' + game.week)}
          · ${resultLabel(game)}${stats}${game.sideline ? sidelineRecap(game.sideline.calls) : ''}</li>`;
      }).join('')}</ul>
    </details>` : ''}
    ${officeRankSummary(rankings, school, coach.role)}
    <details class="card office-fold">
      <summary>Dynasty News · ${recentLoss
        ? esc(lastLoss.name) + ' chose ' + esc(lastLoss.destination) : S.news.length + ' messages'}</summary>
      <ul>${S.news.map(message => `<li>${esc(message)}</li>`).join('')}</ul>
    </details>
    <details class="card office-fold">
      <summary>AD Goals &amp; Expectations</summary>
      ${sdGoalsPanel()}
    </details>
    <details class="card office-fold">
      <summary>Program &amp; Career</summary>
      <p>${esc(school.conf)} · Prestige ${school.prestige}★ · Reputation ${programReputation(school).toFixed(1)}/100</p>
      <p>Season ${Math.min(35, (coach.simSeasons || 0) + 1)} of 35 · ${esc(coach.scheme)} · Level ${coach.level}</p>
      <p>Legacy points ${scoreCoach(coach)} · Recruiting hours ${S.hours} · ${S.recruits.filter(r => r.committed === school.id).length} commitments</p>
      <p>Head coach record ${coach.headCoachRecord?.wins || 0}–${coach.headCoachRecord?.losses || 0}
        · Coordinator record ${coach.coordinatorRecord?.wins || 0}–${coach.coordinatorRecord?.losses || 0}</p>
      <div class="row">
        <button onclick="selectProgramHistorySchool(team().id)">Program History</button>
        <button onclick="sdCareerSetup()">New Coaching Career</button>
        ${S.mode === 'arcade' ? '<button onclick="showCreator()">Create Coach / Player</button><button onclick="arcadeSettings()">Arcade Rules</button>' : ''}
      </div>
    </details>
  </div>`;
}
