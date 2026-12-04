import { ROLES, SCHOOLS, SKILLS, SPORTS, SPORT_NAMES, TIERS, SEASON_END, getProgram, skill, sum } from './league.js';
import { CALLS, liveCall, liveMoment, localGames, opponent, playedRecord, standings, startLive } from './games.js';
import { PAYROLL_SOURCE, available, buyout, eligibleCoach, fireCoach, interview, negotiate, offerGuide, payroll } from './staff.js';
import {
  PITCHES, RECRUIT_PITCHES, acceptConference, advance, allocate, annualGoals, beginBooster, beginVisit, boosterMoment,
  boosterPitch, createDynasty, delegateBooster, invest, legacyBoard, level, marketGame, nextSeason,
  projectPrice, recruitVisit, scheduleDeal, upgrade
} from './dynasty.js';
import { load, save } from './storage.js';

const main = document.getElementById('main'), nav = document.getElementById('nav');
const modal = document.getElementById('dialog'), saveStatus = document.getElementById('save');
const panels = { Office: office, Staff: staff, Programs: programs, Budget: budget, Career: career };
let state, view = 'Office', sport = 'football', role = 'head', notice = '', write = Promise.resolve(), writing = 0;
const e = value => String(value ?? '').replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x]);
const money = n => (n < 0 ? '−' : '') + '$' + (Math.abs(n) >= 1000 ? (Math.abs(n) / 1000).toFixed(2) + 'M' : Math.abs(n).toLocaleString() + 'k');
const button = (label, action, id = '', type = '', disabled = false) =>
  `<button type="button" class="${type}" data-action="${action}" data-id="${e(id)}" ${disabled ? 'disabled' : ''}>${label}</button>`;
const link = (page, label = page) => button(label, 'view', page);
const team = () => state.schools[state.ad.schoolId];
const program = s => getProgram(state, s);
const schoolName = id => e(state.schools[id]?.name);
const options = (rows, selected) => rows.map(([key, label]) =>
  `<option value="${e(key)}" ${key === selected ? 'selected' : ''}>${e(label)}</option>`).join('');
const sportsSelect = () => `<label>Program<select aria-label="Program" data-choice="sport">${options(Object.entries(SPORT_NAMES), sport)}</select></label>`;
const metric = (label, value) => `<div class="stat"><span>${label}</span><strong>${value}</strong></div>`;
const empty = message => `<p class="muted">${message}</p>`;
const heading = (title, detail, action = '') => `<div class="heading"><div><h1>${title}</h1><p>${detail}</p></div>${action}</div>`;

function persist() {
  const snapshot = structuredClone(state);
  const version = ++writing;
  saveStatus.textContent = 'Saving…';
  write = write.catch(() => {}).then(() => save(snapshot));
  write.then(() => { if (version === writing) saveStatus.textContent = 'Saved'; },
    () => { if (version === writing) saveStatus.textContent = 'Save failed'; });
}

function render() {
  nav.hidden = !state;
  if (state) {
    const screens = Object.keys(panels);
    nav.innerHTML = `<div class="shell nav-inner"><div class="tabs">${screens.map(page =>
      `<button data-action="view" data-id="${page}" ${view === page ? 'aria-current="page"' : ''}>${page}</button>`).join('')}</div>
      <label class="nav-select">Go to <select aria-label="Dynasty screen" data-choice="view">${options(screens.map(page => [page, page]), view)}</select></label></div>`;
  }
  main.innerHTML = (notice ? `<p class="notice" role="status">${e(notice)}</p>` : '') + (state ? panels[view]() : welcome());
}

function welcome() {
  return `<section class="hero welcome"><div>
    <p class="kicker">A college sports management game</p><h1>Build the<br><em>whole department.</em></h1>
    <p>Run football and basketball, hire the people who lead them, and build a school worth remembering.</p>
  </div></section>
  <form id="new-career" class="card setup"><div><h2>Take your first job</h2><p>Start with a small or rising program.</p></div>
    <div class="fields"><label>AD name<input name="name" maxlength="32" placeholder="Enter your name" required></label>
    <label>School<select name="school">${options(SCHOOLS.filter(s => s.tier < 2).map(s => [s.id, s.name + ' · ' + TIERS[s.tier]]), 'washburn')}</select></label>
    <label>Progression<select name="mode"><option value="simulation">Simulation · Earn XP</option><option value="arcade">Arcade · Free upgrades</option></select></label></div>
    <button class="primary" type="submit">Begin AD Career</button><p class="muted" id="setup-error" role="status"></p></form>`;
}

