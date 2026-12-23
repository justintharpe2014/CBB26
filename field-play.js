/* The snap engine uses yards as its coordinate system, with the offense moving upfield. */
const FIELD_WIDTH = 53.33;
const FIELD_DIVE_DISTANCE = 3.8;
const FIELD_TARGETS = ['A', 'B', 'X', 'Y'];
const FIELD_QUARTER = { min: 60, max: 300, step: 15, default: 105 };
const FIELD_ROUTES = [[11, 12], [28, 0], [8, 11], [6, -15]];
// The corners take the outside receivers. The middle and strong-side linebackers
// handle the shallow routes so neither safety has to abandon deep coverage.
const FIELD_UNDERNEATH = [null, 3, 2, 0, 1];
const fieldClamp = (value, low, high) => Math.max(low, Math.min(high, value));
const fieldDistance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const fieldRating = (athlete, skill) => athlete.ratings[skill] ?? athlete.overall;

function normalizeFieldQuarterLength(seconds) {
  if (!Number.isFinite(seconds)) return FIELD_QUARTER.default;
  const rounded = Math.round(seconds / FIELD_QUARTER.step) * FIELD_QUARTER.step;
  return fieldClamp(rounded, FIELD_QUARTER.min, FIELD_QUARTER.max);
}

function formatFieldTime(seconds) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

