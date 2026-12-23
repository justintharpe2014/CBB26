
function expected(t){let r=[...t.roster].sort((a,b)=>b.ovr-a.ovr).slice(0,44);let avg=r.reduce((v,p)=>v+p.ovr,0)/Math.max(1,r.length);let hc=c(t.coach);return avg*.78+t.prestige*2.2+coachingOverall(hc)*.09+coachingOverall(c(t.oc))*.04+coachingOverall(c(t.dc))*.04+(hc?.skills?.Tactician||0)*1.3}
function schemeFit(roster, scheme) {
  function avg(positions) {
    const players = roster.filter(p => positions.includes(p.pos));
    return players.length ? players.reduce((total, p) => total + p.ovr, 0) / players.length : 65;
  }

  switch (scheme) {
    case 'Air Raid':
      return (avg(['QB', 'WR', 'TE']) - 65) / 16;
    case 'Spread':
    case 'RPO':
    case 'Pro Style':
      return (avg(['QB', 'WR', 'TE']) + avg(['HB', 'RB', 'FB', 'OT', 'OG', 'C']) - 130)
        / (scheme === 'Pro Style' ? 34 : 32);
    case 'Power Run':
    case 'Option':
      return (avg(['HB', 'RB', 'FB', 'OT', 'OG', 'C']) - 65) / 16;
    case '4-3':
    case '3-4':
    case '4-4':
      return (avg(['DE', 'DT', 'OLB', 'MLB', 'LB']) - 65) / 16;
    case '4-2-5':
    case '3-3-5':
      return (avg(['CB', 'FS', 'SS', 'S']) - 65) / 16;
    default:
      return 0;
  }
}

function unitStrength(t,role){
 const positions=role==='OC'?['QB','HB','WR','TE','OT','OG','C']:['DE','DT','OLB','MLB','CB','FS','SS'];
 const players=t.roster.filter(p=>positions.includes(p.pos)).sort((a,b)=>b.ovr-a.ovr).slice(0,22);
 const avg=players.reduce((n,p)=>n+p.ovr,0)/Math.max(1,players.length);
 const staff=c(t[role.toLowerCase()]);
 const schemeBonus = coordinatorSchemes(role).includes(staff?.scheme)
   ? Math.max(-2, Math.min(3, schemeFit(t.roster, staff.scheme))) : 0;
 return avg*.85+coachingOverall(staff)*.15+schemeBonus+coordinatorEraModifier(staff);
}
function recordUnitStats(game) {
  for (const [id, pf, pa] of [[game.a, game.sa, game.sb], [game.b, game.sb, game.sa]]) {
    const t = S.teams[id];
    if (t.unitStats?.year !== S.year) t.unitStats = { year: S.year, games: 0, pf: 0, pa: 0 };
    t.unitStats.games++;
    t.unitStats.pf += pf;
    t.unitStats.pa += pa;
  }
}

function restoreUnitStats() {
  for (const t of S.teams) delete t.unitStats;
  for (const game of S.games) {
    if (game.played) recordUnitStats(game);
  }
  for (const game of S.postseason) {
    if (game.played && game.year === S.year) recordUnitStats(game);
  }
}

function projectedGameScores(g) {
  const a = S.teams[g.a], b = S.teams[g.b];
  // Compress large talent advantages slightly in the CFP for both teams.
  const strengthFactor = g.phase?.startsWith('CFP') ? .88 : 1;
  const score = (off, def, home) => {
    const plan = weeklyTactics(off, def);
    return Math.max(0, Math.min(70, Math.round(
      27 + strengthFactor * ((unitStrength(off, 'OC') - unitStrength(def, 'DC')) * .95
      + (expected(off) - expected(def)) * .12 + plan.points) + home + rnd(-17, 17) * plan.variance
    )));
  };
  return [score(a, b, 2), score(b, a, 0)];
}

