import { POSITIONS, ROSTER_LIMIT, TIERS, GAME_PLANS } from './league.js';
import {
  createCareer, startingSchools, currentSchool, schoolSchedule, phaseLabel, currentGames, advance, standings,
  rotation, teamRating, setStarter, setPlan, recruitAvailable, recruitAction, recruitVerdict,
  nextCareerGoal, careerTier, startNextSeason, remainingScholarships,
  COURTSIDE_CALLS, startCourtside, courtsideMoment, callCourtside, simCourtside, finishCourtside
} from './simulation.js';
import { COACH_EFFECTS, SKILL_GROUPS, SKILL_TREES, coachLevel, coachProgress, maxArcadeSkills, upgradeCoach, upgradeInfo } from './coach-skills.js';
import { TRAINING_GROUPS, TRAINING_SLOTS, playerCareer, recruitingNeeds, removeTraining, setAutoTraining, setTraining, trainingPlans } from './player-career.js';
import { RECRUIT_COSTS, RECRUIT_PRIORITIES, letter, openRecruitment, pitchDetails, recruitingCost, revealedPriorities, schoolFit } from './recruiting-rules.js';
import { PORTAL_WEEKS, advancePortal, openPortal, portalAction, portalAvailable, portalRoom, releasePlayer, upgradeOpenPortal } from './transfer-portal.js';
import { offseasonRoster } from './offseason-roster.js';
import { athleticDirectorGoals, postseasonGoalLabel, schoolRecords, recordChase } from './programs.js';
import { COACH_RECORDS, USER_COACH, coachingRecords, coachingStandings, firstDynastyYear } from './hall-of-fame.js';
import { PLAYER_RECORDS, playerRecords } from './player-records.js';
import { loadCareer, storeCareer } from './storage.js';

const main = document.getElementById('main');
const navigation = document.getElementById('navigation');
const dialog = document.getElementById('dialog');
const saveStatus = document.getElementById('save-status');
const views = { Office: office, Schedule: schedule, Roster: roster, Recruiting: recruiting, Rankings: rankings,
  Career: career, 'Program History': programHistory, 'Hall of Fame': hallOfFame, 'Coach Skills': coachSkills, Development: development };
const subviews = { 'Coach Skills': 'Career', Development: 'Roster' };
const screens = Object.keys(views).filter(screen => !subviews[screen]);
let state = null;
let view = 'Office';
let saveQueue = Promise.resolve();
let revision = 0;
let startDivision = 'II';
let rosterYear = null;
let rosterSchool = '';
let rankingDivision = '';
let rankingConference = '';
let recruitPosition = '';
let recruitSearch = '';
let recruitFilter = '';
let bracketChoice = '';
let recruitBoard = '';
let signingYear = null;
let historySchool = '';
let openSkillTree = 'Recruiter';
let showUninterested = false;
let hallPanel = 'legacy';
let activeCoachesOnly = false;
let coachRecordStat = 'wins';
let playerRecordStat = 'points';
let playerRecordSpan = 'career';
let recordDivision = '';

const esc = value => String(value ?? '').replace(/[&<>"']/g,
  character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const teamName = id => state.teams[id]?.name || 'TBD';
const current = () => currentSchool(state);
const record = school => school.wins + '–' + school.losses;
const perGame = (p, key) => ((p.stats[key] || 0) / Math.max(1, p.stats.games)).toFixed(1);
const shotPercent = (made, attempts) => attempts ? (100 * made / attempts).toFixed(1) + '%' : '—';
const seasonLabel = year => String(year) + '–' + String(year + 1).slice(-2);
const opponentId = (game, schoolId) => game.a === schoolId ? game.b : game.a;
const perTeamGame = (school, stat) => school[stat] / Math.max(1, school.wins + school.losses);
const scoring = (school, stat) => perTeamGame(school, stat).toFixed(1);
const capitalize = value => value[0].toUpperCase() + value.slice(1);
const button = (label, action, id = '', variant = '', disabled = false) =>
  `<button type="button" class="${variant}" data-action="${action}" data-id="${esc(id)}" ${disabled ? 'disabled' : ''}>${label}</button>`;
const go = (screen, label = screen) => button(label, 'view', screen);
const scholarshipLabel = open => open + (open === 1 ? ' scholarship open' : ' scholarships open');
const manageScholarships = () => button('Manage Scholarships', 'manage-scholarships');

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
    const section = subviews[view] || view;
    const links = screens.map(screen => `<button data-action="view" data-id="${screen}" ${screen === section ? 'aria-current="page"' : ''}>${screen}</button>`).join('');
    navigation.innerHTML = `<div class="shell nav-inner">${links}</div><label class="shell nav-select">
      Go to <select aria-label="Dynasty screen" data-choice="screen">${screens.map(screen =>
        `<option ${screen === section ? 'selected' : ''}>${screen}</option>`).join('')}</select></label>`;
  }
  main.innerHTML = welcome ? startMarkup() : views[view]();
}

