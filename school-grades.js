const SCHOOL_GRADE_LABELS = {
  prestige: ['Program prestige', 'Your program’s reputation in this dynasty.'],
  tradition: ['Program tradition', 'Established prestige and championships in your dynasty.'],
  contender: ['Championship contender', 'Recent results, current roster strength, and playoff appearances.'],
  exposure: ['Brand exposure', 'Playoff appearances and national titles over the last five completed seasons.'],
  conference: ['Conference prestige', 'The strength of the programs in your league.'],
  staff: ['Coach prestige', 'Head coach rating and career accomplishments.'],
  stability: ['Coaching stability', 'AD support, contract length, and coordinator continuity.'],
  development: ['Player development', 'Staff development ratings and recent roster improvement.'],
  nil: ['NIL resources', 'The NIL budget currently available to your program.'],
  playingTime: ['Playing time', 'The projected depth chart in the prospect’s first season.'],
  fit: ['Scheme fit', 'How well the player’s archetype fits your coordinators’ schemes.']
};

const SCHOOL_GRADE_SCALE = [
  [95, 'A+'], [90, 'A'], [85, 'A−'], [80, 'B+'], [75, 'B'], [70, 'B−'],
  [65, 'C+'], [60, 'C'], [55, 'C−'], [50, 'D+'], [45, 'D'], [40, 'D−'], [0, 'F']
];
const SCHOOL_PITCH_GRADES = Object.keys(SCHOOL_GRADE_LABELS);
const SCHOOL_GRADE_PUBLIC = SCHOOL_PITCH_GRADES.filter(key => !['playingTime', 'fit'].includes(key));
const TRANSFER_GRADE_PRIORITIES = ['playingTime', 'contender', 'nil', 'stability', 'development', 'fit'];
const SCHOOL_PITCH_HOURS = 25;
const SCHOOL_SCHEME_FITS = {
  'Pocket passer': ['Air Raid', 'Pro Style'], 'Mobile passer': ['Option', 'RPO', 'Spread'],
  'Dual threat': ['Spread', 'RPO', 'Option'], 'Power back': ['Power Run', 'Pro Style'],
  'Elusive back': ['Spread', 'RPO'], 'Patient runner': ['Power Run', 'Option'],
  'Deep threat': ['Air Raid', 'Spread'], 'Route runner': ['Pro Style', 'Air Raid'],
  'Possession receiver': ['Pro Style', 'RPO'], 'Receiving tight end': ['Pro Style', 'Spread'],
  'Blocking tight end': ['Power Run', 'Option'], 'Balanced tight end': ['Pro Style', 'RPO'],
  'Pass protector': ['Air Raid', 'Spread'], 'Run blocker': ['Power Run', 'Option'],
  'Balanced lineman': ['Pro Style', 'RPO'], 'Edge rusher': ['3-4', '4-3'],
  'Run stopper': ['4-3', '4-4'], 'Power rusher': ['3-4', '4-4'],
  'Field general': ['4-3', '4-4'], 'Coverage linebacker': ['4-2-5', '3-3-5'],
  'Blitz linebacker': ['3-4', '4-4'], 'Man defender': ['4-3', '3-4'],
  'Zone defender': ['4-2-5', '3-3-5'], 'Run support': ['4-4', '4-2-5']
};
const gradeNumber = value => Math.max(0, Math.min(100, Math.round(value)));

function schoolGradeLetter(value) {
  return SCHOOL_GRADE_SCALE.find(([minimum]) => gradeNumber(value) >= minimum)[1];
}

