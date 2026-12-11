
/*
 SATURDAY DYNASTY
 Depth Chart, Player Development, Portal,
 Staff Management and National Awards

 Full replacement for depth.js

 Development:
 - Three training slots
 - OC: offense only
 - DC: defense only
 - HC: all positions
 - Weekly progress
 - Real OVR improvements
 - Development history for AD goals
*/

const SD_POS = [
  "QB","HB","WR","TE","OT","OG","C",
  "DE","DT","OLB","MLB","CB","FS","SS",
  "K","P"
];

const SD_OFFENSE = [
  "QB","HB","RB","FB","WR","TE",
  "OT","OG","C"
];

const SD_DEFENSE = [
  "DE","DT","OLB","MLB","LB",
  "CB","FS","SS","S"
];

const SD_TRAINING = {
  QB: ["Passing Mechanics","Decision Making","Mobility"],
  HB: ["Ball Security","Vision","Explosiveness"],
  RB: ["Ball Security","Vision","Explosiveness"],
  FB: ["Power Running","Blocking","Conditioning"],
  WR: ["Route Running","Catching","Speed"],
  TE: ["Receiving","Blocking","Strength"],
  OT: ["Pass Protection","Run Blocking","Strength"],
  OG: ["Pass Protection","Run Blocking","Strength"],
  C: ["Blocking Technique","Strength","Awareness"],
  DE: ["Pass Rush","Run Defense","Strength"],
  DT: ["Run Defense","Pass Rush","Strength"],
  OLB: ["Coverage","Pass Rush","Tackling"],
  MLB: ["Tackling","Run Defense","Coverage"],
  LB: ["Tackling","Run Defense","Coverage"],
  CB: ["Man Coverage","Zone Coverage","Speed"],
  FS: ["Zone Coverage","Ball Skills","Tackling"],
  SS: ["Tackling","Coverage","Ball Skills"],
  S: ["Coverage","Tackling","Ball Skills"],
  K: ["Accuracy","Kick Power","Consistency"],
  P: ["Accuracy","Kick Power","Consistency"]
};

function sdInit() {
  if (!S.management) {
    S.management = {
      awards: [],
      transfers: [],
      staffMoves: [],
      records: [],
      depth: {},
      redshirts: [],
      injuries: [],
      portalYear: 0
    };
  }

  const m = S.management;

  for (const key of [
    "awards","transfers","staffMoves",
    "records","redshirts","injuries"
  ]) {
    if (!Array.isArray(m[key])) m[key] = [];
  }

  if (!m.depth) m.depth = {};

  if (!m.development) {
    m.development = {
      assignments: [],
      history: [],
      year: S.year
    };
  }

  if (!Array.isArray(m.development.assignments)) {
    m.development.assignments = [];
  }

  if (!Array.isArray(m.development.history)) {
    m.development.history = [];
  }

  return m;
}

function sdDevState() {
  return sdInit().development;
}

function sdCanDevelop(p) {
  const role = user().role || "HC";

  if (role === "HC") return true;

  if (role === "OC") {
    return SD_OFFENSE.includes(p.pos);
  }

  if (role === "DC") {
    return SD_DEFENSE.includes(p.pos);
  }

  return false;
}

function sdDevOptions(p) {
  return SD_TRAINING[p.pos] ||
    ["Fundamentals","Strength","Conditioning"];
}

function sdDevAssignment(pid) {
  return sdDevState().assignments.find(
    a => a.playerId === pid &&
         a.teamId === team().id
  );
}

function sdDevRate(p) {
  const traits = {
    Normal: 1,
    Impact: 1.15,
    Star: 1.30,
    Elite: 1.50
  };

  const trait = traits[p.dev] || 1;

  const u = user();

  const coachBonus =
    1 + Math.min(
      0.30,
      (u.skills?.Developer || 0) * 0.06
    );

  const staffBonus =
    1 + Math.min(
      0.15,
      (u.develop || 60) / 600
    );

  return trait * coachBonus * staffBonus;
}