function currentGames() {
  return localGames(state).filter(game => game.week === state.week && !game.result);
}

function gameLine(game) {
  const side = Number(game.away === team().id);
  const result = game.result;
  const detail = result ? (result.winner === team().id ? 'W ' : 'L ') + result.scores[side] + '–' + result.scores[1 - side]
    : (side ? 'at' : 'vs.') + ' ' + schoolName(opponent(state, game));
  const title = result ? schoolName(opponent(state, game)) : detail;
  const action = result ? button(detail, 'game-result', game.id, result.winner === team().id ? 'win' : 'loss') :
    game.week === state.week ? button(game.sport === 'football' ? 'Sideline' : 'Courtside', 'game-live', game.id, '', Boolean(state.live)) : '';
  return `<li class="row"><div><strong>${title}</strong><p class="muted small">${SPORT_NAMES[game.sport]} · Week ${game.week} · ${game.type}</p></div>${action}</li>`;
}

function office() {
  const school = team();
  const off = state.phase === 'offseason';
  const upcoming = currentGames();
  const recent = localGames(state).filter(g => g.result).slice(-4).reverse();
  const legacy = legacyBoard(state).find(row => row.id === 'user');
  return `<section class="hero"><div><p class="kicker">${state.year} season · ${e(school.conference)} Conference</p>
    <h1>${e(school.name)}</h1><p>${e(state.ad.name)} · Athletic Director</p></div>
    <div class="hero-action"><p>${off ? 'Offseason' : 'Week ' + state.week + ' of ' + SEASON_END}</p>
      ${off ? button('Review Offseason', 'view', 'Career', 'primary') : state.live ? button('Resume Game', 'live-resume', '', 'primary')
        : button('Sim Week', 'advance', '', 'primary')}</div></section>
    <div class="metrics">${metric('Football', playedRecord(school.football))}${metric('Basketball', playedRecord(school.basketball))}
      ${metric('Board approval', school.approval + '%')}${metric('All-time AD rank', '#' + legacy.rank)}</div>
    <div class="grid">
      <section class="card"><h2>${off ? 'Offseason decisions' : 'Game week'}</h2>
        ${off ? `<p>${state.ad.jobs.length} AD job offers · ${Object.keys(state.retention).length} coaches with outside interest</p>` :
          upcoming.length ? `<ul class="list">${upcoming.map(gameLine).join('')}</ul>` : empty('The other programs play this week.')}
        <div class="actions">${link('Programs', 'Schedules &amp; Rosters')}</div></section>
      <section class="card"><h2>Latest results</h2>${recent.length ? `<ul class="list">${recent.map(gameLine).join('')}</ul>` :
        empty('Game results will appear after your first game.')}</section>
      <section class="card"><h2>Department funds</h2><p><strong>${money(school.purse)}</strong> in booster funds to allocate</p>
        <div class="actions">${link('Budget', 'Manage Funds')}${school.booster?.year !== state.year ? button('Booster Night', 'booster-start') : ''}</div></section>
      <section class="card"><h2>Transactions</h2>${moveList(state.moves.slice(0, 3))}<div class="actions">${link('Career', 'Career &amp; Legacy')}</div></section>
    </div>`;
}

function moveList(rows) {
  return rows.length ? `<ul class="list">${rows.map(m => `<li><strong>${e(m.action)} · ${e(m.detail)}</strong>
    <p class="muted small">${m.year} · ${schoolName(m.schoolId)}${m.sport === 'department' ? '' : ' · ' + SPORT_NAMES[m.sport]}
      ${m.coachId && state.coaches[m.coachId] ? ' · ' + state.coaches[m.coachId].wins + ' career wins, ' + state.coaches[m.coachId].titleCount + ' titles' : ''}</p></li>`).join('')}</ul>`
    : empty('Your staff moves and department milestones will appear here.');
}