function selectView(screen) {
  if (!Object.hasOwn(views, screen) && screen !== 'New Career') return;
  if (screen !== 'Roster') rosterSchool = '';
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
    <label>Progression mode<select name="mode"><option value="simulation">Simulation · Earn Coach Points</option>
      <option value="arcade">Arcade · Unlimited Coach Points</option></select></label>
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
  const school = state.teams[rosterSchool] || current();
  const ourSchool = school.id === state.coach.schoolId;
  const years = [...new Set([...(ourSchool ? [state.year] : []), ...school.seasons.map(season => season.year)])].sort((a, b) => b - a);
  const year = years.includes(rosterYear) ? rosterYear : years[0];
  const archive = school.seasons.find(season => season.year === year);
  const players = (archive?.roster || school.roster).slice().sort((a, b) => b.stats.points - a.stats.points || (b.overall || 0) - (a.overall || 0));
  const playersInRotation = rotation(school);
  const minutes = new Map(playersInRotation.map(({ p, minutes }) => [p.id, minutes]));
  return `<div class="heading"><div><h2>Roster &amp; Player Stats</h2><p>${esc(school.name)} · ${archive ? players.length + ' players' : school.roster.length + '/' + ROSTER_LIMIT + ' roster spots'}</p></div>
    <div class="controls">${ourSchool ? go('Development', 'Player Development') : go('Program History')}
    ${ourSchool && state.phase === 'offseason' ? manageScholarships() : ''}<label>Season<select aria-label="Roster season" data-choice="roster-year">${years.map(option =>
      `<option value="${option}" ${option === year ? 'selected' : ''}>${seasonLabel(option)}</option>`).join('')}</select></label></div></div>
    ${!archive ? `<section class="card"><h3>Starting five</h3><div class="roster-grid">
      ${POSITIONS.map((pos, index) => `<label>${pos}<select aria-label="${pos} starter" data-choice="starter" data-id="${pos}">
        <option value="" disabled ${playersInRotation[index]?.p.pos !== pos ? 'selected' : ''}>No natural starter</option>
        ${school.roster.filter(p => p.pos === pos).sort((a,b) => b.overall - a.overall).map(p =>
          `<option value="${p.id}" ${playersInRotation[index]?.p.id === p.id ? 'selected' : ''}>${esc(p.name)} · ${p.overall}</option>`).join('')}
      </select></label>`).join('')}</div></section>` : ''}
    <div class="table-wrap"><table aria-label="Player season stats"><thead><tr><th>Player</th><th>Pos</th>${archive ? '' : '<th>OVR</th><th>Rotation</th>'}<th>G</th><th>PPG</th><th>RPG</th><th>APG</th><th>SPG</th><th>BPG</th><th>FG%</th></tr></thead>
      <tbody>${players.map(p => `<tr><th scope="row">${p.id ? button(esc(p.name), 'player', p.id) : esc(p.name)}</th><td>${p.pos}</td>
        ${archive ? '' : `<td>${p.overall}</td><td>${minutes.get(p.id) ? minutes.get(p.id) + ' min' : 'Reserve'}</td>`}
        <td>${p.stats.games}</td><td>${perGame(p, 'points')}</td><td>${perGame(p, 'rebounds')}</td><td>${perGame(p, 'assists')}</td>
        <td>${perGame(p, 'steals')}</td><td>${perGame(p, 'blocks')}</td><td>${shotPercent(p.stats.fgm, p.stats.fga)}</td></tr>`).join('')}</tbody></table></div>`;
}

function development() {
  const school = current();
  const disabled = state.phase === 'offseason' || Boolean(state.courtside);
  const plans = trainingPlans(school);
  const eligible = school.roster.filter(p => p.overall < p.potential).sort((a, b) => a.pos.localeCompare(b.pos) || b.overall - a.overall);
  return `<div class="heading"><div><h2>Player Development</h2><p>${esc(school.name)} · Three slots on offense and three on defense</p></div>${go('Roster', 'Roster &amp; Stats')}</div>
    <section class="card"><label class="check-choice"><input type="checkbox" data-choice="auto-training" ${school.autoTraining !== false ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
      Let staff fill unused slots</label><p class="muted small">Training advances after each round your team plays. Gains respect each player’s potential.</p>
      ${disabled ? '<p class="muted small">Edit plans between active games during the season.</p>' : ''}</section>
    <div class="office-grid development-grid">${Object.entries(TRAINING_GROUPS).map(([group, focuses]) => {
      const unit = plans.filter(plan => plan.group === group);
      return `<section class="card"><h2>${group} · ${unit.length}/${TRAINING_SLOTS}</h2>
        ${unit.length ? `<ul class="list">${unit.map(plan => {
          const p = school.roster.find(player => player.id === plan.id);
          const target = p.overall >= 85 ? 84 : 60;
          return `<li><div class="row"><div><strong>${esc(p.name)}</strong><p class="muted small">${p.pos} · ${capitalize(plan.focus)} · ${plan.auto ? 'Staff' : 'Manual'}</p></div>
            ${button('Remove', 'training-remove', p.id, '', disabled)}</div>
            <progress value="${plan.progress}" max="${target}" aria-label="${esc(p.name)} training progress"></progress>
            <small>${plan.progress.toFixed(0)} / ${target} progress · ${p.development || 0} OVR gained this season</small></li>`;
        }).join('')}</ul>` : '<p class="muted">Open training slots.</p>'}
        <form class="training-form controls" data-group="${group}">
          <label>Player<select name="player" required aria-label="${group} training player" ${disabled ? 'disabled' : ''}>
            ${eligible.map(p => `<option value="${p.id}">${esc(p.name)} · ${p.pos}</option>`).join('')}</select></label>
          <label>Focus<select name="focus" aria-label="${group} training focus" ${disabled ? 'disabled' : ''}>
            ${focuses.map(focus => `<option value="${focus}">${capitalize(focus)}</option>`).join('')}</select></label>
          <button ${disabled || !eligible.length ? 'disabled' : ''}>Save ${group} Plan</button>
          <small class="error" role="status"></small>
        </form></section>`;
    }).join('')}</div>`;
}