function sdDevRequired(p) {
  /*
   Higher OVR players require more training.
   Progress is measured toward one OVR point.
  */

  return Math.max(
    65,
    70 + Math.max(0, p.ovr - 65) * 2
  );
}

function sdDevAssign(pid) {
  const p = team().roster.find(
    x => x.id === pid
  );

  if (!p) return;

  if (!sdCanDevelop(p)) {
    alert(
      "Your coaching position does not " +
      "control this side of the football."
    );
    return;
  }

  const state = sdDevState();

  const existing = sdDevAssignment(pid);

  if (existing) {
    state.assignments =
      state.assignments.filter(
        a => !(
          a.playerId === pid &&
          a.teamId === team().id
        )
      );

    save();
    return;
  }

  const active = state.assignments.filter(
    a => a.teamId === team().id
  );

  if (active.length >= 3) {
    alert(
      "All three development slots are full. " +
      "Remove a player before adding another."
    );
    return;
  }

  state.assignments.push({
    playerId: p.id,
    teamId: team().id,
    focus: sdDevOptions(p)[0],
    progress: 0,
    totalGained: 0,
    assignedYear: S.year,
    assignedWeek: S.week
  });

  save();
}

function sdDevFocus(pid, focus) {
  const p = team().roster.find(
    x => x.id === pid
  );

  const a = sdDevAssignment(pid);

  if (!p || !a || !sdCanDevelop(p)) return;

  if (!sdDevOptions(p).includes(focus)) return;

  a.focus = focus;

  save();
}

function sdDevHistory(year, teamId) {
  return sdDevState().history.filter(
    h => h.year === year &&
         h.teamId === teamId
  );
}

function sdDevAdvanceWeek() {
  const state = sdDevState();

  /*
   Only progress assignments for the
   current school. A coordinator who
   changes jobs doesn't keep training
   players at their old school.
  */

  const t = team();

  state.assignments =
    state.assignments.filter(
      a => a.teamId === t.id &&
           t.roster.some(
             p => p.id === a.playerId
           )
    );

  for (const a of state.assignments) {
    const p = t.roster.find(
      x => x.id === a.playerId
    );

    if (!p || !sdCanDevelop(p)) continue;

    if (p.redshirt) {
      /*
       Redshirt players still train,
       but at a slightly reduced rate.
      */
    }

    const potential =
      Math.max(p.ovr, p.pot || p.ovr);

    if (p.ovr >= potential || p.ovr >= 99) {
      continue;
    }

    const base = 7 + Math.floor(
      Math.random() * 5
    );

    const starter =
      sdInit().depth[t.id + ":" + p.pos] === p.id;

    const playingBonus = starter ? 1.12 : 1;

    const redshirtBonus =
      p.redshirt ? 0.85 : 1;

    const gain =
      base *
      sdDevRate(p) *
      playingBonus *
      redshirtBonus;

    a.progress += gain;

    const required = sdDevRequired(p);

    if (a.progress >= required) {
      a.progress -= required;

      const previous = p.ovr;

      p.ovr = Math.min(
        99,
        potential,
        p.ovr + 1
      );

      if (p.ovr > previous) {
        a.totalGained += p.ovr - previous;

        state.history.push({
          year: S.year,
          week: S.week,
          teamId: t.id,
          playerId: p.id,
          name: p.name,
          pos: p.pos,
          focus: a.focus,
          from: previous,
          to: p.ovr,
          gained: p.ovr - previous
        });

        addNews(
          "PLAYER DEVELOPMENT: " +
          p.name +
          " (" + p.pos + ") improved to " +
          p.ovr + " OVR."
        );
      }
    }
  }

  /*
   Keep the history compact without
   deleting recent seasons.
  */

  if (state.history.length > 600) {
    state.history =
      state.history.slice(-600);
  }
}