function schoolGradeProfile(school) {
  const reputation = programReputation(school);
  const history = school.history || [];
  const recent = [...history.slice(-2), { w: school.wins || 0, l: school.losses || 0 }];
  const total = recent.reduce((sum, record) => sum + record.w + record.l, 0);
  const winRate = total ? recent.reduce((sum, record) => sum + record.w, 0) / total : reputation / 100;
  const seasons = (S.seasonHistory || []).slice(-5);
  const playoffYears = seasons.filter(year => year.field?.includes(school.name)).length;
  const titles = seasons.filter(year => year.champion === school.name).length;
  const conferenceTitles = seasons.filter(year => year.conferenceChampions?.some(entry => entry.team === school.name)).length;
  const conference = S.teams.filter(program => program.conf === school.conf);
  const league = conference.reduce((sum, program) => sum + programReputation(program), 0) / Math.max(1, conference.length);
  const hc = c(school.coach);
  const oc = c(school.oc);
  const dc = c(school.dc);
  const staff = [hc, oc, dc].filter(Boolean);
  const staffDevelopment = staff.reduce((sum, coach) => sum + (coach.develop || 60), 0) / Math.max(1, staff.length);
  const growth = school.roster.filter(player => player.growthYear === S.year - 1);
  const growthRate = growth.reduce((sum, player) => sum + (player.growthAmount || 0), 0) / Math.max(1, growth.length);
  const lineup = school.roster.map(player => player.ovr).sort((a, b) => b - a).slice(0, 44);
  const overall = lineup.reduce((sum, rating) => sum + rating, 0) / Math.max(1, lineup.length);
  const pool = sdProjectionPool(school);
  const recruitDepth = sdProjectedDepth(pool, S.year + 1);
  const portalDepth = currentOffseason() ? sdProjectedDepth(pool, S.year) : recruitDepth;

  const grades = {
    prestige: 25 + reputation * .75,
    tradition: 28 + (school.reputationHistory?.[0]?.rating ?? reputation) * .62 + titles * 4 + conferenceTitles * 2,
    contender: 13 + overall * .61 + winRate * 28 + Math.min(5, playoffYears * 2),
    exposure: 26 + reputation * .62 + playoffYears * 3 + titles * 4,
    conference: 28 + league * .72,
    staff: (hc?.skill || 55) * .8 + winRate * 14 + Math.min(16, (hc?.career?.titles || 0) * 5 + (hc?.career?.conferenceTitles || 0) * 2),
    stability: 33 + (school.ad?.approval ?? 65) * .48 + Math.min(12, (hc?.contract || 2) * 2)
      + [oc, dc].filter(coach => coach && coordinatorProtected(coach)).length * 5,
    development: staffDevelopment * .8 + 8 + Math.min(15, growthRate * 4),
    nil: 38 + Math.min(62, (school.nil || 0) / 56)
  };
  return { grades, recruitDepth, portalDepth, offense: oc?.scheme, defense: dc?.scheme };
}

function schoolPriorityKeys(player, transfer = false) {
  const seed = scoutingHash(scoutingIdentity(player) + (transfer ? ':portal-priorities' : ':priorities'));
  const pool = transfer && seed % 3 !== 0 ? TRANSFER_GRADE_PRIORITIES : SCHOOL_PITCH_GRADES;
  const first = SCHOOL_PITCH_GRADES.indexOf(pool[seed % pool.length]);
  return Array.from({ length: 3 }, (_, offset) => SCHOOL_PITCH_GRADES[(first + offset * 4) % SCHOOL_PITCH_GRADES.length]);
}

function projectedPlayingTime(profile, player, transfer) {
  const pos = sdProjectionPosition(player.pos);
  const rating = transfer ? player.ovr : sdRecruitRating(player);
  const depth = (transfer ? profile.portalDepth : profile.recruitDepth)[pos] || [];
  const ahead = depth.filter(teammate => teammate.id !== player.id && teammate.rating >= rating + 3).length;
  return { ahead, slots: STAT_STARTERS[pos] || 1, year: transfer && currentOffseason() ? S.year : S.year + 1 };
}

function prospectSchoolGrade(profile, player, key, transfer = false) {
  if (key === 'playingTime') {
    const { ahead, slots } = projectedPlayingTime(profile, player, transfer);
    const competition = Math.max(0, ahead - slots + 1);
    const occupied = ahead - competition;
    return gradeNumber(96 - Math.min(58, occupied * 2 + competition * (slots > 1 ? 9 : 14)));
  }
  if (key === 'fit') {
    const style = scoutingStyle(player)[0];
    const offense = profile.offense;
    const defense = profile.defense;
    const match = SCHOOL_SCHEME_FITS[style];
    return match ? (match.includes(offense) || match.includes(defense) ? 92 : 65) : 76;
  }
  return gradeNumber(profile.grades[key]);
}

let gradeCache = { state: null, stamp: null, schools: new Map(), players: new WeakMap() };

function schoolPitchBonus(player, school, transfer = false) {
  const stamp = `${S.year}:${S.week}:${S.offseason?.portalWeek || 0}`;
  if (gradeCache.state !== S || gradeCache.stamp !== stamp) {
    gradeCache = { state: S, stamp, schools: new Map(), players: new WeakMap() };
  }
  if (!gradeCache.schools.has(school.id)) gradeCache.schools.set(school.id, schoolGradeProfile(school));
  const profile = gradeCache.schools.get(school.id);
  let priorities = gradeCache.players.get(player);
  if (!priorities) {
    priorities = schoolPriorityKeys(player, transfer);
    gradeCache.players.set(player, priorities);
  }
  const primary = prospectSchoolGrade(profile, player, priorities[0], transfer);
  const supporting = prospectSchoolGrade(profile, player, priorities[1], transfer) + prospectSchoolGrade(profile, player, priorities[2], transfer);
  return Math.max(-8, Math.min(8, Math.round((primary * .5 + supporting * .25 - 68) / 3.5)));
}