function coachSkills() {
  const progress = coachProgress(state.coach);
  const arcade = progress.mode === 'arcade';
  return `<div class="heading"><div><h2>Coach Skills</h2><p>Level ${coachLevel(progress)} · ${arcade ? 'Arcade · Unlimited CP' : progress.points + ' Coach Points'}</p></div>
    ${go('Career', 'Coaching Résumé')}</div><div class="stack">
    <section class="card"><p>${arcade ? 'Every tree and tier is free in Arcade.' : 'Earn XP through games, plus bonus Coach Points for completed seasons and postseason results.'}</p>
      ${arcade ? `<div class="actions">${button('Max All Skills', 'skills-max', '', 'primary')}</div>`
    : `<p class="muted small">${progress.xp % 100} / 100 XP to next level${progress.rewards.length ? ' · Last season +' + progress.rewards.at(-1).points + ' CP' : ''}</p>`}</section>
    ${Object.entries(SKILL_TREES).map(([tree, config]) => `<details class="card skill-tree" data-tree="${tree}" ${openSkillTree === tree ? 'open' : ''}>
      <summary>${tree}</summary><p class="muted small">${Object.keys(config.effects).map(effect => COACH_EFFECTS[effect]).join(' · ')}</p>
      ${config.parents ? `<p class="muted small">Builds on ${config.parents.join(' + ')}</p>` : ''}
      <ul class="list">${SKILL_GROUPS.map(group => {
        const upgrade = upgradeInfo(progress, tree, group);
        return `<li class="row"><div><strong>${group}</strong><p class="muted small">Tier ${upgrade.tier}/4${!upgrade.unlocked ? ' · ' + upgrade.requirement : ''}</p></div>
          ${button(upgrade.tier >= 4 ? 'Maxed' : upgrade.cost ? 'Upgrade · ' + upgrade.cost + ' CP' : 'Upgrade · Free',
            'skill-buy', tree + '|' + group, '', !upgrade.available)}</li>`;
      }).join('')}</ul></details>`).join('')}</div>`;
}

function recruiting() {
  const school = current();
  const off = state.phase === 'offseason';
  const board = off && !['rankings', 'portal'].includes(recruitBoard) ? 'committed' : recruitBoard || 'active';
  return `<div class="heading"><div><h2>Recruiting</h2><p>${off ? 'Signing Day · ' + school.signingClass.length + ' signees'
    : state.hours + ' hours · ' + state.recruits.filter(r => r.offered && recruitAvailable(state, r)).length + ' offers · ' +
      remainingScholarships(state) + ' projected openings'}</p></div></div>
    <div class="controls board-tabs" aria-label="Recruiting views">
      ${Object.entries({ active: 'Prospects', committed: 'Committed &amp; Signed', rankings: 'Class Rankings', portal: 'Transfer Portal' })
        .filter(([id]) => off ? id !== 'active' : id !== 'portal').map(([id, label]) =>
          `<button data-action="recruit-board" data-id="${id}" aria-pressed="${board === id}">${label}</button>`).join('')}
    </div>
    ${board === 'rankings' ? signingRankings(school) : board === 'committed' ? committedClass(school, off)
      : board === 'portal' ? portalBoard(school) : `${recruitNeedsPanel(school)}${schoolGrades(school)}${recruitFilters()}
        <div id="recruit-results">${recruitRows()}</div>`}`;
}

function schoolGrades(school) {
  const grades = schoolFit(school, null, state);
  return `<details class="card recruit-needs"><summary>School Grades</summary><dl class="rating-line">${Object.keys(grades)
    .filter(key => key !== 'minutes' && key !== 'fit').map(key =>
      `<dt>${RECRUIT_PRIORITIES[key]}</dt><dd><strong>${letter(grades[key])}</strong></dd>`).join('')}</dl>
    <p class="muted small">Playing time and scheme fit are graded on each prospect’s card.</p></details>`;
}

function recruitNeedsPanel(school) {
  const rows = recruitingNeeds(state, school);
  return `<section class="card recruit-needs"><h3>Recruiting needs</h3><div class="need-groups">
    ${[['immediate', 'Immediate', 'After seniors leave'], ['future', 'Near future', 'Additional spots after juniors leave']].map(([key, label, detail]) => {
      const needs = rows.filter(row => row[key]).sort((a, b) => b[key] - a[key]);
      return `<div><strong>${label}</strong><p class="muted small">${detail}</p>
        <div class="need-buttons">${needs.map(row => button(row.pos + ' · ' + row[key], 'recruit-need', row.pos)).join('') ||
          '<p class="muted small">Covered</p>'}</div></div>`;
    }).join('')}</div></section>`;
}

function recruitFilters() {
  return `<div class="controls"><label>Position<select aria-label="Recruit position" data-choice="recruit-position"><option value="">All positions</option>
      ${POSITIONS.map(pos => `<option ${pos === recruitPosition ? 'selected' : ''}>${pos}</option>`).join('')}</select></label>
      <label>Search players<input type="search" data-choice="recruit-search" value="${esc(recruitSearch)}" placeholder="Player name"></label>
      ${[['targeted', 'Targets'], ['offered', 'Offers']].map(([key, label]) => `<button data-action="filter-prospects" data-id="${key}"
        aria-pressed="${recruitFilter === key}">${recruitFilter === key ? 'Show All Prospects' : 'Show ' + label}</button>`).join('')}
      <label class="check-choice"><input type="checkbox" data-choice="show-uninterested" ${showUninterested ? 'checked' : ''}>
        Show prospects outside your reach</label></div>`;
}