function simGame(g){
 if(g.played)throw Error('Duplicate game simulation');
 let a=S.teams[g.a],b=S.teams[g.b];
 [g.sa, g.sb] = fieldPlayResult(g)?.scores || sidelineScores(g) || keyCallScores(g) || projectedGameScores(g);
 if(g.sa===1)g.sa=0;
 if(g.sb===1)g.sb=0;
 if(g.sa===g.sb){if(Math.random()<.5)g.sa+=3;else g.sb+=3;}
 let aWin=g.sa>g.sb,winner=aWin?a:b,loser=aWin?b:a,ws=Math.max(g.sa,g.sb),ls=Math.min(g.sa,g.sb);
 g.played=true;g.winner=winner.id;
 recordUnitStats(g);
 winner.wins++;loser.losses++;if(g.conference){winner.cwins++;loser.closses++}let hc=c(winner.coach),lc=c(loser.coach);if(hc){hc.career.wins++;if(g.conference)hc.career.conferenceWins++}if(lc)lc.career.losses++;
 recordPlayerGameStats(g);
 if(winner.id===team().id||loser.id===team().id){addNews(`${winner.name} beat ${loser.name} ${ws}-${ls} (${g.phase||'regular'})`);if(winner.id===team().id&&g.rivalry&&g.phase==='regular')spotlight('win','RIVALRY VICTORY',g.rivalry,`${winner.name} ${ws} — ${ls} ${loser.name}`);if(winner.id===team().id&&g.phase&&g.phase!=='regular')spotlight('win',g.phase==='CFP National Championship'?'NATIONAL CHAMPIONS':g.phase==='FCS Championship'?'FCS CHAMPIONS':g.phase==='conference'?'CONFERENCE CHAMPIONS':g.phase==='Bowl'?'BOWL CHAMPIONS':'PLAYOFF VICTORY',winner.name,`${winner.name} ${ws} — ${ls} ${loser.name}`);user().xp+=winner.id===team().id?75:25}
 recordCoachingTreeGame(g);
 return winner}
function standings(conf){return S.teams.filter(t=>t.conf===conf).sort((a,b)=>b.cwins-a.cwins||b.wins-a.wins||expected(b)-expected(a))}
const POSTSEASON_STAGES = [
  { id: 'conference', label: 'Conference Championship Week', action: 'Sim Week · Conference Championships' },
  { id: 'firstRound', label: 'CFP First Round', action: 'Sim Week · CFP First Round' },
  { id: 'quarterfinal', label: 'CFP Quarterfinals', action: 'Sim Week · CFP Quarterfinals' },
  { id: 'semifinal', label: 'CFP Semifinals', action: 'Sim Week · CFP Semifinals' },
  { id: 'championship', label: 'National Championship', action: 'Sim Week · National Championship' },
  { id: 'rollover', label: 'Postseason Complete', action: 'Start Next Season' }
];

function postseasonStage() {
  return POSTSEASON_STAGES.find(stage => stage.id === S.postseasonState?.stage)
    || POSTSEASON_STAGES[0];
}

function addPostseasonGame(state, stage, a, b, phase, slot) {
  const week = 13 + POSTSEASON_STAGES.findIndex(entry => entry.id === stage);
  state.fixtures.push({
    id: state.year + ':' + stage + ':' + phase + ':' + slot,
    year: state.year,
    stage,
    week,
    a,
    b,
    phase,
    slot,
    conference: false
  });
}

function initializePostseason() {
  if (S.postseasonState?.year === S.year) return S.postseasonState;
  if (S.week !== 13 || S.ended || S.games.some(game => !game.played)) return null;

  const state = { year: S.year, stage: 'conference', field: [], fixtures: [] };
  for (const conf of Object.keys(groups).filter(conf => conf !== 'Independent')) {
    const [a, b] = standings(conf);
    if (b) addPostseasonGame(state, 'conference', a.id, b.id, 'conference', conf);
  }
  const fcsFinalists = Object.keys(FCS_CONFERENCES).map(conf => standings(conf)[0]);
  if (fcsFinalists.every(Boolean)) {
    addPostseasonGame(state, 'championship', fcsFinalists[0].id, fcsFinalists[1].id, 'FCS Championship', 0);
  }
  S.postseasonState = state;
  return state;
}

