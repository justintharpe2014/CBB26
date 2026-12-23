
function player(pos,yr,base){let ovr=Math.max(40,Math.min(98,base+rnd(-11,11)));return{id:id(),name:nm(),pos,yr,ovr,pot:Math.min(99,ovr+rnd(3,23)),dev:one(['Normal','Normal','Impact','Star','Elite']),redshirt:false,used:false,stats:{games:0,starts:0},origin:null}}
const OFFENSIVE_SCHEMES = ['Spread', 'Air Raid', 'Pro Style', 'Power Run', 'Option', 'RPO'];
const DEFENSIVE_SCHEMES = ['4-3', '3-4', '4-2-5', '3-3-5', '4-4'];
const HEAD_COACH_SCHEMES = ['Spread', 'Pro Style', 'Air Raid', 'Power Run', 'Multiple'];

function coordinatorSchemes(role) {
  return role === 'OC' ? OFFENSIVE_SCHEMES : role === 'DC' ? DEFENSIVE_SCHEMES : null;
}

function setCoachRole(staff, role) {
  staff.role = role;
  const schemes = coordinatorSchemes(role);
  if (!schemes || schemes.includes(staff.scheme)) return;

  // Keep repairs stable when an older dynasty is opened more than once.
  let index = 0;
  for (const char of String(staff.id)) index = (index * 31 + char.charCodeAt(0)) % schemes.length;
  staff.scheme = schemes[index];
}

function coach(name,role,teamId,realName=false){return{id:id(),name,role,teamId,realName,legacyHeadSeasons:0,age:rnd(35,65),skill:rnd(48,90),recruit:rnd(45,90),develop:rnd(45,90),scheme:one(coordinatorSchemes(role) || HEAD_COACH_SCHEMES),pipeline:one(states),xp:0,level:1,points:2,skills:{Recruiter:0,Developer:0,Tactician:0,CEO:0},career:{wins:0,losses:0,conferenceWins:0,conferenceTitles:0,bowlWins:0,playoffWins:0,titles:0,top5:0,no1:0,fiveStars:0},history:[],contract:rnd(2,5),assigned:[],retired:false}}
function addSchool(state, name, conf, prestige, rosterBase = 51) {
  const i = state.teams.length;
  const hc = coach(real[name] || nm(), 'HC', i, !!real[name]);
  const oc = coach(nm(), 'OC', i), dc = coach(nm(), 'DC', i);
  state.coaches.push(hc, oc, dc);
  const school = {
    id: i, name, conf, prestige, coach: hc.id, oc: oc.id, dc: dc.id,
    roster: Array.from({ length: 85 }, (_, j) => player(positions[j % positions.length], rnd(1, 4), rosterBase + prestige * 5)),
    wins: 0, losses: 0, cwins: 0, closses: 0, history: [], rank: 0, nil: prestige * 300,
    offers: [], classHistory: []
  };
  state.teams.push(school);
  return school;
}
function create() {
  const s = { version: 5, year: 2026, week: 1, teams: [], coaches: [], recruits: [], games: [],
    news: ['Welcome to Saturday Dynasty. All high school prospects are graduating seniors.'],
    results: [], champions: [], hours: 600, settings: { nil: 'balanced', recruiting: 'assisted' },
    jobs: [], playoff: [], seasonHistory: [] };
  for (const [conf, list] of Object.entries(groups)) {
    for (const name of list.split(',')) addSchool(s, name, conf, startingPrestige(name, conf));
  }
  addFcsPrograms(s);
  const school = s.teams.find(t => t.name === 'Arkansas State');
  const staff = coach('Your Coach', 'HC', school.id);
  s.coaches.push(staff);
  s.user = staff.id;
  school.coach = staff.id;
  makeRecruits(s);
  schedule(s);
  return s;
}
function startingPrestige(name, conf) {
  if (['Alabama', 'Georgia', 'Ohio State', 'Texas', 'Notre Dame', 'Michigan', 'Oregon'].includes(name)) return 5;
  if (conferenceLevel(conf) >= 2) return 4;
  return conf === 'Independent' ? 3 : 2;
}
function makeProspect(pos, stars, rank, home) {
  const p = player(pos, 0, stars * 11 + 25);
  return { ...p, stars, rank, home: home ?? one(states), target: false, offer: false, committed: null,
    scout: 0, interest: {}, hours: {}, assigned: null, visit: false, nil: rnd(0, stars * 65), priority: 2,
    promises: [], signed: false };
}
function makeRecruits(s) {
  s.recruits = Array.from({ length: 3500 }, (_, i) =>
    makeProspect(one(positions), i < 32 ? 5 : i < 350 ? 4 : i < 1900 ? 3 : 2, i + 1));
}
function schedule(s){s.games=[];for(let w=1;w<=12;w++){let paired=new Set;for(let t of s.teams){if(paired.has(t.id))continue;let candidates=s.teams.filter(x=>x.id!==t.id&&!paired.has(x.id));let same=candidates.filter(x=>x.conf===t.conf);let opponent=one(same.length&&w<=8?same:candidates);if(!opponent)continue;paired.add(t.id);paired.add(opponent.id);s.games.push({week:w,a:t.id,b:opponent.id,played:false,conference:t.conf===opponent.conf})}}}
function user(){return S.coaches.find(c=>c.id===S.user)}
function team(){return S.teams[user().teamId]}
function c(id){return S.coaches.find(x=>x.id===id)}

