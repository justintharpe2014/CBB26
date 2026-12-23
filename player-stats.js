// The score sim decides the result. This layer distributes that result across each lineup.
const PLAYER_STAT_FIELDS = [
  'passAtt', 'completions', 'passYards', 'passTD', 'passINT', 'rushAtt', 'rushYards', 'rushTD',
  'targets', 'receptions', 'recYards', 'recTD', 'tackles', 'tfl', 'sacks', 'interceptions',
  'fgAtt', 'fgMade', 'xpAtt', 'xpMade', 'punts', 'puntYards', 'sacksAllowed'
];

const STAT_STARTERS = {
  QB: 1, HB: 1, FB: 1, WR: 3, TE: 1, OT: 2, OG: 2, C: 1,
  DE: 2, DT: 2, OLB: 2, MLB: 1, CB: 3, FS: 1, SS: 1, K: 1, P: 1
};
const STAT_POSITIONS = { RB: 'HB', LB: 'MLB', S: 'SS' };
const PLAYER_STAT_DEFENSE = ['DE', 'DT', 'OLB', 'MLB', 'CB', 'FS', 'SS'];
const STAT_RUN_RATE = { Spread: .46, 'Air Raid': .34, 'Pro Style': .50, 'Power Run': .63, Option: .68, RPO: .54 };
const SCORING_BREAKDOWNS = new Map();

function playerStatPosition(pos) {
  return STAT_POSITIONS[pos] || pos;
}

function playerStatLineup(school) {
  const byPosition = {};
  const depth = S.management?.depth;
  for (const player of school.roster) {
    if (player.redshirt || player.injury) continue;
    const pos = playerStatPosition(player.pos);
    (byPosition[pos] ||= []).push(player);
  }

  for (const [pos, players] of Object.entries(byPosition)) {
    const pinned = p => Number(depth?.[school.id + ':' + p.pos] === p.id);
    players.sort((a, b) => pinned(b) - pinned(a) || b.ovr - a.ovr);
    byPosition[pos] = players.slice(0, (STAT_STARTERS[pos] || 1) + 1);
  }

  return byPosition;
}

function footballScoring(points, minimumTD = 0, minimumFG = 0) {
  const key = `${points}:${minimumTD}:${minimumFG}`;
  if (SCORING_BREAKDOWNS.has(key)) return SCORING_BREAKDOWNS.get(key);
  let result;
  let best = Infinity;
  for (let td = minimumTD; td <= Math.floor(points / 6); td++) {
    for (let fg = minimumFG; fg <= Math.floor((points - td * 6) / 3); fg++) {
      for (let safeties = 0; safeties <= 2; safeties++) {
        const extra = points - td * 6 - fg * 3 - safeties * 2;
        if (extra < 0 || extra > td * 2) continue;
        const cost = safeties * 5 + Math.abs(extra - td) * 2 + fg * .35 + Math.max(0, fg - 4) * 3;
        if (cost >= best) continue;
        best = cost;
        const twoPoint = Math.max(0, extra - td);
        result = { td, fg, safeties, twoPoint, xpAtt: td - twoPoint, xpMade: extra - twoPoint * 2 };
      }
    }
  }
  if (!result && (minimumTD || minimumFG)) return footballScoring(points);
  SCORING_BREAKDOWNS.set(key, result);
  return result;
}

function statPool(lineup, groups, skill) {
  return Object.entries(groups).flatMap(([pos, weights]) => weights.flatMap((weight, index) => {
    const player = lineup[pos]?.[index];
    if (!player) return [];
    const rating = skill ? (player.ovr + scoutingAttribute(player, skill)) / 2 : player.ovr;
    return [{ player, weight: weight * (.45 + rating / 125) }];
  }));
}

function statPlayer(pool, random) {
  let roll = random() * pool.reduce((sum, item) => sum + item.weight, 0);
  for (const item of pool) {
    roll -= item.weight;
    if (roll < 0) return item.player;
  }
  return pool.at(-1)?.player;
}

function addPlayerGameStats(lines, player, deltas) {
  if (!player) return;
  const line = lines.get(player) || { games: 1, starts: 0 };
  for (const [field, amount] of Object.entries(deltas)) {
    if (amount) line[field] = (line[field] || 0) + amount;
  }
  lines.set(player, line);
}