function selectPostseasonField(state, conferenceGames) {
  const ranked = S.teams.filter(t => !isFcsSchool(t)).sort((a, b) => b.wins - a.wins || expected(b) - expected(a));
  const rank = new Map(ranked.map((t, i) => [t.id, i]));
  // The five highest-ranked conference winners qualify automatically.
  const champions = conferenceGames.map(game => game.winner)
    .sort((a, b) => rank.get(a) - rank.get(b));
  const field = [...new Set([...champions.slice(0, 5), ...ranked.map(t => t.id)])]
    .slice(0, 12).sort((a, b) => rank.get(a) - rank.get(b));
  state.field = field;

  // Seeds 1–4 receive byes. Seeds 5–12 play in the existing fixed bracket.
  for (let slot = 0; slot < 4; slot++) {
    addPostseasonGame(state, 'firstRound', field[4 + slot], field[11 - slot], 'CFP First Round', slot);
  }

  const eligible = ranked.filter(t => t.wins >= 6 && !field.includes(t.id));
  const bowlWeeks = POSTSEASON_STAGES.slice(1, 5);
  for (let i = 0; i + 1 < eligible.length; i += 2) {
    const slot = i / 2;
    addPostseasonGame(state, bowlWeeks[slot % bowlWeeks.length].id, eligible[i].id, eligible[i + 1].id, 'Bowl', slot);
  }
  addNews('The CFP field and bowl matchups have been announced.');
}

function scheduleNextPostseasonRound(state, games) {
  const winners = games.filter(game => game.phase.startsWith('CFP')).map(game => game.winner);
  switch (state.stage) {
    case 'conference':
      selectPostseasonField(state, games);
      break;
    case 'firstRound':
      for (let slot = 0; slot < 4; slot++) {
        addPostseasonGame(state, 'quarterfinal', state.field[slot], winners[3 - slot], 'CFP Quarterfinal', slot);
      }
      break;
    case 'quarterfinal':
      addPostseasonGame(state, 'semifinal', winners[0], winners[3], 'CFP Semifinal', 0);
      addPostseasonGame(state, 'semifinal', winners[1], winners[2], 'CFP Semifinal', 1);
      break;
    case 'semifinal':
      addPostseasonGame(state, 'championship', winners[0], winners[1], 'CFP National Championship', 0);
      break;
  }
}

function simulatePostseasonWeek() {
  const state = initializePostseason();
  if (!state || state.stage === 'rollover') return false;

  const results = new Map(S.postseason.filter(game => game.year === S.year).map(game => [game.id, game]));
  const games = state.fixtures.filter(game => game.stage === state.stage).map(fixture => {
    if (results.has(fixture.id)) return results.get(fixture.id);

    const game = { ...fixture, played: false };
    const winner = simGame(game);
    S.postseason.push(game);
    const career = c(winner.coach).career;

    if (game.phase === 'conference') {
      career.conferenceTitles++;
      if (winner.id === team().id) addNews('Conference championship won!');
    } else if (game.phase === 'FCS Championship') {
      career.fcsTitles = (career.fcsTitles || 0) + 1;
      addNews(`${winner.name} won the ${S.year} FCS championship`);
    } else if (game.phase === 'Bowl') {
      career.bowlWins++;
    } else {
      career.playoffWins++;
      if (game.phase === 'CFP National Championship') {
        career.titles++;
        S.champions.push({ year: S.year, name: winner.name });
        addNews(`${winner.name} won the ${S.year} national championship`);
      }
    }
    return game;
  });

  scheduleNextPostseasonRound(state, games);
  if (state.stage === 'conference') sdHonors(S.year);
  const current = POSTSEASON_STAGES.indexOf(postseasonStage());
  state.stage = POSTSEASON_STAGES[current + 1].id;
  return true;
}

function upcomingPostseasonGame(schoolId) {
  const fixtures = S.postseasonState?.fixtures || [];
  const played = new Set(S.postseason.filter(game => game.year === S.year).map(game => game.id));
  return fixtures.filter(game =>
    (game.a === schoolId || game.b === schoolId) && !played.has(game.id)
  ).sort((a, b) => a.week - b.week)[0];
}

