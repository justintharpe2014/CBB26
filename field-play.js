/* The snap engine uses yards as its coordinate system, with the offense moving upfield. */
const FIELD_WIDTH = 53.33;
const FIELD_TARGETS = ['A', 'B', 'X', 'Y'];
const FIELD_QUARTER = 75;
const fieldClamp = (value, low, high) => Math.max(low, Math.min(high, value));
const fieldDistance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

class FieldMatch {
  constructor(teams, role = 'HC', random = Math.random) {
    this.teams = teams;
    this.role = role;
    this.random = random;
    this.score = [0, 0];
    this.lines = [new Map(), new Map()];
    this.unitsStarted = new Set();
    this.box = teams.map(() => ({
      td: 0, fg: 0, fgAtt: 0, xpAtt: 0, xpMade: 0, safeties: 0, twoPoint: 0, punts: 0, puntYards: 0,
      passAtt: 0, completions: 0, passYards: 0, passTD: 0, passINT: 0,
      rushAtt: 0, rushYards: 0, rushTD: 0, sacks: 0, runStops: 0
    }));
    this.quarter = 1;
    this.clock = FIELD_QUARTER;
    this.possession = 0;
    this.spot = 25;
    this.line = 35;
    this.down = 1;
    this.overtimeDrives = 0;
    this.message = 'Opening drive · Your ball';
    this.setup();
  }

  get userOffense() { return this.possession === 0 && this.role !== 'DC'; }
  get userDefense() { return this.possession === 1 && this.role !== 'OC'; }
  get controlled() { return this.userOffense ? this.carrier : this.userDefense ? this.defense[this.selected] : null; }
  get canPass() {
    return this.stage === 'live' && this.call === 'pass' && this.carrier === this.offense[0] &&
      this.carrier.y < this.spot && !this.throwing && !this.scrambled;
  }
  get dropDepth() { return this.spot - 7; }

  setup() {
    const offense = this.teams[this.possession];
    const defense = this.teams[1 - this.possession];
    this.runDirection = this.random() < .5 ? -1 : 1;
    const players = (rows, team, unit) => {
      const seen = {};
      return rows.map(([pos, x, offset, rosterPos = pos], index) => {
        const player = team.lineup?.[rosterPos]?.[seen[rosterPos] || 0];
        seen[rosterPos] = (seen[rosterPos] || 0) + 1;
        const rating = player ? .62 * player.ovr + .38 * team[unit] : team[unit] || 65;
        return {
          player, pos, x, y: this.spot + offset, homeX: x, homeY: this.spot + offset, index,
          speed: fieldClamp(7.2 + (rating - 65) * .04, 6.4, 8.4)
        };
      });
    };
    this.offense = players([
      ['QB', 27, -3.5], ['HB', 27 + this.runDirection * 4, -6.5],
      ['WR', 6, -.6], ['WR', 46, -.6], ['WR', 37, -1.4],
      ['LT', 19, -.45, 'OT'], ['LG', 23, -.45, 'OG'], ['C', 27, -.45], ['RG', 31, -.45, 'OG'],
      ['RT', 35, -.45, 'OT'], ['TE', 41, -.7]
    ], offense, 'offense');
    this.receivers = [this.offense[2], this.offense[3], this.offense[4], this.offense[10]];
    this.defense = players([
      ['DE', 18, 1], ['DT', 24, 1], ['DT', 30, 1], ['DE', 36, 1], ['LB', 17, 6, 'OLB'],
      ['LB', 27, 5, 'MLB'], ['LB', 36, 6, 'OLB'], ['CB', 7, 4], ['CB', 46, 4],
      ['S', 19, 15, 'FS'], ['S', 38, 14, 'SS']
    ], defense, 'defense');
    for (const [side, unit, active] of [[this.possession, 'offense', this.offense], [1 - this.possession, 'defense', this.defense]]) {
      const key = side + unit;
      if (this.unitsStarted.has(key)) continue;
      this.unitsStarted.add(key);
      for (const p of active) addPlayerGameStats(this.lines[side], p.player, { starts: 1 });
    }
    this.carrier = this.offense[0];
    this.stage = 'ready';
    this.selected = 5;
    this.throwing = null;
    this.caught = false;
    this.scrambled = false;
    this.tackleTime = 0;
    this.tackleCooldown = 0;
  }

