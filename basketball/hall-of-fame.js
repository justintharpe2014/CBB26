import { FIRST_NAMES, LAST_NAMES, SCHOOLS } from './league.js';

export const USER_COACH = 'user';

const LEGENDS = [
  { name: 'John Wooden', school: 'UCLA', division: 'I', wins: 620, losses: 147, titles: 10, years: 27,
    source: 'https://uclabruins.com/johnwooden' },
  { name: 'Mike Krzyzewski', school: 'Army / Duke', division: 'I', wins: 1202, losses: 368, titles: 5, years: 47,
    source: 'https://goduke.com/honors/duke-athletics-hall-of-fame/mike-krzyzewski/26' },
  { name: 'Adolph Rupp', school: 'Kentucky', division: 'I', wins: 876, losses: 190, titles: 4, years: 41,
    source: 'https://www.hoophall.com/hall-of-famers/adolph-rupp' },
  { name: 'Roy Williams', school: 'Kansas / North Carolina', division: 'I', wins: 903, losses: 264, titles: 3, years: 33,
    source: 'https://goheels.com/sports/mens-basketball/roster/coaches/roy-williams/3643' },
  { name: 'Bob Knight', school: 'Army / Indiana / Texas Tech', division: 'I', wins: 902, losses: 371, titles: 3, years: 42,
    source: 'https://iuhoosiers.com/news/2023/11/1/mens-basketball-coach-bob-knight-passes-away-at-83' },
  { name: 'Dean Smith', school: 'North Carolina', division: 'I', wins: 879, losses: 254, titles: 2, years: 36,
    source: 'https://goheels.com/sports/2017/6/23/dean-smith' },
  { name: 'Herb Magee', school: 'Jefferson', division: 'II', wins: 1144, losses: 450, titles: 1, years: 54,
    source: 'https://jeffersonrams.com/sports/mens-basketball/roster/coaches/herb-magee/528' }
];

export function firstDynastyYear(state) {
  return state.history[0]?.year ?? state.year;
}

function cpuCoach(school, since, offset = 0) {
  const index = SCHOOLS.findIndex(team => team.id === school.id);
  const slot = index + offset * SCHOOLS.length;
  const first = FIRST_NAMES[slot % FIRST_NAMES.length];
  const last = LAST_NAMES[(slot * 7 + Math.floor(slot / FIRST_NAMES.length)) % LAST_NAMES.length];
  return { id: 'coach:' + school.id + (offset ? ':' + since : ''), name: first + ' ' + last,
    since, retirement: since + 20 + slot % 11 };
}

function initialLeague(state) {
  const since = firstDynastyYear(state);
  const coaches = {};
  const assignments = {};
  for (const school of Object.values(state.teams)) {
    const coach = cpuCoach(school, since);
    coaches[coach.id] = coach;
    assignments[school.id] = state.coach.schoolId === school.id ? USER_COACH : coach.id;
  }
  return { coaches, assignments };
}

export function initializeLeagueCoaches(state) {
  state.coachingLeague ||= initialLeague(state);
}

export function changeCoachingJobs(state, schoolId) {
  initializeLeagueCoaches(state);
  const { assignments, coaches } = state.coachingLeague;
  const oldSchool = state.coach.schoolId;
  if (schoolId !== oldSchool) {
    assignments[oldSchool] = assignments[schoolId];
    assignments[schoolId] = USER_COACH;
  }
  const upcoming = state.year + 1;
  for (const [id, current] of Object.entries(assignments)) {
    if (current === USER_COACH || coaches[current].retirement > upcoming) continue;
    const coach = cpuCoach(state.teams[id], upcoming, upcoming - firstDynastyYear(state));
    coaches[coach.id] = coach;
    assignments[id] = coach.id;
  }
}

export const COACH_RECORDS = {
  wins: 'Career wins', titles: 'National titles', conferenceTitles: 'Conference titles',
  tournamentWins: 'National tournament wins', bestSeason: 'Most wins in a season'
};

const blankCareer = () => ({
  wins: 0, losses: 0, titles: 0, conferenceTitles: 0, tournamentWins: 0, years: 0, bestSeason: 0,
  winCredit: 0, titleCredit: 0, conferenceCredit: 0, tournamentCredit: 0, bestYear: null, bestSchool: null
});

