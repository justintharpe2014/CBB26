function recordRecruitingLoss(prospect, school, signingDay = false) {
  if (prospect.committed === null || prospect.committed === school.id ||
      (!prospect.target && !prospect.offer) || !sdCanRecruitProspect(prospect)) return;
  const destination = S.teams[prospect.committed];
  if (!destination) return;
  const losses = S.recruitingLosses ||= [];
  losses.push({
    year: S.year, week: S.week, signingDay, name: prospect.name, position: prospect.pos, stars: prospect.stars,
    school: school.name, destination: destination.name
  });
  addNews(`Recruiting loss: ${prospect.stars}★ ${prospect.pos} ${prospect.name} committed to ${destination.name}.`);
}

function recruitingLossesMarkup() {
  const losses = S.recruitingLosses || [];
  if (!losses.length) return '';
  const latest = losses.at(-1);
  return `<details class="card office-fold">
    <summary>Recent recruiting losses · ${esc(latest.name)} to ${esc(latest.destination)}</summary>
    <ul>${losses.slice(-30).reverse().map(loss => `
      <li>${loss.year} · ${loss.stars}★ ${esc(loss.position)} ${esc(loss.name)}
        committed to ${esc(loss.destination)} · Pursued by ${esc(loss.school)}</li>
    `).join('')}</ul>
  </details>`;
}

let recruitingRecapYear = null;

function recruitingRankingsMarkup(school) {
  const years = [...new Set(S.teams.flatMap(t => (t.classHistory || []).map(entry => entry.year)))].sort((a, b) => b - a);
  const year = years.includes(recruitingRecapYear) ? recruitingRecapYear : years[0];
  const classes = S.teams.flatMap(t => {
    const entry = t.classHistory?.find(result => result.year === year);
    return entry ? [{ school: t, entry }] : [];
  }).sort((a, b) => a.entry.rank - b.entry.rank || a.school.name.localeCompare(b.school.name));
  const own = classes.find(row => row.school.id === school.id)?.entry;
  const currentGoal = sdGoalInit(user()).goals.find(goal => goal.id === 'recruitingRank');
  const number = value => Number.isFinite(value) ? value.toLocaleString() : '—';

  return `<section class="rankings-page">
    <div class="row office-heading">
      <h2 id="rankings-title" tabindex="-1">Recruiting Class Rankings</h2>
      <button onclick="showOfficeRankings('poll')">Weekly Rankings</button>
    </div>
    ${currentGoal && !S.ended ? `<p>Current AD goal · Top ${currentGoal.target} nationally</p>` : ''}
    ${year === undefined ? '<p>Class rankings appear after signing day at the end of each season.</p>' : `
      <label>Signing class
        <select onchange="recruitingRecapYear=Number(this.value);render()">
          ${years.map(option => `<option value="${option}" ${option === year ? 'selected' : ''}>${option}</option>`).join('')}
        </select>
      </label>
      ${own ? `<div class="card">
        <h3>${esc(school.name)} · #${own.rank} nationally</h3>
        <p>${own.count} signees${Number.isFinite(own.points) ? ' · ' + number(own.points) + ' class points' : ''}</p>
        ${own.goal ? `<p>AD goal · Top ${own.goal.target} · <strong>${own.goal.met ? 'Met' : 'Missed'}</strong></p>` : ''}
      </div>` : ''}
      <details class="card ranking-disclosure">
        <summary>National signing class standings</summary>
        <label>Find a school <input type="search" oninput="filterNationalRankings(this.value)"></label>
        <p id="national-ranking-empty" hidden>No schools match your search.</p>
        <div class="ranking-history-wrap">
          <table aria-label="National recruiting class rankings">
            <thead><tr><th>Rank</th><th>School</th><th>Signees</th><th>5★</th><th>4★</th><th>Points</th></tr></thead>
            <tbody id="national-ranking-rows">${classes.map(({ school: program, entry }) => `
              <tr data-school="${esc(program.name)}" ${program.id === school.id ? 'class="office-own-row"' : ''}>
                <td>${entry.rank}</td><td>${esc(program.name)}</td><td>${entry.count}</td>
                <td>${number(entry.fiveStars)}</td><td>${number(entry.fourStars)}</td><td>${number(entry.points)}</td>
              </tr>`).join('')}</tbody>
          </table>
        </div>
      </details>`}
  </section>`;
}
