
/*
 * SATURDAY DYNASTY
 * Career Mode Upgrade 1.0
 *
 * Load after performance-and-tiers.js
 * and before startup.js.
 *
 * Simulation:
 * - Begin as OC or DC
 * - Start at a lower-prestige school
 * - Choose a scheme and game plan
 * - Recruit your side of the football
 * - Earn career opportunities
 *
 * Arcade:
 * - Start as HC, OC, or DC
 * - Choose any school
 *
 * New coaches begin 0-0.
 */

(function(){

"use strict";

const OFFENSIVE_POS=[
  "QB","HB","RB","FB","WR",
  "TE","OT","OG","C"
];

const DEFENSIVE_POS=[
  "DE","DT","OLB","MLB","LB",
  "CB","FS","SS","S"
];

const SPECIAL_POS=["K","P"];

const CAREER_DEFAULTS={
  runPass:50,
  tempo:"Balanced",
  aggression:"Balanced",
  blitz:40,
  coverage:"Balanced",
  keyCalls:false
};

function schoolEligible(t){
  const level = conferenceLevel(t.conf);
  return level === 0 || level === 1 && t.prestige <= 2;
}

function positionAllowed(pos,role){
  if(role==="HC")return true;

  if(role==="OC"){
    return OFFENSIVE_POS.includes(pos);
  }

  if(role==="DC"){
    return DEFENSIVE_POS.includes(pos);
  }

  return false;
}

function cleanRecord(){
  return {
    wins:0,
    losses:0,
    conferenceWins:0,
    conferenceTitles:0,
    bowlWins:0,
    playoffWins:0,
    titles:0,
    top5:0,
    no1:0,
    fiveStars:0
  };
}

function ensureCareer(u){
  if(!u)return;

  if(!u.career){
    u.career=cleanRecord();
  }

  if(!u.coordinatorRecord){
    u.coordinatorRecord={
      wins:0,
      losses:0,
      seasons:0,
      offensiveSeasons:0,
      defensiveSeasons:0
    };
  }

  if(!u.headCoachRecord){
    u.headCoachRecord={
      wins:u.career.wins||0,
      losses:u.career.losses||0
    };
  }

  if(!u.careerResume){
    u.careerResume=[];
  }

  if(!u.gamePlan){
    u.gamePlan={...CAREER_DEFAULTS};
  }
}

function resetCareer(u){
  u.career=cleanRecord();

  u.coordinatorRecord={
    wins:0,
    losses:0,
    seasons:0,
    offensiveSeasons:0,
    defensiveSeasons:0
  };

  u.headCoachRecord={
    wins:0,
    losses:0
  };

  u.careerResume=[];
  u.simSeasons=0;
  u.xp=0;
  u.level=1;
  u.points=2;
  u.retired=false;
  u.historicalRecord=null;
  u.gamePlan={...CAREER_DEFAULTS};
}

function placeCoach(u,t,role){
  const previous=S.teams.find(x=>
    x.coach===u.id ||
    x.oc===u.id ||
    x.dc===u.id
  );

  if(previous){
    for(const slot of ["coach","oc","dc"]){
      if(previous[slot]===u.id){
        const replacement=coach(
          nm(),
          slot==="coach"?"HC":slot.toUpperCase(),
          previous.id
        );

        S.coaches.push(replacement);
        previous[slot]=replacement.id;
      }
    }
  }

  const slot=role==="HC"
    ?"coach"
    :role.toLowerCase();

  const outgoing=c(t[slot]);

  if(outgoing && outgoing.id!==u.id){
    recordCoordinatorDeparture(outgoing, t, null, null, 'replaced');
    outgoing.teamId=null;
    outgoing.retired=false;
  }

  t[slot]=u.id;
  u.teamId=t.id;
  setCoachRole(u,role);
  trackCurrentCoordinators();
}

function roleLabel(role){
  return {
    HC:"Head Coach",
    OC:"Offensive Coordinator",
    DC:"Defensive Coordinator"
  }[role]||role;
}

function options(items,selected){
  return items.map(x=>
    `<option value="${esc(x)}"
      ${x===selected?"selected":""}>
      ${esc(x)}
    </option>`
  ).join("");
}

function setupSchoolOptions(mode){
  const schools = startingPrograms().filter(school => school.name !== CUSTOM_FCS_SLOT &&
    (mode === 'arcade' || schoolEligible({ ...school, prestige: startingPrestige(school.name, school.conf) })));
  return '<option value="create-school">Create a School · FCS</option>' +
    schools.sort((a, b) => a.conf.localeCompare(b.conf) || a.name.localeCompare(b.name))
      .map(school => `<option value="${esc(school.name)}">${esc(school.name)} — ${esc(school.conf)}</option>`).join('');
}

function refreshCustomSchoolFields() {
  document.getElementById('custom-school-fields').hidden =
    document.getElementById('careerSchool').value !== 'create-school';
}

function refreshSetup(){
  const mode=document.getElementById(
    "careerMode"
  ).value;

  const roleEl=document.getElementById(
    "careerRole"
  );

  const previousRole=roleEl.value;

  roleEl.innerHTML=options(
    mode==="simulation"
      ?["OC","DC"]
      :["HC","OC","DC"],
    previousRole
  );

  if(
    mode==="simulation" &&
    previousRole==="HC"
  ){
    roleEl.value="OC";
  }

  const schoolEl=document.getElementById(
    "careerSchool"
  );

  const previousSchool=schoolEl.value;

  schoolEl.innerHTML=
    setupSchoolOptions(mode);

  if(
    [...schoolEl.options].some(
      x=>x.value===previousSchool
    )
  ){
    schoolEl.value=previousSchool;
  }

  if (!previousSchool) schoolEl.value = 'Arkansas State';
  refreshCustomSchoolFields();
  refreshScheme();
}

function refreshScheme(){
  const role=document.getElementById(
    "careerRole"
  ).value;

  const schemeEl=document.getElementById(
    "careerScheme"
  );

  const schemeLabel=document.getElementById(
    "careerSchemeLabel"
  );

  if(role==="DC"){
    schemeLabel.textContent=
      "Defensive scheme";

    schemeEl.innerHTML=options(
      DEFENSIVE_SCHEMES,"4-2-5"
    );
  }else{
    schemeLabel.textContent=
      "Offensive scheme";

    schemeEl.innerHTML=options(
      OFFENSIVE_SCHEMES,"Spread"
    );
  }
}

window.sdCareerSetup=function(){
  const el=document.getElementById(
    "modal"
  );

  el.innerHTML=`
    <div class="creator">
      <div class="row">
        <h2>New Coaching Career</h2>
        <button onclick="
          document.getElementById('modal').close()
        ">Close</button>
      </div>

      <p class="muted">
        Simulation Mode begins at a smaller
        FBS or FCS program as an offensive or defensive
        coordinator. Arcade Mode lets you start at any
        school or role and upgrade skills for free.
      </p>

      <label>
        Game mode
        <select id="careerMode"
          onchange="sdRefreshCareerSetup()">
          <option value="simulation">
            Simulation Mode
          </option>
          <option value="arcade">
            Arcade Mode
          </option>
        </select>
      </label>

      <label>
        Coach name
        <input
          id="careerName"
          maxlength="48"
          placeholder="Enter your coach's name"
          value="Your Coach"
        >
      </label>

      <label>
        Starting position
        <select id="careerRole"
          onchange="sdRefreshCareerScheme()">
        </select>
      </label>

      <label>
        Starting school
        <select id="careerSchool" onchange="sdRefreshCustomSchoolFields()"></select>
      </label>

      <fieldset id="custom-school-fields" hidden>
        <legend>Create a School</legend>
        <p>Your program starts at one-star prestige in the FCS Missouri Valley Conference.</p>
        <label>School name<input id="custom-school-name" maxlength="42" placeholder="School name"></label>
        <label>Mascot<input id="custom-school-mascot" maxlength="24" placeholder="Optional mascot"></label>
        <label>Home state<select id="custom-school-state">${options(US_STATE_CODES, 'AR')}</select></label>
      </fieldset>

      <label>
        <span id="careerSchemeLabel">
          Offensive scheme
        </span>
        <select id="careerScheme"></select>
      </label>

      <p class="muted">
        New career record · 0–0
      </p>

      <button onclick="sdCreateCareer()">
        Begin Coaching Career
      </button>
    </div>
  `;

  if(!el.open){
    el.showModal();
  }

  refreshSetup();
};

window.sdRefreshCareerSetup=refreshSetup;
window.sdRefreshCustomSchoolFields=refreshCustomSchoolFields;
window.sdRefreshCareerScheme=refreshScheme;

window.sdCreateCareer=function(){
  const mode=document.getElementById(
    "careerMode"
  ).value;

  const name=document.getElementById(
    "careerName"
  ).value.trim();

  const role=document.getElementById(
    "careerRole"
  ).value;

  const schoolName = document.getElementById('careerSchool').value;
  const custom = schoolName === 'create-school' ? {
    name: document.getElementById('custom-school-name').value.trim(),
    mascot: document.getElementById('custom-school-mascot').value.trim(),
    homeState: document.getElementById('custom-school-state').value
  } : null;

  const scheme=document.getElementById(
    "careerScheme"
  ).value;

  if(!name){
    return alert("Enter a coach name.");
  }

  if(
    mode==="simulation" &&
    !["OC","DC"].includes(role)
  ){
    return alert(
      "Simulation Mode requires OC or DC."
    );
  }

  const programs = startingPrograms();
  const selected = programs.find(school => school.name === (custom ? CUSTOM_FCS_SLOT : schoolName));
  if (!selected || mode === 'simulation' && !schoolEligible({ ...selected, prestige: startingPrestige(selected.name, selected.conf) })) {
    return alert('Choose an eligible starting school.');
  }
  if (custom && (!custom.name || custom.name.length > 42 || custom.mascot.length > 24 ||
      !US_STATE_CODES.includes(custom.homeState) ||
      programs.some(school => school.name.toLowerCase() === custom.name.toLowerCase()))) {
    return alert('Enter a new school name that is different from an existing program.');
  }

  if(
    role==="DC" &&
    !DEFENSIVE_SCHEMES.includes(scheme)
  ){
    return alert("Choose a defensive scheme.");
  }

  if(
    role!=="DC" &&
    !OFFENSIVE_SCHEMES.includes(scheme)
  ){
    return alert("Choose an offensive scheme.");
  }

  if(!confirm(
    "Start a new dynasty? Your current save "+
    "will be replaced. Export it first if "+
    "you want to keep it."
  )){
    return;
  }

  S=create();

  S.mode=mode;
  S.yearLimit=35;
  S.ended=false;
  S.careerOffers=[];

  const u=user();
  const t = S.teams.find(school => school.name === selected.name);
  if (custom) {
    Object.assign(t, custom);
    for (const role of ['coach', 'oc', 'dc']) c(t[role]).pipeline = t.homeState;
  }

  resetCareer(u);

  u.name=name;
  u.scheme=scheme;
  u.custom=true;
  u.realName=false;
  u.source="New coaching career";

  placeCoach(u,t,role);

  S.careerStarted=true;

  S.news.unshift(
    `${name} begins a coaching career as `+
    `${roleLabel(role)} at ${t.name}.`
  );

  tab="Office";

  document.getElementById(
    "modal"
  ).close();

  save();
};

/* Replace the old text-prompt setup. */

startNewDynasty=function(){
  window.sdCareerSetup();
};

/* -----------------------------------
   SCHEME EFFECTS
----------------------------------- */

function schemeBonus(t){
  if(!S || t.id!==user().teamId){
    return 0;
  }

  const u=user();
  const bonus = u.role === "HC" ? schemeFit(t.roster || [], u.scheme) : 0;
  return Math.max(-2,Math.min(3,bonus));
}

if(typeof expected==="function"){
  const originalExpected=expected;

  expected=function(t){
    return originalExpected(t)+schemeBonus(t);
  };
}

/* -----------------------------------
   COORDINATOR GAME RECORDS
----------------------------------- */

const previousSimGame=simGame;

simGame=function(g){
  const u=user();

  const involved=
    g.a===u.teamId ||
    g.b===u.teamId;

  const wasPlayed=!!g.played;

  const result=previousSimGame(g);

  if(
    involved &&
    !wasPlayed &&
    g.played
  ){
    ensureCareer(u);

    const won=
      (g.a===u.teamId && g.sa>g.sb) ||
      (g.b===u.teamId && g.sb>g.sa);

    if(u.role==="HC"){
      u.headCoachRecord[
        won?"wins":"losses"
      ]++;
    }else{
      u.coordinatorRecord[
        won?"wins":"losses"
      ]++;
    }
  }

  return result;
};

/* -----------------------------------
   RECRUITING RESPONSIBILITIES
----------------------------------- */

function canRecruit(r, role = user().role){
  return positionAllowed(r.pos, role);
}

window.sdCanRecruitProspect = canRecruit;

function denyRecruit(){
  alert(
    "As a coordinator, you control "+
    "recruiting on your side of the ball. "+
    "The head coach and other coordinator "+
    "handle the remaining positions."
  );
}

const previousRecruitAction=recruitAction;

recruitAction=function(id,action){
  const r=S.recruits.find(x=>x.id===id);

  if(r && !canRecruit(r)){
    return denyRecruit();
  }

  return previousRecruitAction(id,action);
};

const previousOffer=offer;

offer=function(id){
  const r=S.recruits.find(x=>x.id===id);

  if(r && !canRecruit(r)){
    return denyRecruit();
  }

  return previousOffer(id);
};

const previousTarget=target;

target=function(id){
  const r=S.recruits.find(x=>x.id===id);

  if(r && !canRecruit(r)){
    return denyRecruit();
  }

  return previousTarget(id);
};

/* -----------------------------------
   COACHING CAROUSEL
----------------------------------- */

const previousCarousel=carousel;

carousel=function(){
  const u=user();

  ensureCareer(u);

  const currentTeam=team();
  const season=currentTeam.history.at(-1);

  const wins=season?.w||0;
  const losses=season?.l||0;

  const priorRole=u.role;
  const unit=priorRole==='OC'?'pf':'pa';
  const ranked=S.teams.filter(t=>t.unitStats?.year===S.year&&t.unitStats.games>0).sort((a,b)=>(priorRole==='OC'?-1:1)*(a.unitStats[unit]/a.unitStats.games-b.unitStats[unit]/b.unitStats.games));
  const unitRank=priorRole==='HC'?null:ranked.findIndex(t=>t.id===currentTeam.id)+1;
  const unitScore=unitRank>0?1-(unitRank-1)/Math.max(1,ranked.length-1):null;
  const merit=priorRole==='HC'||unitScore===null?wins:Math.round(12*(unitScore*.8+(wins/Math.max(1,wins+losses))*.2));
  const priorSchool=currentTeam.name;

  const priorStaff=new Map(S.teams.map(t=>[t.id,{HC:t.coach,OC:t.oc,DC:t.dc}]));
  const result=previousCarousel();

  if(priorRole!=="HC"){
    u.coordinatorRecord.seasons++;

    if(priorRole==="OC"){
      u.coordinatorRecord.offensiveSeasons++;
    }else{
      u.coordinatorRecord.defensiveSeasons++;
    }
  }

  u.careerResume.push({
    year:S.year,
    school:priorSchool,
    role:priorRole,
    scheme:u.scheme,
    wins,
    losses,
    unitRank,unitScore,merit
  });

  const offers=[];
  const years=u.careerResume.length;

  /*
   * More successful seasons create better
   * opportunities. Offers are not guaranteed.
   */

  if(years>=1){
    for(const t of S.teams){
      if(t.id===u.teamId)continue;

      let chance=0;

      if(t.prestige<=2){
        chance=0.08;
      }else if(t.prestige===3){
        chance=0.035;
      }else{
        chance=0.012;
      }

      if(merit>=8)chance*=2;
      if(merit>=10)chance*=1.6;
      if(merit<=4)chance*=0.25;

      if(t.prestige>=4 && years<3){
        chance=0;
      }

      if(Math.random()<chance){
        const role=
          t.prestige>=4 && years<5
            ?priorRole
            :merit>=8 && Math.random()<0.55
              ?"HC"
              :priorRole;

        const slot=role==="HC"?"coach":role.toLowerCase();
        if(priorStaff.get(t.id)?.[role]!==t[slot]){
          offers.push({teamId:t.id,role,year:S.year});
        }
      }
    }
  }

  // Consider actual HC openings even when the random interview roll missed them.
  for(const t of S.teams){
    if(t.id===u.teamId||priorStaff.get(t.id)?.HC===t.coach)continue;
    if(merit>=7|| (priorRole==="HC"&&t.prestige<currentTeam.prestige)){
      if(!offers.some(o=>o.teamId===t.id&&o.role==="HC"))
        offers.push({teamId:t.id,role:"HC",year:S.year});
    }
  }
  S.careerOffers=offers
    .sort((a,b)=>
      S.teams[b.teamId].prestige-
      S.teams[a.teamId].prestige
    );

  return result;
};

window.sdAcceptCareerOffer=function(index){
  const offer=S.careerOffers?.[index];

  if(!offer){
    return alert("That offer is unavailable.");
  }

  const t=S.teams.find(
    x=>x.id===offer.teamId
  );

  if(!t)return;

  const u=user();

  if(!confirm(
    `Accept the ${roleLabel(offer.role)} `+
    `position at ${t.name}?`
  )){
    return;
  }

  placeCoach(u,t,offer.role);

  S.careerOffers=[];

  addNews(
    `${u.name} accepted the `+
    `${roleLabel(offer.role)} job `+
    `at ${t.name}.`
  );

  save();
};

/* Keep the original carousel buttons
 * compatible with the new role system.
 */

acceptJob=function(id){
  const t=S.teams.find(x=>x.id===id);

  if(!t)return;

  if(!confirm(
    `Accept the head coaching job `+
    `at ${t.name}?`
  )){
    return;
  }

  placeCoach(user(),t,"HC");

  S.jobs=[];
  S.careerOffers=[];

  addNews(
    `You became head coach at ${t.name}.`
  );

  save();
};

/* -----------------------------------
   GAME PLAN
----------------------------------- */

window.sdGamePlan=function(){
  const u=user();

  ensureCareer(u);

  const p=u.gamePlan;

  const el=document.getElementById(
    "modal"
  );

  el.innerHTML=`
    <div class="creator">
      <div class="row">
        <h2>Coaching Game Plan</h2>
        <button onclick="
          document.getElementById('modal').close()
        ">Close</button>
      </div>

      <p>
        ${esc(roleLabel(u.role))} ·
        ${esc(u.scheme)}
      </p>

      <div class="weekly-plan-fields" ${u.role === 'DC' ? 'hidden' : ''}>
      <label>
        Run / Pass Balance
        <input id="gpRun"
          type="range"
          min="0"
          max="100"
          value="${p.runPass}"
          oninput="document.getElementById('gpRunValue').textContent=this.value+'% run preference'">
        <small>
          <output id="gpRunValue" for="gpRun">${p.runPass}% run preference</output> · Adjusts the calls your staff favors.
        </small>
      </label>

      <label>
        Tempo
        <select id="gpTempo">
          ${options(
            ["Slow","Balanced","Fast"],
            p.tempo
          )}
        </select>
      </label>

      <label>
        Aggressiveness
        <select id="gpAggression">
          ${options(
            ["Conservative","Balanced",
             "Aggressive"],
            p.aggression
          )}
        </select>
        <small>Aggressive calls increase scoring swings. Tempo changes the number of plays.</small>
      </label>
      </div>

      <div class="weekly-plan-fields" ${u.role === 'OC' ? 'hidden' : ''}>
      <label>
        Blitz Frequency
        <input id="gpBlitz"
          type="range"
          min="0"
          max="100"
          value="${p.blitz}"
          oninput="document.getElementById('gpBlitzValue').textContent=this.value+'% pressure preference'">
        <small><output id="gpBlitzValue" for="gpBlitz">${p.blitz}% pressure preference</output> · Compare their protection with your pass rush.</small>
      </label>
      <label>
        Coverage Preference
        <select id="gpCoverage">
          ${options(
            ["Balanced","Man","Zone"],
            p.coverage
          )}
        </select>
      </label>
      </div>

      <label>
        <input id="gpKeyCalls"
          type="checkbox"
          ${p.keyCalls?"checked":""}>
        Staff default · Pause big games for a close late-game call
      </label>

      <button onclick="sdSaveGamePlan()">
        Save Game Plan
      </button>
    </div>
  `;

  if(!el.open){
    el.showModal();
  }
};

window.sdSaveGamePlan=function(){
  const u=user();

  ensureCareer(u);

  u.gamePlan={
    runPass:Number(
      document.getElementById("gpRun").value
    ),
    tempo:document.getElementById(
      "gpTempo"
    ).value,
    aggression:document.getElementById(
      "gpAggression"
    ).value,
    blitz:Number(
      document.getElementById("gpBlitz").value
    ),
    coverage:document.getElementById(
      "gpCoverage"
    ).value,
    keyCalls:document.getElementById(
      "gpKeyCalls"
    ).checked
  };

  document.getElementById(
    "modal"
  ).close();

  save();
};

/* -----------------------------------
   CAREER INTERFACE
----------------------------------- */

const previousRender=render;

render=function(){
  previousRender();

  if(!S)return;

  const u=user();

  if(!u)return;

  ensureCareer(u);

  const main=document.getElementById(
    "main"
  );

  if(!main)return;

  if(tab==="Recruiting" && u.role!=="HC"){
    const notice=document.createElement(
      "div"
    );

    notice.className="card";

    notice.innerHTML=`
      <b>Coordinator Recruiting</b>
      <p class="muted">
        You manage ${u.role==="OC"
          ?"offensive"
          :"defensive"} prospects.
        Other positions are handled by
        the rest of the staff.
      </p>
    `;

    main.prepend(notice);
  }

  if(tab==="Carousel"){
    const offers=S.careerOffers||[];

    main.insertAdjacentHTML(
      "afterbegin",
      `
      <div class="card">
        <h3>Your Career Opportunities</h3>

        ${
          offers.length
            ?offers.map((o,i)=>{
              const t=S.teams.find(
                x=>x.id===o.teamId
              );

              return `
                <div class="card row">
                  <div>
                    <b>${esc(t.name)}</b>
                    <p class="muted">
                      ${esc(t.conf)} ·
                      ${esc(roleLabel(o.role))}
                    </p>
                  </div>

                  <button onclick="
                    sdAcceptCareerOffer(${i})
                  ">
                    Accept
                  </button>
                </div>
              `;
            }).join("")
            :`<p class="muted">
                No new career offers.
                Build your résumé and
                check again next offseason.
              </p>`
        }
      </div>
      `
    );
  }

  if(tab==="History"){
    const entries=u.careerResume||[];

    main.insertAdjacentHTML(
      "afterbegin",
      `
      <div class="card">
        <h2>Coaching Résumé</h2>

        <p>
          Coordinator:
          ${u.coordinatorRecord.wins}–
          ${u.coordinatorRecord.losses}
        </p>

        <p>
          Head Coach:
          ${u.headCoachRecord.wins}–
          ${u.headCoachRecord.losses}
        </p>

        ${
          entries.map(x=>`
            <p>
              ${x.year} ·
              ${esc(x.school)} ·
              ${esc(x.role)} ·
              ${x.wins}-${x.losses}
            </p>
          `).join("")
        }
      </div>
      `
    );
  }
};

console.info(
  "[Saturday Dynasty] Career Mode loaded."
);

})();