function staff() {
  const p = program(sport);
  const market = Object.values(state.coaches).filter(c => c.schoolId !== team().id && eligibleCoach(state, sport, role, c))
    .sort((a, b) => Number(b.role === role) - Number(a.role === role) ||
      Number(Boolean(a.schoolId)) - Number(Boolean(b.schoolId)) || b.rating - a.rating);
  const promotions = role === 'head' ? Object.values(p.staff).map(id => state.coaches[id]).filter(c => c.role !== 'head') : [];
  const candidates = [...promotions, ...market];
  return heading('Staff', SPORT_NAMES[sport] + ' · ' + money(payroll(state, p)) + ' annual payroll', sportsSelect()) + `
    <div class="grid"><section class="card"><h2>Current staff</h2><ul class="list">${Object.entries(ROLES[sport]).map(([key, label]) => {
      const coach = state.coaches[p.staff[key]];
      const offer = coach && state.retention[coach.id];
      return `<li><div class="row"><div><strong>${label}</strong><p>${coach ? e(coach.name) + ' · ' + money(coach.salary) : 'Vacant'}</p>
        ${coach ? `<p class="muted small">Contract through ${coach.end - 1}${offer ? ' · Offer from ' + schoolName(offer.bidder) : ''}</p>` : ''}</div>
        ${coach ? button('Contract', 'contract', key + '|' + coach.id) : button('Search', 'set-role', key)}</div></li>`;
    }).join('')}</ul></section>
    <section class="card"><h2>Coaching market</h2>
      <label>Role<select aria-label="Staff role" data-choice="role">${options(Object.entries(ROLES[sport]), role)}</select></label>
      <ul class="list candidate-list">${candidates.slice(0, 12).map(c => `<li class="row"><div><strong>${e(c.name)}</strong>
        <p class="small muted">${c.schoolId ? schoolName(c.schoolId) : 'Free agent'} · ${money(offerGuide(state, sport, role, c))} estimate</p></div>
        ${button('Candidate', 'contract', role + '|' + c.id)}</li>`).join('')}</ul>
      ${candidates.length > 12 ? `<details><summary>More candidates</summary><ul class="list">${candidates.slice(12).map(c =>
        `<li class="row"><div><strong>${e(c.name)}</strong><p class="small muted">${c.schoolId ? schoolName(c.schoolId) : 'Free agent'} ·
          ${money(offerGuide(state, sport, role, c))}</p></div>${button('Candidate', 'contract', role + '|' + c.id)}</li>`).join('')}</ul></details>` : ''}
    </section></div>`;
}

function contract(id, message = '') {
  const [job, coachId] = id.split('|');
  const coach = state.coaches[coachId];
  const p = program(sport);
  if (!coach) return;
  const incumbent = p.staff[job] === coachId;
  const guide = offerGuide(state, sport, job, coach);
  const disclosed = incumbent || state.interviews[coachId] || skill(state, 'Scout') >= 2;
  const other = state.retention[coachId];
  const ask = Math.max(coach.counter?.year === state.year ? coach.counter.salary : 0, other?.salary || 0,
    coach.schoolId === team().id ? coach.salary : coach.schoolId ? Math.ceil(coach.salary * 1.11) : 0, guide);
  showModal(e(coach.name), `
    <p>${ROLES[sport][job]} · ${coach.schoolId ? schoolName(coach.schoolId) : 'Free agent'}</p>
    <div class="metrics mini">${metric('Coaching', disclosed ? coach.rating : '—')}${metric('Recruiting', disclosed ? coach.recruit : '—')}
      ${metric('Development', disclosed ? coach.development : '—')}</div>
    <p class="small muted">${coach.wins} head coach wins · ${coach.titleCount} national titles${coach.competing === state.year ? ' · Competing interest' : ''}</p>
    ${other ? `<p class="notice">Head coach offer from ${schoolName(other.bidder)}. Minimum to retain ${money(other.salary)}.</p>` : ''}
    ${!disclosed ? `<div class="actions">${button('Interview Candidate', 'interview', id)}</div>` : ''}
    ${message ? `<p class="notice" role="status">${e(message)}</p>` : ''}
    ${incumbent ? `<p class="contract-summary"><strong>${money(coach.salary)} annually</strong> through ${coach.end - 1} · ${money(buyout(state, coach))} current buyout</p>` : ''}
    ${!incumbent && p.staff[job] ? empty('There is a coach under contract in this role. Manage their contract first.') :
      `<form data-form="contract" data-id="${e(id)}" class="form-stack"><div class="fields">
        <label>Annual pay ($k)<input name="salary" type="number" min="1" value="${ask}" required></label>
        <label>Years<input name="years" type="number" min="1" max="6" value="3" required></label>
        <label>Buyout guarantee (%)<input name="guarantee" type="number" min="${45 - skill(state, 'Negotiator') * 5}" max="100" value="55" required></label></div>
        <p class="small muted">The guarantee is the share of remaining salary owed if you dismiss the coach.</p>
        <output class="small contract-total">${money(ask * 3)} total pay · ${money(Math.ceil(ask * 3 * .55))} initial buyout</output>
        <button class="primary" type="submit">${incumbent ? 'Offer Extension' : 'Make Contract Offer'}</button></form>`}
    ${incumbent ? `<div class="actions">${button('Dismiss Coach', 'dismiss-confirm', job, 'danger')}</div>` : ''}`);
}