function sdDevelopment() {
  const t = team();
  const state = sdDevState();

  const active = state.assignments.filter(
    a => a.teamId === t.id
  );

  const eligible = t.roster.filter(
    sdCanDevelop
  ).sort(
    (a,b) => b.pot - a.pot ||
             b.ovr - a.ovr
  );

  const improvements =
    sdDevHistory(S.year, t.id);

  const developedPlayers = new Set(
    improvements.map(x => x.playerId)
  ).size;

  const totalGrowth =
    improvements.reduce(
      (n,x) => n + x.gained, 0
    );

  let html = `
    <h2>Player Development Center</h2>

    <p class="muted">
      Choose up to three players for
      focused weekly training.
      Improvements are saved with
      your dynasty.
    </p>

    
    <div class="grid">
      <div class="card">
        <small>Training Slots</small>
        <h2>${active.length}/3</h2>
      </div>

      <div class="card">
        <small>Players Improved</small>
        <h2>${developedPlayers}</h2>
      </div>

      <div class="card">
        <small>OVR Gained This Year</small>
        <h2>${totalGrowth}</h2>
      </div>
    </div>


    <h3>Active Development Plans</h3>
  `;

  if (!active.length) {
    html += `
      <div class="card">
        No players assigned yet.
        Select players from the roster below.
      </div>
    `;
  }

  for (const a of active) {
    const p = t.roster.find(
      x => x.id === a.playerId
    );

    if (!p) continue;

    const required = sdDevRequired(p);

    const percent = Math.min(
      100,
      Math.round(
        a.progress / required * 100
      )
    );

    const focusOptions =
      sdDevOptions(p).map(
        f => `
          <option value="${esc(f)}"
            ${a.focus === f ? "selected" : ""}>
            ${esc(f)}
          </option>
        `
      ).join("");

    html += `
      <div class="card">
        <div class="row">
          <div>
            <h3>${esc(p.name)} · ${p.pos}</h3>
            <p>
              ${p.ovr} OVR ·
              ${p.pot} Potential ·
              ${esc(p.dev)}
            </p>
          </div>

          <button onclick="
            sdDevAssign('${p.id}')
          ">
            Remove
          </button>
        </div>

        <p>
          Training Focus
        </p>

        <select onchange="
          sdDevFocus(
            '${p.id}',
            this.value
          )
        ">
          ${focusOptions}
        </select>

        <p>
          Progress toward next OVR:
          <b>${percent}%</b>
        </p>

        <div style="
          height:12px;
          background:#333;
          border-radius:8px;
          overflow:hidden;
        ">
          <div style="
            height:100%;
            width:${percent}%;
            background:#42b983;
          "></div>
        </div>

        <p class="muted">
          Improvement from focused training:
          +${a.totalGained} OVR
        </p>
      </div>
    `;
  }

  html += `
    <h3>Eligible Players</h3>

    <p class="muted">
      ${
        user().role === "OC"
          ? "Offensive players only"
          : user().role === "DC"
            ? "Defensive players only"
            : "All roster positions"
      }
    </p>

    <div class="grid">
  `;

  for (const p of eligible) {
    const assigned = sdDevAssignment(p.id);

    html += `
      <div class="card">
        <div class="row">
          <div>
            <b>${esc(p.name)}</b>

            <p class="muted">
              ${p.pos} · Year ${p.yr}
            </p>

            <p>
              ${p.ovr} OVR ·
              ${p.pot} POT
            </p>

            <small>
              Development: ${esc(p.dev)}
            </small>
          </div>

          <button onclick="
            sdDevAssign('${p.id}')
          ">
            ${
              assigned
                ? "Remove"
                : "Train"
            }
          </button>
        </div>
      </div>
    `;
  }

  html += `</div>`;

  html += `
    <h3>Recent Development Results</h3>
  `;

  const recent = improvements.slice(-20).reverse();

  html += recent.length
    ? recent.map(
        h => `
          <div class="card">
            <b>${esc(h.name)}</b>
            · ${h.pos}

            <p>
              Week ${h.week}:
              ${h.from} → ${h.to} OVR
            </p>

            <small>
              ${esc(h.focus)}
            </small>
          </div>
        `
      ).join("")
    : `<p class="muted">
         No completed improvements yet.
       </p>`;

  return html;
}

/* DEPTH CHART */

