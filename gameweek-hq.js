/* Weekly scouting and game plans. The report and simulator share the same matchup grades. */

const WEEK_PLAY_STYLES = {
  default: 'Staff default', sim: 'Sim', moments: 'Key Moments', sideline: 'Sideline'
};
const WEEK_TEMPO = { Slow: -1, Balanced: 0, Fast: 1 };
const WEEK_RISK = { Conservative: -1, Balanced: 0, Aggressive: 1 };
const weekClamp = (value, min, max) => Math.max(min, Math.min(max, value));

function weekGamePlan(school, unit) {
  const staff = user();
  if (staff?.teamId !== school.id || (staff.role !== 'HC' && staff.role !== unit)) return null;
  const plan = staff.gamePlan;
  if (!plan) return null;
  return {
    runPass: Number.isFinite(plan.runPass) ? weekClamp(plan.runPass, 0, 100) : 50,
    tempo: Object.hasOwn(WEEK_TEMPO, plan.tempo) ? WEEK_TEMPO[plan.tempo] : 0,
    aggression: Object.hasOwn(WEEK_RISK, plan.aggression) ? WEEK_RISK[plan.aggression] : 0,
    blitz: Number.isFinite(plan.blitz) ? weekClamp(plan.blitz, 0, 100) : 40,
    coverage: ['Man', 'Zone'].includes(plan.coverage) ? plan.coverage : 'Balanced'
  };
}

function weeklyRosterGrades(school) {
  const starters = playerStatLineup(school);
  const group = (positions, skill) => {
    const players = positions.flatMap(pos => (starters[pos] || []).slice(0, STAT_STARTERS[pos]));
    return players.length ? players.reduce((total, player) => total + scoutingAttribute(player, skill), 0) / players.length : 55;
  };
  const line = ['OT', 'OG', 'C', 'TE'];
  const front = ['DE', 'DT', 'OLB', 'MLB'];
  const backs = ['CB', 'FS', 'SS'];
  return {
    runOffense: .55 * group(line, 'Run block') + .45 * group(['HB'], 'Vision'),
    passOffense: .38 * group(line, 'Pass block') + .34 * group(['QB'], 'Short accuracy') + .28 * group(['WR'], 'Route running'),
    passBlock: group(line, 'Pass block'),
    runDefense: group(front, 'Block shedding'),
    rush: group(front, 'Pass rush'),
    man: group(backs, 'Man coverage'),
    zone: group(backs, 'Zone coverage')
  };
}

function weeklyFilm(schoolId) {
  const games = officeSeasonGames().filter(game => game.week < S.week && (game.a === schoolId || game.b === schoolId))
    .sort((a, b) => b.week - a.week).slice(0, 3);
  const totals = { rush: 0, pass: 0, allowedRush: 0, allowedPass: 0,
    allowedRushYards: 0, allowedPassYards: 0, games: 0 };
  for (const game of games) {
    const side = Number(game.b === schoolId);
    const us = game.boxScore?.[side];
    const them = game.boxScore?.[1 - side];
    const fields = [us?.rushAtt, us?.passAtt, them?.rushAtt, them?.passAtt, them?.rushYards, them?.passYards];
    if (!fields.every(Number.isFinite)) continue;
    totals.rush += us.rushAtt;
    totals.pass += us.passAtt;
    totals.allowedRush += them.rushAtt;
    totals.allowedPass += them.passAtt;
    totals.allowedRushYards += them.rushYards;
    totals.allowedPassYards += them.passYards;
    totals.games++;
  }
  return {
    games: totals.games,
    passShare: totals.pass / Math.max(1, totals.rush + totals.pass),
    allowedPerRush: totals.allowedRush ? totals.allowedRushYards / totals.allowedRush : null,
    allowedPerPass: totals.allowedPass ? totals.allowedPassYards / totals.allowedPass : null
  };
}

function weeklyMatchupProfile(offense, offenseGrades, defenseGrades, offenseFilm, defenseFilm) {
  const scheme = c(offense.oc)?.scheme;
  const passShare = offenseFilm.games ? offenseFilm.passShare : 1 - (STAT_RUN_RATE[scheme] ?? .5);
  const runEdge = offenseGrades.runOffense - defenseGrades.runDefense +
    (defenseFilm.allowedPerRush === null ? 0 : weekClamp((defenseFilm.allowedPerRush - 4.5) * 2, -4, 4));
  const passEdge = offenseGrades.passOffense - (.65 * (defenseGrades.man + defenseGrades.zone) / 2 + .35 * defenseGrades.rush) +
    (defenseFilm.allowedPerPass === null ? 0 : weekClamp((defenseFilm.allowedPerPass - 6.5) * 2, -4, 4));
  return {
    runEdge, passEdge, passShare,
    blitzFit: (defenseGrades.rush - offenseGrades.passBlock) * .22 + (passShare - .5) * 10 - .5,
    coverageFit: (defenseGrades.man - defenseGrades.zone) * .16
  };
}