function addSeason(row, season, school, complete) {
  const weight = school.division === 'II' ? .65 : 1;
  row.wins += season.wins;
  row.losses += season.losses;
  row.winCredit += season.wins * weight;
  row.titles += Number(Boolean(season.champion));
  row.titleCredit += season.champion ? school.division === 'II' ? .4 : 1 : 0;
  row.conferenceTitles += Number(Boolean(season.conferenceTitle));
  row.conferenceCredit += season.conferenceTitle ? weight : 0;
  row.tournamentWins += season.nationalWins || 0;
  row.tournamentCredit += (season.nationalWins || 0) * weight;
  row.years += Number(complete);
  row.teams.add(school.id);
  if (season.wins > row.bestSeason) {
    row.bestSeason = season.wins;
    row.bestYear = season.year;
    row.bestSchool = school.name;
  }
}

export function legacyScore(row) {
  const length = Math.min(row.years, 28);
  const achievements = row.winCredit * 9 + row.titleCredit * 1800 + row.conferenceCredit * 85 + row.tournamentCredit * 28;
  return Math.round(achievements * (.32 + .68 * length / 28) + Math.min(row.years, 32) * 125);
}

function legendRows() {
  return LEGENDS.map(legend => {
    const id = 'legend:' + legend.name;
    const row = { ...blankCareer(), ...legend, id, legendary: true, status: 'Historical legend',
      winCredit: legend.wins * (legend.division === 'II' ? .65 : 1), titleCredit: legend.titles * (legend.division === 'II' ? .4 : 1) };
    return { ...row, score: legacyScore(row) };
  });
}

export function coachingStandings(state, { through = state.year, division = '' } = {}) {
  const league = state.coachingLeague || initialLeague(state);
  const rows = new Map(Object.values(league.coaches).map(coach => [coach.id, { ...blankCareer(), ...coach, teams: new Set() }]));
  rows.set(USER_COACH, { ...blankCareer(), id: USER_COACH, name: state.coach.name, teams: new Set() });
  const coached = new Map(state.coach.seasons.map(season => [season.year, season]));
  const active = new Map(Object.entries(league.assignments).map(([school, id]) => [id, school]));
  const countCurrent = through >= state.year && state.phase !== 'offseason';
  const tournamentWins = new Map();
  if (countCurrent) for (const game of state.games) {
    if (game.phase === 'national' && game.result) {
      const winner = game.result.winner;
      tournamentWins.set(winner, (tournamentWins.get(winner) || 0) + 1);
    }
  }

  for (const school of Object.values(state.teams)) {
    if (division && school.division !== division) continue;
    const archivedYears = new Set();
    const tally = (season, fallback) => {
      const userSeason = coached.get(season.year);
      const ours = userSeason?.schoolId === school.id ? userSeason : null;
      const id = ours ? USER_COACH : season.coachId || fallback;
      const row = rows.get(id);
      if (row) addSeason(row, ours || season, school, true);
      archivedYears.add(season.year);
    };
    for (const season of school.seasons) {
      if (season.year <= through && !archivedYears.has(season.year)) tally(season, 'coach:' + school.id);
    }
    for (const [year, season] of coached) {
      if (year <= through && season.schoolId === school.id && !archivedYears.has(year)) tally(season, USER_COACH);
    }
    if (countCurrent && !archivedYears.has(state.year)) {
      const record = { year: state.year, wins: school.wins, losses: school.losses,
        champion: state.brackets['national-' + school.division]?.winner === school.id,
        conferenceTitle: state.brackets[school.conference]?.winner === school.id, nationalWins: tournamentWins.get(school.id) };
      addSeason(rows.get(league.assignments[school.id]), record, school, false);
    }
  }

  const tracked = [...rows.values()].filter(row => row.id === USER_COACH && !division ||
    row.years || row.wins || row.losses || (through === state.year && active.has(row.id) &&
      (!division || state.teams[active.get(row.id)].division === division)));
  for (const row of tracked) {
    row.current = active.has(row.id);
    row.school = row.current ? state.teams[active.get(row.id)].name : [...row.teams].map(id => state.teams[id].name).at(-1);
    row.status = row.id === USER_COACH ? 'Your coach' : row.current ? 'Active' : 'Retired';
    row.score = legacyScore(row);
  }
  return [...legendRows().filter(row => !division || division === row.division), ...tracked]
    .sort((a, b) => b.score - a.score || Number(Boolean(b.legendary)) - Number(Boolean(a.legendary)) ||
      b.titles - a.titles || b.wins - a.wins || a.name.localeCompare(b.name))
    .map((row, index) => ({ ...row, rank: index + 1 }));
}

export function coachingRecords(rows, stat) {
  if (!Object.hasOwn(COACH_RECORDS, stat)) return [];
  return rows.filter(row => row[stat] > 0).sort((a, b) => b[stat] - a[stat] || a.rank - b.rank);
}