function sdDepth() {
  const m = sdInit();
  const t = team();

  const cards = SD_POS.map(pos => {
    const ps = t.roster.filter(
      p => p.pos === pos
    ).sort(
      (a,b) => b.ovr - a.ovr
    );

    const pinned = m.depth[
      t.id + ":" + pos
    ];

    if (pinned) {
      const index = ps.findIndex(
        p => p.id === pinned
      );

      if (index > 0) {
        ps.unshift(
          ...ps.splice(index, 1)
        );
      }
    }

    return `
      <div class="card">
        <h3>${pos} · ${ps.length} players</h3>

        ${ps.slice(0,5).map(
          (p,i) => `
            <div class="row">
              <span>
                ${i === 0 ? "★ " : ""}
                ${esc(p.name)}
                · ${p.ovr} OVR
                · Y${p.yr}
                ${p.redshirt ? " · RS" : ""}
                ${p.injury ? " · INJ" : ""}
              </span>

              <button onclick="
                sdPin('${pos}','${p.id}')
              ">
                Start
              </button>

              <button onclick="
                sdRedshirt('${p.id}')
              ">
                ${p.redshirt ? "Undo RS" : "Redshirt"}
              </button>
            </div>
          `
        ).join("")}
      </div>
    `;
  }).join("");

  return `
    <h2>Depth Chart & Eligibility</h2>

    <p class="muted">
      Choose starters and redshirt players.
      Starting players receive a small
      focused-training bonus.
    </p>

    <button onclick="
      tab='Player Development';
      render()
    ">
      Open Player Development
    </button>

    <div class="grid">
      ${cards}
    </div>
  `;
}

function sdPin(pos,pid) {
  const p = team().roster.find(
    p => p.id === pid &&
         p.pos === pos
  );

  if (!p) return;

  sdInit().depth[
    team().id + ":" + pos
  ] = pid;

  save();
}

function sdRedshirt(pid) {
  const p = team().roster.find(
    p => p.id === pid
  );

  if (!p) return;

  if (!p.redshirt && p.used) {
    alert(
      "This player has already used " +
      "a redshirt season."
    );
    return;
  }

  p.redshirt = !p.redshirt;

  save();
}

/* STAFF MARKET */

function coordinatorExtensionThrough(staff, school) {
  const extension = staff.coordinatorExtension;
  return extension?.schoolId === school.id ? extension.throughYear : 0;
}

function coordinatorStayThrough(staff, school) {
  const extendedThrough = coordinatorExtensionThrough(staff, school);
  if (extendedThrough > S.year || school.coach !== S.user) return extendedThrough;

  const coachedTogetherLastYear = S.coachingTree?.find(entry => entry.coachId === staff.id)?.seasons
    .some(season => season.schoolId === school.id && season.year === S.year - 1);
  return coachedTogetherLastYear ? extendedThrough : S.year + 1;
}

function coordinatorProtected(staff) {
  const school = S.teams[staff.teamId];
  return school && (school.oc === staff.id || school.dc === staff.id) &&
    coordinatorStayThrough(staff, school) > S.year;
}

function coordinatorContractLabel(staff, school) {
  if ((staff.simSeasons || 0) >= 34) return `Final season before retirement · ${S.year}`;
  const through = coordinatorStayThrough(staff, school);
  if (through === coordinatorExtensionThrough(staff, school) && through >= S.year) {
    return `Extension signed through ${through}`;
  }
  if (through > S.year) return `Staying through ${through} · First year together`;
  return `Eligible for head coaching jobs after ${S.year}`;
}

function canExtendCoordinator(school, staff, slot) {
  return !S.ended && school.coach === S.user && user().role === 'HC' && staff && !staff.retired &&
    staff.teamId === school.id && staff.role === slot.toUpperCase() &&
    (staff.simSeasons || 0) < 33 && coordinatorExtensionThrough(staff, school) < S.year + 2;
}

