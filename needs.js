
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

function sdNeedsBreakdown(rows) {
  return `
    <details class="sd-needs-details">
      <summary>Full position breakdown</summary>
      <div class="sd-needs-table">
        <table>
          <thead>
            <tr><th>Position</th><th>Roster</th><th>Target</th><th>Seniors</th>
              <th>Commits</th><th>Projected</th><th>Next class need</th></tr>
          </thead>
          <tbody>
            ${rows.map(row => `<tr>
              <td>${row.pos} · ${SD_POSITION_NAMES[row.pos]}</td><td>${row.current}</td>
              <td>${row.target}</td><td>${row.leaving}</td><td>${row.committed}</td>
              <td>${row.projected}</td><td>${row.need}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </details>`;
}

function sdProjectionPosition(pos) {
  return playerStatPosition(sdPosition(pos));
}

function sdProjectionPool(school) {
  const rosterKeys = new Set(school.roster.map(scoutingIdentity));
  const commitments = S.recruits.filter(r => r.committed === school.id && !rosterKeys.has(scoutingIdentity(r)));
  return { roster: school.roster, commitments };
}

function sdRecruitRating(prospect) {
  return prospect.scout >= 35 && Number.isFinite(prospect.ovr) ? prospect.ovr : 25 + (prospect.stars || 2) * 11;
}

function sdProjectedEligibility(player, years) {
  const year = Number(player.yr) || 1;
  if (!years) return !player.redshirt;
  // A redshirt extends eligibility when the season rollover retains the player.
  return year < 4 && year + years - Number(!!player.redshirt) <= 4;
}

function sdProjectedDepth(pool, season) {
  const years = season - S.year;
  const depth = Object.create(null);
  const add = entry => (depth[sdProjectionPosition(entry.pos)] ||= []).push(entry);
  for (const p of pool.roster) {
    if (!sdProjectedEligibility(p, years)) continue;
    const rating = p.ovr ?? 60;
    add({ id: p.id, name: p.name, pos: p.pos, rating: Math.max(rating, Math.min(p.pot ?? 99, rating + years * 2)) });
  }
  if (years >= 1) {
    for (const p of pool.commitments) {
      const rating = sdRecruitRating(p);
      const ceiling = p.scout >= 70 ? p.pot ?? 99 : 99;
      add({ id: p.id, name: p.name, pos: p.pos, rating: Math.max(rating, Math.min(ceiling, rating + (years - 1) * 2)), incoming: true });
    }
  }
  for (const group of Object.values(depth)) group.sort((a, b) => b.rating - a.rating);
  return depth;
}

function sdRecruitingPriorities(school) {
  const offseason = currentOffseason();
  const firstYear = offseason ? S.year : S.year + 1;
  const pool = sdProjectionPool(school);
  const firstDepth = sdProjectedDepth(pool, firstYear);
  const secondDepth = sdProjectedDepth(pool, firstYear + 1);
  const lineup = playerStatLineup(school);
  const portal = offseason ? (S.management?.transfers || []).filter(p => p.year === S.year && p.from === school.id && p.to === null) : [];

  return Object.entries(SD_ROSTER_TARGETS).filter(([pos]) => sdCanRecruitProspect({ pos })).map(([pos, target]) => {
    const slots = STAT_STARTERS[pos];
    const starters = (lineup[pos] || []).slice(0, slots);
    const starterRating = starters.reduce((sum, p) => sum + (p.ovr ?? 60), 0) / Math.max(1, starters.length);
    const readyRating = Math.max(58, Math.round(starterRating - 5));
    const first = firstDepth[pos] || [];
    const second = secondDepth[pos] || [];
    const need = Math.max(0, target - first.length);
    const firstReady = first.filter(p => p.rating >= readyRating);
    const secondReady = second.filter(p => p.rating >= readyRating);
    const starterNeed = Math.max(0, slots - firstReady.length);
    const roster = pool.roster.filter(p => sdProjectionPosition(p.pos) === pos);
    const years = firstYear - S.year;
    return {
      pos, target, firstYear, slots, first, second, firstReady, secondReady, need, starterNeed,
      futureNeed: Math.max(0, target - second.length - need),
      futureStarterNeed: Math.max(0, slots - secondReady.length - starterNeed),
      leaving: years ? roster.filter(p => !sdProjectedEligibility(p, years)) : [],
      leavingNext: roster.filter(p => !sdProjectedEligibility(p, years + 1)
        && (!years || sdProjectedEligibility(p, years))),
      portal: portal.filter(p => sdProjectionPosition(p.pos) === pos)
    };
  });
}

function sdOpeningLabel(starters, openings) {
  const depth = Math.max(0, openings - starters);
  return [starters ? starters + (starters === 1 ? ' starter' : ' starters') : '', depth ? depth + ' depth' : '']
    .filter(Boolean).join(' · ');
}

function sdPriorityButtons(rows, future, empty) {
  const needs = row => future ? [row.futureStarterNeed, row.futureNeed] : [row.starterNeed, row.need];
  const priorities = rows.filter(row => needs(row).some(Boolean)).sort((a, b) => {
    const [aStarter, aRoster] = needs(a);
    const [bStarter, bRoster] = needs(b);
    return bStarter - aStarter || bRoster - aRoster;
  });
  if (!priorities.length) return `<p class="muted">${empty}</p>`;

  const portal = !future && !!currentOffseason();
  return `<div class="sd-need-buttons">
    ${priorities.slice(0, 4).map(row => {
      const [starters, openings] = needs(row);
      const need = sdOpeningLabel(starters, openings);
      return `<button onclick="sdFindPosition('${row.pos}',${portal})"
        aria-label="Find ${SD_POSITION_NAMES[row.pos]} ${portal ? 'transfers' : 'recruits'}, ${need}">
        <strong>${row.pos}</strong> · ${need}</button>`;
    }).join('')}
  </div>`;
}

function sdForecastDetails(rows) {
  const names = players => players.map(p => esc(p.name || p.pos) + (p.incoming ? ' (commit)' : '')).join(', ');
  return `<details class="sd-needs-details"><summary>Full position breakdown</summary>
    <div class="sd-needs-table" tabindex="0" role="region" aria-label="Two-season position projections">
    <table><thead><tr><th>Position</th><th>Players leaving</th>
      <th>Projected starters</th><th>Roster depth</th><th>Additional need next year</th></tr></thead>
    <tbody>${rows.map(row => `<tr>
      <th scope="row">${row.pos} · ${SD_POSITION_NAMES[row.pos]}<br>
        <button onclick="sdFindPosition('${row.pos}')">Find ${row.pos} recruits</button>
        ${currentOffseason() || tab === 'Transfer Portal' ? `<button onclick="sdFindPosition('${row.pos}',true)">Find ${row.pos} transfers</button>` : ''}</th>
      <td>${row.leaving.length ? `<div>${row.firstYear} · ${names(row.leaving)}</div>` : ''}
        ${row.leavingNext.length ? `<div>${row.firstYear + 1} · ${names(row.leavingNext)}</div>` : ''}
        ${row.portal.length ? `<small>In portal · ${names(row.portal)}</small>` : ''}
        ${!row.leaving.length && !row.leavingNext.length && !row.portal.length ? '—' : ''}</td>
      <td><div>${row.firstYear} · ${names(row.firstReady.slice(0, row.slots)) || '—'}
        ${row.starterNeed ? `<small>(${row.starterNeed} to fill)</small>` : ''}</div>
        <div>${row.firstYear + 1} · ${names(row.secondReady.slice(0, row.slots)) || '—'}</div></td>
      <td><div>${row.firstYear} · ${row.first.length} / ${row.target}</div>
        <div>${row.firstYear + 1} · ${row.second.length} / ${row.target}</div></td>
      <td>${sdOpeningLabel(row.futureStarterNeed, row.futureNeed) || '—'}</td></tr>`).join('')}
    </tbody></table></div></details>`;
}

function sdNeedsPanel(school) {
  if (tab === 'Roster') return `<section class="sd-needs">${sdNeedsBreakdown(sdNeeds(school))}</section>`;
  const rows = sdRecruitingPriorities(school);
  const offseason = currentOffseason();
  const firstYear = offseason ? S.year : S.year + 1;
  return `
    <section class="sd-needs">
      <h3>Two-Season Roster Plan</h3>
      <div class="sd-need-groups">
        <div>
          <h4>Immediate needs</h4>
          <p class="muted">${firstYear} season · ${offseason ? 'Find transfers' : 'Find high school recruits'}</p>
          ${sdPriorityButtons(rows, false, 'No openings projected.')}
        </div>
        <div>
          <h4>Near-future needs</h4>
          <p class="muted">${firstYear + 1} season · Additional openings to recruit for</p>
          ${sdPriorityButtons(rows, true, 'No additional openings projected.')}
        </div>
      </div>
      ${sdForecastDetails(rows)}
    </section>`;
}

function sdFindPosition(pos, transfer = false) {
  if (!Object.hasOwn(SD_ROSTER_TARGETS, pos) || !sdCanRecruitProspect({ pos })) return;
  if (transfer) {
    portalPosition = pos;
    openDynastyScreen('Transfer Portal');
    document.getElementById('portal-filters')?.scrollIntoView({ block: 'start' });
    return;
  }
  board = 'All';
  filter = '';
  showUninterestedRecruits = false;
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
      (heading.closest('.row') || heading).insertAdjacentHTML(
        'afterend',
        sdNeedsPanel(team())
      );
    }
  }
};