function portalBoard(school) {
  const portal = state.portal;
  const open = portalRoom(school, portal);
  if (!portal) return `<section class="card"><h2>Transfer Portal</h2>
    <p>${scholarshipLabel(open)} before the four-week window opens.</p>
    <div class="actions">${button('Open Transfer Portal', 'portal-open', '', 'primary')}${manageScholarships()}</div></section>`;
  const news = portal.players.filter(p => p.signedTo === school.id ||
    (p.source === school.id && (p.signedTo || p.released || portal.schoolId === school.id)) || p.offered || p.targeted);
  if (portal.closed) return `<section class="card"><h2>Portal results</h2>
    ${news.length ? `<ul class="list">${news.map(p => `<li><strong>${esc(p.name)}</strong> · ${p.pos} ·
      ${p.signedTo ? 'Signed with ' + esc(teamName(p.signedTo)) : p.released ? 'Released' :
        p.source === portal.schoolId && !p.returned ? 'Left program · No scholarship available' : 'Stayed at ' + esc(teamName(p.source))}</li>`).join('')}</ul>`
    : '<p>No moves involved your school.</p>'}<div class="actions">${go('Career', 'Review Offseason')}${manageScholarships()}</div></section>`;
  const outgoing = portal.players.filter(p => p.source === school.id);
  return `<div class="heading"><div><h2>Portal week ${portal.week} of ${PORTAL_WEEKS}</h2>
    <p>${portal.hours} hours · ${scholarshipLabel(open)}</p></div>
    <div class="controls">${manageScholarships()}
      ${button(portal.week === PORTAL_WEEKS ? 'Close Portal &amp; Resolve Offers' : 'Sim Portal Week', 'portal-advance', '', 'primary')}</div></div>
    ${outgoing.length ? `<details class="card recruit-needs"><summary>Outgoing players (${outgoing.length})</summary>
      <ul class="list">${outgoing.map(p => `<li><strong>${esc(p.name)}</strong> · ${p.pos} ·
        ${p.signedTo ? 'Signed with ' + esc(teamName(p.signedTo)) : p.released ? 'Released' : 'In the portal · Scholarship freed'}</li>`).join('')}</ul>
      <p class="muted small">An unsigned player can return at closing if a spot is still open.</p></details>` : ''}
    ${recruitNeedsPanel(school)}${recruitFilters()}<div id="recruit-results">${recruitRows(true)}</div>`;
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

function recruitRows(portal = false) {
  const query = recruitSearch.trim().toLowerCase();
  const pool = portal ? state.portal.players : state.recruits;
  const available = portal ? portalAvailable : recruitAvailable;
  const matches = pool.filter(r => !r.signedTo && !r.committedTo && (!portal || r.source !== state.coach.schoolId) &&
    (showUninterested || available(state, r)) && (!recruitPosition || r.pos === recruitPosition) &&
    (!recruitFilter || r[recruitFilter]) && r.name.toLowerCase().includes(query));
  return `<p class="muted">${matches.length} matching prospects${matches.length > 30 ? ' · first 30 shown' : ''}</p>
    <div class="recruit-grid">${matches.slice(0, 30).map(r => `<article class="card"><h3>${esc(r.name)}</h3>
      <p>${r.pos} · <span class="rank-stars">${'★'.repeat(r.stars)}</span> · #${r.rank}${portal ? ' · ' + esc(teamName(r.source)) : ''}</p>
      <p>${r.scout >= 70 ? r.overall + ' OVR · ' : ''}${r.scout === 100 ? recruitVerdict(r) + ' · ' : ''}
        ${r.offered ? 'Offered' : r.targeted ? 'Target' : !available(state, r) ? 'Outside your recruiting reach' :
          openRecruitment(r) && r.stars >= 3 ? 'Open Recruitment' : r.interest + ' interest'}</p>
      ${button('Scout Card', portal ? 'portal-recruit' : 'recruit', r.id, '', !available(state, r))}</article>`).join('')}</div>`;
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
          return `<li class="row"><div><strong>${seasonLabel(y.year)} · ${y.wins}–${y.losses}</strong>
            ${titles.length ? `<p>${titles.join(' · ')}</p>` : ''}
            ${y.prestige ? `<p class="muted small">Prestige ${y.prestige}${coached ? ' · Coach ' + esc(state.coach.name) : ''}</p>` : ''}</div>
            ${button('Season Roster', 'season-roster', school.id + '|' + y.year)}</li>`;
        }).join('')}</ul>` : '<p>Your dynasty has yet to complete a season.</p>'}</section>
    </div>`;
}

function career() {
  const school = current();
  const off = state.phase === 'offseason';
  const years = state.coach.seasons.slice().reverse();
  const progress = coachProgress(state.coach);
  const legacy = coachingStandings(state).find(row => row.id === USER_COACH);
  return `<div class="heading"><div><h2>Coaching Career</h2><p>Coach ${esc(state.coach.name)} · ${esc(school.name)} head coach</p></div>
    ${button('New Career', 'view', 'New Career')}</div>
    <div class="stack">
      <section class="card"><h2>Career ladder</h2><p><strong>${TIERS[careerTier(state)]}</strong> · Highest eligible job tier</p>
        <p>${esc(nextCareerGoal(state))}</p><div class="actions">${go('Coach Skills', 'Coach Skills · Level ' + coachLevel(progress))}
          ${go('Hall of Fame', 'Hall of Fame · #' + legacy.rank)}</div></section>
      ${off ? `<section class="card"><h2>Offseason jobs</h2>
        ${state.offers.length ? `<ul class="list">${state.offers.map(id => { const t = state.teams[id];
          return `<li class="row"><div><strong>${esc(t.name)}</strong><br><small>${TIERS[t.tier]} · ${esc(t.conference)} · ${record(t)} last season</small></div>
            ${button('Accept Job', 'next', t.id, '', Boolean(state.portal && !state.portal.closed))}</li>`;
        }).join('')}</ul>` : '<p>No outside offers this offseason.</p>'}
        <div class="actions">${button('Stay &amp; Start Next Season', 'next', school.id, 'primary', Boolean(state.portal && !state.portal.closed))}
          ${go('Recruiting', 'Signing Class')}${button('Transfer Portal', 'show-portal')}</div></section>` : ''}
      <section class="card"><h2>Coaching Résumé</h2>
        ${years.length ? `<ul class="list">${years.map(y => `<li><strong>${seasonLabel(y.year)} · ${esc(y.name)}</strong>
          <p>${y.wins}–${y.losses} · Division ${y.division}${y.conferenceTitle ? ' · Conference champion' : ''}${y.nationalBid ? ' · ' + y.nationalWins + ' national tournament wins' : ''}
          ${y.champion ? ' · National champion' : ''}</p></li>`).join('')}</ul>` : '<p>Your first season is in progress.</p>'}</section>
      ${state.history.length ? `<section class="card"><h2>National honors</h2><ul class="list">${state.history.slice().reverse().map(year => `<li><strong>${seasonLabel(year.year)}</strong>
        ${['I', 'II'].map(d => `<p>Division ${d} champion · ${esc(year.champions[d])}${year.honors[d] ? '<br>Player of the Year · ' + esc(year.honors[d].name) + ' (' + esc(year.honors[d].school) + ')' : ''}</p>`).join('')}</li>`).join('')}</ul></section>` : ''}
    </div>`;
}