function extendCoordinator(slot, staffId, year) {
  if (year !== S.year || !['oc', 'dc'].includes(slot)) return;
  const school = team();
  const staff = c(school[slot]);
  if (staff?.id !== staffId || !canExtendCoordinator(school, staff, slot)) return;

  const throughYear = S.year + 2;
  staff.coordinatorExtension = { schoolId: school.id, throughYear };
  const message = `${staff.name} signed an extension as ${slot.toUpperCase()} at ${school.name} through ${throughYear}.`;
  addNews(message);
  sdInit().staffMoves.push(`${S.year}: ${message}`);
  save();
}

function staffHiringOpen() {
  return !S.ended && user().role === "HC" && !!currentOffseason() && !currentOffseason().portalWeek;
}

function sdStaff() {
  const t = team();
  const m = sdInit();

  const available = S.coaches.filter(x => !x.retired && coordinatorSchemes(x.role) && x.teamId !== t.id && !coordinatorProtected(x))
    .sort((a, b) => b.skill - a.skill);
  const candidates = ['OC', 'DC'].flatMap(role => available.filter(x => x.role === role).slice(0, 6));

  return `
    <h2>Staff Hiring & Development</h2>
    ${user().role === 'HC' && !S.ended ? '<p class="muted">Sign extensions before starting the next season to keep your coordinators for two more seasons.</p>' : ''}

    <div class="grid">
      ${["oc","dc"].map(role => {
        const x = c(t[role]);

        return `
          <div class="card">
            <h3>
              ${role.toUpperCase()}:
              ${esc(x?.name || "Vacant")}
            </h3>

            <p>
              Ability ${x?.skill || 0}
              · Recruiting ${x?.recruit || 0}
              · Development ${x?.develop || 0}
            </p>

            <p>
              Scheme ${esc(x?.scheme || "Multiple")}
            </p>
            ${x ? `<p>${esc(coordinatorContractLabel(x, t))}</p>` : ''}
            ${canExtendCoordinator(t, x, role) ? `<button onclick="extendCoordinator('${role}','${x.id}',${S.year})">
              Extend ${role.toUpperCase()} through ${S.year + 2}
            </button>` : ''}
          </div>
        `;
      }).join("")}
    </div>

    <h3>Assistant Coach Market</h3>
    ${staffHiringOpen() ? '' : '<p class="muted">Head coaches can hire coordinators during the offseason.</p>'}

    <section>
      <table>
        <tr>
          <th>Coach</th>
          <th>Rating</th>
          <th>Scheme</th>
          <th>Hire</th>
        </tr>

        ${candidates.map(x => `
          <tr>
            <td>${esc(x.name)}</td>
            <td>${x.skill}</td>
            <td>${esc(x.scheme)}</td>

            <td>
              <button ${staffHiringOpen() ? "" : "disabled"} onclick="sdHire('${x.id}','${x.role.toLowerCase()}')">
                Hire ${x.role}
              </button>
            </td>
          </tr>
        `).join("")}
      </table>
    </section>

    <h3>Recent Staff Moves</h3>

    ${m.staffMoves.slice(-15).reverse().map(
      x => `<p>${esc(x)}</p>`
    ).join("") || "<p>None yet.</p>"}
  `;
}

function sdHire(cid,role) {
  if(user().role !== 'HC') return alert('Only the head coach can hire coordinators.');
  if(!staffHiringOpen()) return alert('Coordinator hiring opens during the offseason.');
  if(!['oc','dc'].includes(role)) return;
  const x = c(cid);
  const t = team();

  if (
    !x ||
    x.retired ||
    x.role !== role.toUpperCase() ||
    x.teamId === t.id ||
    coordinatorProtected(x)
  ) return;

  const oldTeam = S.teams.find(
    z => z.oc === x.id ||
         z.dc === x.id
  );

  if (oldTeam) {
    recordCoordinatorDeparture(x, oldTeam, t, x.role);
    const oldRole =
      oldTeam.oc === x.id ? "oc" : "dc";

    const replacement = coach(
      nm(),
      oldRole.toUpperCase(),
      oldTeam.id
    );

    S.coaches.push(replacement);

    oldTeam[oldRole] = replacement.id;
  }

  const previous = c(t[role]);

  if (previous) {
    recordCoordinatorDeparture(previous, t, null, null, "replaced");
    previous.teamId = null;
  }

  setCoachRole(x, role.toUpperCase());
  x.teamId = t.id;
  t[role] = x.id;
  trackCurrentCoordinators();

  sdInit().staffMoves.push(
    `${S.year}: ${t.name} hired ` +
    `${x.name} as ${role.toUpperCase()}`
  );

  addNews(
    `${t.name} hired ${x.name} ` +
    `as ${role.toUpperCase()}`
  );

  save();
}