function programs() {
  const p = program(sport);
  const games = localGames(state).filter(g => g.sport === sport);
  const rank = standings(state, sport).findIndex(s => s.id === team().id) + 1;
  const upcoming = games.filter(g => !g.result).slice(0, 4);
  const coach = state.coaches[p.staff.head];
  return heading('Programs', SPORT_NAMES[sport] + ' · ' + e(team().conference), sportsSelect()) + `
    <div class="metrics mini">${metric('Record', playedRecord(p))}${metric('League rank', '#' + rank)}${metric('Facility', p.facility + ' / 5')}</div>
    <div class="grid">
      <section class="card"><h2>Schedule</h2>${upcoming.length ? `<ul class="list">${upcoming.map(gameLine).join('')}</ul>` : empty('There are no scheduled games.')}
        <details><summary>Completed games</summary><ul class="list">${games.filter(g => g.result).reverse().map(gameLine).join('')}</ul></details>
        <div class="actions">${button('Schedule a Road Guarantee', 'schedule', 'guarantee', '', p.scheduled || state.phase === 'offseason')}
          ${button('Buy a Home Game', 'schedule', 'home', '', p.scheduled || state.phase === 'offseason')}</div></section>
      <section class="card"><h2>Program management</h2><p>${coach ? e(coach.name) : 'Head coach position vacant'}</p>
        <div class="actions">${button('Fund Facility · ' + money(projectPrice(state, sport, 'facility')), 'invest', sport, '', p.facility >= 5)}
          ${button('Promote a Home Game', 'promotion', sport, '', p.promotion || state.phase === 'offseason')}
          ${button(p.visit?.resolved ? (p.visit.committed ? 'Recruit Committed' : 'Visit Completed') : 'Recruiting Visit', 'visit', sport, '', p.visit?.resolved || state.phase === 'offseason')}</div></section>
    </div>
    <section class="card roster"><h2>Players</h2><div class="table-wrap"><table aria-label="Team roster"><thead><tr><th>Player</th><th>Year</th><th>Rating</th><th>GP</th><th>PTS</th></tr></thead>
    <tbody>${p.roster.slice().sort((a, b) => b.rating - a.rating).map(player => `<tr><th scope="row">${e(player.name)}<small>${e(player.pos)}</small></th>
      <td>${player.year}</td><td>${player.rating}</td><td>${player.games}</td><td>${player.points}</td></tr>`).join('')}</tbody></table></div></section>`;
}

function gameResults(id) {
  const g = state.games.find(game => game.id === id);
  const result = g?.result;
  if (!result) return;
  showModal(SPORT_NAMES[g.sport] + ' final', `
    <div class="scoreboard">${[g.home, g.away].map((id, i) =>
      `<div><span>${schoolName(id)}</span><strong>${result.scores[i]}</strong></div>`).join('')}</div>
    <ul class="list">${result.leaders.map(p => `<li>${e(p.name)} · ${p.points} points credited</li>`).join('')}</ul>
    ${result.calls.length ? `<details><summary>Play calls</summary><ul class="list">${result.calls.map(p =>
      `<li>${e(p.option)} · ${e(p.text)}</li>`).join('')}</ul></details>` : ''}`);
}

function callGame() {
  const moment = liveMoment(state);
  if (!moment) return;
  const { game, call, kind } = moment;
  showModal(game.sport === 'football' ? 'Sideline' : 'Courtside', `
    <div class="scoreboard">${[game.home, game.away].map((id, i) =>
      `<div><span>${schoolName(id)}</span><strong>${state.live.scores[i]}</strong></div>`).join('')}</div>
    <h3>Call ${call} of 8 · ${kind === 'offense' ? 'Your possession' : 'On defense'}</h3>
    ${state.live.calls.length ? `<p class="small muted">Previous call · ${e(state.live.calls.at(-1).text)}</p>` : ''}
    <div class="call-options">${CALLS[game.sport][kind].map(([key, label, description]) =>
      button('<strong>' + label + '</strong><span>' + description + '</span>', 'play', key + '|' + (call - 1))).join('')}</div>
    <div class="actions">${button('Let Staff Finish', 'game-auto')}</div>`);
}