function strength(t){let r=[...t.roster].sort((a,b)=>b.ovr-a.ovr).slice(0,45),co=c(t.coach);return r.reduce((a,p)=>a+p.ovr,0)/r.length+t.prestige*1.5+coachingOverall(co)/10+coachingOverall(c(t.oc))/20+coachingOverall(c(t.dc))/20+(co?.skills.Tactician||0)*1.5}
// Stable prospect-specific eligibility, shared by human and AI schools.
function recruitEligible(r,t){
  if(r.committed===t.id)return true;
  const rep=programReputation(t);
  if(r.stars<=3)return true;
  const key=String(r.id)+':'+t.id;
  let hash=0;
  for(let i=0;i<key.length;i++)hash=(Math.imul(hash,31)+key.charCodeAt(i))>>>0;
  const roll=hash%1000;
  const local = r.home === (t.homeState || (t.name.includes('Arkansas') ? 'AR' : null));
  if(r.stars===5)return rep>=80|| (rep>=60&&roll<45)||roll<(local?12:3);
  return rep>=60||(rep>=40&&roll<180)||roll<(local?100:25);
}
function influence(recruit, school) {
  if (!recruitEligible(recruit, school)) return -Infinity;
  const localInterest = recruit.home === (school.homeState || (school.name.includes('Arkansas') ? 'AR' : null)) ? 15 : 0;
  return recruit.interest[school.id] ?? (recruit.interest[school.id] = Math.max(0,
    rnd(0, 20) + school.prestige * 5 + localInterest + schoolPitchBonus(recruit, school)));
}
function addNews(s){S.news.unshift(s);S.news=S.news.slice(0,65)}
function save(){localStorage.setItem(KEY,JSON.stringify(S));render()}
function exportSave(){let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(S)],{type:'application/json'}));a.download=`saturday-dynasty-${S.year}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
function importSave(el){let f=el.files[0];if(!f)return;f.text().then(x=>{try{let z=JSON.parse(x);if(z.version!==5&&z.version!==4)throw Error('Only v4/v5 saves supported');S=migrate(z);save()}catch(e){alert(e.message)}})}
function recruitAction(id, action) {
  const r = S.recruits.find(prospect => prospect.id === id);
  if (!r || r.committed !== null || r.signed) return;
  if (action === 'Pitch') return pitchRecruitGrade(id, schoolPriorityKeys(r)[0]);
  const cost = {Scout:10, Contact:10, Visit:40, Promise:15}[action];
  if (!cost) return;
  if (S.hours < cost) return alert('Not enough recruiting hours');
  const school = team();
  if (action !== 'Scout' && !recruitEligible(r, school)) return alert('This prospect is not considering your program.');
  S.hours -= cost;
  if (action === 'Scout') {
    r.scout = Math.min(100, r.scout + 35);
  } else if (action === 'Visit') {
    r.visit = true;
  } else if (action === 'Promise') {
    if (!r.promises.includes('Playing time')) r.promises.push('Playing time');
  } else {
    const gain = recruitContactGain(school, r, rnd(4,9));
    r.interest[school.id] = influence(r, school) + gain;
  }
  r.target = true;
  save();
  showRecruit(id);
}

function recruitContactGain(school, recruit, base) {
  const gain = base + user().skills.Recruiter * 2;
  return gain + Math.round(gain * sdBonus(school, 'influence', recruit.pos));
}

function recruitGradePitchBlock(recruit, school) {
  if (S.ended) return 'Your coaching career is complete.';
  if (!recruitEligible(recruit, school)) return 'This prospect is not considering your program.';
  const last = recruit.gradePitches?.[school.id];
  if (last?.year === S.year && last.week === S.week) return 'You have already pitched this recruit this week.';
  if (S.hours < SCHOOL_PITCH_HOURS) return 'Not enough recruiting hours.';
  return '';
}

function pitchRecruitGrade(id, key) {
  const recruit = S.recruits.find(player => player.id === id);
  if (!recruit || recruit.committed !== null || recruit.signed || !sdCanRecruitProspect(recruit) ||
      !revealedSchoolPriorities(recruit.scout) || !Object.hasOwn(SCHOOL_GRADE_LABELS, key)) return;
  const school = team();
  if (recruitGradePitchBlock(recruit, school)) return;

  const pitch = evaluateSchoolPitch(recruit, schoolGradeProfile(school), key);
  const gain = recruitContactGain(school, recruit, rnd(9, 18)) + pitch.bonus;
  recruit.interest[school.id] = influence(recruit, school) + gain;
  recruit.target = true;
  S.hours -= SCHOOL_PITCH_HOURS;
  (recruit.gradePitches ||= {})[school.id] = { ...pitch, gain, year: S.year, week: S.week };
  save();
  showRecruit(id);
}
function offer(id){let r=S.recruits.find(x=>x.id===id);if(!r||r.committed!==null||r.signed)return;if(!r.offer&&!recruitEligible(r,team()))return alert('This prospect is not considering your program.');r.offer=!r.offer;r.target=true;save();showRecruit(id)}
function target(id){let r=S.recruits.find(x=>x.id===id);if(!r||r.committed!==null||r.signed)return;r.target=!r.target;save();showRecruit(id)}
function assign(id,role){let r=S.recruits.find(x=>x.id===id);if(!r||r.committed!==null||r.signed)return;if(role&&!recruitEligible(r,team()))return alert('This prospect is not considering your program.');r.assigned=role||null;save();showRecruit(id)}
function recruitInterestLabel(r, school) {
  return recruitEligible(r, school) ? String(Math.round(influence(r, school))) : 'Not considering your program';
}
function showRecruit(id) {
  const recruit = S.recruits.find(player => player.id === id);
  if (!recruit || !sdCanRecruitProspect(recruit)) return;
  const dialog = document.getElementById('modal');
  const school = team();
  const closed = recruit.committed !== null || recruit.signed;
  const interest = closed ? '' : recruitInterestLabel(recruit, school);
  const competitors = closed ? [] : S.teams.filter(program => recruitEligible(recruit, program))
    .map(program => ({ program, score: influence(recruit, program) })).sort((a, b) => b.score - a.score).slice(0, 5);
  dialog.innerHTML = `<div class="row"><h2>${esc(recruit.name)} · ${esc(recruit.pos)}</h2>
    <button onclick="document.getElementById('modal').close()">Close</button></div>
    <p class="gold">${'★'.repeat(recruit.stars)} · National #${recruit.rank} · ${esc(recruit.home)} · Graduating Senior</p>
    ${closed
      ? `<p><strong class="tag green"><span aria-hidden="true">✓</span> ${recruitCommitmentLabel(recruit, S.teams[recruit.committed] || school)}</strong></p>`
      : `<p>Your interest · ${interest} · ${recruit.offer ? 'Scholarship offered' : 'No offer'}</p>
        <p>Projected NIL request · $${recruit.nil}k · Playing-time promise ${recruit.promises.length ? 'Yes' : 'No'}</p>
        <div class="row">
          <button onclick="recruitAction('${id}','Scout')" ${recruit.scout >= 100 ? 'disabled' : ''}>${recruit.scout >= 100 ? 'Fully Scouted' : 'Scout'}</button>
          <button onclick="target('${id}')">${recruit.target ? 'Remove target' : 'Add target'}</button>
          <button onclick="offer('${id}')">${recruit.offer ? 'Withdraw offer' : 'Offer scholarship'}</button>
          ${['Contact', 'Visit', 'Promise'].map(action => `<button onclick="recruitAction('${id}','${action}')">${action}</button>`).join('')}
        </div>`}
    ${scoutingReport(recruit, recruit.scout)}
    ${closed ? '' : `${schoolPitchMarkup(recruit, school, {
      progress: recruit.scout, blocked: recruitGradePitchBlock(recruit, school), last: recruit.gradePitches?.[school.id]
    })}
      <p>Assistant assignment <select onchange="assign('${id}',this.value)">
        <option value="">None</option><option ${recruit.assigned === 'oc' ? 'selected' : ''} value="oc">OC</option><option ${recruit.assigned === 'dc' ? 'selected' : ''} value="dc">DC</option>
      </select></p>
      <details class="card office-fold"><summary>Recruiting competition</summary>
        ${competitors.map(({ program, score }) => `<p>${esc(program.name)} · ${Math.round(score)} influence</p>`).join('')}
      </details>`}`;
  if (!dialog.open) dialog.showModal();
}
const ANNUAL_SIGNING_LIMIT = 25;

function recruitingClassCounts() {
  const counts = S.teams.map(() => 0);
  for (const r of S.recruits) {
    if (r.committed !== null) counts[r.committed]++;
  }
  return counts;
}

function recruitingLeader(r, school, counts, weekly) {
  let leader = null;
  let best = -Infinity;
  for (const t of S.teams) {
    const isUser = t.id === school.id;
    if (counts[t.id] >= ANNUAL_SIGNING_LIMIT || (isUser && !r.offer)) continue;

    let value = influence(r, t);
    if (!Number.isFinite(value)) continue;
    if (weekly) {
      if (isUser) {
        const assistant = r.target && r.assigned ? c(school[r.assigned]) : null;
        if (assistant) value += Math.max(2, Math.round(assistant.recruit / 16)) + weekly.skill;
        if (r.visit) {
          value += 8;
          r.visit = false;
        }
        r.interest[t.id] = value;
      } else if (Math.random() < .15) {
        value += rnd(2, 7) + weekly.staffBonuses[t.id];
        r.interest[t.id] = value;
      }
    }
    const score = value + (isUser ? 12 : 0);
    if (score > best) {
      best = score;
      leader = t.id;
    }
  }
  return { id: leader, score: best };
}

function recruitWeek() {
  const school = team();
  runRecruitingDelegation(school);
  const counts = recruitingClassCounts();
  const weekly = {
    skill: user().skills.Recruiter || 0,
    staffBonuses: S.teams.map(t => Math.floor((c(t.coach)?.recruit || 55) / 30))
  };
  for (const r of S.recruits) {
    if (r.committed !== null) continue;
    const leader = recruitingLeader(r, school, counts, weekly);
    if (leader.score < 65 || Math.random() >= .18) continue;
    r.committed = leader.id;
    counts[leader.id]++;
    if (r.committed === school.id) {
      addNews(`COMMITMENT: ${r.stars}★ ${r.pos} ${r.name} committed to ${school.name}`);
      if (r.stars >= 4) spotlight('sign', 'NEW COMMITMENT', r.name, 'National #' + r.rank);
    } else {
      recordRecruitingLoss(r, school);
    }
  }
  finishRecruitingDelegation(school);
}
function currentOffseason() {
  return S.offseason?.year === S.year ? S.offseason : undefined;
}

function offseasonActionId() {
  const offseason = currentOffseason();
  return offseason?.portalWeek ? 'portal-' + offseason.portalWeek : offseason ? 'offseason' : null;
}

function advance(year = S.year, week = S.week, offseasonId = offseasonActionId()) {
  const offseason = currentOffseason();
  // Ignore controls rendered before the calendar advanced.
  if (year !== S.year || week !== S.week || offseasonId !== offseasonActionId()) return;
  if (S.ended) return alert('This 35-season dynasty is complete. Export your Hall of Fame career or begin a new dynasty.');
  trackDynastyRoster(team());

  if (offseason) {
    if (!offseason.portalWeek) {
      offseason.portalWeek = 1;
      S.jobs = [];
      S.careerOffers = [];
      tab = 'Transfer Portal';
    } else {
      sdAdvancePortal();
      S.hours = 600 + user().skills.Recruiter * 75;
      if (offseason.portalWeek === 4) {
        delete S.offseason;
        tab = 'Office';
      } else {
        offseason.portalWeek++;
      }
    }
    save();
    return;
  }
  startLegacySeason();
  if (canEndSeason()) {
    const previousYear = S.year;
    const school = team();
    const before = Object.fromEntries(school.roster.map(p => [p.id, p.ovr]));
    endSeason();
    finishDynastySeasonDetails(school, user(), previousYear);
    if (!S.ended && S.year !== previousYear) {
      S.offseason = { year: S.year, schoolId: school.id, before };
      trackDynastyRoster(school);
      tab = 'Office';
    }
  } else {
    const sideline = currentSideline();
    if (sideline && !sideline.finishing) {
      showSideline();
      return;
    }
    const playedOnField = fieldPlayResult(currentUserGame());
    if (!playedOnField && !sideline && pauseForKeyCall()) {
      showKeyCall();
      return;
    }
    if (!playedOnField && !sideline && !currentKeyCall() && currentUserGame()?.playStyle === 'sideline') {
      startSideline(year, week);
      return;
    }
    if (S.week <= 12) {
      for (const game of S.games.filter(game => game.week === S.week && !game.played)) simGame(game);
    } else if (!simulatePostseasonWeek()) {
      return;
    }

    recruitWeek();
    S.week++;
    S.hours = 600 + user().skills.Recruiter * 75;
    level();
    sdDevAdvanceWeek();
    initializePostseason();
  }
  trackCurrentCoordinators();
  save();
}

function offseasonAdvanceCard(offseason) {
  const school = S.teams[offseason.schoolId];
  const before = offseason.before || {};
  const rows = (school?.roster || [])
    .filter(p => Number.isFinite(before[p.id]))
    .map(p => ({ p, gain: p.ovr - before[p.id] }))
    .sort((a, b) => b.gain - a.gain);
  const tabs = ['Carousel', 'Staff Market', 'Transfer Portal', 'Depth Chart', 'Player Development'];
  return `<div class="card">
    <h3>Offseason Week</h3>
    <div class="row">${tabs.map(name => `<button onclick="tab='${name}';render()">${name}</button>`).join('')}</div>
    ${rows.length ? `<details>
      <summary>${esc(school.name)} training results · ${rows.length} returning players</summary>
      <table><tr><th>Player</th><th>Pos</th><th>Before</th><th>After</th><th>Change</th></tr>
        ${rows.map(({ p, gain }) => `<tr><td>${esc(p.name)}</td><td>${esc(p.pos)}</td>
          <td>${before[p.id]}</td><td>${p.ovr}</td><td>${gain > 0 ? '+' : ''}${gain}</td></tr>`).join('')}
      </table>
    </details>` : ''}
    <button onclick="if(confirm('Finish management and open the transfer portal?'))advance(${S.year}, ${S.week}, 'offseason')">Open transfer portal</button>
  </div>`;
}

function seasonAdvanceCard(matchup = '') {
  if (S.ended) return '<div class="card"><h3>Coaching Career Complete</h3></div>';
  const offseason = currentOffseason();
  if (offseason?.portalWeek) {
    return `<div class="card row"><h3>Transfer Portal · Week ${offseason.portalWeek} of 4</h3>
      <button onclick="advance(${S.year}, ${S.week}, '${offseasonActionId()}')">Sim Portal Week</button></div>`;
  }
  if (offseason) return offseasonAdvanceCard(offseason);
  const stage = S.week > 12 ? postseasonStage() : null;
  const title = stage?.label || 'Regular Season Week ' + S.week;
  const action = stage?.action || 'Simulate Week';
  const contracts = stage?.id === 'rollover' && user().role === 'HC'
    ? `<button onclick="openDynastyScreen('Staff Market')">Coordinator Contracts</button>` : '';
  const sideline = sidelineGame() && !currentKeyCall()
    ? `<button onclick="startSideline(${S.year}, ${S.week})">${currentSideline() ? 'Resume Sideline' : 'Call 10 Plays'}</button>` : '';
  return `<div class="card row office-next"><div><h3>${title}</h3>${matchup}</div>
    <div class="row">${contracts}${sideline}<button onclick="advance(${S.year}, ${S.week}, null)">${action}</button></div></div>`;
}

function level(){let u=user();while(u.xp>=u.level*125){u.xp-=u.level*125;u.level++;u.points+=2;addNews(`Coach reached level ${u.level}: +2 skill points`)}}
function carousel(){S.jobs=[];for(let t of S.teams){let hc=c(t.coach);if(hc.id===S.user)continue;let last=t.history.at(-1);if(last&&last.w<5&&Math.random()<.22){hc.retired=true;let available=S.coaches.filter(x=>!x.retired&&x.role!=='HC'&&x.id!==S.user).sort((a,b)=>b.skill-a.skill);let hire=available[0];if(hire){let former=S.teams.find(z=>z.oc===hire.id||z.dc===hire.id);if(former){if(former.oc===hire.id)former.oc=coach(nm(),'OC',former.id).id;else former.dc=coach(nm(),'DC',former.id).id;S.coaches.push(...[former.oc,former.dc].filter(id=>!S.coaches.some(z=>z.id===id)).map(id=>({id,name:nm(),role:'OC',teamId:former.id,skill:60,recruit:60,develop:60,career:{wins:0,losses:0,conferenceWins:0,conferenceTitles:0,bowlWins:0,playoffWins:0,titles:0,top5:0,no1:0,fiveStars:0},skills:{Recruiter:0,Developer:0,Tactician:0,CEO:0}})))}hire.role='HC';hire.teamId=t.id;t.coach=hire.id}}if(t.prestige>team().prestige&&Math.random()<.05+Math.max(0,team().history.at(-1)?.w-8)*.03)S.jobs.push(t.id)}S.jobs=[...new Set(S.jobs)]}
function acceptJob(i){let u=user(),old=team();let replacement=coach(nm(),'HC',old.id);old.coach=replacement.id;S.coaches.push(replacement);u.teamId=i;S.teams[i].coach=u.id;S.jobs=[];addNews(`You accepted the head coaching job at ${team().name}`);save()}
const BASIC_COACH_SKILLS = {
  Recruiter: '+75 hours per week and stronger recruiting actions per rank.',
  Developer: 'Faster weekly training and additional offseason growth for the head coach’s roster.',
  Tactician: 'Raises the head coach’s team rating used in game simulation.',
  CEO: 'Planned. This basic skill has no gameplay effect yet.'
};
const BASIC_COACH_SKILL_CAP = 5;

function arcadeUnlimitedSkills(coach = user()) {
  return S.mode === 'arcade' && coach?.id === S.user;
}

function upgrade(skill) {
  const coach = user();
  const rank = coach.skills[skill] || 0;
  const free = arcadeUnlimitedSkills(coach);
  if (!Object.hasOwn(BASIC_COACH_SKILLS, skill) || rank >= BASIC_COACH_SKILL_CAP || (!free && coach.points < 1)) return;
  if (!free) coach.points--;
  coach.skills[skill] = rank + 1;
  save();
}

function basicCoachSkillsMarkup(coach) {
  const free = arcadeUnlimitedSkills(coach);
  return `<h2>Basic Coaching Skills</h2><div class="grid">
    ${Object.entries(BASIC_COACH_SKILLS).map(([skill, description]) => {
      const rank = coach.skills[skill] || 0;
      const maxed = rank >= BASIC_COACH_SKILL_CAP;
      return `<div class="card"><h3>${skill} · ${rank}/${BASIC_COACH_SKILL_CAP}</h3><p>${description}</p>
        <button ${maxed || (!free && coach.points < 1) ? 'disabled' : ''} onclick="upgrade('${skill}')">
          ${maxed ? 'Maxed' : free ? 'Upgrade · Free' : 'Upgrade · 1 CP'}
        </button></div>`;
    }).join('')}</div>`;
}
const DYNASTY_SCREENS = [
  'Office', 'Rankings', 'Recruiting', 'Roster', 'Player Stats', 'Staff', 'Skills', 'Schedule', 'Schools', 'School Grades',
  'Hall of Fame', 'Carousel', 'Coaching Tree', 'Program History', 'History',
  'Depth Chart', 'Player Development', 'Transfer Portal', 'Staff Market', 'Awards', 'My Postseason'
];

function nav() {
  const menu = document.getElementById('screen-menu');
  if (!menu.options.length) {
    menu.innerHTML = DYNASTY_SCREENS.map(screen =>
      `<option value="${screen}">${screen === 'History' ? 'Career History' : screen}</option>`
    ).join('');
  }
  menu.value = tab;
}

function openDynastyScreen(screen) {
  if (!DYNASTY_SCREENS.includes(screen)) return;
  tab = screen;
  render();
  window.scrollTo(0, 0);
}

let showUninterestedRecruits = false;
let recruitingPosition = '';

function recruitingPositions() {
  return [...new Set([...positions, ...S.recruits.map(r => r.pos)])];
}

function recruitCommitmentLabel(recruit, school) {
  return (recruit.signed ? 'Signed with ' : 'Committed to ') + esc(school.name);
}

function recruitingCard(recruit, school, archived = false) {
  const committed = recruit.committed === school.id || archived;
  return `<div class="card">
    <div class="row">
      <div class="avatar">${esc(recruit.pos)}</div>
      <div style="flex:1">
        <b>${esc(recruit.name)}</b>
        <div class="gold">${'★'.repeat(recruit.stars)} · #${recruit.rank}</div>
        <small>${esc(recruit.pos)} · ${esc(recruit.home)}</small>
      </div>
    </div>
    ${committed ? `<p><strong class="tag green"><span aria-hidden="true">✓</span> ${recruitCommitmentLabel(recruit, school)}</strong></p>`
      : `<p>Interest · ${recruitInterestLabel(recruit, school)} · ${recruit.offer ? 'Scholarship offered' : 'No offer'}
        ${recruit.assigned ? ' · ' + recruit.assigned.toUpperCase() + ' assigned' : ''}</p>`}
    ${!archived && recruit.scout >= 100 ? `<p>${scoutingBadge(recruit, recruit.scout)}</p>` : ''}
    ${archived ? '' : `<button onclick="showRecruit('${recruit.id}')">Full Recruiting Card</button>`}
  </div>`;
}

function recruitingBoardResults(school) {
  const query = filter.trim().toLowerCase();
  const code = /^centers?$/.test(query) ? 'C' : query.toUpperCase();
  const exactPosition = recruitingPositions().includes(code) ? code : '';
  const matches = r => sdCanRecruitProspect(r) &&
    (!recruitingPosition || r.pos === recruitingPosition) &&
    (exactPosition ? r.pos === exactPosition : `${r.name} ${r.pos} ${r.home}`.toLowerCase().includes(query));

  if (board === 'Committed') {
    const commitments = S.recruits.filter(r => r.committed === school.id && matches(r));
    const latest = school.classHistory?.findLast(entry => Array.isArray(entry.signees));
    const signees = latest && latest.year < S.year ? latest.signees.filter(matches) : [];
    return `
      ${commitments.length ? `<div class="grid">${commitments.map(r => recruitingCard(r, school)).join('')}</div>`
        : '<p class="muted">No current commitments match your filters.</p>'}
      ${signees.length ? `<details class="card office-fold" ${commitments.length ? '' : 'open'}>
        <summary>${latest.year} signed class · ${signees.length} signees</summary>
        <div class="grid">${signees.map(r => recruitingCard(r, school, true)).join('')}</div>
      </details>` : ''}`;
  }

  const prospects = S.recruits.filter(r => r.committed === null && !r.signed && matches(r) &&
    (board === 'All' || (board === 'Targets' && r.target) || (board === 'Offers' && r.offer)) &&
    (showUninterestedRecruits || recruitEligible(r, school))
  );
  if (!prospects.length) return '<p class="muted">No prospects match your filters.</p>';
  return `
    <p class="muted">${prospects.length} matching prospects${prospects.length > 80 ? ' · first 80 shown' : ''}</p>
    <div class="grid">${prospects.slice(0, 80).map(r => recruitingCard(r, school)).join('')}</div>`;
}

function refreshRecruitingBoard() {
  document.getElementById('recruiting-board-results').innerHTML = recruitingBoardResults(team());
}

function recruitingBoard(school) {
  if (recruitingPosition && !sdCanRecruitProspect({ pos: recruitingPosition })) recruitingPosition = '';
  return `
    <div class="row office-heading"><h2>Recruiting Center · Graduating Seniors</h2>
      <div class="row"><button onclick="openDynastyScreen('School Grades')">School Grades</button>
      <button onclick="openRecruitingDelegation()">Delegation${recruitingDelegationPlan(school)?.enabled ? ' · On' : ''}</button>
      ${recruitingActionsOpen() ? '<button onclick="openCreateRecruit()">Create Recruit</button>' : ''}</div></div>
    ${recruitingLossesMarkup()}
    <div class="grid">
      ${box('Weekly Hours', S.hours)}
      ${box('Scholarships Offered', S.recruits.filter(r => r.offer && r.committed === null && !r.signed).length)}
      ${box('Commits', S.recruits.filter(r => r.committed === school.id).length)}
      ${box('NIL Model', 'Balanced · Assisted')}
    </div>
    <div class="row" id="recruiting-filters">
      ${['All', 'Targets', 'Offers', 'Committed'].map(name => `
        <button class="${board === name ? 'active' : ''}" onclick="board='${name}';render()">${name}</button>
      `).join('')}
      <label>Position
        <select onchange="recruitingPosition=this.value;refreshRecruitingBoard()">
          <option value="">All positions</option>
          ${recruitingPositions().filter(pos => sdCanRecruitProspect({ pos })).map(pos =>
            `<option value="${esc(pos)}" ${pos === recruitingPosition ? 'selected' : ''}>${pos === 'C' ? 'C · Center' : esc(pos)}</option>`
          ).join('')}
        </select>
      </label>
      <input aria-label="Search prospects" placeholder="Search name, position, state"
        value="${esc(filter)}" oninput="filter=this.value;refreshRecruitingBoard()">
      <label>
        <input type="checkbox" ${showUninterestedRecruits ? 'checked' : ''}
          onchange="showUninterestedRecruits=this.checked;refreshRecruitingBoard()">
        Include prospects who aren't considering your school
      </label>
    </div>
    <div id="recruiting-board-results">${recruitingBoardResults(school)}</div>`;
}

function render(){nav();let t=team(),u=user();document.getElementById('sub').textContent=`${t.name} · ${S.year} ${S.ended ? "Career Complete" : S.week <= 12 ? "Week " + S.week : postseasonStage().label} · ${t.wins}-${t.losses} · Autosaved`;let h='';if(tab==='Office')h=officeDashboard(t,u);
if(tab==='Rankings')h=officeRankingsPage(t);
if(tab==='Program History')h=programHistoryPage(t);
if(tab==='Recruiting')h=recruitingBoard(t);
if(tab==='Player Stats')h=playerStatsMarkup(t);
if(tab==='School Grades')h=schoolGradesMarkup(t);
if(tab==='Roster')h=`<div class="row"><h2>${esc(t.name)} · ${t.roster.length} Players</h2><button onclick="openDynastyScreen('Player Stats')">Player Stats</button></div><div class="grid">${[...t.roster].sort((a,b)=>b.ovr-a.ovr).map(p=>`<div class="card row"><div class="avatar">${p.pos}</div><div style="flex:1"><b>${esc(p.name)}</b><br><small>${p.pos} · Year ${p.yr} · ${p.dev}</small><br><small>${p.origin?`${p.origin.stars}★ · Original national #${p.origin.rank}`:'Generated roster player'}</small></div><b>${p.ovr} OVR</b>${dynastyPlayerButton(p.id)}</div>`).join('')}</div>`;
if(tab==='Staff')h=`<h2>Coaching Staff</h2><p>${esc(coordinatorEra().name)} · ${esc(coordinatorEra().favored.join(", "))} have an era advantage.</p><div class="grid">${['coach','oc','dc'].map(role=>{let x=c(t[role]);return `<div class="card"><h3>${role.toUpperCase()} · ${esc(x.name)}</h3><p>${coachingOverall(x)} Overall · ${esc(x.scheme)}</p>${role === "coach" ? "" : `<p>${esc(coordinatorEraSummary(x))}</p>`}<p>Recruiting ${x.recruit} · Development ${x.develop} · Pipeline ${x.pipeline}</p><p>${role==='coach'?'Contract '+x.contract+' years':esc(coordinatorContractLabel(x,t))} · Career ${x.career.wins}-${x.career.losses}</p><small>${x.realName?'Real-name 2026 seed; historical record not imported':'Fictional/generated staff'}</small></div>`}).join('')}</div><p class="muted">Assign your OC/DC to recruits from individual recruiting cards. Staff hiring is driven by the offseason carousel in this build.</p>`;
if(tab==='Skills')h=basicCoachSkillsMarkup(u);
if(tab==='Schedule')h=`<h2>${S.year} Schedule</h2><section><table><tr><th>Week</th><th>Opponent</th><th>Result</th></tr>${S.games.filter(g=>g.a===t.id||g.b===t.id).map(g=>`<tr><td>${g.week}</td><td>${esc(S.teams[g.a===t.id?g.b:g.a].name)}</td><td>${g.played?`${g.a===t.id?g.sa:g.sb}-${g.a===t.id?g.sb:g.sa}`:'Upcoming'}</td></tr>`).join('')}</table></section><h3>National Standings</h3><section><table><tr><th>Team</th><th>Conference</th><th>Record</th></tr>${[...S.teams].sort((a,b)=>b.wins-a.wins||strength(b)-strength(a)).slice(0,40).map(x=>`<tr><td>${esc(x.name)}</td><td>${x.conf}</td><td>${x.wins}-${x.losses}</td></tr>`).join('')}</table></section>`;
if(tab==='Schools')h=`<h2>College Football Programs (${S.teams.length})</h2>${conferenceRealignmentMarkup(t)}<section><table><tr><th>School</th><th>Conference</th><th>Head Coach</th><th>Roster</th></tr>${S.teams.map(x=>`<tr><td>${esc(x.name)}</td><td>${x.conf}</td><td>${esc(c(x.coach)?.name)}</td><td>${x.roster.length}</td></tr>`).join('')}</table></section>`;
if(tab==='Hall of Fame')h=hallOfFameMarkup();
if(tab==='Carousel')h=`<h2>Coaching Carousel</h2><p class="muted">Job offers are generated during offseason progression.</p>${S.jobs.map(i=>`<div class="card row"><b>${esc(S.teams[i].name)}</b><button onclick="acceptJob(${i})">Accept Head Coach Job</button></div>`).join('')||'<div class="card">No active job offers.</div>'}`;
if(tab==='Coaching Tree')h=coachingTreeMarkup();
if(tab==='History')h=`<h2>Career History</h2>${legacyHistoryMarkup()}<div class="grid">${Object.entries(u.career).map(([k,v])=>box(k.replace(/([A-Z])/g,' $1'),v)).join('')}</div><h3>National Champions</h3>${S.champions.map(x=>`<div class="card">${x.year} · ${esc(x.name)}</div>`).join('')||'None yet'}<h3>Season Records</h3>${t.history.map(x=>`<div class="card">${x.year}: ${x.w}-${x.l}</div>`).join('')}`;
document.getElementById('main').innerHTML=h}
function box(k,v){return `<div class="card"><small>${esc(k)}</small><div class="big">${esc(v)}</div></div>`}