function revealedSchoolPriorities(progress) {
  return progress >= 100 ? 3 : progress >= 70 ? 2 : progress >= 35 ? 1 : 0;
}

function gradePitchBonus(grade, priority) {
  return Math.round(Math.max(0, grade - 55) * ([.45, .30, .20][priority] || 0));
}

function evaluateSchoolPitch(player, profile, key, transfer = false) {
  const grade = prospectSchoolGrade(profile, player, key, transfer);
  const priority = schoolPriorityKeys(player, transfer).indexOf(key);
  return { key, grade: schoolGradeLetter(grade), bonus: gradePitchBonus(grade, priority) };
}

function schoolPitchMarkup(player, school, { transfer = false, progress = 0, blocked = '', last = null } = {}) {
  const profile = schoolGradeProfile(school);
  const priorities = schoolPriorityKeys(player, transfer);
  const discovered = priorities.slice(0, revealedSchoolPriorities(progress));
  const sortedGrades = [...discovered, ...SCHOOL_PITCH_GRADES.filter(key => !discovered.includes(key))];
  const { ahead, slots, year } = projectedPlayingTime(profile, player, transfer);
  return `<details class="card office-fold" ${discovered.length ? 'open' : ''}><summary>School Fit</summary>
    <dl class="scout-ratings">${priorities.map((key, index) => discovered.includes(key)
      ? `<div><dt>Priority ${index + 1} · ${SCHOOL_GRADE_LABELS[key][0]}</dt>
        <dd>${schoolGradeLetter(prospectSchoolGrade(profile, player, key, transfer))}</dd></div>`
      : `<div><dt>Priority ${index + 1}</dt><dd>Unknown</dd></div>`).join('')}</dl>
    ${last ? `<p role="status">Last pitch · ${SCHOOL_GRADE_LABELS[last.key][0]} (${last.grade})
      · +${last.gain} interest · +${last.bonus} priority bonus</p>` : ''}
    ${discovered.length ? `<p class="muted">${year} playing time · ${ahead} projected ahead · ${slots} starting ${slots === 1 ? 'spot' : 'spots'}</p>
    <form class="row school-pitch" onsubmit="event.preventDefault();${transfer ? 'sdTakeTransfer' : 'pitchRecruitGrade'}('${player.id}',this.elements.grade.value)">
      <label>School grade to pitch <select name="grade" ${blocked ? 'disabled' : ''}>
        ${sortedGrades.map(key => {
          const rank = discovered.indexOf(key);
          const grade = prospectSchoolGrade(profile, player, key, transfer);
          const bonus = gradePitchBonus(grade, rank);
          return `<option value="${key}">${SCHOOL_GRADE_LABELS[key][0]} · ${schoolGradeLetter(grade)}${bonus ? ` · +${bonus} bonus` : ''}</option>`;
        }).join('')}
      </select></label>
      <button type="submit" ${blocked ? 'disabled' : ''}>Pitch School Grade · ${SCHOOL_PITCH_HOURS} hours</button>
    </form>${blocked ? `<small>${blocked}</small>` : transfer ? '<small>A grade pitch counts as this week’s portal contact.</small>' : ''}`
      : '<p>Scout to reveal this player’s priorities and unlock grade pitches.</p>'}
  </details>`;
}

let schoolGradeSelection = null;
function schoolGradesMarkup(currentSchool) {
  const school = S.teams[schoolGradeSelection] || currentSchool;
  const { grades } = schoolGradeProfile(school);
  return `<div class="row office-heading"><div><h2>School Grades</h2><small>${esc(school.name)} · ${esc(school.conf)}</small></div>
    <label>School <select onchange="schoolGradeSelection=Number(this.value);render()">
      ${S.teams.slice().sort((a, b) => a.name.localeCompare(b.name)).map(program =>
        `<option value="${program.id}" ${program.id === school.id ? 'selected' : ''}>${esc(program.name)}</option>`).join('')}
    </select></label></div>
    <div class="school-grade-grid">${SCHOOL_GRADE_PUBLIC.map(key => {
      const [label, detail] = SCHOOL_GRADE_LABELS[key];
      return `<div class="card"><div class="row"><h3>${label}</h3><strong class="tag">${schoolGradeLetter(grades[key])}</strong></div>
        <small class="muted">${detail}</small></div>`;
    }).join('')}</div>`;
}