function budget() {
  const school = team();
  const event = school.booster?.year === state.year ? school.booster : null;
  return heading('Budget &amp; Boosters', 'Manage the department’s annual funds') + `
    <div class="metrics mini">${metric('Booster balance', money(school.purse))}
      ${metric('Football available', money(available(state, school.football)))}
      ${metric('Basketball available', money(available(state, school.basketball)))}</div>
    <div class="grid">
      <section class="card"><h2>Allocate booster funds</h2>
        <form data-form="allocation" class="form-stack"><div class="fields"><label>Sport<select name="sport">
          ${options(Object.entries(SPORT_NAMES), sport)}</select></label>
          <label>Amount ($k)<input name="amount" type="number" min="1" max="${school.purse}" required ${school.purse ? '' : 'disabled'}></label>
        </div><button class="primary" type="submit" ${school.purse ? '' : 'disabled'}>Allocate Funds</button></form>
      </section>
      <section class="card"><h2>Booster Night</h2>
        ${event?.index === 3 ? `<p><strong>${money(sum(event.results, result => result.amount))}</strong> raised this season.</p>
          <ul class="list">${event.results.map(r => `<li class="row"><span>${e(r.donor)} · ${r.fit ? 'Pitch matched' : 'Partial pledge'}</span><strong>${money(r.amount)}</strong></li>`).join('')}</ul>` :
          `<p>Meet three donors and match their priorities to raise flexible funds for either sport.</p>
          <div class="actions">${event ? button('Resume Meeting', 'booster-resume') : button('Meet the Boosters', 'booster-start', '', 'primary') +
            button('Delegate', 'booster-delegate')}</div>`}
      </section>
      ${SPORTS.map(s => `<section class="card"><h2>${SPORT_NAMES[s]} budget</h2><dl class="ledger">
        <div><dt>Annual budget</dt><dd>${money(school[s].budget)}</dd></div>
        <div><dt>Staff commitments</dt><dd>${money(payroll(state, school[s]))}</dd></div>
        <div><dt>Projects and buyouts</dt><dd>${money(school[s].spent)}</dd></div>
        <div><dt>Available</dt><dd>${money(available(state, school[s]))}</dd></div></dl></section>`).join('')}
    </div>
    <details class="card notes"><summary>Salary benchmarks</summary>
      <p>Markets vary by sport, role, program tier, performance, and competition for a candidate.</p>
      <p>Contract examples from <a href="${PAYROLL_SOURCE.memphis}">Memphis</a>, <a href="${PAYROLL_SOURCE.arkansas}">Arkansas</a>,
        <a href="${PAYROLL_SOURCE.alabama}">Alabama</a>, and <a href="${PAYROLL_SOURCE.uconn}">UConn</a>.</p></details>`;
}

function booster() {
  const moment = boosterMoment(state);
  if (!moment) return;
  const last = team().booster.results.at(-1);
  showModal('Booster Night', `<p class="kicker dark">Meeting ${moment.index + 1} of 3</p>
    <h3>${e(moment.donor)}</h3><p>${e(moment.clue)}</p>
    ${last ? `<p class="notice">Previous pledge · ${money(last.amount)}</p>` : ''}
    <div class="call-options">${Object.entries(PITCHES).map(([key, text]) => button(text, 'booster-pitch', key + '|' + moment.index)).join('')}</div>`);
}

function visit() {
  const v = program(sport).visit;
  if (!v || v.resolved) return;
  const label = RECRUIT_PITCHES[v.priority];
  showModal(e(v.name), `<p>${e(v.pos)} · ${SPORT_NAMES[sport]} prospect</p>
    <p>The recruit’s family asked to talk about <strong>${e(label.toLowerCase())}</strong>.</p>
    <div class="call-options">${Object.entries(RECRUIT_PITCHES).map(([key, name]) => button(name, 'visit-pitch', key)).join('')}</div>`);
}