  start(call) {
    if (this.stage !== 'ready') return;
    if (!this.userOffense) {
      const downfield = 100 - this.spot;
      if (this.down === 4 && this.spot < 62 && this.quarter < 5) call = 'punt';
      else if (this.down === 4 && downfield <= 38 && (this.line - this.spot >= 2 || downfield <= 12)) call = 'kick';
      else call = this.random() < (this.line - this.spot > 6 ? .63 : .38) ? 'pass' : 'run';
    }
    if (call === 'punt' && this.quarter < 5) {
      const landing = this.spot + 37 + this.random() * 12;
      const puntYards = Math.min(100, Math.round(landing)) - this.spot;
      this.box[this.possession].punts++;
      this.box[this.possession].puntYards += puntYards;
      addPlayerGameStats(this.lines[this.possession], this.teams[this.possession].lineup?.P?.[0], { punts: 1, puntYards });
      this.endPlay(landing >= 100 ? 'Punt · Touchback' : 'Punt', landing >= 100 ? 25 : 100 - landing);
      return;
    }
    if (call === 'kick') {
      const distance = Math.round(117 - this.spot);
      const made = this.random() < fieldClamp(.94 - Math.max(0, distance - 28) * .028, .05, .94);
      if (made) this.score[this.possession] += 3;
      this.box[this.possession].fgAtt++;
      this.box[this.possession].fg += Number(made);
      addPlayerGameStats(this.lines[this.possession], this.teams[this.possession].lineup?.K?.[0], { fgAtt: 1, fgMade: Number(made) });
      this.endPlay(distance + '-yard field goal · ' + (made ? 'Good' : 'Missed'), made ? 25 : Math.max(20, 100 - this.spot + 7));
      return;
    }
    this.call = call === 'run' ? 'run' : 'pass';
    this.stage = 'live';
    this.elapsed = 0;
    this.message = this.call === 'run'
      ? this.userOffense ? 'Handoff · Drag the stick to steer' : 'Handoff'
      : this.userOffense ? 'Dropback · Tap a receiver or Quick Pass' : 'Quarterback drops back';
    if (this.call === 'run') {
      this.carrier = this.offense[1];
      if (this.userOffense) this.carrier.y = this.spot - 5;
    }
  }

  receiverSpace(receiver) {
    return Math.min(...this.defense.map(defender => fieldDistance(defender, receiver)));
  }

  bestReceiver() {
    return this.receivers.reduce((best, receiver) =>
      this.receiverSpace(receiver) > this.receiverSpace(best) ? receiver : best);
  }

  quickPass() {
    if (this.canPass) this.pass(this.receivers.indexOf(this.bestReceiver()));
  }

  pass(targetIndex) {
    if (!this.canPass) return;
    const target = this.receivers[targetIndex];
    if (!target) return;
    this.throwing = {
      from: { x: this.carrier.x, y: this.carrier.y }, target, elapsed: 0,
      duration: fieldClamp(fieldDistance(this.carrier, target) / 29, .35, 1.3)
    };
    this.box[this.possession].passAtt++;
    addPlayerGameStats(this.lines[this.possession], this.offense[0].player, { passAtt: 1 });
    addPlayerGameStats(this.lines[this.possession], target.player, { targets: 1 });
    this.message = 'Pass in the air';
  }

  switchDefender() {
    if (!this.userDefense) return;
    const target = this.throwing?.target || this.carrier;
    const closest = this.defense.filter(p => p.index !== this.selected)
      .reduce((best, p) => fieldDistance(p, target) < fieldDistance(best, target) ? p : best);
    this.selected = closest.index;
  }

  tackle() {
    if (this.stage !== 'live' || !this.userDefense || this.tackleCooldown > 0) return;
    this.tackleTime = .25;
    this.tackleCooldown = .85;
  }