function gameStatOffense({ school, opponent, lineup, lines, points, margin, featured, random, roll }) {
  const scoring = footballScoring(points, featured.td, featured.fg);
  const knownRushTD = Math.min(scoring.td, featured.rushTD);
  const knownPassTD = Math.min(scoring.td - knownRushTD, featured.passTD);
  const qb = lineup.QB?.[0] || lineup.HB?.[0] || lineup.WR?.[0] || lineup.TE?.[0];
  const kicker = lineup.K?.[0] || lineup.P?.[0];
  const punter = lineup.P?.[0] || lineup.K?.[0];
  const receivers = statPool(lineup, { WR: [1.4, 1, .68, .24], TE: [.68, .23], HB: [.55, .24], FB: [.16] }, 'Catching');
  const rushers = statPool(lineup, { HB: [1.9, .68], FB: [.42, .1], QB: [.42, .08], WR: [.15] }, 'Vision');
  const blockers = statPool(lineup, { OT: [1.2, 1.2], OG: [.8, .8], C: [.65], TE: [.12] });
  const oc = c(school.oc);
  const plan = weekGamePlan(school, 'OC');
  const styleRate = STAT_RUN_RATE[oc?.scheme] ?? .5;
  const adjustedRate = (plan ? plan.runPass / 100 * .62 + styleRate * .38 : styleRate)
    + (margin > 14 ? .07 : margin < -14 ? -.07 : 0);
  const tactics = weeklyTactics(school, opponent);
  const edge = unitStrength(school, 'OC') - unitStrength(opponent, 'DC') + tactics.edge;
  const plays = roll(60, 78) + (plan?.tempo ?? 0) * 5 + (weekGamePlan(opponent, 'OC')?.tempo ?? 0) * 2;
  const sacks = Math.max(0, Math.min(7, Math.round(roll(0, 4) - edge * .055 + tactics.sacks)));
  const rushAtt = Math.min(plays - sacks - knownPassTD, Math.round(plays * Math.max(.25, Math.min(.75, adjustedRate))));
  const passAtt = plays - rushAtt - sacks;
  const accuracy = qb ? scoutingAttribute(qb, 'Short accuracy') - qb.ovr : 0;
  const completions = Math.max(knownPassTD,
    Math.round(passAtt * Math.max(.42, Math.min(.80, .61 + edge * .004 + accuracy * .003 + roll(-9, 9) / 100))));
  const passINT = Math.min(passAtt - completions, Math.max(0, Math.floor(roll(0, 18) / 7 - edge * .035)));
  let passTD = knownPassTD;
  for (let i = knownPassTD + knownRushTD; i < scoring.td; i++) {
    if (random() > adjustedRate) passTD++;
  }
  passTD = Math.min(passTD, completions);
  const rushTD = scoring.td - passTD;
  const kickingAccuracy = kicker ? scoutingAttribute(kicker, 'Kick accuracy') - kicker.ovr : 0;
  const fgAtt = scoring.fg + Number(random() < .38 - kickingAccuracy * .01);
  const punts = Math.max(0, roll(5, 9) - scoring.td - scoring.fg);
  const puntPower = punter ? scoutingAttribute(punter, 'Kick power') - punter.ovr : 0;
  const puntYards = punts * (roll(36, 48) + Math.round(puntPower / 5));
  if (fgAtt || scoring.xpAtt) addPlayerGameStats(lines, kicker, { fgMade: scoring.fg, fgAtt, xpMade: scoring.xpMade, xpAtt: scoring.xpAtt });
  if (punts) addPlayerGameStats(lines, punter, { punts, puntYards });

  let passYards = 0;
  let passingScores = passTD;
  for (let attempt = 0; attempt < passAtt; attempt++) {
    const receiver = statPlayer(receivers, random) || qb;
    if (attempt >= completions) {
      addPlayerGameStats(lines, receiver, { targets: 1 });
      continue;
    }
    const td = Number(random() < passingScores / (completions - attempt));
    const yards = Math.max(1, roll(3, 16) + (random() < .13 ? roll(12, 31) : 0)
      + Math.round((edge + ((receiver?.ovr || 65) - 72) * .6) / 9));
    passingScores -= td;
    passYards += yards;
    addPlayerGameStats(lines, receiver, { targets: 1, receptions: 1, recYards: yards, recTD: td });
  }
  addPlayerGameStats(lines, qb, { passAtt, completions, passYards, passTD, passINT });

  let rushYards = 0;
  let rushingScores = rushTD;
  let runStops = 0;
  for (let attempt = 0; attempt < rushAtt; attempt++) {
    const runner = statPlayer(rushers, random) || qb;
    const td = Number(random() < rushingScores / (rushAtt - attempt));
    const yards = Math.max(td ? 1 : -4, roll(-2, 7) + (random() < .13 ? roll(7, 23) : 0)
      + Math.round((edge + ((runner?.ovr || 65) - 72) * .6) / 12));
    rushingScores -= td;
    rushYards += yards;
    runStops += Number(yards < 0);
    addPlayerGameStats(lines, runner, { rushAtt: 1, rushYards: yards, rushTD: td });
  }
  for (let sack = 0; sack < sacks; sack++) addPlayerGameStats(lines, statPlayer(blockers, random), { sacksAllowed: 1 });
  return { ...scoring, fgAtt, punts, puntYards, passAtt, completions, passYards, passTD, passINT, rushAtt, rushYards, rushTD, sacks, runStops };
}

