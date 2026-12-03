import { POSITIONS, ROSTER_LIMIT, TIERS, GAME_PLANS } from './league.js';
import {
  createCareer, startingSchools, currentSchool, schoolSchedule, phaseLabel, currentGames, advance, standings,
  rotation, teamRating, setStarter, setPlan, recruitAvailable, recruitAction, recruitVerdict, schoolFit, letter,
  RECRUIT_COSTS, RECRUIT_PRIORITIES, nextCareerGoal, careerTier, startNextSeason, remainingScholarships,
  COURTSIDE_CALLS, startCourtside, courtsideMoment, callCourtside, simCourtside, finishCourtside
} from './simulation.js';
import { athleticDirectorGoals, postseasonGoalLabel, schoolRecords, recordChase } from './programs.js';
import { loadCareer, storeCareer } from './storage.js';

const main = document.getElementById('main');
const navigation = document.getElementById('navigation');
const dialog = document.getElementById('dialog');
const saveStatus = document.getElementById('save-status');
const views = { Office: office, Schedule: schedule, Roster: roster, Recruiting: recruiting, Rankings: rankings,
  Career: career, 'Program History': programHistory };
const screens = Object.keys(views);
let state = null;
let view = 'Office';
let saveQueue = Promise.resolve();
let revision = 0;
let startDivision = 'II';
let rosterYear = null;
let rankingDivision = '';
let rankingConference = '';
let recruitPosition = '';
let recruitSearch = '';
let offersOnly = false;
let bracketChoice = '';
let recruitBoard = '';
let signingYear = null;
let historySchool = '';