function career() {
  const ad = state.ad, school = team(), base = ad.tenures.at(-1).baseline;
  const board = legacyBoard(state);
  const me = board.find(row => row.id === 'user');
  const displayed = board.slice(0, 12);
  if (!displayed.includes(me)) displayed.push(me);
  const movement = ad.startRank - me.rank;
  const targets = state.phase === 'offseason' ? ad.seasons.at(-1).targets : annualGoals(school, state.year);
  return heading('Career &amp; Legacy', e(ad.name) + ' · ' + money(ad.salary) + ' annual AD salary') + `
    <div class="metrics mini">${metric('All-time rank', '#' + me.rank)}${metric('Level', level(ad))}
      ${metric(ad.mode === 'arcade' ? 'Arcade' : 'Skill points', ad.mode === 'arcade' ? 'Free' : ad.points)}</div>
    ${state.phase === 'offseason' ? `<div class="grid">
      <section class="card"><h2>Next season</h2><p>${school.approval <= 25 ? 'The board is looking for a new director.' : 'Stay at ' + e(school.name) + ' or take a new job.'}</p>
        ${school.invitation ? `<p>Invitation to the next conference tier.</p><div class="actions">${button('Accept Conference Invitation', 'realignment')}</div>` : ''}
        ${Object.entries(state.retention).map(([id, info]) => {
          const coach = state.coaches[id];
          return `<p>${e(coach.name)} has a head coach offer from ${schoolName(info.bidder)}.</p>
            <div class="actions">${button('Negotiate Retention', 'retention', id)}</div>`;
        }).join('')}
        <div class="actions">${button('Stay &amp; Start Next Season', 'next', school.id, 'primary', school.approval <= 25 && Boolean(ad.jobs.length))}</div></section>
      <section class="card"><h2>AD job offers</h2><ul class="list">${ad.jobs.map(o => `<li class="row"><div><strong>${schoolName(o.schoolId)}</strong>
        <p class="small muted">${TIERS[o.tier]} · ${money(o.salary)} annual pay</p></div>${button('Review Job', 'job', o.schoolId)}</li>`).join('')}</ul></section>
    </div>` : ''}
    <div class="grid">
      <section class="card"><h2>AD skill trees</h2><p class="small muted">${ad.experience} XP · Level up every 100 XP</p>
        <ul class="list">${Object.entries(SKILLS).map(([key, [name, detail]]) => {
          const tier = skill(state, key);
          const cost = tier + 1;
          const free = ad.mode === 'arcade';
          return `<li class="row"><div><strong>${name} · ${tier}/4</strong><p class="small muted">${detail}</p></div>
            ${button(tier >= 4 ? 'Maxed' : free ? 'Upgrade Free' : 'Upgrade · ' + cost + ' pts', 'upgrade', key, '',
              tier >= 4 || (!free && (ad.points < cost || level(ad) < tier * 2 + 1)))}</li>`;
        }).join('')}</ul></section>
      <section class="card"><h2>Raising the bar</h2><p>${e(school.name)} · Hired ${ad.tenures.at(-1).start}</p>
        <dl class="ledger"><div><dt>Inherited football win average</dt><dd>${base.football.toFixed(1)}</dd></div>
          <div><dt>Inherited basketball win average</dt><dd>${base.basketball.toFixed(1)}</dd></div>
          <div><dt>Inherited annual budget</dt><dd>${money(base.budget)}</dd></div>
          <div><dt>Current school reputation</dt><dd>${school.reputation} / 100</dd></div></dl>
        <p class="small muted">${movement ? (movement > 0 ? 'Up ' : 'Down ') + Math.abs(movement) + ' since the start of this season'
          : 'Results earn legacy credit throughout your career.'}</p>
        ${targets ? `<details><summary>Annual board goals</summary><ul class="list">${SPORTS.map(s => `<li>
          <strong>${SPORT_NAMES[s]} · ${school[s].wins}/${targets[s].wins} wins</strong>
          ${targets[s].bid ? '<p class="small muted">Earn a postseason berth</p>' : ''}</li>`).join('')}</ul></details>` : ''}
      </section>
    </div>
    <section class="card notes"><h2>All-Time AD Leaderboard</h2>
      <p class="muted">Results, improvement from your starting point, and success that lasts after you leave.</p>
      <div class="table-wrap"><table aria-label="All-Time AD leaderboard"><thead><tr><th>Rank</th><th>Director</th><th>Legacy</th></tr></thead>
        <tbody>${displayed.map(row => `<tr ${row.id === 'user' ? 'class="your-row"' : ''}><td>${row.rank}</td><th scope="row">
          ${row.id ? button(e(row.name), 'legacy-profile', row.id, 'text-btn') : e(row.name)}<small>${e(row.school)}</small></th>
          <td>${row.points.toLocaleString()}</td></tr>`).join('')}</tbody></table></div>
      ${board.length > displayed.length ? `<details><summary>More directors</summary><ul class="list">${board.filter(row => !displayed.includes(row))
        .map(row => `<li class="row"><span>#${row.rank} · ${button(e(row.name), 'legacy-profile', row.id, 'text-btn')}</span><strong>${row.points.toLocaleString()}</strong></li>`).join('')}</ul></details>` : ''}
    </section>
    <section class="card notes"><h2>Hiring résumé</h2>${moveList(state.moves.slice(0, 8))}
      ${state.moves.length > 8 ? `<details><summary>Full transaction log</summary>${moveList(state.moves.slice(8))}</details>` : ''}</section>`;
}

