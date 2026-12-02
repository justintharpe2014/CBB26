
/* Position-based scholarship roster planning and recruiting needs. */

const SD_ROSTER_TARGETS=Object.freeze({
  QB:4,
  HB:5,
  WR:12,
  TE:5,
  OT:7,
  OG:7,
  C:3,
  DE:7,
  DT:6,
  OLB:6,
  MLB:4,
  CB:8,
  FS:4,
  SS:4,
  K:1,
  P:2
});

const SD_POSITION_NAMES={
  QB:'Quarterback',
  HB:'Running Back',
  WR:'Wide Receiver',
  TE:'Tight End',
  OT:'Offensive Tackle',
  OG:'Offensive Guard',
  C:'Center',
  DE:'Defensive End',
  DT:'Defensive Tackle',
  OLB:'Outside Linebacker',
  MLB:'Middle Linebacker',
  CB:'Cornerback',
  FS:'Free Safety',
  SS:'Strong Safety',
  K:'Kicker',
  P:'Punter'
};

const SD_ROSTER_SIZE=Object.values(SD_ROSTER_TARGETS)
  .reduce((a,b)=>a+b,0);

function sdPosition(p){
  return p==='RB'?'HB':
         p==='DB'?'CB':
         p==='OL'?'OG':p;
}

function sdRosterCount(t,pos){
  return t.roster.filter(
    p=>sdPosition(p.pos)===pos
  ).length;
}

function sdRosterNeed(t,pos){
  const current=sdRosterCount(t,pos);

  const leaving=t.roster.filter(
    p=>sdPosition(p.pos)===pos&&p.yr>=4
  ).length;

  const committed=S.recruits.filter(
    r=>r.committed===t.id&&sdPosition(r.pos)===pos
  ).length;

  return {
    pos,
    target:SD_ROSTER_TARGETS[pos],
    current,
    leaving,
    committed,
    projected:current-leaving+committed,
    need:Math.max(
      0,
      SD_ROSTER_TARGETS[pos]-
      (current-leaving+committed)
    )
  };
}

function sdNeeds(t){
  return Object.keys(SD_ROSTER_TARGETS)
    .map(pos=>sdRosterNeed(t,pos));
}

function sdRosterBalance(t){
  // Preserve recruited players where possible.
  // Remove excess players with the lowest ratings first.

  for(const [pos,desired] of Object.entries(SD_ROSTER_TARGETS)){
    const group=t.roster.filter(
      p=>sdPosition(p.pos)===pos
    ).sort(
      (a,b)=>
        Number(!!b.origin)-Number(!!a.origin)||
        b.ovr-a.ovr
    );

    const excess=group.slice(desired);
    const discard=new Set(excess.map(p=>p.id));

    if(discard.size){
      t.roster=t.roster.filter(
        p=>!discard.has(p.id)
      );
    }

    while(sdRosterCount(t,pos)<desired){
      t.roster.push(
        player(pos,rnd(1,3),52+t.prestige*5)
      );
    }
  }
}

function sdNeedsBreakdown(rows, showFuture = false) {
  return `
    <details class="sd-needs-details">
      <summary>Full position breakdown</summary>
      <div class="sd-needs-table">
        <table>
          <thead>
            <tr><th>Position</th><th>Roster</th><th>Target</th><th>Seniors</th>
              <th>Commits</th><th>Projected</th><th>Next class need</th>
              ${showFuture ? '<th>Additional need next year</th>' : ''}</tr>
          </thead>
          <tbody>
            ${rows.map(row => `<tr>
              <td>${row.pos} · ${SD_POSITION_NAMES[row.pos]}</td><td>${row.current}</td>
              <td>${row.target}</td><td>${row.leaving}</td><td>${row.committed}</td>
              <td>${row.projected}</td><td>${row.need}</td>
              ${showFuture ? `<td>${row.futureNeed}</td>` : ''}
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </details>`;
}

function sdRecruitingPriorities(t) {
  const juniors = new Map();
  for (const player of t.roster) {
    if (Number(player.yr) === 3) {
      const position = sdPosition(player.pos);
      juniors.set(position, (juniors.get(position) || 0) + 1);
    }
  }

  return sdNeeds(t).filter(row => sdCanRecruitProspect(row)).map(row => ({
    ...row,
    // Show additional openings after the following year's seniors leave.
    futureNeed: Math.max(0, row.target - (row.projected - (juniors.get(row.pos) || 0))) - row.need
  }));
}

function sdPriorityButtons(rows, field, empty) {
  const priorities = rows.filter(row => row[field] > 0).sort((a, b) => b[field] - a[field]);
  if (!priorities.length) return `<p class="muted">${empty}</p>`;

  return `<div class="sd-need-buttons">
    ${priorities.slice(0, 4).map(row => `<button onclick="sdFindPosition('${row.pos}')"
      aria-label="Find ${SD_POSITION_NAMES[row.pos]} recruits, ${row[field]} needed">
        <strong>${row.pos}</strong> · ${row[field]} needed
      </button>`).join('')}
  </div>`;
}

function sdNeedsPanel(t) {
  if (tab === 'Roster') return `<section class="sd-needs">${sdNeedsBreakdown(sdNeeds(t))}</section>`;

  const rows = sdRecruitingPriorities(t);
  return `
    <section class="sd-needs">
      <h3>Recruiting Needs</h3>
      <div class="sd-need-groups">
        <div>
          <h4>Immediate needs</h4>
          <p class="muted">Next class, after seniors leave</p>
          ${sdPriorityButtons(rows, 'need', 'Next class is covered.')}
        </div>
        <div>
          <h4>Near-future needs</h4>
          <p class="muted">Additional openings in the following class</p>
          ${sdPriorityButtons(rows, 'futureNeed', 'No additional openings projected.')}
        </div>
      </div>
      ${sdNeedsBreakdown(rows, true)}
    </section>`;
}

function sdFindPosition(pos) {
  board = 'All';
  filter = '';
  recruitingPosition = pos;
  openDynastyScreen('Recruiting');
  document.getElementById('recruiting-filters')?.scrollIntoView({ block: 'start' });
}

const sdOldCreate=create;

create=function(){
  const s=sdOldCreate();

  for(const t of s.teams){
    sdRosterBalance(t);
  }

  return s;
};

const sdOldEndSeasonNeeds=endSeason;

endSeason=function(){
  const before=S.year;

  sdOldEndSeasonNeeds();

  if(S.year!==before){
    for(const t of S.teams){
      sdRosterBalance(t);
    }
  }
};

const sdOldRenderNeeds=render;

render=function(){
  sdOldRenderNeeds();

  if(tab==='Recruiting'||tab==='Roster'){
    const root=document.getElementById('main');
    const heading=root?.querySelector('h2');

    if(heading){
      heading.insertAdjacentHTML(
        'afterend',
        sdNeedsPanel(team())
      );
    }
  }
};