const esc = value => String(value ?? '').replace(/[&<>"']/g,
  character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const teamName = id => state.teams[id]?.name || 'TBD';
const current = () => currentSchool(state);
const record = school => school.wins + '–' + school.losses;
const perGame = (p, key) => ((p.stats[key] || 0) / Math.max(1, p.stats.games)).toFixed(1);
const seasonLabel = year => String(year) + '–' + String(year + 1).slice(-2);
const opponentId = (game, schoolId) => game.a === schoolId ? game.b : game.a;
const perTeamGame = (school, stat) => school[stat] / Math.max(1, school.wins + school.losses);
const scoring = (school, stat) => perTeamGame(school, stat).toFixed(1);
const button = (label, action, id = '', variant = '', disabled = false) =>
  `<button type="button" class="${variant}" data-action="${action}" data-id="${esc(id)}" ${disabled ? 'disabled' : ''}>${label}</button>`;
const go = (screen, label = screen) => button(label, 'view', screen);

function persist() {
  const snapshot = structuredClone(state);
  const version = ++revision;
  saveStatus.textContent = 'Saving…';
  saveQueue = saveQueue.catch(() => {}).then(() => storeCareer(snapshot));
  saveQueue.then(() => {
    if (version === revision) saveStatus.textContent = 'Saved';
  }, () => {
    if (version === revision) saveStatus.textContent = 'Save failed';
  });
}

function render() {
  const welcome = !state || view === 'New Career';
  navigation.hidden = welcome;
  if (!welcome) {
    const links = screens.map(screen => `<button data-action="view" data-id="${screen}" ${screen === view ? 'aria-current="page"' : ''}>${screen}</button>`).join('');
    navigation.innerHTML = `<div class="shell nav-inner">${links}</div><label class="shell nav-select">
      Go to <select aria-label="Dynasty screen" data-choice="screen">${screens.map(screen =>
        `<option ${screen === view ? 'selected' : ''}>${screen}</option>`).join('')}</select></label>`;
  }
  main.innerHTML = welcome ? startMarkup() : views[view]();
}

function selectView(screen) {
  if (!screens.includes(screen) && screen !== 'New Career') return;
  view = screen;
  render();
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
}

function schoolOptions(division) {
  return startingSchools(division).slice().sort((a, b) => a.name.localeCompare(b.name)).map(school =>
    `<option value="${school.id}">${esc(school.name)} · ${esc(school.conference)}</option>`).join('');
}

function startMarkup() {
  return `<section class="hero welcome-hero"><div class="hero-copy">
    <p class="hero-kicker">2026–27 season</p>
    <h1>Start at<br><strong>the bottom.</strong></h1>
    <p>Take your first head coaching job. Build a roster, make a tournament run, and earn your next shot.</p>
  </div></section>
  <section class="start-panel"><div class="intro"><h2>Choose your first job</h2>
    <p>Take a Division II job or start with a low-major Division I program.</p>
    ${state ? go('Office', 'Return to career') : ''}
  </div><form class="start-form" id="career-form">
    <fieldset><legend>Starting division</legend><div class="division-options">
      ${[['II', 'Division II', 'Work your way into Division I.'], ['I', 'Division I', 'Start at a low-major school.']].map(([division, label, detail]) =>
        `<label class="division-option"><input type="radio" name="division" data-choice="start-division" value="${division}" ${startDivision === division ? 'checked' : ''}>
          <strong>${label}</strong><span>${detail}</span></label>`).join('')}
    </div></fieldset>
    <div class="start-fields"><label>Coach name<input name="coach" maxlength="42" required placeholder="Enter your name" autocomplete="off"></label>
      <label>Starting school<select name="school" required>${schoolOptions(startDivision)}</select></label></div>
    <button type="submit" class="primary">Begin Coaching Career <span aria-hidden="true">→</span></button>
    <p class="error" id="setup-error" hidden></p>
  </form></section>`;
}

function metric(label, value, detail = '') {
  return `<div class="metric"><dt>${label}</dt><dd>${value}${detail ? `<small>${detail}</small>` : ''}</dd></div>`;
}

function office() {
  const school = current();
  const all = schoolSchedule(state);
  const previews = currentGames(state).filter(g => g.a === school.id || g.b === school.id);
  const recent = all.filter(game => game.result).slice(-3).reverse();
  const total = school.wins + school.losses;
  const off = state.phase === 'offseason';
  const ranked = standings(state, school.division);
  const rank = ranked.findIndex(t => t.id === school.id) + 1;
  const eligible = ranked.filter(t => t.wins + t.losses);
  const offenseRank = 1 + eligible.filter(t => perTeamGame(t, 'pf') > perTeamGame(school, 'pf')).length;
  const defenseRank = 1 + eligible.filter(t => perTeamGame(t, 'pa') < perTeamGame(school, 'pa')).length;
  const careerHeadline = state.offers.length ? state.offers.length + ' job offers available' : 'Your season is complete';
  const chase = recordChase(school, state.year);
  const news = (state.recruitingNews || []).find(entry => entry.year === state.year);
  const goals = athleticDirectorGoals(school, state.year);
  const archived = school.seasons.find(season => season.year === state.year);
  const playedThisRound = recent.some(g => g.phase === state.phase && g.week === (state.phase === 'regular' ? state.week : state.round));
  return `<section class="hero office-hero" style="--program-color:${school.color}"><div class="hero-copy">
    <p class="hero-kicker">${seasonLabel(state.year)} · Division ${school.division} · ${esc(phaseLabel(state))}</p>
    <h1>${esc(school.name)}</h1>
    <p>Coach ${esc(state.coach.name)} · ${esc(school.conference)}</p></div>
    ${off ? button('Review Offseason →', 'view', 'Career', 'primary')
      : state.courtside ? button('Resume Courtside', 'court-resume', '', 'primary')
      : button(state.phase === 'regular' ? 'Sim Week →' : 'Sim Round →', 'advance', '', 'primary')}
    </section>
    <dl class="metric-grid">
      ${metric('Overall record', record(school))}
      ${metric('Division rank', total ? '#' + rank : '—')}
      ${metric('Points scored / game', total ? scoring(school, 'pf') : '—', total ? '#' + offenseRank + ' scoring offense' : '')}
      ${metric('Points allowed / game', total ? scoring(school, 'pa') : '—', total ? '#' + defenseRank + ' scoring defense' : '')}
    </dl>
    <div class="office-grid">
      <section class="card"><h2>${off ? 'Offseason' : 'This round'}</h2>
        ${off ? `<p>${careerHeadline}. Review your résumé or stay and build on this season.</p>`
          : previews.length ? `<ul class="list">${previews.map(g => {
            const them = state.teams[opponentId(g, school.id)];
            const theirRank = ranked.findIndex(t => t.id === them.id) + 1;
            const prior = all.find(game => game.result && opponentId(game, school.id) === them.id);
            const notes = [record(them)];
            if (g.phase !== 'regular') notes.push(g.phase === 'conference' && g.week === 2 ? 'Conference title on the line'
              : g.phase === 'national' && state.brackets[g.bracket]?.rounds.at(-1)?.length === 1 ? 'National title on the line' : 'Win to advance');
            else if (prior) notes.push('Last meeting ' + prior.result.scores[Number(prior.b === school.id)] + '–' +
              prior.result.scores[Number(prior.a === school.id)]);
            else if (them.wins + them.losses) notes.push(scoring(them, 'pf') + ' PPG');
            const active = state.courtside?.gameId === g.id;
            return `<li class="match-preview"><div><strong>${g.a === school.id || g.neutral ? 'vs.' : 'at'} ${them.wins + them.losses && theirRank <= 25 ? '#' + theirRank + ' ' : ''}${esc(them.name)}</strong>
              <p class="muted small">${notes.join(' · ')}</p></div>${active ? button('Resume', 'court-resume')
                : button('Coach Game', 'coach-game', g.id, '', Boolean(state.courtside))}</li>`;
          }).join('')}</ul>`
          : `<p>${playedThisRound ? 'Your game is complete. Simulate the remaining games to advance.' :
            'Your team has no game this round. Advance to see the remaining results.'}</p>`}
        <div class="actions">${go('Schedule', 'Schedule & Brackets')}</div>
      </section>
      <section class="card"><h2>Latest results</h2>
      ${recent.length ? `<ul class="list">${recent.map(g => {
        const leader = g.result.box?.[Number(g.b === school.id)].reduce((best, player) => !best || player.points > best.points ? player : best, null);
        return `<li class="row"><div>${esc(teamName(opponentId(g, school.id)))}
          ${leader ? `<p class="muted small">${esc(leader.name)} · ${leader.points} PTS</p>` : ''}</div>
          ${button(resultLabel(g, school.id), 'box', g.id, 'score-button')}</li>`;
      }).join('')}</ul>` : '<p>Your first results will appear after you simulate a week.</p>'}
      ${chase ? `<p class="callout"><strong>Record watch</strong><br>${esc(chase.leader)} ${chase.difference < 0
        ? 'passed the school single-season ' + chase.label + ' mark'
        : chase.difference === 0 ? 'tied the school single-season ' + chase.label + ' mark'
        : 'needs ' + (chase.difference + 1) + ' ' + chase.label + ' to break the school mark'}.</p>` : ''}
      </section>
      <section class="card"><h2>Game plan</h2><div class="choice-set">
        ${Object.entries(GAME_PLANS).map(([key, options]) => `<label>${{ pace: 'Pace', offense: 'Offense', defense: 'Defense' }[key]}
          <select data-choice="plan" data-id="${key}">${options.map(option => `<option ${option === school.plan[key] ? 'selected' : ''}>${option}</option>`).join('')}</select></label>`).join('')}
      </div></section>
      <section class="card"><h2>AD expectations</h2><p><strong>${school.wins} / ${goals.wins} wins</strong>${archived?.goals ? (archived.metWins ? ' · Met' : ' · Missed') : ''}</p>
        <p>${postseasonGoalLabel[goals.postseason]}${archived?.goals ? (archived.metPostseason ? ' · Met' : ' · Missed') : ''}</p>
        ${goals.classRank ? `<p>Top ${goals.classRank} signing class${archived?.signing ? (archived.metClassRank ? ' · Met' : ' · Missed') : ''}</p>` : ''}
        <p class="muted small">AD approval ${school.adApproval ?? 70}/100${(school.adApproval ?? 70) >= 85 ? ' · +10 weekly recruiting hours' : ''}</p>
        <div class="actions">${go('Career', 'Coaching Résumé')}${go('Program History')}</div></section>
      <section class="card"><h2>Recruiting</h2><p><strong>${off ? 'Class signed' : state.hours + ' hours available'}</strong> · ${off ? school.signingClass.length + ' signees' : remainingScholarships(state) + ' open spots'}</p>
        ${news ? `<p class="muted">${esc(news.name)} ${news.status.toLowerCase()} ${news.schoolId === school.id ? 'with you' : 'with ' + esc(teamName(news.schoolId))}.</p>` : ''}
        <div class="actions">${go('Recruiting', off ? 'Signing Class' : 'Recruiting Board')}</div></section>
    </div>`;
}

function resultLabel(game, schoolId) {
  if (!game.result) return 'Upcoming';
  const our = Number(game.b === schoolId);
  const win = game.result.winner === schoolId;
  return `<span class="${win ? 'win' : 'loss'}">${win ? 'W' : 'L'} ${game.result.scores[our]}–${game.result.scores[1 - our]}${game.result.overtime ? ' OT' : ''}</span>`;
}

function regularGameLabel(game) {
  if (game.phase === 'regular') return 'Week ' + game.week;
  return game.phase === 'conference' ? game.week === 1 ? 'Conference semifinal' : 'Conference final' : 'National round ' + game.week;
}

function schedule() {
  const school = current();
  const games = schoolSchedule(state);
  const brackets = Object.values(state.brackets);
  const bracket = state.brackets[bracketChoice] || state.brackets['national-' + school.division] || state.brackets[school.conference];
  return `<div class="heading"><div><h2>Schedule &amp; Brackets</h2><p>${esc(school.name)} · ${seasonLabel(state.year)}</p></div>
    ${bracket ? '<a class="button" href="#bracket">View Bracket</a>' : ''}</div>
    ${bracket ? bracketMarkup(bracket, brackets) : ''}
    <div class="table-wrap"><table aria-label="Team schedule"><thead><tr><th>Round</th><th>Opponent</th><th>Result</th></tr></thead>
      <tbody>${games.map(game => `<tr><td>${regularGameLabel(game)}</td><th scope="row">${game.a === school.id || game.neutral ? 'vs.' : 'at'} ${esc(teamName(game.a === school.id ? game.b : game.a))}</th>
        <td>${game.result ? button(resultLabel(game, school.id), 'box', game.id, 'score-button') : 'Upcoming'}</td></tr>`).join('')}</tbody>
    </table></div>`;
}

function bracketMarkup(bracket, brackets) {
  const field = new Map(bracket.field.map(entry => [entry.schoolId, entry.seed]));
  return `<section class="card bracket-round" id="bracket"><div class="heading"><div><h2>${esc(bracket.label)}</h2>
    ${bracket.winner ? `<p>Champion · <strong>${esc(teamName(bracket.winner))}</strong></p>` : ''}</div>
    <label>Bracket<select data-choice="bracket">${brackets.map(b => `<option value="${esc(b.id)}" ${b.id === bracket.id ? 'selected' : ''}>${esc(b.label)}</option>`).join('')}</select></label>
    </div>${bracket.rounds.map((round, index) => {
      const roundName = bracket.type === 'conference' ? index === 0 ? 'Semifinals' : 'Final' :
        ({ 16: 'Round of 32', 8: 'Sweet Sixteen', 4: 'Elite Eight', 2: 'Semifinals', 1: 'Championship' })[round.length];
      return `<details ${index === bracket.rounds.length - 1 ? 'open' : ''} class="bracket-round"><summary>${roundName}</summary>
        <div class="bracket-grid">${round.map(id => {
          const game = state.games.find(g => g.id === id);
          return `<div class="card">${[game.a, game.b].map((school, i) => `<div class="match-row">
            <span><small>${field.get(school)}</small> ${esc(teamName(school))}</span>
            <strong class="${game.result?.winner === school ? 'win' : ''}">${game.result?.scores[i] ?? '—'}</strong></div>`).join('')}</div>`;
        }).join('')}</div></details>`;
    }).join('')}</section>`;
}

function roster() {
  const school = current();
  const years = [...new Set([state.year, ...school.seasons.map(season => season.year)])].sort((a, b) => b - a);
  const year = years.includes(rosterYear) ? rosterYear : years[0];
  const archive = school.seasons.find(season => season.year === year);
  const players = (archive?.roster || school.roster).slice().sort((a, b) => b.stats.points - a.stats.points || (b.overall || 0) - (a.overall || 0));
  const playersInRotation = rotation(school);
  const minutes = new Map(playersInRotation.map(({ p, minutes }) => [p.id, minutes]));
  return `<div class="heading"><div><h2>Roster &amp; Player Stats</h2><p>${esc(school.name)} · ${school.roster.length}/${ROSTER_LIMIT} roster spots</p></div>
    <label>Season<select data-choice="roster-year">${years.map(option =>
      `<option value="${option}" ${option === year ? 'selected' : ''}>${seasonLabel(option)}</option>`).join('')}</select></label></div>
    ${!archive ? `<section class="card"><h3>Starting five</h3><div class="roster-grid">
      ${POSITIONS.map((pos, index) => `<label>${pos}<select aria-label="${pos} starter" data-choice="starter" data-id="${pos}">
        <option value="" disabled ${playersInRotation[index]?.p.pos !== pos ? 'selected' : ''}>No natural starter</option>
        ${school.roster.filter(p => p.pos === pos).sort((a,b) => b.overall - a.overall).map(p =>
          `<option value="${p.id}" ${playersInRotation[index]?.p.id === p.id ? 'selected' : ''}>${esc(p.name)} · ${p.overall}</option>`).join('')}
      </select></label>`).join('')}</div></section>` : ''}
    <div class="table-wrap"><table aria-label="Player season stats"><thead><tr><th>Player</th><th>Pos</th>${archive ? '' : '<th>OVR</th><th>Rotation</th>'}<th>G</th><th>PPG</th><th>RPG</th><th>APG</th><th>SPG</th><th>BPG</th></tr></thead>
      <tbody>${players.map(p => `<tr><th scope="row">${archive ? esc(p.name) : button(esc(p.name), 'player', p.id)}</th><td>${p.pos}</td>
        ${archive ? '' : `<td>${p.overall}</td><td>${minutes.get(p.id) ? minutes.get(p.id) + ' min' : 'Reserve'}</td>`}
        <td>${p.stats.games}</td><td>${perGame(p, 'points')}</td><td>${perGame(p, 'rebounds')}</td><td>${perGame(p, 'assists')}</td>
        <td>${perGame(p, 'steals')}</td><td>${perGame(p, 'blocks')}</td></tr>`).join('')}</tbody></table></div>`;
}

function recruiting() {
  const school = current();
  const off = state.phase === 'offseason';
  const board = off && recruitBoard !== 'rankings' ? 'committed' : recruitBoard || 'active';
  return `<div class="heading"><div><h2>Recruiting</h2><p>${off ? 'Signing Day · ' + school.signingClass.length + ' signees'
    : state.hours + ' hours · ' + state.recruits.filter(r => r.offered && recruitAvailable(state, r)).length + ' offers · ' +
      remainingScholarships(state) + ' projected openings'}</p></div></div>
    <div class="controls board-tabs" aria-label="Recruiting views">
      ${Object.entries({ active: 'Prospects', committed: 'Committed &amp; Signed', rankings: 'Class Rankings' })
        .filter(([id]) => !off || id !== 'active').map(([id, label]) =>
          `<button data-action="recruit-board" data-id="${id}" aria-pressed="${board === id}">${label}</button>`).join('')}
    </div>
    ${board === 'rankings' ? signingRankings(school) : board === 'committed' ? committedClass(school, off) : `
    <div class="controls"><label>Position<select data-choice="recruit-position"><option value="">All positions</option>
      ${POSITIONS.map(pos => `<option ${pos === recruitPosition ? 'selected' : ''}>${pos}</option>`).join('')}</select></label>
      <label>Search players<input type="search" data-choice="recruit-search" value="${esc(recruitSearch)}" placeholder="Player name"></label>
      <button data-action="filter-offers" aria-pressed="${offersOnly}">${offersOnly ? 'Show All Prospects' : 'Show Offers'}</button></div>
    <div id="recruit-results">${recruitRows()}</div>`}`;
}

function committedClass(school, offseason) {
  const news = (state.recruitingNews || []).filter(entry => entry.year === state.year);
  const commits = offseason ? [] : state.recruits.filter(p => p.committedTo === school.id && !p.signedTo);
  const last = school.seasons.at(-1);
  const signed = last?.signing?.players || (last ? school.signingClass : []);
  return `<div class="stack">
    ${!offseason ? `<section class="card"><h2>${seasonLabel(state.year)} Commitments</h2>${classList(commits, 'Committed', 'No verbal commitments yet.')}</section>` : ''}
    ${last ? `<section class="card"><h2>${seasonLabel(last.year)} Signed Class</h2>
      ${last.signing?.rank ? `<p class="muted">Division ${school.division} rank #${last.signing.rank}</p>` : ''}
      ${classList(signed, 'Signed', 'This class closed without a signing.')}</section>` : ''}
    ${news.length ? `<section class="card"><h2>Recruiting decisions</h2><ul class="list">
      ${news.map(entry => `<li><strong>${esc(entry.name)}</strong> ${entry.status.toLowerCase()} with
        ${entry.schoolId === school.id ? 'you' : esc(teamName(entry.schoolId))}.</li>`).join('')}</ul></section>` : ''}
    </div>`;
}

function classList(players, status, empty) {
  return players.length ? `<ul class="list">${players.map(p => `<li class="row"><div><strong>${esc(p.name)}</strong>
    <p class="muted small">${p.pos} · <span class="rank-stars">${'★'.repeat(p.stars)}</span>${status === 'Signed' ? ' · ' + p.overall + ' OVR' : ''}</p></div>
    <span class="badge ${status === 'Signed' ? 'signed-badge' : ''}">${status}</span></li>`).join('')}</ul>` : `<p class="muted">${empty}</p>`;
}

function signingRankings(school) {
  const years = school.seasons.filter(season => season.signing).map(season => season.year).reverse();
  if (!years.length) return '<section class="card"><h2>Signing class rankings</h2><p>The first rankings will appear on Signing Day.</p></section>';
  const year = years.includes(signingYear) ? signingYear : years[0];
  const rows = Object.values(state.teams).filter(team => team.division === school.division).map(team =>
    ({ team, result: team.seasons.find(season => season.year === year)?.signing }))
    .filter(({ result }) => result).sort((a, b) => (a.result.rank ?? Infinity) - (b.result.rank ?? Infinity));
  const shortlist = rows.filter(({ team, result }) => (result.rank && result.rank <= 25) || team.id === school.id);
  return `<div class="heading"><div><h2>Signing class rankings</h2><p>Division ${school.division} Top 25</p></div>
    <label>Class year<select data-choice="signing-year">${years.map(y => `<option value="${y}" ${y === year ? 'selected' : ''}>${seasonLabel(y)}</option>`).join('')}</select></label></div>
    <div class="table-wrap"><table aria-label="Signing class rankings"><thead><tr><th>Rank</th><th>School</th><th>Signees</th><th>Points</th></tr></thead><tbody>
    ${shortlist.map(({ team, result }) => `<tr class="${team.id === school.id ? 'our-row' : ''}"><td>${result.rank ?? '—'}</td>
      <th scope="row">${esc(team.name)}</th><td>${result.players.length}</td><td>${result.points}</td></tr>`).join('')}</tbody></table></div>`;
}

function recruitRows() {
  const query = recruitSearch.trim().toLowerCase();
  const matches = state.recruits.filter(r => recruitAvailable(state, r) && (!recruitPosition || r.pos === recruitPosition) &&
    (!offersOnly || r.offered) && r.name.toLowerCase().includes(query));
  return `<p class="muted">${matches.length} matching prospects${matches.length > 30 ? ' · first 30 shown' : ''}</p>
    <div class="recruit-grid">${matches.slice(0, 30).map(r => `<article class="card"><h3>${esc(r.name)}</h3>
      <p>${r.pos} · <span class="rank-stars">${'★'.repeat(r.stars)}</span> · #${r.rank}</p>
      <p>${r.scout >= 50 ? r.overall + ' OVR · ' : ''}${r.scout === 100 ? recruitVerdict(r) + ' · ' : ''}${r.offered ? 'Offered' : r.interest + ' interest'}</p>
      ${button('Scout Card', 'recruit', r.id)}</article>`).join('')}</div>`;
}

function rankings() {
  const school = current();
  const division = rankingDivision || school.division;
  const conferences = [...new Set(Object.values(state.teams).filter(t => t.division === division).map(t => t.conference))];
  const list = standings(state, division, rankingConference).slice(0, rankingConference ? 64 : 25);
  return `<div class="heading"><div><h2>Rankings</h2><p>${seasonLabel(state.year)} · ${rankingConference ? esc(rankingConference) + ' standings' : 'Division ' + division + ' Top 25'}</p></div>
    <div class="controls">${button('Signing Class Rankings', 'show-class-rankings')}<label>Division<select data-choice="ranking-division">${['II', 'I'].map(d => `<option value="${d}" ${d === division ? 'selected' : ''}>Division ${d}</option>`).join('')}</select></label>
      <label>Conference<select data-choice="ranking-conference"><option value="">All conferences</option>
        ${conferences.map(c => `<option ${c === rankingConference ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label></div></div>
    <div class="table-wrap"><table aria-label="Rankings and standings"><thead><tr><th>Rank</th><th>School</th><th>Overall</th><th>Conf.</th><th>PPG</th><th>Allowed</th><th>Rating</th></tr></thead><tbody>
      ${list.map((t, index) => `<tr class="${t.id === school.id ? 'our-row' : ''}"><td>${index + 1}</td><th scope="row">${esc(t.name)}<br><small class="muted">${esc(t.conference)}</small></th>
        <td>${record(t)}</td><td>${t.cw}–${t.cl}</td><td>${t.wins + t.losses ? scoring(t, 'pf') : '—'}</td>
        <td>${t.wins + t.losses ? scoring(t, 'pa') : '—'}</td><td>${teamRating(t)}</td></tr>`).join('')}</tbody></table></div>`;
}

function programHistory() {
  const schools = Object.values(state.teams).sort((a, b) => a.name.localeCompare(b.name));
  const school = state.teams[historySchool] || current();
  const years = school.seasons.slice().reverse();
  const records = schoolRecords(school, state.year, true);
  return `<div class="heading"><div><h2>Program History</h2><p>${esc(school.name)} · Division ${school.division}</p></div>
    <label>Program<select aria-label="Program" data-choice="history-school">${schools.map(t =>
      `<option value="${t.id}" ${t.id === school.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label></div>
    <div class="stack">
      <section class="card"><h2>Single-season records</h2>
        ${records.some(row => row.value) ? `<ul class="list">${records.map(row => row.value ? `<li class="row">
          <div><strong>${row.value} ${row.label}</strong><p class="muted small">${esc(row.name)} · ${seasonLabel(row.year)}${row.year === state.year && state.phase !== 'offseason' ? ' · In progress' : ''}</p></div></li>` : '').join('')}</ul>`
          : '<p>Records begin with your first simulated game.</p>'}</section>
      <section class="card"><h2>Season results</h2>
        ${years.length ? `<ul class="list">${years.map(y => {
          const coached = state.coach.seasons.find(season => season.year === y.year && season.schoolId === school.id);
          const titles = [];
          if (y.conferenceTitle ?? coached?.conferenceTitle) titles.push('Conference champion');
          if (y.champion ?? coached?.champion) titles.push('National champion');
          else if (y.nationalBid ?? coached?.nationalBid) titles.push('National tournament · ' + (y.nationalWins ?? coached.nationalWins) + ' wins');
          if (y.signing?.rank) titles.push('Signing class #' + y.signing.rank);
          return `<li><strong>${seasonLabel(y.year)} · ${y.wins}–${y.losses}</strong>
            ${titles.length ? `<p>${titles.join(' · ')}</p>` : ''}
            ${y.prestige ? `<p class="muted small">Prestige ${y.prestige}${coached ? ' · Coach ' + esc(state.coach.name) : ''}</p>` : ''}</li>`;
        }).join('')}</ul>` : '<p>Your dynasty has yet to complete a season.</p>'}</section>
    </div>`;
}

function career() {
  const school = current();
  const off = state.phase === 'offseason';
  const years = state.coach.seasons.slice().reverse();
  return `<div class="heading"><div><h2>Coaching Career</h2><p>Coach ${esc(state.coach.name)} · ${esc(school.name)} head coach</p></div>
    ${button('New Career', 'view', 'New Career')}</div>
    <div class="stack">
      <section class="card"><h2>Career ladder</h2><p><strong>${TIERS[careerTier(state)]}</strong> · Highest eligible job tier</p>
        <p>${esc(nextCareerGoal(state))}</p></section>
      ${off ? `<section class="card"><h2>Offseason jobs</h2>
        ${state.offers.length ? `<ul class="list">${state.offers.map(id => { const t = state.teams[id];
          return `<li class="row"><div><strong>${esc(t.name)}</strong><br><small>${TIERS[t.tier]} · ${esc(t.conference)} · ${record(t)} last season</small></div>
            ${button('Accept Job', 'next', t.id)}</li>`;
        }).join('')}</ul>` : '<p>No outside offers this offseason.</p>'}
        <div class="actions">${button('Stay &amp; Start Next Season', 'next', school.id, 'primary')}${go('Recruiting', 'Signing Class')}</div></section>` : ''}
      <section class="card"><h2>Coaching Résumé</h2>
        ${years.length ? `<ul class="list">${years.map(y => `<li><strong>${seasonLabel(y.year)} · ${esc(y.name)}</strong>
          <p>${y.wins}–${y.losses} · Division ${y.division}${y.conferenceTitle ? ' · Conference champion' : ''}${y.nationalBid ? ' · ' + y.nationalWins + ' national tournament wins' : ''}
          ${y.champion ? ' · National champion' : ''}</p></li>`).join('')}</ul>` : '<p>Your first season is in progress.</p>'}</section>
      ${state.history.length ? `<section class="card"><h2>National honors</h2><ul class="list">${state.history.slice().reverse().map(year => `<li><strong>${seasonLabel(year.year)}</strong>
        ${['I', 'II'].map(d => `<p>Division ${d} champion · ${esc(year.champions[d])}${year.honors[d] ? '<br>Player of the Year · ' + esc(year.honors[d].name) + ' (' + esc(year.honors[d].school) + ')' : ''}</p>`).join('')}</li>`).join('')}</ul></section>` : ''}
    </div>`;
}

function openDialog(title, content) {
  dialog.innerHTML = `<div class="heading"><h2 id="dialog-title" tabindex="-1">${esc(title)}</h2>${button('Close', 'close')}</div>${content}`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

function openCourtside() {
  const run = state.courtside;
  if (!run) return;
  const game = state.games.find(g => g.id === run.gameId);
  const moment = courtsideMoment(state);
  const step = run.calls.length;
  const last = run.calls.at(-1);
  const plan = run.plans[1 - run.ours];
  const score = [run.ours, 1 - run.ours].map(side =>
    `<div><span>${esc(teamName(side ? game.b : game.a))}</span><strong>${run.scores[side]}</strong></div>`).join('');
  openDialog('Courtside', `<div class="court-score" aria-label="Scoreboard">${score}</div>
    ${moment ? `<div class="court-status"><strong>Call ${step + 1} of ${run.slots.length} · ${moment.kind === 'offense' ? 'Your possession' : 'On defense'}</strong>
      <span>Half ${moment.half} · ${moment.clock}</span></div>
      <p class="court-context">Opponent plan · ${esc(moment.kind === 'offense' ? plan.defense : plan.offense)}</p>
      ${last ? `<p class="muted small">Previous call · ${esc(last.result)}</p>` : ''}
      <div class="call-options">${COURTSIDE_CALLS[moment.kind].map(call =>
        `<button data-action="court-call" data-id="${call.id}" data-step="${step}">
          <strong>${call.label}</strong><span>${call.context}</span></button>`).join('')}</div>
      <div class="actions"><button data-action="court-auto" data-step="${step}">Sim Remaining Calls</button></div>`
      : `<p class="court-status"><strong>Final${run.overtime ? ' · ' + run.overtime + ' OT' : ''}</strong>
        <span>${step} calls completed</span></p>
        <div class="actions">${button('Finish Game &amp; View Box Score', 'court-finish', game.id, 'primary')}</div>`}
    ${last ? courtLog(run.calls) : ''}`);
  dialog.querySelector('#dialog-title').focus();
}

function courtLog(calls) {
  return `<details class="court-log"><summary>Courtside calls · ${calls.length}</summary><ol class="list">${calls.map(call =>
    `<li><strong>H${call.half} ${call.clock} · ${esc(call.label)}${call.staff ? ' (staff)' : ''}</strong>
      <p class="muted small">${esc(call.result)}</p></li>`).join('')}</ol></details>`;
}

function openBox(id) {
  const game = state.games.find(g => g.id === id);
  if (!game?.result?.box) return;
  openDialog(teamName(game.a) + ' vs. ' + teamName(game.b), `<p class="score"><strong>${game.result.scores.join('–')}${game.result.overtime ? ' OT' : ''}</strong></p>
    ${game.result.calls ? courtLog(game.result.calls) : ''}
    ${game.result.box.map((box, index) => `<h3>${esc(teamName(index ? game.b : game.a))}</h3>
      <div class="table-wrap"><table aria-label="${esc(teamName(index ? game.b : game.a))} box score"><thead>
        <tr><th>Player</th><th>MIN</th><th>PTS</th><th>REB</th><th>AST</th><th>STL</th><th>BLK</th><th>TO</th><th>FG</th></tr></thead>
        <tbody>${box.map(p => `<tr><th scope="row">${esc(p.name)}</th><td>${p.minutes}</td><td>${p.points}</td><td>${p.rebounds}</td>
          <td>${p.assists}</td><td>${p.steals}</td><td>${p.blocks}</td><td>${p.turnovers}</td><td>${p.fgm}–${p.fga}</td></tr>`).join('')}</tbody>
      </table></div>`).join('')}`);
}

function openPlayer(id) {
  const p = current().roster.find(player => player.id === id);
  if (!p) return;
  openDialog(p.name, `<p>${p.pos} · Year ${p.year} · ${p.overall} OVR · ${p.potential} Potential</p>
    <dl class="rating-line">${Object.entries(p.ratings).map(([skill, rating]) =>
      `<dt>${skill[0].toUpperCase() + skill.slice(1)}</dt><dd><strong>${rating}</strong></dd>`).join('')}</dl>`);
}

function openRecruit(id) {
  const p = state.recruits.find(recruit => recruit.id === id);
  if (!p || !recruitAvailable(state, p)) return;
  const school = current();
  const fit = schoolFit(school, p);
  const hours = state.hours;
  const slot = state.phase + ':' + (state.phase === 'regular' ? state.week : state.round);
  openDialog(p.name, `<p>${p.pos} · <span class="rank-stars">${'★'.repeat(p.stars)}</span> · National #${p.rank}</p>
    <p>${p.scout}% scouted · ${p.interest} interest${p.scout >= 50 ? ' · ' + p.overall + ' OVR' : ''}
      ${p.scout === 100 ? ' · ' + p.potential + ' Potential · <strong>' + recruitVerdict(p) + '</strong>' : ''}</p>
    <dl class="rating-line">${Object.entries(p.ratings).map(([skill, rating], index) =>
      `<dt>${skill[0].toUpperCase() + skill.slice(1)}</dt><dd>${p.scout === 100 || (p.scout >= 50 && index < 3) ? rating : '—'}</dd>`).join('')}</dl>
    <p>Top priority · <strong>${p.scout >= 50 ? RECRUIT_PRIORITIES[p.priority] : 'Unknown'}</strong></p>
    <div class="actions">
      ${button('Scout · 10h', 'scout', id, '', hours < RECRUIT_COSTS.scout || p.scout === 100)}
      ${button('Contact · 20h', 'contact', id, '', hours < RECRUIT_COSTS.contact)}
      ${button(p.offered ? 'Withdraw Offer' : 'Offer Scholarship', 'offer', id, '', !p.offered &&
        state.recruits.filter(r => r.offered && recruitAvailable(state, r)).length >= remainingScholarships(state) + 2)}
    </div>
    ${p.scout >= 50 ? `<div class="actions"><label>School grade to pitch<select id="pitch-grade">
      ${Object.entries(RECRUIT_PRIORITIES).map(([key, label]) =>
        `<option value="${key}" ${p.priority === key ? 'selected' : ''}>${label} · ${letter(fit[key])}</option>`).join('')}
      </select></label>${button(p.lastPitch === slot ? 'Pitched this round' : 'Pitch · 35h', 'pitch', id, '', hours < RECRUIT_COSTS.pitch || p.lastPitch === slot)}</div>` : ''}`);
}

document.addEventListener('click', event => {
  const control = event.target.closest('button[data-action]');
  if (!control || control.disabled) return;
  const { action, id, step } = control.dataset;
  if (action === 'view') return selectView(id);
  if (!state) return;
  if (action === 'close') return dialog.close();
  if (action === 'box') return openBox(id);
  if (action === 'player') return openPlayer(id);
  if (action === 'recruit') return openRecruit(id);
  if (action === 'show-class-rankings') {
    recruitBoard = 'rankings';
    return selectView('Recruiting');
  }
  if (action === 'recruit-board') {
    recruitBoard = id;
    render();
    return;
  }
  if (action === 'court-resume') return openCourtside();
  if (action === 'coach-game' && startCourtside(state, id)) {
    persist();
    render();
    return openCourtside();
  }
  if ((action === 'court-call' && callCourtside(state, id, Number(step))) ||
      (action === 'court-auto' && simCourtside(state, Number(step)))) {
    persist();
    return openCourtside();
  }
  if (action === 'court-finish' && finishCourtside(state, id)) {
    persist();
    render();
    return openBox(id);
  }
  if (action === 'filter-offers') {
    offersOnly = !offersOnly;
    render();
    return;
  }
  if (action === 'advance' && advance(state)) {
    persist();
    render();
    return;
  }
  if (action === 'next' && startNextSeason(state, id)) {
    rankingDivision = rankingConference = bracketChoice = '';
    rosterYear = null;
    recruitSearch = recruitPosition = recruitBoard = historySchool = '';
    signingYear = null;
    offersOnly = false;
    persist();
    selectView('Office');
    return;
  }
  if (Object.hasOwn(RECRUIT_COSTS, action) || action === 'offer') {
    if (recruitAction(state, id, action, document.getElementById('pitch-grade')?.value)) {
      persist();
      render();
      openRecruit(id);
    }
  }
});

document.addEventListener('change', event => {
  const { choice, id } = event.target.dataset;
  const value = event.target.value;
  if (choice === 'start-division') {
    startDivision = value;
    document.querySelector('#career-form [name=school]').innerHTML = schoolOptions(value);
    return;
  }
  if (!state || !choice) return;
  if (choice === 'screen') return selectView(value);
  if (choice === 'starter' && setStarter(state, id, value)) persist();
  if (choice === 'plan' && setPlan(state, id, value)) persist();
  if (choice === 'recruit-position') recruitPosition = value;
  if (choice === 'roster-year') rosterYear = Number(value);
  if (choice === 'signing-year') signingYear = Number(value);
  if (choice === 'history-school') historySchool = value;
  if (choice === 'ranking-division') {
    rankingDivision = value;
    rankingConference = '';
  }
  if (choice === 'ranking-conference') rankingConference = value;
  if (choice === 'bracket') bracketChoice = value;
  if (choice !== 'recruit-search') render();
});

document.addEventListener('input', event => {
  if (event.target.dataset.choice !== 'recruit-search') return;
  recruitSearch = event.target.value;
  document.getElementById('recruit-results').innerHTML = recruitRows();
});

document.addEventListener('submit', event => {
  if (event.target.id !== 'career-form') return;
  event.preventDefault();
  if (state && !window.confirm('Replace your saved basketball career?')) return;
  const fields = new FormData(event.target);
  try {
    state = createCareer({ coach: fields.get('coach'), schoolId: fields.get('school') });
    rosterYear = null;
    rankingDivision = rankingConference = bracketChoice = recruitPosition = recruitSearch = recruitBoard = historySchool = '';
    signingYear = null;
    offersOnly = false;
    persist();
    selectView('Office');
  } catch (error) {
    const message = document.getElementById('setup-error');
    message.hidden = false;
    message.textContent = error.message;
  }
});

try {
  state = await loadCareer();
  saveStatus.textContent = state ? 'Career loaded' : 'New career';
} catch {
  saveStatus.textContent = 'Storage unavailable';
}
render();
if (state?.courtside) openCourtside();