function hallOfFame() {
  const tabs = { legacy: 'Coach Hall of Fame', coaches: 'Coaching Records', players: 'Player Records' };
  const division = `<label>Division<select aria-label="Record division" data-choice="record-division">
    ${[['', 'All divisions'], ['I', 'Division I'], ['II', 'Division II']].map(([id, label]) =>
      `<option value="${id}" ${recordDivision === id ? 'selected' : ''}>${label}</option>`).join('')}</select></label>`;
  return `<div class="heading"><div><h2>Hall of Fame</h2><p>Coaching legacies and the dynasty record book</p></div></div>
    <div class="controls board-tabs" aria-label="Hall of Fame views">${Object.entries(tabs).map(([id, label]) =>
      `<button data-action="hall-panel" data-id="${id}" aria-pressed="${hallPanel === id}">${label}</button>`).join('')}</div>
    ${hallPanel === 'legacy' ? legacyBoard() : hallPanel === 'coaches' ? coachRecordBook(division) : playerRecordBook(division)}`;
}

function legacyBoard() {
  const all = coachingStandings(state);
  const own = all.find(row => row.id === USER_COACH);
  const next = all[own.rank - 2];
  const gap = next ? next.score - own.score + 1 : 0;
  const previous = state.year > firstDynastyYear(state) ? coachingStandings(state, { through: state.year - 1 }) : [];
  const previousRank = previous.find(row => row.id === USER_COACH)?.rank ?? own.rank;
  const movement = previousRank - own.rank;
  const passed = previous.filter(row => row.legendary && row.rank < previousRank &&
    all.find(now => now.id === row.id).rank > own.rank);
  const shown = activeCoachesOnly ? all.filter(row => row.current) : all;
  const leading = shown.slice(0, 15);
  if (!leading.includes(own)) leading.push(own);
  const remaining = shown.filter(row => !leading.includes(row));
  return `<div class="stack"><section class="card"><h3>Your all-time rank · #${own.rank}</h3>
    <p>${own.score.toLocaleString()} legacy points${movement ? ' · ' + (movement > 0 ? 'Up ' : 'Down ') + Math.abs(movement) + ' this season' : ''}</p>
    <p class="muted small">${next ? gap.toLocaleString() + (gap === 1 ? ' point' : ' points') + ' to pass ' + esc(next.name) : 'You lead the all-time leaderboard.'}</p>
    ${passed.length ? `<p>Passed ${passed.map(row => esc(row.name)).join(', ')} this season.</p>` : ''}</section>
    <label class="check-choice"><input type="checkbox" data-choice="active-coaches" ${activeCoachesOnly ? 'checked' : ''}> Active coaches only</label>
    ${legacyTable(leading)}
    ${remaining.length ? `<details class="card"><summary>More coaches (${remaining.length})</summary>${legacyTable(remaining)}</details>` : ''}
    <details class="card"><summary>How legacy points work</summary>
    <p>Career wins, national titles, conference titles and national tournament wins earn points. Coaching more seasons increases their value. Division I results carry more weight.</p>
    <p>Historical coaches keep fixed scores based on their published wins, national titles and seasons. Their ranks change when a coach earns more points.</p></details></div>`;
}

function coachName(row) {
  return `${esc(row.name)}<br><small class="muted">${[row.school, row.status].filter(Boolean).map(esc).join(' · ')}
    ${row.source ? ` · <a href="${row.source}" target="_blank" rel="noopener">Source</a>` : ''}</small>`;
}

function legacyTable(rows) {
  return `<div class="table-wrap record-table"><table aria-label="Coaching Hall of Fame rankings">
    <thead><tr><th scope="col">Rank</th><th scope="col">Coach</th><th scope="col">W–L</th><th scope="col">Titles</th><th scope="col">Points</th></tr></thead>
    <tbody>${rows.map(row => `<tr${row.id === USER_COACH ? ' class="our-row"' : ''}><td>${row.rank}</td><th scope="row">${coachName(row)}</th>
      <td>${row.wins}–${row.losses}</td><td>${row.titles}</td><td>${row.score.toLocaleString()}</td></tr>`).join('')}</tbody></table></div>`;
}

function recordOptions(options, selected) {
  return Object.entries(options).map(([key, label]) =>
    `<option value="${key}" ${selected === key ? 'selected' : ''}>${label}</option>`).join('');
}