/* TRANSFER PORTAL */

let portalPosition = '';

function availablePortalPlayers() {
  const school = team();
  return sdInit().transfers.filter(entry =>
    entry.year === S.year && entry.to === null && entry.from !== school.id && sdCanRecruitProspect(entry) &&
    S.teams[entry.from]?.roster.some(player => player.id === entry.id)
  );
}

function sdPortal() {
  const school = team();
  const prospects = availablePortalPlayers();
  const positions = new Set(prospects.map(entry => sdProjectionPosition(entry.pos)));
  if (portalPosition && !sdCanRecruitProspect({ pos: portalPosition })) portalPosition = '';
  if (portalPosition) positions.add(portalPosition);
  const matches = prospects.filter(entry => !portalPosition || sdProjectionPosition(entry.pos) === portalPosition).sort((a, b) => b.ovr - a.ovr);
  const week = currentOffseason()?.portalWeek;
  return `<div class="row office-heading"><h2>Transfer Portal · ${S.year}</h2>
    <button onclick="openDynastyScreen('School Grades')">School Grades</button></div>
    ${currentOffseason() ? sdNeedsPanel(school) : ''}
    <div id="portal-filters">
    <p>${matches.length} available${matches.length > 60 ? ' · first 60 shown' : ''} · ${school.roster.length}/95 roster spots
      · $${school.nil || 0}k NIL · ${S.hours} recruiting hours</p>
    <label>Position <select onchange="portalPosition=this.value;render()">
      <option value="">All positions</option>
      ${[...positions].sort().map(pos => `<option value="${esc(pos)}" ${pos === portalPosition ? 'selected' : ''}>${esc(pos)}</option>`).join('')}
    </select></label></div>
    ${matches.length ? `<div class="grid">${matches.slice(0, 60).map(entry => {
      const source = S.teams[entry.from];
      const player = source?.roster.find(p => p.id === entry.id);
      const progress = entry.scouting?.[school.id] || 0;
      const bid = entry.pursuit?.[school.id];
      const contacted = week && bid?.lastWeek === week;
      return `<article class="card">
        <h3>${esc(entry.name)} · ${esc(entry.pos)}</h3>
        <p>${entry.ovr} OVR · ${esc(source?.name || 'Unknown school')} · $${entry.cost}k
          ${player ? scoutingBadge(player, progress, true) : ''}</p>
        <div class="row">
          <button onclick="showTransferReport('${entry.id}')" ${player ? '' : 'disabled'}>Scouting Report</button>
          <button onclick="sdTakeTransfer('${entry.id}')" ${!week || contacted ? 'disabled' : ''}>
            ${contacted ? 'Contacted' : 'Contact · ' + (bid?.interest || 0) + ' interest'}
          </button>
        </div>
      </article>`;
    }).join('')}</div>` : '<p>No transfers available for this selection.</p>'}`;
}