function weeklyTactics(offense, defense) {
  const attack = weekGamePlan(offense, 'OC');
  const cover = weekGamePlan(defense, 'DC');
  const opposingTempo = weekGamePlan(defense, 'OC')?.tempo ?? 0;
  if (!attack && !cover) return { points: opposingTempo * 1.35, variance: 1, edge: 0, sacks: 0 };
  const profile = weeklyMatchupProfile(offense, weeklyRosterGrades(offense), weeklyRosterGrades(defense),
    weeklyFilm(offense.id), weeklyFilm(defense.id));

  const approach = attack ? (attack.runPass - 50) / 50 * weekClamp((profile.runEdge - profile.passEdge) * .36, -4, 4) : 0;
  const blitz = cover ? (cover.blitz - 40) / 60 : 0;
  const coverage = cover?.coverage === 'Man' ? 1 : cover?.coverage === 'Zone' ? -1 : 0;
  const disruption = blitz * weekClamp(profile.blitzFit, -4.2, 4.2) + coverage * weekClamp(profile.coverageFit, -2, 2);
  const tempo = (attack?.tempo ?? 0) + opposingTempo;
  const edge = approach - disruption;
  return { points: edge + tempo * 1.35, variance: 1 + (attack?.aggression ?? 0) * .17 + blitz * .07,
    edge, sacks: blitz * weekClamp(profile.blitzFit * .44, -.8, 1.15) };
}

function weeklyScouting(game, school) {
  const opponent = S.teams[game.a === school.id ? game.b : game.a];
  const ours = weeklyRosterGrades(school);
  const theirs = weeklyRosterGrades(opponent);
  const film = weeklyFilm(opponent.id);
  const ownFilm = weeklyFilm(school.id);
  const attack = weeklyMatchupProfile(school, ours, theirs, ownFilm, film);
  const defense = weeklyMatchupProfile(opponent, theirs, ours, film, ownFilm);
  const ground = attack.runEdge - attack.passEdge;
  const airShare = Math.round(defense.passShare * 100);
  const offenseNote = ground > 3 ? 'Lean on the run. Your run blocking and backs have the better matchup against their front.'
    : ground < -3 ? 'Lean toward the pass. Your passing unit has the better matchup against their coverage and rush.'
      : 'Stay balanced. The run and pass matchups grade close together.';
  const heat = defense.blitzFit > 1.5 ? 'Mix in more blitzes. Your pass rush has an opening against their protection.'
    : defense.blitzFit < -1 ? 'Blitz less often. Their protection or run tendency makes extra pressure a gamble.'
      : 'Vary your pressure. The matchup gives neither side a clear edge.';
  const coverage = Math.abs(defense.coverageFit) > .6
    ? 'Your secondary grades better in ' + (defense.coverageFit > 0 ? 'man coverage.' : 'zone coverage.')
    : '';
  return { opponent, film, airShare, offenseNote, defenseNote: [heat, coverage].filter(Boolean).join(' ') };
}

function weeklyUpcoming(school) {
  return S.week > 12 ? upcomingPostseasonGame(school.id)
    : S.games.find(g => !g.played && (g.a === school.id || g.b === school.id));
}

function setWeeklyPlayStyle(style, year, week) {
  if (!Object.hasOwn(WEEK_PLAY_STYLES, style) || year !== S.year || week !== S.week ||
      S.ended || currentOffseason() || currentSideline() || currentKeyCall()) return;
  const game = currentUserGame();
  if (!game) return;
  game.playStyle = style;
  save();
}