  recordBallCarrier(yards, touchdown, tackler) {
    const box = this.box[this.possession];
    const offense = this.lines[this.possession];
    const defense = this.lines[1 - this.possession];
    const sack = this.call === 'pass' && !this.caught && yards < 0 && !!tackler;
    addPlayerGameStats(defense, tackler?.player, { tackles: 1, tfl: Number(yards < 0), sacks: Number(sack) });
    if (this.caught) {
      box.completions++;
      box.passYards += yards;
      box.passTD += touchdown;
      addPlayerGameStats(offense, this.offense[0].player, { completions: 1, passYards: yards, passTD: touchdown });
      addPlayerGameStats(offense, this.carrier.player, { receptions: 1, recYards: yards, recTD: touchdown });
    } else if (sack) {
      box.sacks++;
    } else {
      box.rushAtt++;
      box.rushYards += yards;
      box.rushTD += touchdown;
      box.runStops += Number(yards < 0 && !!tackler);
      addPlayerGameStats(offense, this.carrier.player, { rushAtt: 1, rushYards: yards, rushTD: touchdown });
    }
  }

  move(player, x, y, speed, dt) {
    const distance = Math.hypot(x - player.x, y - player.y);
    const amount = Math.min(distance, speed * dt) / Math.max(.001, distance);
    player.x += (x - player.x) * amount;
    player.y = fieldClamp(player.y + (y - player.y) * amount, -10, 108);
    player.motion = distance > .1 ? speed : 0;
    if (player.motion) player.heading = Math.atan2(x - player.x, y - player.y);
  }

  moveControlled(player, input, dt) {
    const speed = player.speed * (input.sprint ? 1.14 : 1) * (this.tackleTime ? 1.45 : 1);
    const quarterback = this.userOffense && this.canPass;
    if (quarterback && player.y > this.dropDepth && this.elapsed < .65) {
      this.move(player, player.x, this.dropDepth, speed, dt);
      player.heading = 0;
      return;
    }
    const assistedRun = this.userOffense && !quarterback && !input.x && !input.y;
    if (assistedRun) {
      const lane = this.caught
        ? fieldClamp(player.x, 3, FIELD_WIDTH - 3)
        : this.offense[this.runDirection < 0 ? 6 : 8].x + this.runDirection * 3;
      this.move(player, lane, player.y + 9, speed, dt);
      return;
    }

    const forward = quarterback && !input.sprint ? Math.min(0, input.y) : input.y;
    player.x += input.x * speed * dt;
    player.y = fieldClamp(player.y + forward * speed * dt, -10, 108);
    if (quarterback && player.y >= this.spot) this.scrambled = true;
    player.motion = Math.hypot(input.x, forward) * speed;
    if (player.motion) player.heading = Math.atan2(input.x, forward);
    if (this.userDefense || (quarterback && !input.sprint)) player.x = fieldClamp(player.x, .4, FIELD_WIDTH - .4);
  }