function coachRecordBook(division) {
  const ranks = coachingStandings(state, { division: recordDivision });
  const rows = coachingRecords(ranks, coachRecordStat);
  const shown = rows.slice(0, 20);
  const own = rows.findIndex(row => row.id === USER_COACH);
  if (own >= shown.length) shown.push(rows[own]);
  const historical = ['wins', 'titles'].includes(coachRecordStat);
  return `<div class="controls">${division}<label>Record<select aria-label="Coaching record" data-choice="coach-record-stat">
    ${recordOptions(COACH_RECORDS, coachRecordStat)}</select></label></div>
    <p class="muted small record-note">${historical ? 'Selected historical legends and every coach in this dynasty.' : 'Records from games played in this dynasty.'}</p>
    ${shown.length ? `<div class="table-wrap record-table"><table aria-label="Coaching records">
    <thead><tr><th>Rank</th><th>Coach</th><th>${COACH_RECORDS[coachRecordStat]}</th></tr></thead><tbody>
    ${shown.map((row, i) => `<tr${row.id === USER_COACH ? ' class="our-row"' : ''}><td>${i < 20 ? i + 1 : own + 1}</td>
      <th scope="row">${coachName(row)}${coachRecordStat === 'bestSeason' ? `<br><small>${seasonLabel(row.bestYear)} · ${esc(row.bestSchool)}</small>` : ''}</th>
      <td>${row[coachRecordStat].toLocaleString()}</td></tr>`).join('')}</tbody></table></div>`
      : '<section class="card"><p>There are no results yet for this record.</p></section>'}`;
}

function playerRecordBook(division) {
  const rows = playerRecords(state, { division: recordDivision, span: playerRecordSpan, stat: playerRecordStat });
  const span = { career: 'Career', season: 'Single season', game: 'Single game' };
  return `<div class="controls">${division}<label>Time span<select aria-label="Player record time span" data-choice="player-record-span">
    ${recordOptions(span, playerRecordSpan)}</select></label><label>Stat<select aria-label="Player record stat" data-choice="player-record-stat">
    ${recordOptions(PLAYER_RECORDS, playerRecordStat)}</select></label></div>
    <p class="muted small record-note">${playerRecordSpan === 'game' ? 'Single-game records use saved game highs and available box scores.'
      : 'All archived and current-season stats in this dynasty.'}</p>
    ${rows.length ? `<div class="table-wrap record-table"><table aria-label="Player records">
    <thead><tr><th>Rank</th><th>Player</th><th>${PLAYER_RECORDS[playerRecordStat]}</th><th>Season</th></tr></thead><tbody>
    ${rows.slice(0, 25).map((row, index) => `<tr><td>${index + 1}</td><th scope="row">
      ${button(esc(row.name), 'player', row.id, 'record-player')}
      <small class="muted">${[...row.schools].map(esc).join(' / ')}${row.opponent ? ' vs. ' + esc(teamName(row.opponent)) : ''}</small></th>
      <td>${row.value.toLocaleString()}</td><td>${row.from === row.year ? seasonLabel(row.year) : row.from + '–' + (row.year + 1)}</td></tr>`).join('')}
    </tbody></table></div>` : '<section class="card"><p>Play games to start filling this record book.</p></section>'}`;
}

