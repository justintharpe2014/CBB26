
function player(pos,yr,base){let ovr=Math.max(40,Math.min(98,base+rnd(-11,11)));return{id:id(),name:nm(),pos,yr,ovr,pot:Math.min(99,ovr+rnd(3,23)),dev:one(['Normal','Normal','Impact','Star','Elite']),redshirt:false,used:false,stats:{games:0,yards:0,td:0},origin:null}}
function coach(name,role,teamId,realName=false){return{id:id(),name,role,teamId,realName,age:rnd(35,65),skill:rnd(48,90),recruit:rnd(45,90),develop:rnd(45,90),scheme:one(['Spread','Pro Style','Air Raid','Power Run','Multiple']),pipeline:one(states),xp:0,level:1,points:2,skills:{Recruiter:0,Developer:0,Tactician:0,CEO:0},career:{wins:0,losses:0,conferenceWins:0,conferenceTitles:0,bowlWins:0,playoffWins:0,titles:0,top5:0,no1:0,fiveStars:0},history:[],contract:rnd(2,5),assigned:[],retired:false}}
function create(){let coaches=[],teams=[];for(let [conf,list] of Object.entries(groups))for(let name of list.split(',')){let i=teams.length,prestige=['Alabama','Georgia','Ohio State','Texas','Notre Dame','Michigan','Oregon'].includes(name)?5:['SEC','Big Ten','Big 12','ACC'].includes(conf)?4:conf==='Independent'?3:2;let hc=coach(real[name]||nm(),'HC',i,!!real[name]),oc=coach(nm(),'OC',i),dc=coach(nm(),'DC',i);coaches.push(hc,oc,dc);teams.push({id:i,name,conf,prestige,coach:hc.id,oc:oc.id,dc:dc.id,roster:Array.from({length:85},(_,j)=>player(positions[j%positions.length],rnd(1,4),51+prestige*5)),wins:0,losses:0,cwins:0,closses:0,history:[],rank:0,nil:prestige*300,offers:[],classHistory:[]})}let user=coach('Your Coach','HC',teams.find(t=>t.name==='Arkansas State').id);coaches.push(user);teams[user.teamId].coach=user.id;let s={version:5,year:2026,week:1,teams,coaches,user:user.id,recruits:[],games:[],news:['Welcome to Saturday Dynasty. All high school prospects are graduating seniors.'],results:[],champions:[],hours:600,settings:{nil:'balanced',recruiting:'assisted'},jobs:[],playoff:[],seasonHistory:[]};makeRecruits(s);schedule(s);return s}
function makeRecruits(s){s.recruits=Array.from({length:3500},(_,i)=>{let stars=i<32?5:i<350?4:i<1900?3:2,p=player(one(positions),0,stars*11+25);return{...p,stars,rank:i+1,home:one(states),target:false,offer:false,committed:null,scout:0,interest:{},hours:{},assigned:null,visit:false,nil:rnd(0,stars*65),priority:2,promises:[],signed:false}})}
function schedule(s){s.games=[];for(let w=1;w<=12;w++){let paired=new Set;for(let t of s.teams){if(paired.has(t.id))continue;let candidates=s.teams.filter(x=>x.id!==t.id&&!paired.has(x.id));let same=candidates.filter(x=>x.conf===t.conf);let opponent=one(same.length&&w<=8?same:candidates);if(!opponent)continue;paired.add(t.id);paired.add(opponent.id);s.games.push({week:w,a:t.id,b:opponent.id,played:false,conference:t.conf===opponent.conf})}}}
function user(){return S.coaches.find(c=>c.id===S.user)}
function team(){return S.teams[user().teamId]}
function c(id){return S.coaches.find(x=>x.id===id)}
function scoreCoach(x){let a=x.career;return a.wins*10+a.conferenceWins*5+a.conferenceTitles*150+a.bowlWins*50+a.playoffWins*100+a.titles*500+a.top5*75+a.no1*150+a.fiveStars*20}
function strength(t){let r=[...t.roster].sort((a,b)=>b.ovr-a.ovr).slice(0,45),co=c(t.coach);return r.reduce((a,p)=>a+p.ovr,0)/r.length+t.prestige*1.5+(co?.skill||65)/10+(c(t.oc)?.skill||60)/20+(c(t.dc)?.skill||60)/20+(co?.skills.Tactician||0)*1.5}
// Stable prospect-specific eligibility, shared by human and AI schools.
function recruitEligible(r,t){
  if(r.committed===t.id)return true;
  const rep=programReputation(t);
  if(r.stars<=3)return true;
  const key=String(r.id)+':'+t.id;
  let hash=0;
  for(let i=0;i<key.length;i++)hash=(Math.imul(hash,31)+key.charCodeAt(i))>>>0;
  const roll=hash%1000;
  const local=r.home==='AR'&&t.name.includes('Arkansas');
  if(r.stars===5)return rep>=80|| (rep>=60&&roll<45)||roll<(local?12:3);
  return rep>=60||(rep>=40&&roll<180)||roll<(local?100:25);
}
function influence(r,t){if(!recruitEligible(r,t))return -Infinity;return r.interest[t.id]??(r.interest[t.id]=rnd(0,20)+t.prestige*5+(r.home==='AR'&&t.name.includes('Arkansas')?15:0))}
function addNews(s){S.news.unshift(s);S.news=S.news.slice(0,65)}
function save(){localStorage.setItem(KEY,JSON.stringify(S));render()}
function exportSave(){let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(S)],{type:'application/json'}));a.download=`saturday-dynasty-${S.year}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
function importSave(el){let f=el.files[0];if(!f)return;f.text().then(x=>{try{let z=JSON.parse(x);if(z.version!==5&&z.version!==4)throw Error('Only v4/v5 saves supported');S=migrate(z);save()}catch(e){alert(e.message)}})}
function recruitAction(id, action) {
  const r = S.recruits.find(prospect => prospect.id === id);
  const cost = {Scout:10, Contact:10, Pitch:25, Visit:40, Promise:15}[action];
  if (!r || S.hours < cost) return alert('Not enough recruiting hours');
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
    const gain = (action === 'Pitch' ? rnd(9,18) : rnd(4,9)) + user().skills.Recruiter * 2;
    const staffBonus = Math.round(gain * sdBonus(school, 'influence', r.pos));
    r.interest[school.id] = influence(r, school) + gain + staffBonus;
  }
  r.target = true;
  save();
  showRecruit(id);
}
function offer(id){let r=S.recruits.find(x=>x.id===id);if(!r||r.committed!==null)return;if(!r.offer&&!recruitEligible(r,team()))return alert('This prospect is not considering your program.');r.offer=!r.offer;r.target=true;save();showRecruit(id)}
function target(id){let r=S.recruits.find(x=>x.id===id);r.target=!r.target;save();showRecruit(id)}
function assign(id,role){let r=S.recruits.find(x=>x.id===id);if(role&&!recruitEligible(r,team()))return alert('This prospect is not considering your program.');r.assigned=role||null;save();showRecruit(id)}
function recruitInterestLabel(r, school) {
  return recruitEligible(r, school) ? String(Math.round(influence(r, school))) : 'Not considering your program';
}
function showRecruit(id){let r=S.recruits.find(x=>x.id===id),d=document.getElementById('modal');d.innerHTML=`<div class="row"><h2>${esc(r.name)} · ${r.pos}</h2><button onclick="document.getElementById('modal').close()">Close</button></div><p class="gold">${'★'.repeat(r.stars)} · National #${r.rank} · ${r.home} · Graduating Senior</p><div class="grid"><div class="card">Scouting ${r.scout}%<br>OVR ${r.scout>=35?r.ovr:'??'} · Potential ${r.scout>=70?r.pot:'??'}<br>Development ${r.scout>=100?r.dev:'Unknown'}</div><div class="card">Your interest · ${recruitInterestLabel(r,team())}<br>Scholarship ${r.offer?'Offered':'Not offered'}<br>Status ${r.committed===null?'Uncommitted':S.teams[r.committed].name}</div></div><p>Projected NIL request: $${r.nil}k · Playing-time promise: ${r.promises.length?'Yes':'No'}</p><div class="row"><button onclick="target('${id}')">${r.target?'Remove target':'Add target'}</button><button onclick="offer('${id}')">${r.offer?'Withdraw offer':'Offer scholarship'}</button>${['Scout','Contact','Pitch','Visit','Promise'].map(x=>`<button onclick="recruitAction('${id}','${x}')">${x}</button>`).join('')}</div><p>Assistant assignment: <select onchange="assign('${id}',this.value)"><option value="">None</option><option ${r.assigned==='oc'?'selected':''} value="oc">OC</option><option ${r.assigned==='dc'?'selected':''} value="dc">DC</option></select></p><h3>Recruiting competition</h3>${S.teams.filter(t=>recruitEligible(r,t)).map(t=>({t,v:influence(r,t)})).sort((a,b)=>b.v-a.v).slice(0,5).map(x=>`<p>${esc(x.t.name)} — ${Math.round(x.v)} influence</p>`).join('')}`;d.showModal()}
function simGame(g){let a=S.teams[g.a],b=S.teams[g.b],diff=strength(a)-strength(b)+rnd(-16,16),winner=diff>=0?a:b,loser=winner===a?b:a;let ws=rnd(20,49),ls=rnd(3,Math.min(42,ws-1));g.played=true;g.sa=winner===a?ws:ls;g.sb=winner===b?ws:ls;winner.wins++;loser.losses++;if(g.conference){winner.cwins++;loser.closses++}let hc=c(winner.coach),lc=c(loser.coach);if(hc){hc.career.wins++;if(g.conference)hc.career.conferenceWins++}if(lc)lc.career.losses++;for(let t of [a,b]){let p=one(t.roster);p.stats.games++;p.stats.yards+=rnd(25,230);p.stats.td+=rnd(0,2)}if(a.id===team().id||b.id===team().id){addNews(`${winner.name} defeated ${loser.name} ${ws}-${ls}`);user().xp+=winner.id===team().id?75:25}}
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
      addNews(`COMMITMENT: ${r.stars}★ ${r.pos} ${r.name} signed with ${school.name}`);
      if (r.stars >= 4) spotlight('sign', 'NEW COMMITMENT', r.name, 'National #' + r.rank);
    }
  }
}
const OFFSEASON_STAGES = [
  { id: 'career', label: 'Career opportunities', tab: 'Carousel' },
  { id: 'staff', label: 'Staff hiring and retention', tab: 'Staff Market' },
  { id: 'portal', label: 'Transfer portal', tab: 'Transfer Portal' },
  { id: 'preseason', label: 'Preseason preparation', tab: 'Depth Chart' }
];