function gameStatDefense(lineup, lines, opposing, random) {
  const tacklers = statPool(lineup, {
    DE: [.85, .85, .42], DT: [.72, .68, .4], OLB: [1.3, 1.05, .48], MLB: [1.8, .7],
    CB: [.92, .85, .64, .32], FS: [1.05, .42], SS: [1.25, .54]
  }, 'Tackling');
  const front = statPool(lineup, { DE: [1.4, 1.05, .42], DT: [1, .75, .44], OLB: [1.15, .78], MLB: [.56] }, 'Pass rush');
  const cover = statPool(lineup, { CB: [1.4, 1.1, .7, .3], FS: [1.1, .37], SS: [.95, .31], OLB: [.28, .22], MLB: [.54] });
  const stops = opposing.sacks + opposing.runStops;
  const tackles = Math.max(0, opposing.rushAtt + opposing.completions - opposing.td - opposing.runStops);
  for (let i = 0; i < stops; i++) {
    addPlayerGameStats(lines, statPlayer(front.length ? front : tacklers, random), { tackles: 1, tfl: 1, sacks: Number(i < opposing.sacks) });
  }
  for (let i = 0; i < tackles; i++) addPlayerGameStats(lines, statPlayer(tacklers, random), { tackles: 1 });
  for (let i = 0; i < opposing.passINT; i++) addPlayerGameStats(lines, statPlayer(cover.length ? cover : tacklers, random), { interceptions: 1 });
}

function recordPlayerGameStats(game) {
  if (game.boxScore) return;
  const teams = [S.teams[game.a], S.teams[game.b]];
  const scores = [game.sa, game.sb];
  let seed = Math.floor(Math.random() * 4294967296);
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const roll = (min, max) => min + Math.floor(random() * (max - min + 1));
  const lineups = teams.map(playerStatLineup);
  const field = fieldPlayResult(game);
  const lines = field?.lines || teams.map(() => new Map());
  const scoringPlays = [...(game.sideline?.calls || []), game.keyCall];
  const offenses = field?.boxes || teams.map((school, i) => gameStatOffense({
    school, opponent: teams[1 - i], lineup: lineups[i], lines: lines[i], points: scores[i],
    margin: scores[i] - scores[1 - i], random, roll,
    featured: scoringPlays.reduce((counts, play) => {
      if (play?.offense !== i) return counts;
      if (play.points === 3) counts.fg++;
      if (play.points === 7) {
        counts.td++;
        if (play.touchdown === 'pass') counts.passTD++;
        if (play.touchdown === 'run') counts.rushTD++;
      }
      return counts;
    }, { fg: 0, td: 0, passTD: 0, rushTD: 0 })
  }));
  game.boxScore = teams.map((school, i) => {
    const gameLines = lines[i];
    if (!field) {
      gameStatDefense(lineups[i], gameLines, offenses[1 - i], random);
      for (const [pos, players] of Object.entries(lineups[i])) {
        const isSpecialist = pos === 'K' || pos === 'P';
        for (const player of players.slice(0, STAT_STARTERS[pos] || 1)) {
          if (!isSpecialist || gameLines.has(player)) addPlayerGameStats(gameLines, player, { starts: 1 });
        }
      }
    }

    if (school.playerStatYear !== S.year) {
      school.playerStatYear = S.year;
      school.playerStatGames = 0;
      school.playerStatVotingGames = 0;
      for (const player of school.roster) player.stats = { games: 0, starts: 0 };
    }
    school.playerStatGames++;
    if (game.week <= 13) school.playerStatVotingGames++;
    for (const [player, line] of gameLines) {
      const total = player.stats ||= { games: 0, starts: 0 };
      for (const [stat, amount] of Object.entries(line)) total[stat] = (total[stat] || 0) + amount;
    }
    return { ...offenses[i], playersUsed: gameLines.size };
  });
}