function canEndSeason() {
  return !S.ended && S.postseasonState?.year === S.year &&
    S.postseasonState.stage === 'rollover' && !S.seasonHistory.some(season => season.year === S.year);
}

// Persistent program reputation: identical rules for every school.
function programReputation(t) {
  if (!Number.isFinite(t.reputation)) t.reputation = [0,20,40,60,80,95][t.prestige] || 40;
  return t.reputation;
}
function updateProgramReputations(season) {
  const playoff = new Set(season.field);
  const champions = new Set(season.conferenceChampions.map(x => x.team));
  for (const t of S.teams) {
    if (t.reputationYear === season.year) continue;
    const old = programReputation(t);
    t.startingReputation ??= old;
    const games = t.wins + t.losses;
    const pct = games ? t.wins / games : 0.5;
    const level = conferenceLevel(t.conf);
    const target = Math.max(10, Math.min(100, 12 + pct * 78 + (level >= 2 ? 8 : level === 0 ? -12 : -6)
      + (champions.has(t.name) ? 5 : 0) + (playoff.has(t.name) ? 8 : 0)
      + (season.champion === t.name ? 10 : 0)));
    const delta = Math.max(-5, Math.min(5, (target-old)*0.16));
    t.reputation = Math.round(Math.max(10,Math.min(100,old+delta))*10)/10;
    const previous = t.prestige;
    t.prestige = t.reputation >= 85 ? 5 : t.reputation >= 65 ? 4 : t.reputation >= 45 ? 3 : t.reputation >= 25 ? 2 : 1;
    t.reputationYear = season.year;
    (t.reputationHistory ||= []).push({year:season.year, rating:t.reputation, prestige:t.prestige});
    if (t.id === team().id && previous !== t.prestige) addNews('Program prestige changed from '+previous+' to '+t.prestige+' stars.');
  }
}