function showTransferReport(id) {
  const entry = availablePortalPlayers().find(player => player.id === id);
  const from = S.teams[entry?.from];
  const player = from?.roster.find(candidate => candidate.id === id);
  if (!player) return;
  const school = team();
  const dialog = document.getElementById('modal');
  const progress = entry.scouting?.[school.id] || 0;
  const cost = sdScoutingCost(user(), player.pos);
  const open = currentOffseason()?.portalWeek;
  dialog.innerHTML = `<div class="row"><h2>${esc(player.name)} · ${esc(player.pos)}</h2>
    <button onclick="document.getElementById('modal').close()">Close</button></div>
    <p>${esc(from.name)} · Year ${player.yr} · $${entry.cost}k NIL</p>
    <button onclick="sdScoutTransfer('${id}')" ${!open || progress >= 100 || S.hours < cost ? 'disabled' : ''}>
      ${progress >= 100 ? 'Fully Scouted' : 'Scout · ' + cost + ' hours'}
    </button>
    ${!open ? '<p class="muted">Scouting opens with the transfer portal.</p>' : ''}
    ${scoutingReport(player, progress, true)}
    ${schoolPitchMarkup(player, school, {
      progress, transfer: true, last: entry.pursuit?.[school.id]?.pitch,
      blocked: portalContactBlock(entry, school, open) || (S.hours < SCHOOL_PITCH_HOURS ? 'Not enough recruiting hours.' : '')
    })}`;
  if (!dialog.open) dialog.showModal();
}

function sdScoutTransfer(id) {
  if (!currentOffseason()?.portalWeek) return;
  const entry = availablePortalPlayers().find(player => player.id === id);
  if (!entry || !S.teams[entry.from]?.roster.some(player => player.id === id)) return;
  const schoolId = team().id;
  const progress = entry.scouting?.[schoolId] || 0;
  const cost = sdScoutingCost(user(), entry.pos);
  if (progress >= 100 || S.hours < cost) return;
  (entry.scouting ||= {})[schoolId] = Math.min(100, progress + 35);
  S.hours -= cost;
  save();
  showTransferReport(id);
}

function portalContactBlock(entry, school, week) {
  if (!week || S.ended) return 'The transfer portal is not open.';
  if (entry.pursuit?.[school.id]?.lastWeek === week) return 'You already contacted this player this week.';
  if (school.roster.length >= 95 || (school.nil || 0) < entry.cost) return 'Insufficient roster space or NIL budget.';
  return '';
}

function sdTakeTransfer(id, gradeKey) {
  const entry = availablePortalPlayers().find(player => player.id === id);
  if (!entry) return;
  const school = team();
  const week = currentOffseason()?.portalWeek;
  const blocked = portalContactBlock(entry, school, week);
  if (blocked) return alert(blocked);

  let gain = 18 + Math.round((user().recruit || 60) / 6);
  let pitch;
  if (gradeKey !== undefined) {
    const player = S.teams[entry.from]?.roster.find(candidate => candidate.id === id);
    if (!player || !revealedSchoolPriorities(entry.scouting?.[school.id]) ||
        S.hours < SCHOOL_PITCH_HOURS || !Object.hasOwn(SCHOOL_GRADE_LABELS, gradeKey)) return;
    pitch = evaluateSchoolPitch(player, schoolGradeProfile(school), gradeKey, true);
    gain += pitch.bonus;
    S.hours -= SCHOOL_PITCH_HOURS;
  }

  const bid = (entry.pursuit ||= {})[school.id] ||= { interest: 0, lastWeek: 0 };
  bid.lastWeek = week;
  bid.interest += gain;
  if (pitch) bid.pitch = { ...pitch, gain };
  save();
  if (pitch) showTransferReport(id);
}
function sdAdvancePortal(){
 const m=sdInit(), human=team(), week=S.offseason.portalWeek;
 for(const x of m.transfers.filter(x=>x.year===S.year&&x.to===null)){
  const from=S.teams[x.from], p=from?.roster.find(p=>p.id===x.id);
  if(!p)continue;
  x.pursuit ||= {};
  for(const t of S.teams){
   if(t.id===x.from||t.id===human.id||t.roster.length>=95||(t.nil||0)<x.cost)continue;
   if(Math.random()<.035){
    const bid=x.pursuit[t.id] ||= {interest:0,lastWeek:0};
    bid.interest+=12+t.prestige*3;
   }
  }
  const candidates=S.teams.filter(t=>t.id!==x.from&&t.roster.length<95&&(t.nil||0)>=x.cost&&x.pursuit[t.id]?.interest>0)
   .map(t=>({t,score:x.pursuit[t.id].interest+t.prestige*3+schoolPitchBonus(p,t,true)+rnd(0,12)})).sort((a,b)=>b.score-a.score);
  if(!candidates.length|| (week<4&&(week===1||Math.random()>.35)))continue;
  const t=candidates[0].t;
  from.roster.splice(from.roster.indexOf(p),1);t.roster.push(p);t.nil-=x.cost;x.to=t.id;
  gradeCache.schools.delete(from.id);
  gradeCache.schools.delete(t.id);
  if(t.id===human.id)addNews('TRANSFER: '+p.name+' joins '+t.name);
 }
}
function sdMakePortal() {
  const m = sdInit();

  if (m.portalYear === S.year) return;

  m.portalYear = S.year;
  m.transfers = [];

  for (const t of S.teams) {
    const eligible = t.roster.filter(
      p => p.yr <= 3 &&
           !p.custom
    ).sort(
      (a,b) => b.ovr - a.ovr
    );

    const count = Math.min(
      3,
      Math.max(
        0,
        Math.floor(eligible.length / 30)
      )
    );

    for (const p of eligible.slice(0,count)) {
      if (Math.random() < 0.68) {
        m.transfers.push({
          id: p.id,
          name: p.name,
          pos: p.pos,
          ovr: p.ovr,
          from: t.id,
          to: null,
          year: S.year,
          cost: Math.max(
            25,
            Math.round(
              p.ovr * 2 + rnd(-30,80)
            )
          )
        });
      }
    }
  }
}