class FieldMatch {
  constructor(teams, role = 'HC', random = Math.random, quarterLength) {
    this.teams = teams;
    this.role = role;
    this.random = random;
    this.score = [0, 0];
    this.lines = [new Map(), new Map()];
    this.ratings = new Map();
    this.targetHistory = [[], []];
    this.unitsStarted = new Set();
    this.box = teams.map(() => ({
      td: 0, fg: 0, fgAtt: 0, xpAtt: 0, xpMade: 0, safeties: 0, twoPoint: 0, twoPointAtt: 0, punts: 0, puntYards: 0,
      passAtt: 0, completions: 0, passYards: 0, passTD: 0, passINT: 0,
      rushAtt: 0, rushYards: 0, rushTD: 0, sacks: 0, runStops: 0
    }));
    this.quarter = 1;
    this.quarterLength = normalizeFieldQuarterLength(quarterLength);
    this.clock = this.quarterLength;
    this.possession = 0;
    this.spot = 25;
    this.line = 35;
    this.down = 1;
    this.overtimeDrives = 0;
    this.pointTry = false;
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
  get canDiveAtQuarterback() {
    return this.userDefense && this.canPass && this.tackleCooldown === 0 &&
      fieldDistance(this.controlled, this.carrier) <= FIELD_DIVE_DISTANCE;
  }
  get dropDepth() { return this.spot - 7; }
  get overtimeTry() { return this.quarter > 4 && this.overtimeDrives >= 4; }
  get twoPointTry() { return this.pointTry || this.overtimeTry; }
  get mustGoForTwo() { return this.quarter === 5 && this.overtimeDrives >= 2; }

  playerRatings(player) {
    if (!player) return {};
    if (!this.ratings.has(player)) {
      const skills = SCOUTING_GROUPS[scoutingGroup(player.pos)].skills;
      this.ratings.set(player, Object.fromEntries(skills.map(skill => [skill, scoutingAttribute(player, skill)])));
    }
    return this.ratings.get(player);
  }

  setup() {
    const offense = this.teams[this.possession];
    const defense = this.teams[1 - this.possession];
    const linebackerDepth = this.spot >= 95 ? 3 : 6;
    this.runDirection = this.random() < .5 ? -1 : 1;
    const players = (rows, team, unit) => {
      const seen = {};
      const starters = rows.map(([pos, , , rosterPos = pos]) => {
        const player = team.lineup?.[rosterPos]?.[seen[rosterPos] || 0];
        seen[rosterPos] = (seen[rosterPos] || 0) + 1;
        return player;
      });
      const claimed = new Set(starters);
      const backups = Object.entries(team.lineup || {})
        .filter(([pos]) => unit === 'defense' ? PLAYER_STAT_DEFENSE.includes(pos)
          : !PLAYER_STAT_DEFENSE.includes(pos) && pos !== 'K' && pos !== 'P')
        .flatMap(([, group]) => group)
        .filter(player => !claimed.has(player))
        .sort((a, b) => b.ovr - a.ovr);
      return rows.map(([pos, x, offset], index) => {
        const player = starters[index] || backups.shift();
        const overall = player?.ovr ?? team[unit] ?? 65;
        const ratings = this.playerRatings(player);
        const quick = ratings.Speed ?? overall;
        const burst = ratings.Acceleration ?? quick;
        const lineman = unit === 'offense' ? index >= 5 && index <= 9 : index < 4;
        const speed = fieldClamp((lineman ? 6.8 : 7.35) + (quick - 68) * .063, 5.15, 9.45);
        const y = unit === 'defense' ? Math.min(102, this.spot + offset) : this.spot + offset;
        return {
          player, ratings, overall, pos, x, y, homeX: x, homeY: y, index, speed,
          acceleration: fieldClamp(8.2 + (burst - 68) * .13, 4.8, 13)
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
      ['DE', 18, 1], ['DT', 24, 1], ['DT', 30, 1], ['DE', 36, 1], ['OLB', 17, linebackerDepth],
      ['MLB', 27, linebackerDepth - 1], ['OLB', 36, linebackerDepth], ['CB', 7, 4], ['CB', 46, 4],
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
    this.manualDefender = null;
    this.throwing = null;
    this.caught = false;
    this.catchSettle = 0;
    this.scrambled = false;
    this.tackleTime = 0;
    this.tackleCooldown = 0;
  }

  start(call) {
    if (this.stage !== 'ready') return;
    if (!this.userOffense) call = this.cpuPlayCall();
    if (call === 'punt' && this.quarter < 5) {
      const landing = this.spot + 37 + this.random() * 12;
      const puntYards = Math.min(100, Math.round(landing)) - this.spot;
      this.box[this.possession].punts++;
      this.box[this.possession].puntYards += puntYards;
      addPlayerGameStats(this.lines[this.possession], this.teams[this.possession].lineup?.P?.[0], { punts: 1, puntYards });
      this.endPlay(landing >= 100 ? 'Punt · Touchback' : 'Punt', landing >= 100 ? 25 : 100 - landing);
      return;
    }
    if (call === 'kick' && !this.twoPointTry) {
      const distance = Math.round(117 - this.spot);
      const kicker = this.teams[this.possession].lineup?.K?.[0];
      const ratings = this.playerRatings(kicker);
      const power = ((ratings['Kick power'] ?? 70) - 70) * .20;
      const accuracy = ((ratings['Kick accuracy'] ?? 70) - 70) * .004;
      const made = this.random() < fieldClamp(.94 + accuracy - Math.max(0, distance - 28 - power) * .028, .05, .98);
      if (made) this.score[this.possession] += 3;
      this.box[this.possession].fgAtt++;
      this.box[this.possession].fg += Number(made);
      addPlayerGameStats(this.lines[this.possession], kicker, { fgAtt: 1, fgMade: Number(made) });
      this.endPlay(distance + '-yard field goal · ' + (made ? 'Good' : 'Missed'), made ? 25 : Math.max(20, 100 - this.spot + 7));
      return;
    }
    this.call = call === 'run' ? 'run' : 'pass';
    this.stage = 'live';
    this.elapsed = 0;
    this.nextReadAt = fieldClamp(1.65 - (fieldRating(this.offense[0], 'Awareness') - 70) * .013, 1.25, 2.1);
    if (this.twoPointTry) this.box[this.possession].twoPointAtt++;
    const coverageRoll = this.random();
    this.zoneCoverage = coverageRoll < (this.down >= 3 ? .65 : .4);
    const previousTargets = this.targetHistory[this.possession];
    this.shadedRoute = previousTargets.length >= 2
      ? FIELD_TARGETS.findIndex((_, index) => previousTargets.filter(target => target === index).length > previousTargets.length / 2)
      : -1;
    this.singleHigh = coverageRoll > .76 && this.shadedRoute < 0 && this.spot < 83;
    this.message = this.call === 'run'
      ? this.userOffense ? 'Handoff · Drag the stick to steer' : 'Handoff'
      : this.userOffense ? 'Dropback · Tap a receiver or Quick Pass' : 'Quarterback drops back';
    if (this.call === 'run') {
      this.carrier = this.offense[1];
      this.carrier.y = this.spot - 5;
    }
  }

  chooseConversion(choice) {
    if (this.stage !== 'point-choice') return;
    if (choice === 'two' || this.mustGoForTwo) {
      this.pointTry = true;
      this.spot = 97;
      this.line = 100;
      this.down = 1;
      this.setup();
      this.message = 'Two-point try · ' + (this.userOffense ? 'Choose Run or Pass' : 'Defense on the field');
      return;
    }
    if (choice !== 'extra') return;
    const box = this.box[this.possession];
    const kicker = this.teams[this.possession].lineup?.K?.[0];
    const accuracy = this.playerRatings(kicker)['Kick accuracy'] ?? 70;
    const made = this.random() < fieldClamp(.96 + (accuracy - 70) * .0022, .84, .993);
    if (made) this.score[this.possession]++;
    box.xpAtt++;
    box.xpMade += Number(made);
    addPlayerGameStats(this.lines[this.possession], kicker, { xpAtt: 1, xpMade: Number(made) });
    this.endPlay(made ? 'Extra point good' : 'Extra point missed', 25, this.spot, 0);
  }

  scoreTouchdown() {
    if (this.twoPointTry) {
      this.score[this.possession] += 2;
      this.box[this.possession].twoPoint++;
      this.endPlay('Two-point try good', 25);
      return;
    }
    this.score[this.possession] += 6;
    this.box[this.possession].td++;
    this.recordBallCarrier(100 - this.spot, 1);
    this.stage = 'point-choice';
    this.message = 'Touchdown · Choose the point after';
    if (!this.userOffense) {
      const margin = this.score[this.possession] - this.score[1 - this.possession];
      const chasePoints = this.quarter === 4 && this.clock <= 55 && [-8, -5, -2, 1, 5].includes(margin);
      this.chooseConversion(this.mustGoForTwo || chasePoints ? 'two' : 'extra');
    }
  }

  cpuPlayCall() {
    const distance = this.line - this.spot;
    const trailingLate = this.quarter === 4 && this.clock <= 45 && this.score[this.possession] < this.score[1 - this.possession];
    if (this.down === 4) {
      if (this.spot >= 62 && !trailingLate && (distance >= 2 || this.spot >= 88)) return 'kick';
      if (this.spot < 62 && this.quarter < 5 && !trailingLate && (this.spot < 50 || distance > 2)) return 'punt';
    }
    const schemeRunRate = this.teams[this.possession].runRate ?? .46;
    const longDown = this.down >= 3 && distance >= 6 ? .24 : 0;
    const shortDown = distance <= 2 ? .22 : 0;
    return this.random() < fieldClamp(schemeRunRate + shortDown - longDown - (trailingLate ? .22 : 0), .12, .86)
      ? 'run' : 'pass';
  }

  spaceFromDefenders(player) {
    return Math.min(...this.defense.map(defender => fieldDistance(defender, player)));
  }

  bestReceiver() {
    const yardsNeeded = this.line - this.spot;
    const read = receiver => {
      const yards = receiver.y - this.spot;
      const beyondSticks = this.down >= 3 ? Math.min(0, yards - yardsNeeded) * .2 : 0;
      const fieldPosition = fieldClamp(yards, -3, 16) * .08;
      return this.spaceFromDefenders(receiver) + fieldPosition + beyondSticks;
    };
    return this.receivers.reduce((best, receiver) => read(receiver) > read(best) ? receiver : best);
  }

  quickPass() {
    if (this.canPass) this.pass(this.receivers.indexOf(this.bestReceiver()));
  }

  pass(targetIndex) {
    if (!this.canPass) return;
    const target = this.receivers[targetIndex];
    if (!target) return;
    const history = this.targetHistory[this.possession];
    history.push(targetIndex);
    if (history.length > 4) history.shift();
    const reader = this.defense.slice(4).reduce((best, defender) =>
      fieldDistance(defender, target) < fieldDistance(best, target) ? defender : best);
    const distance = fieldDistance(this.carrier, target);
    const arm = fieldRating(this.carrier, 'Throw power');
    const short = fieldRating(this.carrier, 'Short accuracy');
    const deep = fieldRating(this.carrier, 'Deep accuracy');
    const depth = fieldClamp((distance - 15) / 24, 0, 1);
    const pressure = fieldClamp((4.25 - this.spaceFromDefenders(this.carrier)) / 3, 0, 1);
    const poise = fieldClamp(1 - (fieldRating(this.carrier, 'Awareness') - 68) * .015, .6, 1.35);
    this.throwing = {
      from: { x: this.carrier.x, y: this.carrier.y }, target, elapsed: 0,
      reader,
      duration: fieldClamp(distance / (29 + (arm - 68) * .19), .30, 1.6),
      inaccurate: fieldClamp((71 - (short * (1 - depth) + deep * depth)) * .004 + pressure * poise * .17, 0, .36)
    };
    if (!this.twoPointTry) {
      this.box[this.possession].passAtt++;
      addPlayerGameStats(this.lines[this.possession], this.offense[0].player, { passAtt: 1 });
      addPlayerGameStats(this.lines[this.possession], target.player, { targets: 1 });
    }
    this.message = 'Pass in the air';
  }

  switchDefender() {
    if (!this.userDefense) return;
    const target = this.throwing?.target || this.carrier;
    const closest = this.defense.filter(p => p.index !== this.selected)
      .reduce((best, p) => fieldDistance(p, target) < fieldDistance(best, target) ? p : best);
    this.selected = closest.index;
    this.manualDefender = null;
  }

  tackle() {
    if (this.stage !== 'live' || !this.userDefense || this.tackleCooldown > 0) return;
    this.tackleTime = .25;
    this.tackleCooldown = .85;
  }

  recordBallCarrier(yards, touchdown, tackler, sack = false) {
    if (this.twoPointTry) return;
    const box = this.box[this.possession];
    const offense = this.lines[this.possession];
    const defense = this.lines[1 - this.possession];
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
    const dx = x - player.x;
    const dy = y - player.y;
    const distance = Math.hypot(dx, dy);
    const step = Math.min(distance, speed * dt);
    const amount = step / Math.max(.001, distance);
    player.x += dx * amount;
    player.y = fieldClamp(player.y + dy * amount, -10, 108);
    player.motion = dt ? step / dt : 0;
    if (player.motion > .1) player.heading = Math.atan2(dx, dy);
  }

  moveControlled(player, input, dt) {
    const topSpeed = player.speed * (input.sprint ? 1.14 : 1) * (this.tackleTime ? 1.45 : 1)
      * (this.catchSettle && this.userOffense ? .76 : 1);
    const quarterback = this.userOffense && this.canPass;
    if (quarterback && player.y > this.dropDepth && this.elapsed < .65) {
      this.move(player, player.x, this.dropDepth, topSpeed, dt);
      player.heading = 0;
      return;
    }
    const speed = this.accelerate(player, topSpeed, dt);
    const assistedRun = this.userOffense && !quarterback && !input.x && !input.y;
    if (assistedRun) {
      const lane = this.caught
        ? fieldClamp(player.x, 3, FIELD_WIDTH - 3)
        : this.runLane(player);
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

  accelerate(player, topSpeed, dt) {
    const movingSpeed = Math.max(player.motion || 0, player.speed * .60);
    return Math.min(topSpeed, movingSpeed + player.acceleration * dt);
  }

  runLane(carrier) {
    const blocker = this.offense[this.runDirection < 0 ? 6 : 8];
    const pocket = blocker.x + this.runDirection * 3;
    const vision = fieldRating(carrier, 'Vision');
    if (vision <= 68 || carrier.y > this.spot + 2) return pocket;
    const nextY = Math.max(this.spot + 2, carrier.y + 4);
    const alternate = blocker.x - this.runDirection * 3;
    const spread = this.spaceFromDefenders({ x: alternate, y: nextY }) -
      this.spaceFromDefenders({ x: pocket, y: nextY });
    return spread > 1.9 - (vision - 68) * .06 ? alternate : pocket;
  }

  moveReceiver(receiver, route, dt) {
    const [depth, cut] = FIELD_ROUTES[route];
    const cutting = cut !== 0 && receiver.y - this.spot > depth * .67;
    const offLine = receiver.y < this.spot + 1.7;
    const skill = fieldRating(receiver, cutting ? 'Route running' : offLine ? 'Release' : 'Acceleration');
    const routeSpeed = receiver.speed * fieldClamp(.95 + (skill - 68) * .006, .72, 1.17);
    const targetX = receiver.homeX + (cutting ? cut : 0);
    this.move(receiver, targetX, Math.min(105, this.spot + depth), this.accelerate(receiver, routeSpeed, dt), dt);
  }

  moveCpuOffense(dt) {
    if (this.throwing) return;
    const carrier = this.carrier;
    if (this.canPass) {
      this.move(carrier, 27, this.spot - 6.3, carrier.speed * .8, dt);
      return;
    }

    const lane = this.runLane(carrier);
    let x = this.caught || carrier.y > this.spot + 2 ? carrier.x : lane;
    const ahead = this.defense.filter(p => p.y > carrier.y).reduce((nearest, p) =>
      !nearest || fieldDistance(p, carrier) < fieldDistance(nearest, carrier) ? p : nearest, null);
    if (ahead && fieldDistance(ahead, carrier) < 5 && carrier.y > this.spot) {
      const evade = Math.sign(carrier.x - ahead.x) || this.runDirection;
      x = carrier.x + 4.5 * evade;
    }
    const speed = this.accelerate(carrier, carrier.speed * (this.catchSettle ? .76 : 1), dt);
    this.move(carrier, fieldClamp(x, 2, FIELD_WIDTH - 2), carrier.y + 9, speed, dt);
  }

  readCpuPass() {
    if (this.userOffense || !this.canPass || this.elapsed < this.nextReadAt) return;
    const pressure = this.spaceFromDefenders(this.carrier) < 2.65;
    this.nextReadAt = this.elapsed + .19;
    const receiver = this.bestReceiver();
    const room = this.spaceFromDefenders(receiver);
    if (room > 2.15 || ((pressure || this.elapsed >= 2.3) && room >= 1.25)) {
      this.pass(this.receivers.indexOf(receiver));
    } else if (this.elapsed > 3.15) {
      if (!this.twoPointTry) {
        this.box[this.possession].passAtt++;
        addPlayerGameStats(this.lines[this.possession], this.carrier.player, { passAtt: 1 });
      }
      this.endPlay('Thrown away under coverage', null, this.spot, 2);
    }
  }

  moveCoverage(defender, dt) {
    const flight = this.throwing;
    const read = fieldRating(defender, 'Play recognition');
    const skill = fieldRating(defender, this.zoneCoverage || defender.index >= 9 ? 'Zone coverage' : 'Man coverage');
    const coverSpeed = defender.speed * fieldClamp(1 + (skill - 68) * .005, .78, 1.16);
    const reaction = fieldClamp(.24 - (read - 68) * .0042, .10, .43);
    if (flight?.elapsed > reaction && flight.reader === defender) {
      const target = flight.target;
      this.move(defender, target.x, target.y + .6, coverSpeed * 1.04, dt);
      return;
    }

    if (defender.index >= 9) {
      const right = defender.index === 10;
      if (this.singleHigh && right) {
        const slot = this.receivers[2];
        const x = fieldClamp(.5 * defender.homeX + .5 * slot.x, 30, 45);
        this.move(defender, x, this.spot + 10, coverSpeed * .89, dt);
        return;
      }
      const sameHalf = receiver => (receiver.x >= FIELD_WIDTH / 2) === right;
      const shaded = this.receivers[this.shadedRoute];
      const routeEnd = shaded && fieldClamp(shaded.homeX + FIELD_ROUTES[this.shadedRoute][1], 2, FIELD_WIDTH - 2);
      const bracket = shaded && (routeEnd >= FIELD_WIDTH / 2) === right;
      const deepRoutes = this.singleHigh ? this.receivers : this.receivers.filter(sameHalf);
      const deepest = deepRoutes.reduce((best, receiver) =>
        !best || receiver.y > best.y ? receiver : best, null);
      const key = bracket ? shaded : deepest;
      const anchorX = this.singleHigh ? FIELD_WIDTH / 2 : defender.homeX;
      const trackX = bracket ? routeEnd : key?.x ?? anchorX;
      const x = anchorX + (trackX - anchorX) * (bracket ? .92 : .52);
      const depth = bracket ? 13 : this.zoneCoverage ? 17 : 19;
      const y = Math.min(102, Math.max(this.spot + depth, (key?.y ?? this.spot) + (bracket ? 3.4 : 5)));
      this.move(defender, x, y, coverSpeed * .92, dt);
      return;
    }

    const route = FIELD_UNDERNEATH[defender.index - 4];
    const receiver = route === null ? null : this.receivers[route];
    if (!receiver) {
      this.move(defender, defender.homeX, Math.min(101, this.spot + 7), coverSpeed * .7, dt);
      return;
    }
    const shaded = route === this.shadedRoute;
    const x = this.zoneCoverage && !shaded ? .54 * defender.homeX + .46 * receiver.x : receiver.x;
    const depth = defender.index >= 7 ? 14 : 10;
    const cushion = fieldClamp((this.zoneCoverage ? 2.3 : 1.9) - (skill - 68) * .022, .95, 3.35);
    const y = this.zoneCoverage && !shaded ? Math.min(this.spot + depth, receiver.y + cushion) : receiver.y + cushion;
    this.move(defender, x, Math.min(101, y), coverSpeed * (shaded ? 1.02 : .94), dt);
  }

  movePursuer(defender, blockers, passingPlay, dt) {
    const carrier = this.carrier;
    const blockReach = passingPlay ? 3.05 : 3.45;
    let engaged = null;
    if (carrier.y <= this.spot + (passingPlay ? 0 : 4) && defender.index < 7) {
      let nearest = blockReach;
      for (const blocker of blockers) {
        const distance = fieldDistance(blocker, defender);
        if (distance >= nearest) continue;
        engaged = blocker;
        nearest = distance;
      }
    }
    const delayed = defender.index >= 4 && this.elapsed < (this.spot >= 95 ? .45 : 1.05);
    const pursuit = fieldRating(defender, 'Pursuit');
    let effort = defender.index < 4 ? .83 : fieldClamp(1.02 + (pursuit - 68) * .005, .83, 1.18);
    if (engaged) {
      const rush = fieldRating(defender, passingPlay ? 'Pass rush' : 'Block shedding');
      const block = fieldRating(engaged, passingPlay ? 'Pass block' : 'Run block');
      const strength = fieldRating(defender, 'Strength') - fieldRating(engaged, 'Strength');
      effort = fieldClamp((passingPlay ? .25 : .16) + (rush - block) * .006 + strength * .0025, .075, .72);
    }
    if (delayed) effort = Math.min(effort, .22);
    if (this.elapsed < .9) effort *= 1 + (defender.acceleration - 8.2) * .032;
    if (defender.recoverAt > this.elapsed) effort *= .37;
    // Aim for the runner's path once they cross the line instead of following
    // their heels. A defender already close can still make the immediate tackle.
    const anticipation = fieldClamp(.9 + (pursuit - 60) * .009, .58, 1.25);
    const lead = carrier.y >= this.spot
      ? fieldClamp(fieldDistance(defender, carrier) / 16 * anticipation, .04, 1.26)
      : 0;
    const heading = carrier.heading || 0;
    const motion = carrier.motion || 0;
    const x = fieldClamp(carrier.x + Math.sin(heading) * motion * lead, .5, FIELD_WIDTH - .5);
    const y = Math.min(101.5, carrier.y + Math.cos(heading) * motion * lead);
    this.move(defender, x, y, defender.speed * effort, dt);
  }

  tackleCarrier(preferred) {
    const runner = this.carrier;
    let tackler;
    let closest = Infinity;
    for (const defender of this.defense) {
      if (defender.recoverAt > this.elapsed) continue;
      const pressingTackle = defender === preferred && this.tackleTime > 0;
      const reach = fieldClamp(1.35 + (fieldRating(defender, 'Tackling') - 68) * .014, .93, 1.83);
      const distance = fieldDistance(defender, runner);
      if (distance >= reach + (pressingTackle ? 1.25 : 0)) continue;
      if (pressingTackle) {
        tackler = defender;
        break;
      }
      if (distance < closest) {
        closest = distance;
        tackler = defender;
      }
    }
    if (!tackler || !runner.player) return tackler;
    const skill = Math.max(fieldRating(runner, 'Power'), fieldRating(runner, 'Elusiveness'));
    const balance = (skill + fieldRating(runner, 'Carrying')) / 2;
    const advantage = balance - fieldRating(tackler, 'Tackling');
    const escape = fieldClamp(.045 + advantage * .004, .012, .23) * (this.tackleTime && tackler === preferred ? .55 : 1);
    if (this.random() >= escape) return tackler;
    tackler.recoverAt = this.elapsed + .65;
    this.message = 'Broke a tackle · Keep moving';
    return null;
  }

  tick(dt, input) {
    if (this.stage !== 'live') return;
    this.elapsed += dt;
    if (this.quarter <= 4 && !this.pointTry) this.clock = Math.max(0, this.clock - dt);
    this.tackleTime = Math.max(0, this.tackleTime - dt);
    this.tackleCooldown = Math.max(0, this.tackleCooldown - dt);
    this.catchSettle = Math.max(0, this.catchSettle - dt);

    const controlled = this.controlled;
    if (this.userDefense && (input.x || input.y || this.tackleTime)) this.manualDefender = controlled;
    if (this.userDefense && this.tackleTime && !input.x && !input.y && !this.throwing) {
      const distance = fieldDistance(controlled, this.carrier);
      // A short dive lets a thumb leave the stick to press Tackle.
      if (distance > 0 && distance <= FIELD_DIVE_DISTANCE) {
        input = { ...input, x: (this.carrier.x - controlled.x) / distance, y: (this.carrier.y - controlled.y) / distance };
      }
    }
    const steeringDefender = this.userDefense && controlled === this.manualDefender;
    if (steeringDefender || this.userOffense && !this.throwing) {
      this.moveControlled(controlled, input, dt);
    }

    const passingPlay = this.call === 'pass';
    const routes = passingPlay ? this.receivers : this.receivers.slice(0, 3);
    for (const [route, p] of routes.entries()) {
      if (p === this.carrier) continue;
      this.moveReceiver(p, route, dt);
    }

    if (!this.userOffense) this.moveCpuOffense(dt);

    const blockers = this.offense.slice(5, passingPlay ? 10 : undefined);
    for (const blocker of blockers) {
      const block = fieldRating(blocker, passingPlay ? 'Footwork' : 'Impact block');
      this.move(blocker, blocker.homeX + (passingPlay ? 0 : this.runDirection * 2),
        blocker.homeY + (passingPlay ? -1.6 : 2.7), 4 + (block - 68) * .043, dt);
    }
    const inPocket = passingPlay && this.carrier === this.offense[0] && !this.scrambled;
    for (const defender of this.defense) {
      if (defender === controlled && steeringDefender) continue;
      if (inPocket && defender.index >= 4) this.moveCoverage(defender, dt);
      else this.movePursuer(defender, blockers, passingPlay, dt);
    }

    if (this.throwing) {
      const flight = this.throwing;
      flight.elapsed += dt;
      if (flight.elapsed < flight.duration) return;
      this.throwing = null;
      const interceptor = this.defense.reduce((a, b) =>
        fieldDistance(a, flight.target) < fieldDistance(b, flight.target) ? a : b);
      const contest = fieldClamp((3.25 - fieldDistance(interceptor, flight.target)) / 3.25, 0, 1);
      const catching = fieldRating(flight.target, 'Catching');
      const coverage = fieldRating(interceptor, this.zoneCoverage ? 'Zone coverage' : 'Man coverage');
      const roll = this.random();
      const interceptionChance = fieldClamp(.13 + (coverage - 68) * .002, .045, .22) * contest ** 2;
      const breakup = fieldClamp(.38 + (coverage - catching) * .005, .16, .62) * contest;
      const drop = fieldClamp((72 - catching) * .0045, 0, .22);
      if (roll < interceptionChance) {
        if (!this.twoPointTry) {
          this.box[this.possession].passINT++;
          addPlayerGameStats(this.lines[this.possession], this.offense[0].player, { passINT: 1 });
          addPlayerGameStats(this.lines[1 - this.possession], interceptor.player, { interceptions: 1 });
        }
        this.endPlay('Intercepted', fieldClamp(100 - flight.target.y, 20, 99));
      } else if (roll < interceptionChance + breakup) {
        this.endPlay('Pass broken up', null, this.spot, 2);
      } else if (roll >= 1 - flight.inaccurate - drop) {
        this.endPlay(roll >= 1 - flight.inaccurate ? 'Pass off target' : 'Pass dropped', null, this.spot, 2);
      } else {
        this.carrier = flight.target;
        this.caught = true;
        this.catchSettle = .42;
        this.message = this.userOffense ? 'Catch · Drag the stick to steer' : 'Catch';
      }
      return;
    }

    const ball = this.carrier;
    const tackler = ball.y < 100 && (this.canPass || this.elapsed > .47) && this.tackleCarrier(controlled);
    const sack = !!tackler && this.canPass;
    if (ball.y >= 100) {
      this.scoreTouchdown();
    } else if (ball.y <= 0 && (tackler || ball.x <= 0 || ball.x >= FIELD_WIDTH)) {
      if (!this.twoPointTry) {
        this.score[1 - this.possession] += 2;
        this.box[1 - this.possession].safeties++;
      }
      this.recordBallCarrier(-this.spot, 0, tackler, sack);
      this.endPlay('Safety', 35);
    } else if (tackler || ball.x <= 0 || ball.x >= FIELD_WIDTH || this.elapsed > 13) {
      const spot = fieldClamp(Math.round(ball.y), 1, 99);
      const gain = spot - this.spot;
      const outOfBounds = ball.x <= 0 || ball.x >= FIELD_WIDTH;
      const summary = sack ? 'Sack' + (tackler.player?.name ? ' by ' + tackler.player.name : '')
        : outOfBounds ? 'Out of bounds' : 'Play dead';
      this.recordBallCarrier(gain, 0, tackler, sack);
      this.endPlay(summary + ' · ' + (gain > 0 ? '+' : '') + gain + ' yd', null, spot, outOfBounds ? 2 : 6);
    } else {
      // Resolve contact first. Once the QB actually releases, the pass is live.
      this.readCpuPass();
    }
  }

  endPlay(message, newPossessionSpot, endSpot = this.spot, runoff = 6) {
    this.message = this.twoPointTry && message !== 'Two-point try good' ? 'Two-point try failed · ' + message : message;
    if (this.twoPointTry) newPossessionSpot = this.overtimeTry ? 97 : 25;
    if (this.pointTry) runoff = 0;
    this.pointTry = false;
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
      this.spot = this.overtimeTry ? 97 : this.quarter > 4 ? 75 : fieldClamp(Math.round(newPossessionSpot), 1, 99);
      this.down = 1;
      this.line = Math.min(100, this.spot + 10);
    }

    if (this.quarter < 5) {
      this.clock = Math.max(0, this.clock - runoff);
      if (this.clock === 0) {
        if (this.quarter === 4 && this.score[0] !== this.score[1]) {
          this.stage = 'final';
          return;
        }
        this.quarter++;
        this.clock = this.quarter < 5 ? this.quarterLength : 0;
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
    name: school.name, offense: unitStrength(school, 'OC'), defense: unitStrength(school, 'DC'),
    runRate: STAT_RUN_RATE[c(school.oc)?.scheme], lineup: playerStatLineup(school)
  }));
  const match = new FieldMatch(teams, user().role, Math.random, S.fieldQuarterLength);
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