function legacyProfile(id) {
  const director = id === 'user' ? state.ad : state.directors[id];
  const record = legacyBoard(state).find(row => row.id === id);
  if (!director || !record) return;
  showModal(e(director.name), `<div class="metrics mini">${metric('Results', record.results.toLocaleString())}
    ${metric('Raised the bar', record.built.toLocaleString())}${metric('Lasting success', record.legacy.toLocaleString())}</div>
    ${director.seasons.length ? `<ul class="list">${director.seasons.slice().reverse().map(y => `<li><strong>${y.year} · ${schoolName(y.schoolId)}</strong>
      <p>Football ${playedRecord(y.football)}${y.football.title ? ' · National champion' : ''} / Basketball ${playedRecord(y.basketball)}
        ${y.basketball.title ? ' · National champion' : ''}</p>
      <p class="small muted">Inherited win averages ${y.baseline.football.toFixed(1)} football and ${y.baseline.basketball.toFixed(1)} basketball</p></li>`).join('')}</ul>` :
      empty('This director has yet to complete a season.')}`);
}

function showModal(title, body) {
  modal.innerHTML = `<div class="row modal-head"><h2 id="dialog-title">${title}</h2>${button('Close', 'close')}</div>${body}`;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}

function update(ok, success, failure = 'That action is unavailable right now.') {
  notice = ok ? success : failure;
  if (ok) persist();
  render();
}

function choose(page) {
  if (!Object.hasOwn(panels, page)) return;
  view = page; notice = '';
  render();
  window.scrollTo(0, 0);
}

document.addEventListener('change', event => {
  const { choice } = event.target.dataset;
  if (choice === 'view') choose(event.target.value);
  if (choice === 'sport') { sport = event.target.value; role = 'head'; notice = ''; render(); }
  if (choice === 'role') { role = event.target.value; notice = ''; render(); }
});

modal.addEventListener('input', event => {
  const form = event.target.closest('[data-form="contract"]');
  if (!form) return;
  const fields = new FormData(form);
  const total = Number(fields.get('salary')) * Number(fields.get('years'));
  const guarantee = Number(fields.get('guarantee'));
  form.querySelector('output').textContent = money(total) + ' total pay · ' + money(Math.ceil(total * guarantee / 100)) + ' initial buyout';
});

document.addEventListener('submit', event => {
  const form = event.target;
  event.preventDefault();
  const fields = new FormData(form);
  if (form.id === 'new-career') {
    try {
      state = createDynasty({ name: fields.get('name'), schoolId: fields.get('school'), mode: fields.get('mode') });
      update(true, '');
    } catch (error) {
      form.querySelector('#setup-error').textContent = error.message;
    }
  }
  if (form.dataset.form === 'allocation') update(allocate(state, fields.get('sport'), Number(fields.get('amount'))),
    'Booster funds allocated.', 'Choose an amount within your booster balance.');
  if (form.dataset.form === 'contract') {
    const [job, id] = form.dataset.id.split('|');
    const result = negotiate(state, sport, job, id, Number(fields.get('salary')), Number(fields.get('years')), Number(fields.get('guarantee')));
    if (result.error) { persist(); contract(form.dataset.id, result.error); }
    else { modal.close(); update(true, 'Contract accepted by ' + result.coach.name + '.'); }
  }
});