function endSeason() {
 const state = S.postseasonState;
 if (!canEndSeason()) return;
 const games = S.postseason.filter(game => game.year === S.year);
 const national = S.teams[games.find(game => game.phase === 'CFP National Championship').winner];
 const field = state.field.map(id => S.teams[id]);
 const fcsFinal = games.find(game => game.phase === 'FCS Championship');
 const regularWins = new Map();
 for (const game of S.games) {
   if (game.played) regularWins.set(game.winner, (regularWins.get(game.winner) || 0) + 1);
 }
 const champions = games.filter(game => game.phase === 'conference').map(game => S.teams[game.winner]);
 const result = game => ({
   winner: S.teams[game.winner].name,
   loser: S.teams[game.winner === game.a ? game.b : game.a].name
 });
 const playoffGames = games.filter(game => game.phase.startsWith('CFP'))
   .map(game => ({ round: game.phase, ...result(game) }));
 const bowlGames = games.filter(game => game.phase === 'Bowl')
   .map(game => ({ ...result(game), score: game.sa + '-' + game.sb }));
 // Finish recruiting and sign senior class; no 2026 junior/sophomore recruiting.
 const school = team();
 const counts = recruitingClassCounts();
 const recruitingClasses = S.teams.map(t => ({ t, rs: [], points: 0 }));
 for (const r of S.recruits) {
   if (r.committed === null) {
     r.committed = recruitingLeader(r, school, counts).id;
     if (r.committed !== null) {
       counts[r.committed]++;
       recordRecruitingLoss(r, school, true);
     }
   }
   if (r.committed === null) continue;
   r.signed = true;
   const recruitingClass = recruitingClasses[r.committed];
   recruitingClass.rs.push(r);
   recruitingClass.points += r.stars * r.stars;
 }
 const classes = [...recruitingClasses].sort((a, b) => b.points - a.points);
 classes.forEach(({ t, rs, points }, i) => {
   const hc = c(t.coach);
   if (i < 5) hc.career.top5++;
   if (i === 0) hc.career.no1++;
   hc.career.fiveStars += rs.filter(r => r.stars === 5).length;
   const entry = {
     year: S.year, rank: i + 1, count: rs.length, points,
     fiveStars: rs.filter(r => r.stars === 5).length,
     fourStars: rs.filter(r => r.stars === 4).length
   };
   if (t.id === school.id) {
     entry.signees = rs.map(({ id, name, pos, stars, rank, home }) =>
       ({ id, name, pos, stars, rank, home, signed: true }));
   }
   sdGradeRecruitingClass(t, entry);
   t.classHistory.push(entry);
 });
 S.seasonHistory.push({year:S.year,champion:national.name,fcsChampion:fcsFinal ? S.teams[fcsFinal.winner].name : undefined,field:field.map(t=>t.name),conferenceChampions:champions.map(t=>({conference:t.conf,team:t.name})),playoffGames,bowlGames,results:S.teams.map(t=>({team:t.name,w:t.wins,l:t.losses,cw:t.cwins,cl:t.closses}))});
 recordCoachingTreeSeason(school, S.seasonHistory.at(-1));
 updateProgramReputations(S.seasonHistory.at(-1));
 recordDynastySeasonDetails(school, user());
 for (const t of S.teams) {
   archivePlayerStats(t, S.year);
   t.history.push({year:S.year,w:t.wins,l:t.losses,cw:t.cwins,cl:t.closses,conf:t.conf,regularWins:regularWins.get(t.id) || 0,coachId:t.coach,
     offenseScheme:c(t.oc)?.scheme,defenseScheme:c(t.dc)?.scheme});
   const incoming = recruitingClasses[t.id].rs.map(r => ({...player(r.pos,1,r.ovr), name:r.name, ovr:r.ovr, dev:r.dev, pot:r.pot,
     home:r.home, scoutingKey:scoutingIdentity(r), origin:{stars:r.stars,rank:r.rank,year:S.year,schoolId:t.id}}));
   const development = c(t.coach)?.skills.Developer || 0;
   t.roster = t.roster.filter(p => p.yr < 4).map(p => ({
     ...p, yr: p.yr + 1, ovr: Math.min(p.pot, p.ovr + rnd(0, 4) + development), stats: { games: 0, starts: 0 }
   }));
   t.roster.push(...incoming);
   while (t.roster.length < 85) t.roster.push(player(one(positions), 1, 55 + t.prestige * 5));
   t.roster.sort((a, b) => b.ovr - a.ovr);
   t.roster = t.roster.slice(0, 95);
   t.wins = t.losses = t.cwins = t.closses = 0;
 }
 for (const t of S.teams) {
   const hc = c(t.coach);
   if (hc?.role === 'HC') hc.legacyHeadSeasons = legacyHeadSeasons(hc) + 1;
 }
 recordLegacySeason();
 for(let x of S.coaches.filter(z=>z.role==='HC'&&!z.retired)){x.simSeasons=(x.simSeasons||0)+1;x.age=(x.age||45)+1;if(x.simSeasons>=35){x.retired=true;x.retirementReason='35-season career limit';x.retiredYear=S.year;if(x.id!==S.user){let assigned=S.teams.find(t=>t.coach===x.id);if(assigned){recordCoordinatorDeparture(x, assigned, null, null, 'retired');let successor=coach(nm(),'HC',assigned.id);successor.mentorId=x.id;successor.history.push({year:S.year,event:'Succeeded '+x.name});S.coaches.push(successor);assigned.coach=successor.id;x.teamId=null}}}}
 if(user().retired){S.ended=true;S.endingYear=S.year;addNews('Your 35-season coaching career is complete. Hall of Fame record finalized.');spotlight('career','35 SEASONS COMPLETE','Your coaching legacy is now permanent',`${user().career.wins} wins · ${user().career.titles} national titles · ${scoreCoach(user()).toLocaleString()} legacy points`);return}
 realignConferences(S);
 progressCoordinators(S);
 carousel();
 addFcsPrograms(S);
 for(const t of S.teams)delete t.unitStats;S.year++;S.week=1;
 if (coordinatorEra(S.year) !== coordinatorEra(S.year - 1)) addNews(`New scheme trends · ${coordinatorEra().name}`);
 delete S.postseasonState;makeRecruits(S);schedule(S);S.hours=600+user().skills.Recruiter*75;addNews(`Welcome to ${S.year}. ${S.coachCoverage} real preseason HC names seeded.`)
}
function carousel(){S.jobs=[];let openings=[];for(let t of S.teams){let hc=c(t.coach);if(!hc||hc.id===S.user)continue;let last=t.history.at(-1);if(!last)continue;let bad=last.w<=3?0.38:last.w<=5?0.16:0.025;let retirement=hc.age>68?0.18:0;if(Math.random()<bad+retirement){recordCoordinatorDeparture(hc, t, null, null, last.w<=5?'dismissed':'left the head coaching job');hc.retired=true;hc.teamId=null;openings.push(t)}}
 for(let t of openings){if(t.prestige>=team().prestige&&team().history.at(-1)?.w>=7)S.jobs.push(t.id);
   const candidates = S.coaches.filter(x => !x.retired && x.id !== S.user && x.role !== 'HC' &&
     x.teamId !== t.id && !coordinatorProtected(x))
     .sort((a,b)=>(b.skill+b.recruit*.15)-(a.skill+a.recruit*.15));
   let hire=candidates.shift();if(!hire){hire=coach(nm(),'HC',t.id);S.coaches.push(hire)}else{let prev=S.teams.find(z=>z.oc===hire.id||z.dc===hire.id);if(prev){recordCoordinatorDeparture(hire, prev, t, 'HC');let role=prev.oc===hire.id?'oc':'dc';let repl=coach(nm(),role.toUpperCase(),prev.id);S.coaches.push(repl);prev[role]=repl.id}hire.role='HC';hire.teamId=t.id;hire.retired=false}t.coach=hire.id;addNews(`${t.name} hired ${hire.name} as head coach`)}
 S.jobs=[...new Set(S.jobs)]
}
function acceptJob(i){let t=S.teams[i];if(!t||!S.jobs.includes(i))return;let u=user(),old=team();let replacement=coach(nm(),'HC',old.id);S.coaches.push(replacement);old.coach=replacement.id;let outgoing=c(t.coach);if(outgoing){outgoing.retired=true;outgoing.teamId=null}u.teamId=i;t.coach=u.id;S.jobs=[];addNews(`You accepted the head coaching job at ${t.name}`);save()}
function audit(s=S){let errs=[],seen=new Set;for(let t of s.teams){if(!s.coaches.some(x=>x.id===t.coach))errs.push('Missing HC: '+t.name);if(t.roster.length>95)errs.push('Roster overflow: '+t.name)}for(let w=1;w<=12;w++){let used=new Set;for(let g of s.games.filter(g=>g.week===w)){if(g.a===g.b)errs.push('Self-game');if(used.has(g.a)||used.has(g.b))errs.push('Duplicate week '+w);used.add(g.a);used.add(g.b)}if(used.size!==s.teams.length)errs.push('Incomplete week '+w+': '+used.size)}for(let g of s.games){let k=g.week+':'+[g.a,g.b].sort((a,b)=>a-b).join(':');if(seen.has(k))errs.push('Duplicate pairing '+k);seen.add(k)}for(let g of s.games){if(g.rivalry&&g.rivalry!==rivalryName(s.teams[g.a].name,s.teams[g.b].name))errs.push('Rivalry mismatch '+g.week)}for(let y of s.seasonHistory||[]){if(y.field.length!==12)errs.push('CFP field '+y.year);if(y.playoffGames.length!==11)errs.push('CFP game count '+y.year);if(!Array.isArray(y.bowlGames))errs.push('Missing recorded bowls '+y.year)}return {passed:!errs.length,schools:s.teams.length,realHeadCoaches:s.coachCoverage||0,seasons:s.seasonHistory.length,issues:errs}}
function runAudit(){let r=audit();alert(JSON.stringify(r,null,2))}
// Fix existing UI historical record disclaimer and expose audit counts.
