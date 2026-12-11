function currentKeyCall() {
  const call = S.keyCall;
  return call?.year === S.year && call.week === S.week ? call : null;
}

function isKeyCallGame(game, call) {
  return game.a === call.a && game.b === call.b && game.phase === call.phase;
}

function currentUserGame() {
  const schoolId = team().id;
  const game = S.week <= 12
    ? S.games.find(g => g.week === S.week && !g.played && (g.a === schoolId || g.b === schoolId))
    : upcomingPostseasonGame(schoolId);
  return game?.week === S.week ? game : null;
}

function pauseForKeyCall() {
  const pending = currentKeyCall();
  if (pending) return !pending.choice;
  const school = team();
  const game = currentUserGame();
  if (!game || game.playStyle === 'sim' || game.playStyle === 'sideline') return false;
  if (game.playStyle !== 'moments' && (!user().gamePlan?.keyCalls ||
      !(game.rivalry || game.phase === 'conference' || game.phase?.startsWith('CFP') || formerCoordinatorMatchup(game)))) return false;

  const home = game.a === school.id;
  const opposition = S.teams[home ? game.b : game.a];
  const [a, b] = projectedGameScores(game);
  const margin = home ? a - b : b - a;
  const defense = user().role === 'DC' || (user().role === 'HC' && game.playStyle === 'moments' && margin > 0);
  const offense = defense ? opposition : school;
  const defenders = defense ? school : opposition;
  const leading = margin * (defense ? -1 : 1);
  const snapshot = {
    year: S.year, week: S.week, a: game.a, b: game.b, phase: game.phase, schoolId: school.id,
    scores: [a, b]
  };
  if (leading > 0 || leading < (defense || game.playStyle === 'moments' ? -7 : -3)) {
    S.keyCall = { ...snapshot, choice: 'auto' };
    return false;
  }

  const clamp = (value, min, max) => Math.max(min, Math.min(max, Math.round(value)));
  const groupRating = positions => {
    const players = defenders.roster.filter(p => positions.includes(p.pos));
    return players.length ? Math.max(...players.map(p => p.ovr)) : 60;
  };
  const kicker = Math.max(55, ...school.roster.filter(p => p.pos === 'K').map(p => p.ovr));
  const conversion = clamp(52 + (unitStrength(offense, 'OC') - unitStrength(defenders, 'DC')) * 1.1 +
    weeklyTactics(offense, defenders).edge * 1.4, 25, 78);
  const options = defense ? [
    { id: 'blitz', label: 'Blitz', chance: clamp(100 - conversion + (groupRating(['DE', 'DT', 'OLB', 'MLB']) - 70) / 2, 20, 85) },
    { id: 'coverage', label: 'Play coverage', chance: clamp(100 - conversion + (groupRating(['CB', 'FS', 'SS']) - 70) / 2, 20, 85) }
  ] : [
    { id: 'kick', label: 'Kick field goal', chance: clamp(80 + (kicker - 55) * 0.45, 80, 98) },
    { id: 'go', label: 'Go for the touchdown', chance: conversion }
  ];

  S.keyCall = {
    ...snapshot, defense, options, roll: Math.random() * 100, overtime: Math.random(), choice: null
  };
  save();
  return true;
}

function keepKeyCallOpen(event) {
  if (event.type === 'cancel' || event.key === 'Escape') event.preventDefault();
}

function showKeyCall() {
  const call = currentKeyCall();
  if (!call || call.choice) return;
  const dialog = document.getElementById('modal');
  if (dialog.open) return;

  const home = call.schoolId === call.a;
  const opponent = S.teams[home ? call.b : call.a];
  const [a, b] = call.scores;
  const ours = home ? a : b;
  const theirs = home ? b : a;
  const margin = call.defense ? ours - theirs : theirs - ours;
  const context = call.defense
    ? 'A stop ends the drive. A touchdown is worth 7 with the extra point.'
    : margin === 7 ? 'A touchdown sends the game to overtime. A field goal leaves you behind.'
      : margin > 3 ? 'A touchdown wins. A field goal leaves you behind.'
      : margin === 3 ? 'A field goal sends the game to overtime. A touchdown wins.'
      : margin === 0 ? 'Either score wins. No score sends the game to overtime.'
        : 'Either score wins. A failed play leaves the score as it stands.';
  dialog.innerHTML = `<h2>Key play vs. ${esc(opponent.name)}</h2>
    <p>Fourth quarter · 0:08 · 4th and goal at the 2</p>
    <p><strong>${esc(team().name)} ${ours}–${theirs} ${esc(opponent.name)}</strong></p>
    <p>${call.defense ? 'Their offense has the ball.' : 'Your offense has the ball.'} ${context}</p>
    <div class="row">${call.options.map(option => `<button onclick="chooseKeyCall('${option.id}')">
      ${option.label} · ${option.chance}% ${call.defense ? 'stop' : 'success'}
    </button>`).join('')}</div>`;
  dialog.setAttribute('closedby', 'none');
  dialog.addEventListener('cancel', keepKeyCallOpen);
  dialog.addEventListener('keydown', keepKeyCallOpen);
  dialog.showModal();
}

function chooseKeyCall(id) {
  const call = currentKeyCall();
  if (!call || call.choice || !call.options.some(option => option.id === id)) return;
  call.choice = id;
  const dialog = document.getElementById('modal');
  dialog.removeAttribute('closedby');
  dialog.removeEventListener('cancel', keepKeyCallOpen);
  dialog.removeEventListener('keydown', keepKeyCallOpen);
  dialog.close();
  advance();
}

function keyCallScores(game) {
  const call = currentKeyCall();
  if (!call?.choice || !isKeyCallGame(game, call)) return null;
  delete S.keyCall;
  if (call.choice === 'auto') return call.scores;
  const option = call.options.find(option => option.id === call.choice);
  const success = call.roll < option.chance;
  const scores = [...call.scores];
  const ours = call.schoolId === call.a ? 0 : 1;
  const offense = call.defense ? 1 - ours : ours;
  const points = call.defense ? (success ? 0 : 7) : (success ? (call.choice === 'kick' ? 3 : 7) : 0);
  scores[offense] += points;
  if (scores[0] === scores[1]) scores[call.overtime < .5 ? 0 : 1] += 3;
  game.keyCall = { choice: option.label, success, offense, points };
  addNews(`Key play: ${option.label} ${success ? 'succeeded' : 'failed'} · final ${scores[ours]}–${scores[1 - ours]}.`);
  return scores;
}

const renderBeforeKeyCalls = render;
render = function () {
  renderBeforeKeyCalls();
  showKeyCall();
};