function packPlayerStats(player) {
  const { id, name, pos, stats } = player;
  const row = [id, name, pos, stats.games, stats.starts || 0];
  PLAYER_STAT_FIELDS.forEach((field, index) => {
    if (stats[field]) row.push(index, stats[field]);
  });
  return row;
}

function unpackPlayerStats([id, name, pos, games, starts, ...values]) {
  const stats = { games, starts };
  for (let i = 0; i < values.length; i += 2) stats[PLAYER_STAT_FIELDS[values[i]]] = values[i + 1];
  return { id, name, pos, stats };
}

function archivePlayerStats(school, year) {
  if (school.playerStatYear !== year || !school.playerStatGames) return;
  const history = school.playerStatHistory ||= [];
  if (history.some(season => season.year === year)) return;
  history.push({
    year, games: school.playerStatGames, totalGames: school.wins + school.losses,
    players: school.roster.filter(p => p.stats?.games).map(packPlayerStats)
  });
}

function schoolSeasonPlayerStats(school, year) {
  const archived = school.playerStatHistory?.find(season => season.year === year);
  if (archived) return { ...archived, players: archived.players.map(unpackPlayerStats) };
  if (year !== S.year || school.playerStatYear !== year) return { games: 0, players: [] };
  return {
    games: school.playerStatGames, totalGames: school.wins + school.losses,
    players: school.roster.filter(p => p.stats?.games)
  };
}

function heismanProduction(pos, stats) {
  const s = field => stats[field] || 0;
  // Compare production at each position without giving higher-volume roles a built-in edge.
  if (pos === 'QB') return s('passYards') / 36 + s('passTD') * 3.15 - s('passINT') * 2.8
    + s('rushYards') / 17 + s('rushTD') * 3.6;
  if (pos === 'HB' || pos === 'FB') return (s('rushYards') + s('recYards')) / 19.5 + (s('rushTD') + s('recTD')) * 3.3;
  if (pos === 'WR' || pos === 'TE') return (s('recYards') + s('rushYards')) / 10 + (s('recTD') + s('rushTD')) * 5.5;
  if (PLAYER_STAT_DEFENSE.includes(pos)) return s('tackles') * .5 + s('tfl') * 1.5 + s('sacks') * 7.8 + s('interceptions') * 12;
  return 0;
}

function heismanStatLine(pos, stats) {
  const s = field => (stats[field] || 0).toLocaleString();
  if (pos === 'QB') return `${s('passYards')} pass yds · ${s('passTD')} pass TD · ${s('passINT')} INT · ${s('rushYards')} rush yds · ${s('rushTD')} rush TD`;
  if (pos === 'HB' || pos === 'FB') return `${s('rushYards')} rush yds · ${s('rushTD')} rush TD · ${s('recYards')} rec yds · ${s('recTD')} rec TD`;
  if (pos === 'WR' || pos === 'TE') return `${s('receptions')} rec · ${s('recYards')} rec yds · ${s('recTD')} rec TD`;
  return `${s('tackles')} tackles · ${s('tfl')} TFL · ${s('sacks')} sacks · ${s('interceptions')} INT`;
}

function heismanBallot(final = false) {
  const champions = new Set(S.postseason.filter(game => game.year === S.year && game.phase === 'conference').map(game => game.winner));
  const candidates = [];
  for (const school of S.teams.filter(school => !isFcsSchool(school))) {
    const games = school.playerStatVotingGames || 0;
    if (school.playerStatYear !== S.year || !games || (final && games < 6)) continue;
    const winningPct = school.wins / Math.max(1, school.wins + school.losses);
    const teamScore = winningPct * 4.5 + Number(champions.has(school.id)) * .65;
    const minimum = Math.max(Math.ceil(games * .65), final ? 5 : Math.min(games, 3));
    for (const player of school.roster) {
      const stats = player.stats;
      if (!stats || stats.games < minimum) continue;
      const pos = playerStatPosition(player.pos);
      const production = heismanProduction(pos, stats);
      if (production <= 0) continue;
      candidates.push({
        playerId: player.id, name: player.name, pos: player.pos, school: school.name, schoolId: school.id,
        coach: school.coach, wins: school.wins, losses: school.losses,
        line: heismanStatLine(pos, stats), score: production / Math.max(stats.games, games * .85) + teamScore
      });
    }
  }
  return candidates.sort((a, b) => b.score - a.score || b.wins - a.wins || a.name.localeCompare(b.name)).slice(0, 5);
}