  tick(dt, input) {
    if (this.stage !== 'live') return;
    this.elapsed += dt;
    if (this.quarter <= 4) this.clock = Math.max(0, this.clock - dt);
    this.tackleTime = Math.max(0, this.tackleTime - dt);
    this.tackleCooldown = Math.max(0, this.tackleCooldown - dt);

    const controlled = this.controlled;
    if (controlled && (this.userDefense || !this.throwing)) {
      this.moveControlled(controlled, input, dt);
    }

    const passingPlay = this.call === 'pass';
    const routes = passingPlay ? this.receivers : this.receivers.slice(0, 3);
    for (const [route, p] of routes.entries()) {
      if (p === this.carrier) continue;
      const depth = [11, 17, 8, 6][route];
      const targetX = p.homeX + (p.y - this.spot > depth * .67 ? [12, -11, 11, -15][route] : 0);
      this.move(p, targetX, Math.min(105, this.spot + depth), p.speed * .95, dt);
    }

    if (!this.userOffense && !this.throwing) {
      const carrier = this.carrier;
      if (this.call === 'pass' && carrier === this.offense[0] && carrier.y < this.spot) {
        this.move(carrier, 27, this.spot - 6, carrier.speed * .75, dt);
        if (this.elapsed > 1.4) {
          const best = this.bestReceiver();
          if (this.receiverSpace(best) > 2.35 || this.elapsed > 2.45) this.pass(this.receivers.indexOf(best));
        }
      } else {
        const defender = this.defense.reduce((a, b) => fieldDistance(a, carrier) < fieldDistance(b, carrier) ? a : b);
        const escape = fieldDistance(defender, carrier) < 6 ? Math.sign(carrier.x - defender.x) * 5 : this.runDirection * 3;
        this.move(carrier, fieldClamp(carrier.x + escape, 2, FIELD_WIDTH - 2), carrier.y + 9, carrier.speed, dt);
      }
    }

    const blockers = this.offense.slice(5, passingPlay ? 10 : undefined);
    for (const blocker of blockers) {
      this.move(blocker, blocker.homeX + (this.call === 'run' ? this.runDirection * 2 : 0),
        blocker.homeY + (this.call === 'run' ? 1.9 : -1.6), 4, dt);
    }
    for (const p of this.defense) {
      if (p === controlled) continue;
      const target = passingPlay && this.carrier === this.offense[0] && !this.scrambled && p.index >= 7
        ? this.throwing?.target || this.receivers[p.index - 7] : this.carrier;
      const blockReach = this.userOffense ? 3.3 : 1.8;
      const blocked = p.index < 7 && blockers.some(blocker => fieldDistance(blocker, p) < blockReach);
      const covering = target !== this.carrier;
      const offset = covering ? (p.index % 2 === 0 ? -1.8 : 1.8) : 0;
      const pursuitDelay = this.userOffense ? (passingPlay ? 1.25 : .85) : (passingPlay ? .85 : .55);
      const delayed = !covering && p.index >= 4 && this.elapsed < pursuitDelay;
      const blockedSpeed = this.userOffense ? (passingPlay ? .24 : .17) : .35;
      const rushSpeed = blocked ? blockedSpeed : p.index < 4 ? .78 : .82;
      this.move(p, target.x + offset, target.y + (target === this.carrier ? 0 : 1.7),
        p.speed * (delayed ? .2 : rushSpeed), dt);
    }

    if (this.throwing) {
      const flight = this.throwing;
      flight.elapsed += dt;
      if (flight.elapsed < flight.duration) return;
      this.throwing = null;
      const interceptor = this.defense.reduce((a, b) =>
        fieldDistance(a, flight.target) < fieldDistance(b, flight.target) ? a : b);
      const nearest = fieldDistance(interceptor, flight.target);
      if (nearest < 1.5 && this.random() < .25) {
        this.box[this.possession].passINT++;
        addPlayerGameStats(this.lines[this.possession], this.offense[0].player, { passINT: 1 });
        addPlayerGameStats(this.lines[1 - this.possession], interceptor.player, { interceptions: 1 });
        this.endPlay('Intercepted', fieldClamp(100 - flight.target.y, 20, 99));
      } else if (nearest < 2 && this.random() < .55) {
        this.endPlay('Pass broken up', null, this.spot);
      } else {
        this.carrier = flight.target;
        this.caught = true;
        this.message = this.userOffense ? 'Catch · Drag the stick to steer' : 'Catch';
      }
      return;
    }

    const ball = this.carrier;
    const tackler = this.elapsed > .47 && this.defense.find(p =>
      fieldDistance(p, ball) < (p === controlled && this.tackleTime ? 2.6 : 1.23));
    if (ball.y >= 100) {
      this.score[this.possession] += 7;
      const box = this.box[this.possession];
      box.td++;
      box.xpAtt++;
      box.xpMade++;
      addPlayerGameStats(this.lines[this.possession], this.teams[this.possession].lineup?.K?.[0], { xpAtt: 1, xpMade: 1 });
      this.recordBallCarrier(100 - this.spot, 1);
      this.endPlay('Touchdown · Extra point good', 25);
    } else if (ball.y <= 0 && (tackler || ball.x <= 0 || ball.x >= FIELD_WIDTH)) {
      this.score[1 - this.possession] += 2;
      this.box[1 - this.possession].safeties++;
      this.recordBallCarrier(-this.spot, 0, tackler);
      this.endPlay('Safety', 35);
    } else if (tackler || ball.x <= 0 || ball.x >= FIELD_WIDTH || this.elapsed > 13) {
      const spot = fieldClamp(Math.round(ball.y), 1, 99);
      const gain = spot - this.spot;
      const sack = this.call === 'pass' && ball === this.offense[0] && gain < 0 && tackler;
      const summary = sack ? 'Sack' : ball.x <= 0 || ball.x >= FIELD_WIDTH ? 'Out of bounds' : 'Play dead';
      this.recordBallCarrier(gain, 0, tackler);
      this.endPlay(summary + ' · ' + (gain > 0 ? '+' : '') + gain + ' yd', null, spot);
    }
  }