function currentOffseasonStage() {
  return S.offseason?.year === S.year
    ? OFFSEASON_STAGES.find(stage => stage.id === S.offseason.stage)
    : undefined;
}

function advance(year = S.year, week = S.week, offseasonId = currentOffseasonStage()?.id || null) {
  const offseason = currentOffseasonStage();
  // Ignore controls rendered before the calendar advanced.
  if (year !== S.year || week !== S.week || offseasonId !== (offseason?.id || null)) return;
  if (S.ended) return alert('This 35-season dynasty is complete. Export your Hall of Fame career or begin a new dynasty.');

  if (offseason) {
    const next = OFFSEASON_STAGES[OFFSEASON_STAGES.indexOf(offseason) + 1];
    if (next) {
      S.offseason.stage = next.id;
      tab = next.tab;
    } else {
      delete S.offseason;
      S.jobs = [];
      S.careerOffers = [];
      tab = 'Office';
    }
    save();
    return;
  }
  if (canEndSeason()) {
    const previousYear = S.year;
    endSeason();
    if (!S.ended && S.year !== previousYear) {
      const first = OFFSEASON_STAGES[0];
      S.offseason = { year: S.year, stage: first.id };
      tab = first.tab;
    }
  } else {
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
  save();
}

function seasonAdvanceCard() {
  if (S.ended) return '<div class="card"><h3>Coaching Career Complete</h3></div>';
  const offseason = currentOffseasonStage();
  if (offseason) {
    return `<div class="card row"><h3>Offseason · ${offseason.label}</h3><button onclick="advance(${S.year}, ${S.week}, '${offseason.id}')">Complete stage</button></div>`;
  }
  const stage = S.week > 12 ? postseasonStage() : null;
  const title = stage?.label || 'Regular Season Week ' + S.week;
  const action = stage?.action || 'Simulate Week';
  return `<div class="card row"><h3>${title}</h3><button onclick="advance(${S.year}, ${S.week}, null)">${action}</button></div>`;
}

function level(){let u=user();while(u.xp>=u.level*125){u.xp-=u.level*125;u.level++;u.points+=2;addNews(`Coach reached level ${u.level}: +2 skill points`)}}
function carousel(){S.jobs=[];for(let t of S.teams){let hc=c(t.coach);if(hc.id===S.user)continue;let last=t.history.at(-1);if(last&&last.w<5&&Math.random()<.22){hc.retired=true;let available=S.coaches.filter(x=>!x.retired&&x.role!=='HC'&&x.id!==S.user).sort((a,b)=>b.skill-a.skill);let hire=available[0];if(hire){let former=S.teams.find(z=>z.oc===hire.id||z.dc===hire.id);if(former){if(former.oc===hire.id)former.oc=coach(nm(),'OC',former.id).id;else former.dc=coach(nm(),'DC',former.id).id;S.coaches.push(...[former.oc,former.dc].filter(id=>!S.coaches.some(z=>z.id===id)).map(id=>({id,name:nm(),role:'OC',teamId:former.id,skill:60,recruit:60,develop:60,career:{wins:0,losses:0,conferenceWins:0,conferenceTitles:0,bowlWins:0,playoffWins:0,titles:0,top5:0,no1:0,fiveStars:0},skills:{Recruiter:0,Developer:0,Tactician:0,CEO:0}})))}hire.role='HC';hire.teamId=t.id;t.coach=hire.id}}if(t.prestige>team().prestige&&Math.random()<.05+Math.max(0,team().history.at(-1)?.w-8)*.03)S.jobs.push(t.id)}S.jobs=[...new Set(S.jobs)]}
function acceptJob(i){let u=user(),old=team();let replacement=coach(nm(),'HC',old.id);old.coach=replacement.id;S.coaches.push(replacement);u.teamId=i;S.teams[i].coach=u.id;S.jobs=[];addNews(`You accepted the head coaching job at ${team().name}`);save()}
function upgrade(k){let u=user();if(u.points<1||u.skills[k]>=5)return;u.points--;u.skills[k]++;save()}
function nav(){let tabs=['Office','Recruiting','Roster','Staff','Skills','Schedule','Schools','Hall of Fame','Carousel','History'];document.getElementById('nav').innerHTML=tabs.map(x=>`<button class="${tab===x?'active':''}" onclick="tab='${x}';render()">${x}</button>`).join('')}
function render(){nav();let t=team(),u=user();document.getElementById('sub').textContent=`${t.name} · ${S.year} ${S.ended ? "Career Complete" : S.week <= 12 ? "Week " + S.week : postseasonStage().label} · ${t.wins}-${t.losses} · Autosaved`;let h='';if(tab==='Office')h=`<h2>Head Coach's Office</h2><div class="grid">${box('Program',t.name+' · '+t.conf)+box('Program Reputation',programReputation(t).toFixed(1)+' / 100 · '+t.prestige+'★')}${box('Record',t.wins+'-'+t.losses)}${box('Coach Level',u.level)}${box('Legacy Points',scoreCoach(u))}${box('Recruiting Hours',S.hours)}${box('Commitments',S.recruits.filter(r=>r.committed===t.id).length)}</div>${seasonAdvanceCard()}<h3>Coach's Inbox</h3>${S.news.slice(0,16).map(x=>`<div class="card">${esc(x)}</div>`).join('')}`;
if(tab==='Recruiting'){let rs=S.recruits.filter(r=>(board==='All'||board==='Targets'&&r.target||board==='Offers'&&r.offer||board==='Committed'&&r.committed===t.id)&&(`${r.name} ${r.pos} ${r.home}`.toLowerCase().includes(filter.toLowerCase())));h=`<h2>Recruiting Center · Graduating Seniors</h2><div class="grid">${box('Weekly Hours',S.hours)}${box('Scholarships Offered',S.recruits.filter(r=>r.offer).length)}${box('Commits',S.recruits.filter(r=>r.committed===t.id).length)}${box('NIL Model','Balanced · Assisted')}</div><div class="row">${['All','Targets','Offers','Committed'].map(x=>`<button class="${board===x?'active':''}" onclick="board='${x}';render()">${x}</button>`).join('')}<input placeholder="Search name, position, state" value="${esc(filter)}" oninput="filter=this.value;render()"></div><p class="muted">${rs.length} matching prospects · first 80 shown</p><div class="grid">${rs.slice(0,80).map(r=>`<div class="card"><div class="row"><div class="avatar">${r.pos}</div><div style="flex:1"><b>${esc(r.name)}</b><div class="gold">${'★'.repeat(r.stars)} · #${r.rank}</div><small>${r.pos} · ${r.home} · ${r.committed===null?'Open':S.teams[r.committed].name}</small></div></div><p>Interest · ${recruitInterestLabel(r,t)} · ${r.offer?'Scholarship offered':'No offer'} ${r.assigned?'· '+r.assigned.toUpperCase()+' assigned':''}</p><button onclick="showRecruit('${r.id}')">Full Recruiting Card</button></div>`).join('')}</div>`}
if(tab==='Roster')h=`<h2>${esc(t.name)} · ${t.roster.length} Players</h2><div class="grid">${[...t.roster].sort((a,b)=>b.ovr-a.ovr).map(p=>`<div class="card row"><div class="avatar">${p.pos}</div><div style="flex:1"><b>${esc(p.name)}</b><br><small>${p.pos} · Year ${p.yr} · ${p.dev}</small><br><small>${p.origin?`${p.origin.stars}★ · Original national #${p.origin.rank}`:'Generated roster player'}</small></div><b>${p.ovr} OVR</b></div>`).join('')}</div>`;
if(tab==='Staff')h=`<h2>Coaching Staff</h2><div class="grid">${['coach','oc','dc'].map(role=>{let x=c(t[role]);return `<div class="card"><h3>${role.toUpperCase()} · ${esc(x.name)}</h3><p>${x.skill} Overall · ${esc(x.scheme)}</p><p>Recruiting ${x.recruit} · Development ${x.develop} · Pipeline ${x.pipeline}</p><p>Contract ${x.contract} years · Career ${x.career.wins}-${x.career.losses}</p><small>${x.realName?'Real-name 2026 seed; historical record not imported':'Fictional/generated staff'}</small></div>`}).join('')}</div><p class="muted">Assign your OC/DC to recruits from individual recruiting cards. Staff hiring is driven by the offseason carousel in this build.</p>`;
if(tab==='Skills')h=`<h2>Coaching Skill Trees</h2>${box('Skill Points',u.points)}<div class="grid">${Object.entries(u.skills).map(([k,v])=>`<div class="card"><h3>${k} · ${v}/5</h3><p>${{Recruiter:'More weekly hours and recruiting influence',Developer:'Stronger offseason player growth',Tactician:'Improved simulation team strength',CEO:'Career leadership specialization'}[k]}</p><button ${u.points<1||v>=5?'disabled':''} onclick="upgrade('${k}')">Upgrade (1 point)</button></div>`).join('')}</div>`;
if(tab==='Schedule')h=`<h2>${S.year} Schedule</h2><section><table><tr><th>Week</th><th>Opponent</th><th>Result</th></tr>${S.games.filter(g=>g.a===t.id||g.b===t.id).map(g=>`<tr><td>${g.week}</td><td>${esc(S.teams[g.a===t.id?g.b:g.a].name)}</td><td>${g.played?`${g.a===t.id?g.sa:g.sb}-${g.a===t.id?g.sb:g.sa}`:'Upcoming'}</td></tr>`).join('')}</table></section><h3>National Standings</h3><section><table><tr><th>Team</th><th>Conference</th><th>Record</th></tr>${[...S.teams].sort((a,b)=>b.wins-a.wins||strength(b)-strength(a)).slice(0,40).map(x=>`<tr><td>${esc(x.name)}</td><td>${x.conf}</td><td>${x.wins}-${x.losses}</td></tr>`).join('')}</table></section>`;
if(tab==='Schools')h=`<h2>FBS Programs (${S.teams.length})</h2><section><table><tr><th>School</th><th>Conference</th><th>Head Coach</th><th>Roster</th></tr>${S.teams.map(x=>`<tr><td>${esc(x.name)}</td><td>${x.conf}</td><td>${esc(c(x.coach)?.name)}</td><td>${x.roster.length}</td></tr>`).join('')}</table></section>`;
if(tab==='Hall of Fame'){let all=[...legends.map(([name,wins,losses,titles])=>({name,school:'Historical',career:{wins,losses,titles,conferenceWins:0,conferenceTitles:0,bowlWins:0,playoffWins:0,top5:0,no1:0,fiveStars:0}})),...S.coaches.filter(x=>x.role==='HC')].sort((a,b)=>scoreCoach(b)-scoreCoach(a));h=`<h2>All-Time Coaching Hall of Fame</h2><p class="muted">Historical legends use wins and titles only. Current real-name coach seeds start with zero simulated wins; their real pre-2026 records are not yet imported.</p><section><table><tr><th>#</th><th>Coach</th><th>Program</th><th>W-L</th><th>Titles</th><th>Legacy</th></tr>${all.map((x,i)=>`<tr><td>${i+1}</td><td>${esc(x.name)}</td><td>${x.school||S.teams[x.teamId]?.name||'Free Agent'}</td><td>${x.career.wins}-${x.career.losses}</td><td>${x.career.titles}</td><td>${scoreCoach(x)}</td></tr>`).join('')}</table></section>`}
if(tab==='Carousel')h=`<h2>Coaching Carousel</h2><p class="muted">Job offers are generated during offseason progression.</p>${S.jobs.map(i=>`<div class="card row"><b>${S.teams[i].name}</b><button onclick="acceptJob(${i})">Accept Head Coach Job</button></div>`).join('')||'<div class="card">No active job offers.</div>'}`;
if(tab==='History')h=`<h2>Career History</h2><div class="grid">${Object.entries(u.career).map(([k,v])=>box(k.replace(/([A-Z])/g,' $1'),v)).join('')}</div><h3>National Champions</h3>${S.champions.map(x=>`<div class="card">${x.year} · ${esc(x.name)}</div>`).join('')||'None yet'}<h3>Season Records</h3>${t.history.map(x=>`<div class="card">${x.year}: ${x.w}-${x.l}</div>`).join('')}`;
document.getElementById('main').innerHTML=h}
function box(k,v){return `<div class="card"><small>${esc(k)}</small><div class="big">${esc(v)}</div></div>`}  if (S.offseason?.year === S.year) {
    const before=S.offseason.before||{};
    const rows=team().roster.filter(p=>Number.isFinite(before[p.id])).map(p=>({p,old:before[p.id],gain:p.ovr-before[p.id]})).sort((a,b)=>b.gain-a.gain);
    return `<div class="card"><h3>Offseason Week</h3><p>Complete your career, staff, portal and preseason decisions before kickoff.</p><div class="row">${['Carousel','Staff Market','Transfer Portal','Depth Chart','Player Development'].map(x=>`<button onclick="tab='${x}';render()">${x}</button>`).join('')}</div><details open><summary>Offseason training results · ${rows.length} returning players</summary><table><tr><th>Player</th><th>Pos</th><th>Before</th><th>After</th><th>Change</th></tr>${rows.map(({p,old,gain})=>`<tr><td>${esc(p.name)}</td><td>${p.pos}</td><td>${old}</td><td>${p.ovr}</td><td>${gain>0?'+':''}${gain}</td></tr>`).join('')}</table></details><button onclick="if(confirm('Finish offseason and begin Week 1?'))advance(${S.year},${S.week})">Begin regular season</button></div>`;
  }
  const stage = S.week > 12 ? postseasonStage() : null;
  const title = stage?.label || 'Regular Season Week ' + S.week;
  const action = stage?.action || 'Simulate Week';
  return `<div class="card row"><h3>${title}</h3><button onclick="advance(${S.year}, ${S.week}, null)">${action}</button></div>`;
}

function level(){let u=user();while(u.xp>=u.level*125){u.xp-=u.level*125;u.level++;u.points+=2;addNews(`Coach reached level ${u.level}: +2 skill points`)}}
function carousel(){S.jobs=[];for(let t of S.teams){let hc=c(t.coach);if(hc.id===S.user)continue;let last=t.history.at(-1);if(last&&last.w<5&&Math.random()<.22){hc.retired=true;let available=S.coaches.filter(x=>!x.retired&&x.role!=='HC'&&x.id!==S.user).sort((a,b)=>b.skill-a.skill);let hire=available[0];if(hire){let former=S.teams.find(z=>z.oc===hire.id||z.dc===hire.id);if(former){if(former.oc===hire.id)former.oc=coach(nm(),'OC',former.id).id;else former.dc=coach(nm(),'DC',former.id).id;S.coaches.push(...[former.oc,former.dc].filter(id=>!S.coaches.some(z=>z.id===id)).map(id=>({id,name:nm(),role:'OC',teamId:former.id,skill:60,recruit:60,develop:60,career:{wins:0,losses:0,conferenceWins:0,conferenceTitles:0,bowlWins:0,playoffWins:0,titles:0,top5:0,no1:0,fiveStars:0},skills:{Recruiter:0,Developer:0,Tactician:0,CEO:0}})))}hire.role='HC';hire.teamId=t.id;t.coach=hire.id}}if(t.prestige>team().prestige&&Math.random()<.05+Math.max(0,team().history.at(-1)?.w-8)*.03)S.jobs.push(t.id)}S.jobs=[...new Set(S.jobs)]}
function acceptJob(i){let u=user(),old=team();let replacement=coach(nm(),'HC',old.id);old.coach=replacement.id;S.coaches.push(replacement);u.teamId=i;S.teams[i].coach=u.id;S.jobs=[];addNews(`You accepted the head coaching job at ${team().name}`);save()}
function upgrade(k){let u=user();if(u.points<1||u.skills[k]>=5)return;u.points--;u.skills[k]++;save()}
function nav(){let tabs=['Office','Recruiting','Roster','Staff','Skills','Schedule','Schools','Hall of Fame','Carousel','History'];document.getElementById('nav').innerHTML=tabs.map(x=>`<button class="${tab===x?'active':''}" onclick="tab='${x}';render()">${x}</button>`).join('')}
function render(){nav();let t=team(),u=user();document.getElementById('sub').textContent=`${t.name} · ${S.year} ${S.ended ? "Career Complete" : S.week <= 12 ? "Week " + S.week : postseasonStage().label} · ${t.wins}-${t.losses} · Autosaved`;let h='';if(tab==='Office')h=`<h2>Head Coach's Office</h2><div class="grid">${box('Program',t.name+' · '+t.conf)+box('Program Reputation',programReputation(t).toFixed(1)+' / 100 · '+t.prestige+'★')}${box('Record',t.wins+'-'+t.losses)}${box('Coach Level',u.level)}${box('Legacy Points',scoreCoach(u))}${box('Recruiting Hours',S.hours)}${box('Commitments',S.recruits.filter(r=>r.committed===t.id).length)}</div>${seasonAdvanceCard()}<h3>Coach's Inbox</h3>${S.news.slice(0,16).map(x=>`<div class="card">${esc(x)}</div>`).join('')}`;
if(tab==='Recruiting'){let rs=S.recruits.filter(r=>(board==='All'||board==='Targets'&&r.target||board==='Offers'&&r.offer||board==='Committed'&&r.committed===t.id)&&(`${r.name} ${r.pos} ${r.home}`.toLowerCase().includes(filter.toLowerCase())));h=`<h2>Recruiting Center · Graduating Seniors</h2><div class="grid">${box('Weekly Hours',S.hours)}${box('Scholarships Offered',S.recruits.filter(r=>r.offer).length)}${box('Commits',S.recruits.filter(r=>r.committed===t.id).length)}${box('NIL Model','Balanced · Assisted')}</div><div class="row">${['All','Targets','Offers','Committed'].map(x=>`<button class="${board===x?'active':''}" onclick="board='${x}';render()">${x}</button>`).join('')}<input placeholder="Search name, position, state" value="${esc(filter)}" oninput="filter=this.value;render()"></div><p class="muted">${rs.length} matching prospects · first 80 shown</p><div class="grid">${rs.slice(0,80).map(r=>`<div class="card"><div class="row"><div class="avatar">${r.pos}</div><div style="flex:1"><b>${esc(r.name)}</b><div class="gold">${'★'.repeat(r.stars)} · #${r.rank}</div><small>${r.pos} · ${r.home} · ${r.committed===null?'Open':S.teams[r.committed].name}</small></div></div><p>Interest · ${recruitInterestLabel(r,t)} · ${r.offer?'Scholarship offered':'No offer'} ${r.assigned?'· '+r.assigned.toUpperCase()+' assigned':''}</p><button onclick="showRecruit('${r.id}')">Full Recruiting Card</button></div>`).join('')}</div>`}
if(tab==='Roster')h=`<h2>${esc(t.name)} · ${t.roster.length} Players</h2><div class="grid">${[...t.roster].sort((a,b)=>b.ovr-a.ovr).map(p=>`<div class="card row"><div class="avatar">${p.pos}</div><div style="flex:1"><b>${esc(p.name)}</b><br><small>${p.pos} · Year ${p.yr} · ${p.dev}</small><br><small>${p.origin?`${p.origin.stars}★ · Original national #${p.origin.rank}`:'Generated roster player'}</small></div><b>${p.ovr} OVR</b></div>`).join('')}</div>`;
if(tab==='Staff')h=`<h2>Coaching Staff</h2><div class="grid">${['coach','oc','dc'].map(role=>{let x=c(t[role]);return `<div class="card"><h3>${role.toUpperCase()} · ${esc(x.name)}</h3><p>${x.skill} Overall · ${esc(x.scheme)}</p><p>Recruiting ${x.recruit} · Development ${x.develop} · Pipeline ${x.pipeline}</p><p>Contract ${x.contract} years · Career ${x.career.wins}-${x.career.losses}</p><small>${x.realName?'Real-name 2026 seed; historical record not imported':'Fictional/generated staff'}</small></div>`}).join('')}</div><p class="muted">Assign your OC/DC to recruits from individual recruiting cards. Staff hiring is driven by the offseason carousel in this build.</p>`;
if(tab==='Skills')h=`<h2>Coaching Skill Trees</h2>${box('Skill Points',u.points)}<div class="grid">${Object.entries(u.skills).map(([k,v])=>`<div class="card"><h3>${k} · ${v}/5</h3><p>${{Recruiter:'More weekly hours and recruiting influence',Developer:'Stronger offseason player growth',Tactician:'Improved simulation team strength',CEO:'Career leadership specialization'}[k]}</p><button ${u.points<1||v>=5?'disabled':''} onclick="upgrade('${k}')">Upgrade (1 point)</button></div>`).join('')}</div>`;
if(tab==='Schedule')h=`<h2>${S.year} Schedule</h2><section><table><tr><th>Week</th><th>Opponent</th><th>Result</th></tr>${S.games.filter(g=>g.a===t.id||g.b===t.id).map(g=>`<tr><td>${g.week}</td><td>${esc(S.teams[g.a===t.id?g.b:g.a].name)}</td><td>${g.played?`${g.a===t.id?g.sa:g.sb}-${g.a===t.id?g.sb:g.sa}`:'Upcoming'}</td></tr>`).join('')}</table></section><h3>National Standings</h3><section><table><tr><th>Team</th><th>Conference</th><th>Record</th></tr>${[...S.teams].sort((a,b)=>b.wins-a.wins||strength(b)-strength(a)).slice(0,40).map(x=>`<tr><td>${esc(x.name)}</td><td>${x.conf}</td><td>${x.wins}-${x.losses}</td></tr>`).join('')}</table></section>`;
if(tab==='Schools')h=`<h2>FBS Programs (${S.teams.length})</h2><section><table><tr><th>School</th><th>Conference</th><th>Head Coach</th><th>Roster</th></tr>${S.teams.map(x=>`<tr><td>${esc(x.name)}</td><td>${x.conf}</td><td>${esc(c(x.coach)?.name)}</td><td>${x.roster.length}</td></tr>`).join('')}</table></section>`;
if(tab==='Hall of Fame'){let all=[...legends.map(([name,wins,losses,titles])=>({name,school:'Historical',career:{wins,losses,titles,conferenceWins:0,conferenceTitles:0,bowlWins:0,playoffWins:0,top5:0,no1:0,fiveStars:0}})),...S.coaches.filter(x=>x.role==='HC')].sort((a,b)=>scoreCoach(b)-scoreCoach(a));h=`<h2>All-Time Coaching Hall of Fame</h2><p class="muted">Historical legends use wins and titles only. Current real-name coach seeds start with zero simulated wins; their real pre-2026 records are not yet imported.</p><section><table><tr><th>#</th><th>Coach</th><th>Program</th><th>W-L</th><th>Titles</th><th>Legacy</th></tr>${all.map((x,i)=>`<tr><td>${i+1}</td><td>${esc(x.name)}</td><td>${x.school||S.teams[x.teamId]?.name||'Free Agent'}</td><td>${x.career.wins}-${x.career.losses}</td><td>${x.career.titles}</td><td>${scoreCoach(x)}</td></tr>`).join('')}</table></section>`}
if(tab==='Carousel')h=`<h2>Coaching Carousel</h2><p class="muted">Job offers are generated during offseason progression.</p>${S.jobs.map(i=>`<div class="card row"><b>${S.teams[i].name}</b><button onclick="acceptJob(${i})">Accept Head Coach Job</button></div>`).join('')||'<div class="card">No active job offers.</div>'}`;
if(tab==='History')h=`<h2>Career History</h2><div class="grid">${Object.entries(u.career).map(([k,v])=>box(k.replace(/([A-Z])/g,' $1'),v)).join('')}</div><h3>National Champions</h3>${S.champions.map(x=>`<div class="card">${x.year} · ${esc(x.name)}</div>`).join('')||'None yet'}<h3>Season Records</h3>${t.history.map(x=>`<div class="card">${x.year}: ${x.w}-${x.l}</div>`).join('')}`;
document.getElementById('main').innerHTML=h}
function box(k,v){return `<div class="card"><small>${esc(k)}</small><div class="big">${esc(v)}</div></div>`}
