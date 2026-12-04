import { SPORT_NAMES, SPORTS, clamp, getProgram, int, newId, roll, shuffled, sum } from './league.js';

export const CALLS = {
  football: {
    offense: [['safe', 'Run inside', 'Protect the ball and keep the drive alive.'], ['balanced', 'Quick pass', 'Use your quarterback and receivers to move the chains.'], ['attack', 'Take a deep shot', 'More touchdown upside, with a higher turnover risk.']],
    defense: [['safe', 'Play two-deep', 'Keep the play in front and concede short gains.'], ['balanced', 'Mix the coverage', 'Make the quarterback read the defense after the snap.'], ['attack', 'Send the blitz', 'Pressure the quarterback and expose your coverage.']]
  },
  basketball: {
    offense: [['safe', 'Attack the rim', 'Look for an efficient two or a foul.'], ['balanced', 'Run pick-and-roll', 'Create a shot or a pass to the open player.'], ['attack', 'Set up a three', 'Trade a lower make rate for another point.']],
    defense: [['safe', 'Protect the paint', 'Challenge drives and give up some space outside.'], ['balanced', 'Switch screens', 'Stay with shooters and guard against mismatches.'], ['attack', 'Pressure the ball', 'Chase a turnover while risking an easy basket.']]
  }
};

function addGame(state, sport, week, home, away, type = 'Nonconference') {
  state.games.push({ id: newId(state, 'g'), sport, week, home, away, type, result: null });
}

function pairings(state, teams, repeat) {
  const order = shuffled(state, teams.map(t => t.id));
  if (order.length % 2) order.push(null);
  const rounds = Math.max(0, order.length - 1);
  return Array.from({ length: rounds * repeat }, (_, week) => {
    const games = [];
    for (let i = 0; i < order.length / 2; i++) {
      const a = order[i], b = order[order.length - 1 - i];
      if (a && b) games.push((i + week + Math.floor(week / rounds)) % 2 ? [b, a] : [a, b]);
    }
    order.splice(1, 0, order.pop());
    return games;
  });
}

function conferences(schools) {
  const groups = new Map();
  for (const school of schools) {
    if (!groups.has(school.conference)) groups.set(school.conference, []);
    groups.get(school.conference).push(school);
  }
  return [...groups.values()];
}

export function makeSchedule(state) {
  state.games = [];
  const schools = Object.values(state.schools);
  const groups = conferences(schools);
  // Pair everyone once per date. A second game per basketball week overlaps the football calendar.
  for (const sport of SPORTS) {
    const dates = sport === 'football' ? 12 : 28;
    const crossDates = sport === 'football' ? 5 : 14;
    const matchups = pairings(state, schools, 1);
    const conf = groups.map(group => pairings(state, group, 2));
    for (let i = 0; i < dates; i++) {
      const week = sport === 'football' ? i + 1 : 6 + Math.floor(i / 2);
      const playing = new Set();
      if (i >= crossDates) for (const rounds of conf) {
        if (!rounds.length) continue;
        for (const [a, b] of rounds[(i - crossDates) % rounds.length]) {
          playing.add(a); playing.add(b);
          addGame(state, sport, week, a, b, 'Conference');
        }
      }
      const spare = schools.filter(t => !playing.has(t.id));
      if (spare.length === schools.length) {
        for (const [a, b] of matchups[i]) addGame(state, sport, week, a, b);
      } else {
        for (let p = 0; p < spare.length; p += 2) addGame(state, sport, week, spare[p].id, spare[p + 1].id);
      }
    }
  }
}

const isLocal = (state, game) => game.home === state.ad.schoolId || game.away === state.ad.schoolId;
export const weekGames = (state, week = state.week) => state.games.filter(g => g.week === week);
export const localGames = state => state.games.filter(g => isLocal(state, g));
export const opponent = (state, game) => game.home === state.ad.schoolId ? game.away : game.home;
export const playedRecord = program => program.wins + '–' + program.losses;

function strength(state, sport, id) {
  const team = getProgram(state, sport, id);
  const lineup = team.roster.slice().sort((a, b) => b.rating - a.rating).slice(0, 5);
  const roster = sum(lineup, p => p.rating) / lineup.length;
  const staff = role => state.coaches[team.staff[role]]?.rating || 42;
  const common = roster * .76 + staff('head') * .16 + team.facility * 1.1;
  const specialty = sport === 'football' ? ['quarterbacks', 'line'] : ['scouting', 'scouting'];
  return ['offense', 'defense'].map((role, i) => common + staff(role) * .1 + (staff(specialty[i]) - 50) * .04);
}

function createRun(state, game) {
  return { gameId: game.id, scores: [0, 0], cursor: 0, calls: [], strengths: [game.home, game.away].map(id => strength(state, game.sport, id)) };
}

function possession(state, game, run, side, risk = 0, defense = 0) {
  const football = game.sport === 'football';
  const matchup = run.strengths[side][0] - run.strengths[1 - side][1] + (side === 0 ? 2 : 0);
  const chance = clamp((football ? .45 : .49) + matchup * .007, .18, .79);
  if (defense > 0 && roll(state) < .18) return football ? 'Turnover forced' : 'Ball stolen';
  const effective = chance + (risk < 0 ? .08 : risk > 0 ? -.105 : 0) + (defense > 0 ? .07 : defense < 0 ? -.025 : 0);
  if (roll(state) < effective) {
    const value = football ? (roll(state) < (.68 + risk * .17 + defense * .05) ? 7 : 3) :
      (risk > 0 || roll(state) < .23 + defense * .06 ? 3 : 2);
    run.scores[side] += value;
    return football ? (value === 7 ? 'Touchdown' : 'Field goal') : value + '-point basket';
  }
  return football ? 'Drive stalls' : 'Empty possession';
}

