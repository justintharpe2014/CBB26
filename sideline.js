const SIDELINE_SITUATIONS = [
  [1, '12:20', 15, 3, 4], [1, '5:09', 29, 4, 2],
  [2, '12:32', 30, 3, 7], [2, '6:47', 8, 3, 3], [2, '0:38', 21, 4, 6],
  [3, '12:14', 32, 3, 9], [3, '4:22', 12, 3, 2],
  [4, '11:04', 34, 4, 3], [4, '5:48', 28, 3, 8], [4, '0:12', 11, 4, 3]
];

function sidelineGame() {
  return S.ended || currentOffseason() ? null : currentUserGame();
}

function currentSideline() {
  const run = S.sideline;
  return run?.year === S.year && run.week === S.week && run.schoolId === team().id ? run : null;
}

function sidelineChance(value, min = 12, max = 94) {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function sidelineKickChance(spot, kicker) {
  return sidelineChance(92 + (kicker - 70) * .45 - Math.max(0, spot - 17) * 1.7, 25, 98);
}

function sidelineOptions(moment) {
  const { defense, edge, distance, look, down, spot, kicker } = moment;
  const make = (id, label, hint, chance, gain = 0) => ({ id, label, hint, chance: sidelineChance(chance), gain });
  if (defense) {
    const base = 42 + distance * 2 - edge;
    return [
      make('front', 'Run blitz', 'Attack the line', base + [19, -7, -12][look]),
      make('man', 'Man pressure', 'Challenge quick throws', base + [-9, 17, -4][look]),
      make('zone', 'Zone coverage', 'Protect against a deep pass', base + [-10, -3, 19][look])
    ];
  }

  const options = [
    make('run', 'Power run', 'Best against a light box', 78 - distance * 6 + edge + [-17, 1, 15][look], 5),
    make('quick', 'Quick pass', 'Get the ball out against pressure', 75 - distance * 3 + edge + [4, 16, -6][look], 9),
    make('deep', 'Deep shot', 'Big gain with turnover risk', 51 - distance + edge + [12, -5, -16][look], 23)
  ];
  if (down === 4) options.push({ id: 'kick', label: 'Kick field goal', hint: `${spot + 17}-yard attempt`, chance: sidelineKickChance(spot, kicker) });
  return options;
}

function sidelineMoments(game, ours) {
  const role = user().role;
  const teams = [S.teams[game.a], S.teams[game.b]];
  const edges = teams.map((school, index) => (unitStrength(school, 'OC') - unitStrength(teams[1 - index], 'DC')) * .95 +
    weeklyTactics(school, teams[1 - index]).edge * 1.4);
  const kickers = teams.map(school => Math.max(55, ...school.roster.filter(p => p.pos === 'K').map(p => p.ovr)));
  return SIDELINE_SITUATIONS.map(([quarter, clock, spot, down, distance], index) => {
    const defense = role === 'DC' || (role === 'HC' && (index + ours) % 2 === 1);
    const offense = defense ? 1 - ours : ours;
    const moment = {
      quarter, clock, spot, down, distance, offense, defense, edge: edges[offense], kicker: kickers[offense],
      look: rnd(0, 2), roll: rnd(0, 99), finish: rnd(0, 99), kickRoll: rnd(0, 99), extraYards: rnd(0, 4)
    };
    moment.options = sidelineOptions(moment);
    return moment;
  });
}

// Reserve scoring for featured drives and spread the rest of the sim across the game.
function sidelineBackground(game, moments) {
  const scoring = projectedGameScores(game).map((score, index) => {
    const featuredDrives = moments.filter(moment => moment.offense === index).length;
    const points = Math.max(0, Math.round(score - featuredDrives * 3.5));
    let touchdowns = Math.floor(points / 7);
    while (touchdowns && (points - touchdowns * 7) % 3 !== 0) touchdowns--;
    const fieldGoals = Math.round((points - touchdowns * 7) / 3);
    return [...Array(touchdowns).fill(7), ...Array(fieldGoals).fill(3)];
  });
  return moments.map((_, index) => scoring.map(events => {
    const start = Math.floor(index * events.length / moments.length);
    const end = Math.floor((index + 1) * events.length / moments.length);
    return events.slice(start, end).reduce((sum, points) => sum + points, 0);
  }));
}

function startSideline(year, week) {
  if (year !== S.year || week !== S.week || currentKeyCall()) return;
  if (currentSideline()) return showSideline();
  const game = sidelineGame();
  if (!game) return;
  const schoolId = team().id;
  const ours = Number(game.b === schoolId);
  const moments = sidelineMoments(game, ours);
  const background = sidelineBackground(game, moments);
  S.sideline = {
    year, week, schoolId, ours, a: game.a, b: game.b, phase: game.phase,
    moments, background, scores: [...background[0]], calls: [], overtimeWinner: rnd(0, 1)
  };
  save();
}

function sidelineOutcome(moment, option) {
  const { roll, defense, down, spot, distance, finish, kickRoll, kicker, edge, extraYards, look } = moment;
  if (option.id === 'kick') {
    return roll < option.chance ? { points: 3, result: 'Field goal is good.' } : { points: 0, result: 'Field goal missed.' };
  }

  const calledWell = roll < option.chance;
  const converted = defense ? !calledWell : calledWell;
  if (!defense && option.id === 'deep' && roll >= 92) return { points: 0, result: 'Pass intercepted.' };
  const baseGain = defense ? [5, 10, 19][look] : option.gain;
  const gained = Math.min(spot, converted ? Math.max(distance, baseGain + extraYards) : Math.min(distance - 1, extraYards));
  const remaining = spot - gained;
  const advanceText = converted ? `Offense gained ${gained} yards.` : `Defense held to ${gained} yards.`;
  if (remaining === 0) {
    const run = defense ? look === 0 : option.id === 'run';
    return { points: 7, touchdown: run ? 'run' : 'pass', result: `${advanceText} Touchdown.` };
  }
  if (!converted && down === 4) return { points: 0, result: `${advanceText} Turnover on downs.` };
  if (converted && finish < sidelineChance(76 - remaining * 1.6 + edge * .5, 18, 89)) {
    return { points: 7, result: `${advanceText} The drive ended in a touchdown.` };
  }
  if (remaining <= 36 && kickRoll < sidelineKickChance(remaining, kicker)) {
    return { points: 3, result: `${advanceText} The drive ended in a field goal.` };
  }
  return { points: 0, result: `${advanceText} The drive ended without points.` };
}

function applySidelinePlay(run, moment, option, auto) {
  const { points, result, touchdown } = sidelineOutcome(moment, option);
  run.scores[moment.offense] += points;
  run.calls.push({ quarter: moment.quarter, clock: moment.clock, defense: moment.defense, label: option.label, result, auto,
    offense: moment.offense, points, ...(touchdown ? { touchdown } : {}) });
  const next = run.background[run.calls.length];
  if (next) {
    run.scores[0] += next[0];
    run.scores[1] += next[1];
  } else if (run.scores[0] === run.scores[1]) {
    run.overtime = true;
    run.scores[run.overtimeWinner] += 3;
  }
}

function chooseSidelinePlay(index, optionIndex) {
  const run = currentSideline();
  if (!run || run.calls.length !== index || run.finishing) return;
  const moment = run.moments[index];
  const option = Number.isInteger(optionIndex) && moment?.options[optionIndex];
  if (!option) return;
  applySidelinePlay(run, moment, option, false);
  save();
}

function simRemainingSideline(index) {
  const run = currentSideline();
  if (!run || run.calls.length !== index || run.finishing) return;
  for (const moment of run.moments.slice(index)) {
    const option = moment.options.reduce((best, call) => {
      const value = option => option.chance * (option.id === 'kick' ? .62 : 1);
      return value(call) > value(best) ? call : best;
    });
    applySidelinePlay(run, moment, option, true);
  }
  save();
}

function sidelineRecap(calls) {
  return `<details><summary>Sideline recap · ${calls.length} plays</summary>
    <ol>${calls.map(call => `<li>Q${call.quarter} · ${esc(call.clock)} · ${call.defense ? 'Defense' : 'Offense'}
      · ${esc(call.label)}${call.auto ? ' (staff)' : ''}. ${esc(call.result)}</li>`).join('')}</ol></details>`;
}

function showSideline() {
  const run = currentSideline();
  if (!run || run.finishing) return;
  const dialog = document.getElementById('modal');
  const index = run.calls.length;
  const step = `${run.year}:${run.week}:${index}`;
  if (dialog.open && (!dialog.dataset.sidelineStep || dialog.dataset.sidelineStep === step)) return;
  const moment = run.moments[index];
  const last = run.calls.at(-1);
  const opponent = S.teams[run.ours ? run.a : run.b];
  const score = `${esc(team().name)} ${run.scores[run.ours]}–${run.scores[1 - run.ours]} ${esc(opponent.name)}`;
  const reads = moment?.defense ? ['Run look', 'Quick pass look', 'Deep pass look'] : ['Heavy box', 'Pressure look', 'Two safeties deep'];
  dialog.innerHTML = `<h2 id="sideline-title" tabindex="-1">${moment ? `Sideline · Play ${index + 1} of ${run.moments.length}` : 'Sideline Final'}</h2>
    <p><strong>${score}${run.overtime ? ' · OT' : ''}</strong></p>
    ${last ? `<p aria-live="polite"><strong>${esc(last.label)}</strong> · ${esc(last.result)}</p>` : ''}
    ${moment ? `<p>Q${moment.quarter} · ${esc(moment.clock)} · ${moment.down === 3 ? '3rd' : '4th'} &amp; ${moment.distance}
      · ${moment.defense ? 'Your' : 'Opponent’s'} ${moment.spot}</p>
      <p><strong>${moment.defense ? 'Defense' : 'Offense'}</strong> · ${reads[moment.look]}${moment.defense && moment.down === 4 ? ' · Offense going for it' : ''}</p>
      <div class="sideline-choices">${moment.options.map((option, choice) => `<button onclick="chooseSidelinePlay(${index}, ${choice})">
        <strong>${esc(option.label)}</strong><span>${option.chance}% ${option.id === 'kick' ? 'make' : moment.defense ? 'stop' : 'convert'}<br><small>${esc(option.hint)}</small></span>
      </button>`).join('')}</div>
      <button onclick="simRemainingSideline(${index})">Sim Remaining Plays</button>` :
      `<button onclick="finishSideline(${run.year}, ${run.week})">Finish Game</button>${sidelineRecap(run.calls)}`}`;
  dialog.dataset.sidelineStep = step;
  dialog.setAttribute('aria-labelledby', 'sideline-title');
  dialog.setAttribute('closedby', 'none');
  if (!dialog.open) {
    dialog.addEventListener('cancel', keepKeyCallOpen);
    dialog.addEventListener('keydown', keepKeyCallOpen);
    dialog.showModal();
  }
  dialog.scrollTop = 0;
  document.getElementById('sideline-title').focus({ preventScroll: true });
}

function finishSideline(year, week) {
  const run = currentSideline();
  if (!run || run.year !== year || run.week !== week || run.finishing || run.calls.length !== run.moments.length) return;
  const game = sidelineGame();
  if (!game || !isKeyCallGame(game, run)) return;
  run.finishing = true;
  const dialog = document.getElementById('modal');
  delete dialog.dataset.sidelineStep;
  dialog.removeAttribute('aria-labelledby');
  dialog.removeAttribute('closedby');
  dialog.removeEventListener('cancel', keepKeyCallOpen);
  dialog.removeEventListener('keydown', keepKeyCallOpen);
  dialog.close();
  advance(year, week, null);
}

function sidelineScores(game) {
  const run = currentSideline();
  if (!run?.finishing || !isKeyCallGame(game, run)) return null;
  game.sideline = { calls: run.calls, overtime: !!run.overtime };
  delete S.sideline;
  return run.scores;
}

const renderBeforeSideline = render;
render = function () {
  renderBeforeSideline();
  showSideline();
};