document.addEventListener('click', event => {
  const target = event.target.closest('button[data-action]');
  if (!target || target.disabled || !state) return;
  const { action, id } = target.dataset;
  if (action === 'view') return choose(id);
  if (action === 'close') return modal.close();
  if (action === 'advance') return update(advance(state), '');
  if (action === 'set-role') { role = id; return render(); }
  if (action === 'contract') return contract(id);
  if (action === 'interview') {
    const [job, coach] = id.split('|');
    if (interview(state, sport, job, coach)) persist();
    return contract(id);
  }
  if (action === 'retention') {
    const coach = state.coaches[id];
    sport = coach.sport;
    return contract(coach.role + '|' + coach.id);
  }
  if (action === 'dismiss-confirm') {
    const coach = state.coaches[program(sport).staff[id]];
    if (coach) showModal('Dismiss ' + e(coach.name) + '?',
      `<p>The remaining buyout is ${money(buyout(state, coach))}. This opens the ${ROLES[sport][id].toLowerCase()} role.</p>
        <div class="actions">${button('Confirm Dismissal', 'dismiss', id, 'danger')}${button('Cancel', 'contract', id + '|' + coach.id)}</div>`);
    return;
  }
  if (action === 'dismiss') {
    const result = fireCoach(state, sport, id);
    if (result.error) return showModal('Dismissal unavailable', `<p>${e(result.error)}</p>`);
    modal.close();
    return update(true, 'Role vacated. Buyout charged ' + money(result.cost) + '.');
  }
  if (action === 'booster-start') {
    if (!beginBooster(state)) return;
    update(true, '');
    return booster();
  }
  if (action === 'booster-resume') return booster();
  if (action === 'booster-delegate') return update(delegateBooster(state), 'Staff completed the booster meetings.');
  if (action === 'booster-pitch') {
    const [pitch, step] = id.split('|');
    if (!boosterPitch(state, pitch, Number(step))) return;
    update(true, '');
    if (boosterMoment(state)) return booster();
    modal.close();
    return choose('Budget');
  }
  if (action === 'invest') return update(invest(state, id), 'Training facility upgraded.', 'This program cannot fund another upgrade.');
  if (action === 'promotion') return update(marketGame(state, id), 'Home game promotion scheduled.', 'An eligible home game or funding is unavailable.');
  if (action === 'schedule') return update(scheduleDeal(state, sport, id), 'Schedule deal completed.', 'An eligible nonconference game or funding is unavailable.');
  if (action === 'visit') {
    sport = id;
    if (program(sport).visit || beginVisit(state, sport)) {
      update(true, '');
      return visit();
    }
    return update(false, '', 'This program cannot afford a recruiting visit yet.');
  }
  if (action === 'visit-pitch') {
    if (!recruitVisit(state, sport, id)) return;
    modal.close();
    return update(true, program(sport).visit.committed ? 'The recruit committed and will join next season.' : 'The recruit declined your pitch.');
  }
  if (action === 'game-result') return gameResults(id);
  if (action === 'game-resume' || action === 'live-resume') return callGame();
  if (action === 'game-live') {
    if (!startLive(state, id)) return;
    update(true, '');
    return callGame();
  }
  if (action === 'play' || action === 'game-auto') {
    if (!state.live) return;
    const gameId = state.live.gameId;
    if (action === 'game-auto') {
      while (state.live) liveCall(state, 'balanced', state.live.cursor);
    } else {
      const [key, step] = id.split('|');
      if (!liveCall(state, key, Number(step))) return;
    }
    update(true, '');
    return state.live ? callGame() : gameResults(gameId);
  }
  if (action === 'upgrade') return update(upgrade(state, id), 'AD skill upgraded.');
  if (action === 'legacy-profile') return legacyProfile(id);
  if (action === 'realignment') return update(acceptConference(state), 'Conference invitation accepted for next season.');
  if (action === 'job') {
    const offer = state.ad.jobs.find(job => job.schoolId === id);
    if (!offer) return;
    const school = state.schools[id];
    return showModal(schoolName(id), `<p>${TIERS[offer.tier]} · ${money(offer.salary)} annual AD salary</p>
      <p>Football ${playedRecord(school.football)} · Basketball ${playedRecord(school.basketball)}</p>
      <p class="muted">Accepting starts next season at this school.</p><div class="actions">${button('Accept Job', 'next', id, 'primary')}</div>`);
  }
  if (action === 'next') {
    if (!nextSeason(state, id)) return;
    if (modal.open) modal.close();
    view = 'Office';
    return update(true, '');
  }
});

try {
  state = await load();
  saveStatus.textContent = state ? 'Career loaded' : 'No saved career';
} catch {
  saveStatus.textContent = 'Storage unavailable';
}
render();