function officeMatchupMarkup(school, history) {
  const game = weeklyUpcoming(school);
  if (!game) return '';
  const { opponent, offenseNote, defenseNote } = weeklyScouting(game, school);
  const rank = history.at(-1)?.ranks.get(opponent.id)?.poll;
  const home = game.a === school.id;
  const reunion = formerCoordinatorMatchup(game);
  const context = game.stage
    ? (game.phase === 'conference' ? 'Conference championship' : game.phase) + ' · Week ' + game.week
    : home ? 'Home' : 'Away';
  const primary = user().role === 'DC' ? defenseNote : offenseNote;
  return `<p class="office-opponent"><strong>${game.stage || home ? 'vs.' : 'at'} ${rank ? '#' + rank + ' ' : ''}${esc(opponent.name)}</strong>
    <span>${opponent.wins}–${opponent.losses} · ${esc(context)}</span></p>
    ${reunion ? `<p class="gold">Coaching Tree Matchup · Former coordinator ${esc(reunion.staff.name)}
      ${coachingTreeProgramRecord(reunion.staff, reunion.opponent) ? ' · ' + coachingTreeProgramRecord(reunion.staff, reunion.opponent) + ' at ' + esc(reunion.opponent.name) : ''}</p>` : ''}
    ${game.rivalry ? `<p class="muted">${esc(game.rivalry)}</p>` : ''}
    <div class="weekly-scout"><p>${esc(primary)}</p><button onclick="openWeeklyScouting()">Scouting Report</button></div>
    ${game.week === S.week ? `<div class="weekly-play-actions">
      <button class="field-play-button" onclick="playOnField()" ${currentKeyCall() || currentSideline() || currentOffseason() ? 'disabled' : ''}>Play on the Field</button>
      <button type="button" onclick="openFieldSettings()">Quarter Length · ${formatFieldTime(normalizeFieldQuarterLength(S.fieldQuarterLength))}</button>
      <label class="weekly-mode">This game's mode
      <select onchange="setWeeklyPlayStyle(this.value,${S.year},${S.week})">
        ${Object.entries(WEEK_PLAY_STYLES).map(([mode, label]) =>
          `<option value="${mode}" ${(game.playStyle || 'default') === mode ? 'selected' : ''}>${label}</option>`).join('')}
      </select></label></div>` : ''}`;
}

function openWeeklyScouting() {
  const school = team();
  const game = weeklyUpcoming(school);
  const dialog = document.getElementById('modal');
  if (!game || dialog.open) return;
  const { opponent, film, airShare, offenseNote, defenseNote } = weeklyScouting(game, school);
  const rank = weeklyRankingHistory().at(-1)?.ranks.get(opponent.id);
  const notes = user().role === 'OC' ? [['On offense', offenseNote]] : user().role === 'DC'
    ? [['On defense', defenseNote]] : [['On offense', offenseNote], ['On defense', defenseNote]];
  const injured = school.roster.filter(p => p.injury && S.management?.depth?.[school.id + ':' + p.pos] === p.id &&
    (user().role === 'HC' || (user().role === 'OC' ? SD_OFFENSE : SD_DEFENSE).includes(p.pos)));
  const offenseScheme = c(opponent.oc)?.scheme;
  const defenseScheme = c(opponent.dc)?.scheme;
  const manage = () => dialog.close();
  dialog.innerHTML = `<div class="row office-heading"><h2>Scouting Report · ${esc(opponent.name)}</h2>
    <button data-scout-close>Close</button></div>
    <p>${esc(offenseScheme || 'Balanced')} offense · ${esc(defenseScheme || 'Balanced')} defense</p>
    ${rank ? `<p>${rank.ppg.toFixed(1)} scored per game (#${rank.offense}) · ${rank.papg.toFixed(1)} allowed (#${rank.defense})</p>` : ''}
    ${film.games ? `<p>Last ${film.games} ${film.games === 1 ? 'game' : 'games'} · ${airShare}% pass attempts ·
      ${film.allowedPerRush?.toFixed(1) ?? '—'} yards allowed per rush · ${film.allowedPerPass?.toFixed(1) ?? '—'} per pass</p>`
      : '<p class="muted">Early scouting is based on the lineups and schemes.</p>'}
    <ul class="weekly-report-list">${notes.map(([unit, note]) => `<li><strong>${unit}</strong> · ${esc(note)}</li>`).join('')}</ul>
    ${injured.length ? `<p>Unavailable starters · ${injured.map(p => esc(p.pos + ' ' + p.name)).join(', ')}</p>` : ''}
    <div class="row"><button onclick="document.getElementById('modal').close();sdGamePlan()">Adjust Game Plan</button>
      <button onclick="document.getElementById('modal').close();openDynastyScreen('Depth Chart')">Depth Chart</button></div>`;
  dialog.querySelector('[data-scout-close]').addEventListener('click', manage);
  dialog.showModal();
}