  endPlay(message, newPossessionSpot, endSpot = this.spot) {
    this.message = message;
    if (newPossessionSpot === null) {
      this.spot = endSpot;
      if (this.spot >= this.line) {
        this.down = 1;
        this.line = Math.min(100, this.spot + 10);
        this.message += ' · First down';
      } else if (++this.down > 4) {
        this.message += ' · Turnover on downs';
        newPossessionSpot = 100 - this.spot;
      }
    }
    if (newPossessionSpot !== null) {
      if (this.quarter > 4 && ++this.overtimeDrives % 2 === 0 && this.score[0] !== this.score[1]) {
        this.stage = 'final';
        return;
      }
      this.possession = 1 - this.possession;
      this.spot = this.quarter > 4 ? 75 : fieldClamp(Math.round(newPossessionSpot), 1, 99);
      this.down = 1;
      this.line = Math.min(100, this.spot + 10);
    }

    if (this.quarter < 5) {
      this.clock = Math.max(0, this.clock - 8);
      if (this.clock === 0) {
        if (this.quarter === 4 && this.score[0] !== this.score[1]) {
          this.stage = 'final';
          return;
        }
        this.quarter++;
        this.clock = this.quarter < 5 ? FIELD_QUARTER : 0;
        if (this.quarter === 3 || this.quarter === 5) {
          this.possession = Number(this.quarter === 3);
          this.spot = this.quarter === 3 ? 25 : 75;
          this.down = 1;
          this.line = this.spot + 10;
        }
        this.message += this.quarter === 5 ? ' · Overtime' : ' · Quarter ' + this.quarter;
      }
    }
    this.setup();
  }
}

let fieldMatchResult = null;

function fieldPlayResult(game) {
  const result = fieldMatchResult;
  return game && result?.year === S.year && result.week === S.week && isKeyCallGame(game, result) ? result : null;
}

function playOnField() {
  const game = currentUserGame();
  const dialog = document.getElementById('modal');
  if (!game || dialog.open || currentOffseason() || currentKeyCall() || currentSideline() || S.ended) return;

  const matchYear = S.year;
  const matchWeek = S.week;
  const home = game.a === team().id;
  const teams = [team(), S.teams[home ? game.b : game.a]].map(school => ({
    name: school.name, offense: unitStrength(school, 'OC'), defense: unitStrength(school, 'DC'), lineup: playerStatLineup(school)
  }));
  const match = new FieldMatch(teams, user().role);
  showFieldMatch(dialog, match, () => {
    if (S.year !== matchYear || S.week !== matchWeek || currentUserGame() !== game) return;
    const ordered = values => home ? values : [...values].reverse();
    fieldMatchResult = { ...game, year: matchYear, week: matchWeek,
      scores: ordered(match.score), boxes: ordered(match.box), lines: ordered(match.lines) };
    try {
      advance(matchYear, matchWeek, null);
    } finally {
      fieldMatchResult = null;
    }
  });
}