function finishRun(state, game, run) {
  if (run.scores[0] === run.scores[1]) run.scores[int(state, 0, 1)] += game.sport === 'football' ? 3 : 2;
  const sides = [game.home, game.away];
  const winner = run.scores[0] > run.scores[1] ? 0 : 1;
  const leaders = [];
  for (let i = 0; i < 2; i++) {
    const team = getProgram(state, game.sport, sides[i]);
    const win = i === winner;
    team.wins += Number(win); team.losses += Number(!win);
    if (game.type === 'Conference') team.confWins += Number(win);
    if (game.type === 'Conference Final' && win) team.confTitle = true;
    if (game.type === 'Championship' && win) team.title = true;
    if (['Semifinal', 'Quarterfinal', 'Championship'].includes(game.type)) {
      team.playoff = true; team.playoffWins += Number(win);
    }
    const head = state.coaches[team.staff.head];
    if (head) {
      head.wins += Number(win);
      if (win && game.type === 'Championship') head.titleCount++;
    }
    const lineup = team.roster.slice().sort((a, b) => b.rating - a.rating).slice(0, 5);
    let remaining = run.scores[i];
    let top = { name: '', points: -1 };
    lineup.forEach((player, index) => {
      const points = index === lineup.length - 1 ? remaining : Math.min(remaining, Math.round(remaining / (lineup.length - index) * (.65 + roll(state) * .75)));
      remaining -= points;
      player.games++;
      player.points += points;
      if (points > top.points) top = { name: player.name, points };
    });
    leaders.push(top);
  }
  game.result = { scores: run.scores, winner: sides[winner], leaders, calls: run.calls };
}

export function quickGame(state, game) {
  if (game.result) return;
  const run = createRun(state, game);
  const trips = game.sport === 'football' ? 11 : 67;
  for (let i = 0; i < trips * 2; i++) possession(state, game, run, i % 2);
  finishRun(state, game, run);
}

export function startLive(state, id) {
  if (state.live || state.phase !== 'season') return false;
  const game = weekGames(state).find(g => g.id === id && isLocal(state, g) && !g.result);
  if (!game) return false;
  state.live = createRun(state, game);
  const opening = game.sport === 'football' ? 7 : 63;
  for (let i = 0; i < opening * 2; i++) possession(state, game, state.live, i % 2);
  return true;
}

export function liveMoment(state) {
  const run = state.live;
  if (!run) return null;
  const game = state.games.find(g => g.id === run.gameId);
  const side = (Number(game.away === state.ad.schoolId) + run.cursor) % 2;
  const kind = run.cursor % 2 ? 'defense' : 'offense';
  return { game, side, kind, options: CALLS[game.sport][kind], call: run.cursor + 1 };
}

export function liveCall(state, key, step) {
  const moment = liveMoment(state);
  if (!moment || step !== state.live.cursor || !moment.options.some(c => c[0] === key)) return false;
  const risk = key === 'attack' ? 1 : key === 'safe' ? -1 : 0;
  const text = possession(state, moment.game, state.live, moment.side, moment.kind === 'offense' ? risk : 0, moment.kind === 'defense' ? risk : 0);
  state.live.calls.push({ kind: moment.kind, text, option: moment.options.find(c => c[0] === key)[1] });
  state.live.cursor++;
  if (state.live.cursor === 8) {
    finishRun(state, moment.game, state.live);
    state.live = null;
  }
  return true;
}

export function standings(state, sport, schools = Object.values(state.schools)) {
  const ratio = t => t.wins / Math.max(1, t.wins + t.losses);
  return schools.slice().sort((a, b) => ratio(b[sport]) - ratio(a[sport]) ||
    b[sport].wins - a[sport].wins || b[sport].reputation - a[sport].reputation || a.name.localeCompare(b.name));
}

export function buildPostseason(state, completed) {
  const schools = Object.values(state.schools);
  for (const sport of SPORTS) {
    const conferenceWeek = sport === 'football' ? 13 : 20;
    const start = conferenceWeek + 1;
    if (completed === conferenceWeek - 1) for (const group of conferences(schools)) {
      const leaders = standings(state, sport, group).sort((a, b) => b[sport].confWins - a[sport].confWins);
      if (leaders.length >= 2) addGame(state, sport, conferenceWeek, leaders[0].id, leaders[1].id, 'Conference Final');
    }
    if (completed === conferenceWeek) for (const small of [true, false]) {
      const seeds = standings(state, sport, schools.filter(s => (s.tier < 2) === small)).slice(0, 8);
      seeds.forEach(s => { s[sport].playoff = true; });
      for (const [a, b] of [[0, 7], [3, 4], [1, 6], [2, 5]]) {
        if (seeds[a] && seeds[b]) addGame(state, sport, start, seeds[a].id, seeds[b].id, 'Quarterfinal');
      }
    }
    if (completed === start || completed === start + 1) {
      const winners = weekGames(state, completed).filter(g => g.sport === sport && g.result).map(g => g.result.winner);
      for (let i = 0; i < winners.length; i += 2) {
        if (winners[i + 1]) addGame(state, sport, completed + 1, winners[i], winners[i + 1], completed === start ? 'Semifinal' : 'Championship');
      }
    }
  }
}