function openDialog(title, content) {
  dialog.innerHTML = `<div class="heading"><h2 id="dialog-title" tabindex="-1">${esc(title)}</h2>${button('Close', 'close')}</div>${content}`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

function openScholarships(releasedName = '') {
  if (state.phase !== 'offseason') return;
  const school = current();
  const { returning, incoming, open } = offseasonRoster(school, state.portal);
  const sorted = returning.slice().sort((a, b) => a.overall - b.overall || a.name.localeCompare(b.name));
  openDialog('Manage Scholarships', `<p><strong>${scholarshipLabel(open)}</strong> for ${esc(school.name)}</p>
    <p class="muted small">${returning.length} returning · ${school.signingClass.length} high school signees · ${incoming.length} incoming transfers</p>
    ${releasedName ? `<p class="callout" role="status">${esc(releasedName)} was released. ${scholarshipLabel(open)}.</p>` : ''}
    <p class="scholarship-note">Cut a returning player to free their scholarship. Their past stats stay in Program History.</p>
    ${sorted.length ? `<ul class="list">${sorted.map(p => `<li class="row"><div><strong>${esc(p.name)}</strong>
      <p class="muted small">${p.pos} · Year ${p.year} · ${p.overall} OVR · ${perGame(p, 'minutes')} MPG</p></div>
      ${button('Cut', 'confirm-cut', p.id, 'cut-button')}</li>`).join('')}</ul>` : '<p class="muted">There are no returning players to cut.</p>'}`);
  dialog.querySelector('#dialog-title').focus();
}

function confirmPlayerCut(id) {
  if (state.phase !== 'offseason') return;
  const p = offseasonRoster(current(), state.portal).returning.find(player => player.id === id);
  if (!p) return;
  openDialog('Cut ' + p.name + '?', `<p>${esc(p.name)} will leave your roster. Their scholarship opens immediately.</p>
    <div class="actions">${button('Cancel', 'manage-scholarships')}${button('Confirm Cut', 'release-player', id, 'cut-button')}</div>`);
  dialog.querySelector('#dialog-title').focus();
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
  const profile = playerCareer(state, id);
  if (!profile) return;
  const { player: p, school, seasons, totals, high, story } = profile;
  openDialog(p.name, `<p>${p.pos} · ${esc(school.name)}${p.year ? ' · Year ' + p.year : ''}${p.overall ? ' · ' + p.overall + ' OVR' : ''}${p.potential ? ' · ' + p.potential + ' Potential' : ''}</p>
    <div class="profile-metrics">${metric('Career points', totals.points)}${metric('Rebounds', totals.rebounds)}
      ${metric('Assists', totals.assists)}${metric('Game high', high || '—')}</div>
    <h3>Season-by-season</h3><div class="table-wrap profile-table">
      <table aria-label="Player career stats"><thead><tr><th>Season</th><th>School</th><th>OVR</th><th>G</th><th>Starts</th><th>PPG</th><th>RPG</th><th>APG</th>
        <th>SPG</th><th>BPG</th><th>FG%</th><th>3P%</th><th>FT%</th></tr></thead><tbody>
        ${[...seasons, { stats: { ...totals, starts: seasons.every(row => Number.isFinite(row.stats.starts)) ? totals.starts : null } }].map(row => `<tr><th scope="row">${row.season ? seasonLabel(row.season) : 'Career'}</th>
          <td>${esc(row.school?.name || 'Total')}</td><td>${row.overall || '—'}</td><td>${row.stats.games}</td><td>${row.stats.starts ?? '—'}</td>
          ${['points', 'rebounds', 'assists', 'steals', 'blocks'].map(key => '<td>' + perGame(row, key) + '</td>').join('')}
          <td>${shotPercent(row.stats.fgm, row.stats.fga)}</td><td>${shotPercent(row.stats.threes, row.stats.threeAtt)}</td>
          <td>${shotPercent(row.stats.ftm, row.stats.fta)}</td></tr>`).join('')}</tbody></table></div>
    <h3>Career story</h3><ul class="list">${story.map(event => `<li><strong>${seasonLabel(event.season)}</strong> · ${esc(event.detail)}</li>`).join('')}</ul>
    ${p.ratings ? `<details class="card"><summary>Skill ratings</summary><dl class="rating-line">${Object.entries(p.ratings).map(([skill, rating]) =>
      `<dt>${capitalize(skill)}</dt><dd><strong>${rating}</strong></dd>`).join('')}</dl></details>` : ''}`);
}

function openRecruit(id, portal = false) {
  const pool = portal ? state.portal?.players || [] : state.recruits;
  const p = pool.find(recruit => recruit.id === id);
  if (!p || !(portal ? portalAvailable(state, p) : recruitAvailable(state, p))) return;
  const school = current();
  const fit = schoolFit(school, p, state);
  const hours = portal ? state.portal.hours : state.hours;
  const slot = portal ? 'portal:' + state.portal.week : state.phase + ':' + (state.phase === 'regular' ? state.week : state.round);
  const cost = recruitingCost(state, p, 'scout');
  const reveal = revealedPriorities(p);
  const grades = [...reveal, ...Object.keys(RECRUIT_PRIORITIES).filter(key => !reveal.includes(key))];
  const activeOffers = pool.filter(r => r.offered && (portal ? portalAvailable(state, r) : recruitAvailable(state, r))).length;
  const openings = portal ? portalRoom(school, state.portal) : remainingScholarships(state);
  const competitors = p.competition?.filter(bid => bid.schoolId !== school.id).sort((a, b) => b.interest - a.interest).slice(0, 3);
  const action = key => portal ? 'portal-' + key : key;
  openDialog(p.name, `<p>${p.pos} · <span class="rank-stars">${'★'.repeat(p.stars)}</span> ·
      ${portal ? 'Portal #' + p.rank + ' · ' + esc(teamName(p.source)) + ' · ' + (4 - p.year) + ' seasons left' : 'National #' + p.rank}</p>
    <p>${p.scout}% scouted · ${p.interest} interest${p.scout >= 70 ? ' · ' + p.overall + ' OVR' : ''}
      ${p.scout === 100 ? ' · ' + p.potential + ' Potential · <strong>' + recruitVerdict(p) + '</strong>' : ''}</p>
    ${p.scout >= 35 && competitors?.length ? `<p class="muted small">Other schools · ${competitors.map(bid => esc(teamName(bid.schoolId))).join(' · ')}</p>` : ''}
    <dl class="rating-line">${Object.entries(p.ratings).map(([skill, rating], index) =>
      `<dt>${capitalize(skill)}</dt><dd>${index < revealedRatingCount(p.scout) ? rating : '—'}</dd>`).join('')}</dl>
    <div class="actions">
      ${button('Scout · ' + cost + 'h', action('scout'), id, '', hours < cost || p.scout === 100)}
      ${button('Contact · 20h', action('contact'), id, '', hours < RECRUIT_COSTS.contact)}
      ${button(p.targeted ? 'Remove Target' : 'Add Target', action('target'), id)}
      ${button(p.offered ? 'Withdraw Offer' : 'Offer Scholarship', action('offer'), id, '',
        !p.offered && (activeOffers >= openings + 2 || (portal && !openings)))}
    </div>
    <details class="card recruit-fit" ${reveal.length ? 'open' : ''}><summary>School Fit</summary>
      <dl class="rating-line">${[0, 1, 2].map(index => `<dt>Priority ${index + 1}${reveal[index] ? ' · ' + RECRUIT_PRIORITIES[reveal[index]] : ''}</dt>
        <dd>${reveal[index] ? letter(fit[reveal[index]]) : 'Unknown'}</dd>`).join('')}</dl>
      ${p.pitchReport ? `<p role="status">Last pitch · ${RECRUIT_PRIORITIES[p.pitchReport.key]} (${p.pitchReport.grade}) ·
        +${p.pitchReport.influence} interest · +${p.pitchReport.bonus} priority bonus</p>` : ''}
      ${reveal.length ? `<div class="actions"><label>School grade to pitch<select id="pitch-grade" aria-label="School grade to pitch">
        ${grades.map(key => {
          const bonus = pitchDetails(state, school, p, key, fit).bonus;
          return `<option value="${key}" ${p.pitchReport?.key === key ? 'selected' : ''}>
            ${RECRUIT_PRIORITIES[key]} · ${letter(fit[key])}${bonus ? ' · +' + bonus + ' bonus' : ''}</option>`;
        }).join('')}</select></label>${button(p.lastPitch === slot ? 'Pitched this round' : 'Pitch School Grade · 25h',
          action('pitch'), id, '', hours < RECRUIT_COSTS.pitch || p.lastPitch === slot)}</div>`
        : '<p class="muted small">Scout to reveal priorities and unlock school grade pitches.</p>'}
    </details>`);
}

const revealedRatingCount = progress => progress >= 100 ? 5 : progress >= 70 ? 4 : progress >= 35 ? 2 : 0;

document.addEventListener('click', event => {
  const control = event.target.closest('button[data-action]');
  if (!control || control.disabled) return;
  const { action, id, step } = control.dataset;
  if (action === 'view') return selectView(id);
  if (!state) return;
  if (action === 'close') return dialog.close();
  if (action === 'box') return openBox(id);
  if (action === 'player') return openPlayer(id);
  if (action === 'manage-scholarships') return openScholarships();
  if (action === 'confirm-cut') return confirmPlayerCut(id);
  if (action === 'release-player') {
    const name = current().roster.find(p => p.id === id)?.name;
    if (releasePlayer(state, id)) {
      persist();
      render();
      openScholarships(name);
    }
    return;
  }
  if (action === 'hall-panel') {
    hallPanel = id;
    render();
    return;
  }
  if (action === 'season-roster') {
    const [school, year] = id.split('|');
    rosterSchool = school;
    rosterYear = Number(year);
    return selectView('Roster');
  }
  if (action === 'recruit') return openRecruit(id);
  if (action === 'portal-recruit') return openRecruit(id, true);
  if (action === 'skill-buy') {
    const [tree, group] = id.split('|');
    if (upgradeCoach(state.coach, tree, group)) {
      openSkillTree = tree;
      persist();
      render();
    }
    return;
  }
  if (action === 'skills-max' && maxArcadeSkills(state.coach)) {
    persist();
    render();
    return;
  }
  if (action === 'training-remove' && removeTraining(state, id)) {
    persist();
    render();
    return;
  }
  if (action === 'show-portal') {
    recruitBoard = 'portal';
    return selectView('Recruiting');
  }
  if ((action === 'portal-open' && openPortal(state)) || (action === 'portal-advance' && advancePortal(state))) {
    persist();
    render();
    return;
  }
  if (action === 'show-class-rankings') {
    recruitBoard = 'rankings';
    return selectView('Recruiting');
  }
  if (action === 'recruit-board') {
    recruitBoard = id;
    recruitPosition = recruitSearch = '';
    recruitFilter = '';
    showUninterested = false;
    render();
    return;
  }
  if (action === 'recruit-need') {
    recruitPosition = id;
    recruitSearch = '';
    recruitFilter = '';
    render();
    document.querySelector('[data-choice="recruit-position"]').focus({ preventScroll: true });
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
  if (action === 'filter-prospects') {
    recruitFilter = recruitFilter === id ? '' : id;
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
    recruitFilter = '';
    showUninterested = false;
    persist();
    selectView('Office');
    return;
  }
  const portal = action.startsWith('portal-');
  const recruitingAction = portal ? action.slice(7) : action;
  if (Object.hasOwn(RECRUIT_COSTS, recruitingAction) || ['offer', 'target'].includes(recruitingAction)) {
    const perform = portal ? portalAction : recruitAction;
    if (perform(state, id, recruitingAction, document.getElementById('pitch-grade')?.value)) {
      persist();
      render();
      openRecruit(id, portal);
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
  if (choice === 'auto-training' && setAutoTraining(state, event.target.checked)) persist();
  if (choice === 'show-uninterested') showUninterested = event.target.checked;
  if (choice === 'recruit-position') recruitPosition = value;
  if (choice === 'roster-year') rosterYear = Number(value);
  if (choice === 'signing-year') signingYear = Number(value);
  if (choice === 'history-school') historySchool = value;
  if (choice === 'active-coaches') activeCoachesOnly = event.target.checked;
  if (choice === 'record-division') recordDivision = value;
  if (choice === 'coach-record-stat') coachRecordStat = value;
  if (choice === 'player-record-span') playerRecordSpan = value;
  if (choice === 'player-record-stat') playerRecordStat = value;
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
  document.getElementById('recruit-results').innerHTML = recruitRows(recruitBoard === 'portal');
});

document.addEventListener('submit', event => {
  if (event.target.matches('.training-form')) {
    event.preventDefault();
    const form = event.target;
    const fields = new FormData(form);
    if (setTraining(state, fields.get('player'), form.dataset.group, fields.get('focus'))) {
      persist();
      render();
    } else {
      form.querySelector('[role="status"]').textContent = 'Choose a new focus or free a manually managed slot.';
    }
    return;
  }
  if (event.target.id !== 'career-form') return;
  event.preventDefault();
  if (state && !window.confirm('Replace your saved basketball career?')) return;
  const fields = new FormData(event.target);
  try {
    state = createCareer({ coach: fields.get('coach'), schoolId: fields.get('school'), mode: fields.get('mode') });
    rosterYear = null;
    rankingDivision = rankingConference = bracketChoice = recruitPosition = recruitSearch = recruitBoard = historySchool = '';
    signingYear = null;
    recruitFilter = '';
    showUninterested = false;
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
  if (state && upgradeOpenPortal(state)) persist();
} catch {
  saveStatus.textContent = 'Storage unavailable';
}
render();
if (state?.courtside) openCourtside();