/* NATIONAL AWARDS */

function sdHonors(year) {
  const m = sdInit();
  if (year !== S.year || m.awards.some(award => award.year === year)) return;

  const finalists = heismanBallot(true);
  const winner = finalists[0];
  if (!winner) return;

  m.awards.push({ year, ...winner, finalists });
  const hc = c(winner.coach);
  if (hc) hc.career.heisman = (hc.career.heisman || 0) + 1;
  addNews(`${year} Heisman Trophy: ${winner.name} (${winner.school})`);

  if (winner.schoolId === team().id && !document.getElementById?.('spotlight')?.open) {
    spotlight('win', 'HEISMAN TROPHY', winner.name, `${winner.school} · ${winner.pos} · ${winner.line}`);
  }
}

/* OFFSEASON INTEGRATION */

const sdOriginalEnd = endSeason;

endSeason = function() {
  const year = S.year;

  sdInit();

  sdOriginalEnd();

  if (
    S.seasonHistory.some(
      x => x.year === year
    )
  ) {
    const { awards, records } = sdInit();
    if (!records.some(record => record.year === year)) {
      records.push({
        year, champion: S.seasonHistory.find(season => season.year === year).champion,
        heisman: awards.find(award => award.year === year)?.name ?? null
      });
    }
    sdMakePortal();

    for (const t of S.teams) {
      t.nil = Math.min(
        4000,
        (t.nil || 0) + t.prestige * 100
      );

      for (const p of t.roster) {
        if (p.redshirt) {
          p.yr = Math.max(1,p.yr-1);
          p.used = true;
          p.redshirt = false;
        }
      }
    }
  }

  /*
   Remove development assignments for
   players who graduated or transferred.
  */

  const state = sdDevState();

  state.assignments =
    state.assignments.filter(
      a => {
        const t = S.teams.find(
          x => x.id === a.teamId
        );

        return !!t?.roster.some(
          p => p.id === a.playerId
        );
      }
    );
};

/* RENDERING */

const sdOriginalRender = render;

render = function() {
  sdInit();

  sdOriginalRender();

  const main = document.getElementById(
    "main"
  );

  if (!main) return;

  if (tab === "Depth Chart") {
    main.innerHTML = sdDepth();
  }

  if (tab === "Player Development") {
    main.innerHTML = sdDevelopment();
  }

  if (tab === "Transfer Portal") {
    main.innerHTML = sdPortal();
  }

  if (tab === "Staff Market") {
    main.innerHTML = sdStaff();
  }

  if (tab === "Awards") {
    main.innerHTML = heismanAwardsMarkup();
  }
};
