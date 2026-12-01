
/*
 SATURDAY DYNASTY
 PLAYER DEVELOPMENT v2.0

 Complete replacement of the player
 development screen and training rules.

 Preserves:
 - Depth charts
 - Redshirts
 - Staff management
 - Transfer portal
 - Awards
 - Existing dynasty saves

 Install after final-integration.js,
 development-fix.js, and other
 gameplay modules, before startup.js.
*/

(function () {
  "use strict";

  const safe = value =>
    String(value ?? "").replace(
      /[&<>"']/g,
      ch => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      })[ch]
    );

  const num = value =>
    Number.isFinite(Number(value))
      ? Number(value)
      : 0;

  const TRAINING_SLOTS = 3;
  const units = [
    { role: "OC", label: "Offense", slot: "oc", positions: SD_OFFENSE },
    { role: "DC", label: "Defense", slot: "dc", positions: SD_DEFENSE }
  ];

  function trainingUnit(p) {
    // Preserve head coaches' kicker and punter plans in the offensive allotment.
    return SD_DEFENSE.includes(p.pos) ? units[1] : units[0];
  }

  const focusByPosition = {
    QB: ["Passing Mechanics","Decision Making","Mobility"],
    HB: ["Vision","Ball Security","Explosiveness"],
    RB: ["Vision","Ball Security","Explosiveness"],
    FB: ["Blocking","Power Running","Conditioning"],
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

  function options(p) {
    return focusByPosition[p.pos] ||
      ["Fundamentals","Strength","Conditioning"];
  }

  function assignment(pid) {
    return sdDevState().assignments.find(
      a =>
        String(a.playerId) === String(pid) &&
        String(a.teamId) === String(team().id)
    );
  }

  function potential(p) {
    return Math.max(
      num(p.ovr),
      num(p.pot || p.ovr)
    );
  }

  function rate(p, coach) {
    const traits = {
      Normal: 1,
      Impact: 1.20,
      Star: 1.50,
      Elite: 1.85
    };

    const trait = traits[p.dev] || 1;

    const developer = Math.min(
      0.25,
      num(coach?.skills?.Developer) * 0.05
    );

    return trait * (1 + developer);
  }

  function required(p) {
    return Math.round(
      76 + Math.max(0, num(p.ovr) - 65) * 2.2
    );
  }

  function currentWeekKey() {
    return String(S.year) + ":" +
      String(S.week);
  }

  function teamAssignments(school) {
    const roster = new Map(school.roster.map(player => [String(player.id), player]));
    return sdDevState().assignments.flatMap(plan => {
      const player = roster.get(String(plan.playerId));
      return String(plan.teamId) === String(school.id) && player ? [{ plan, player }] : [];
    });
  }

  function createPlan(school, player, automated) {
    const plan = {
      playerId: player.id,
      teamId: school.id,
      focus: options(player)[0],
      progress: 0,
      sessions: 0,
      totalGained: 0,
      assignedYear: S.year,
      assignedWeek: S.week,
      automated
    };
    sdDevState().assignments.push(plan);
    return plan;
  }

  function compareTrainingCandidates(a, b) {
    return (potential(b) - num(b.ovr)) - (potential(a) - num(a.ovr)) ||
      num(a.yr) - num(b.yr) || num(b.ovr) - num(a.ovr);
  }

  function fillCoordinatorSlots(school) {
    const plans = teamAssignments(school);
    for (const unit of units) {
      if (user().role === unit.role || !c(school[unit.slot])) continue;

      const entries = plans.filter(({ player }) => trainingUnit(player) === unit);
      const assigned = new Set(entries.map(({ player }) => player.id));
      const available = school.roster.filter(player =>
        unit.positions.includes(player.pos) && !assigned.has(player.id) && num(player.ovr) < potential(player)
      ).sort(compareTrainingCandidates);

      for (const player of available.slice(0, Math.max(0, TRAINING_SLOTS - entries.length))) {
        createPlan(school, player, true);
      }
    }
  }

  // The calendar runs training once after each simulated week.
  sdDevAdvanceWeek = function () {
    const d = sdDevState();
    const t = team();
    const key = currentWeekKey();

    if (d.lastTrainingKey === key) return;

    const keep = new Set(teamAssignments(t)
      .filter(({ plan, player }) => !plan.automated || num(player.ovr) < potential(player))
      .map(({ plan }) => plan));
    d.assignments = d.assignments.filter(plan => String(plan.teamId) !== String(t.id) || keep.has(plan));

    fillCoordinatorSlots(t);
    for (const { plan: a, player: p } of teamAssignments(t)) {
      const coach = a.automated || !sdCanDevelop(p) ? c(t[trainingUnit(p).slot]) : user();

      const ceiling = potential(p);

      if (num(p.ovr) >= ceiling) continue;

      const base = 8 + Math.random() * 4;

      const depth = S.management?.depth || {};

      const starter =
        String(depth[t.id + ":" + p.pos]) ===
        String(p.id);

      const starterBonus = starter ? 1.08 : 1;
      const redshirtBonus = p.redshirt ? 0.92 : 1;

      const gain =
        base *
        rate(p, coach) *
        starterBonus *
        redshirtBonus;

      a.progress = num(a.progress) + gain;
      a.sessions = num(a.sessions) + 1;

      /*
       A player can improve multiple times
       across the season, but never exceed
       their actual potential.
      */

      let gainedThisWeek = 0;

      while (
        a.progress >= required(p) &&
        num(p.ovr) < ceiling &&
        gainedThisWeek < 2
      ) {
        a.progress -= required(p);

        const before = num(p.ovr);
        p.ovr = Math.min(99, ceiling, before + 1);

        gainedThisWeek += p.ovr - before;
        a.totalGained =
          num(a.totalGained) + p.ovr - before;

        d.history.push({
          year: S.year,
          week: S.week,
          teamId: t.id,
          playerId: p.id,
          name: p.name,
          pos: p.pos,
          focus: a.focus,
          from: before,
          to: p.ovr,
          gained: p.ovr - before
        });
      }

      if (gainedThisWeek > 0 &&
          typeof addNews === "function") {
        addNews(
          "PLAYER DEVELOPMENT: " +
          p.name + " (" + p.pos + ") reached " +
          p.ovr + " OVR through " +
          a.focus + " training."
        );
      }
    }

    d.lastTrainingKey = key;

    if (d.history.length > 600) {
      d.history = d.history.slice(-600);
    }
  };

  sdDevAssign = function (pid) {
    const t = team();
    const p = t.roster.find(x => String(x.id) === String(pid));
    if (!p || !sdCanDevelop(p)) return;

    const d = sdDevState();
    const existing = assignment(pid);
    if (existing) {
      d.assignments = d.assignments.filter(plan => plan !== existing);
    } else {
      if (num(p.ovr) >= potential(p)) return;
      const unit = trainingUnit(p);
      const active = teamAssignments(t).filter(({ player }) => trainingUnit(player) === unit);
      if (active.length >= TRAINING_SLOTS) {
        const replaceable = active.findLast(({ plan }) => plan.automated);
        if (!replaceable) return alert(`All three ${unit.label.toLowerCase()} slots are full. Remove a plan first.`);
        d.assignments = d.assignments.filter(plan => plan !== replaceable.plan);
      }
      createPlan(t, p, false);
    }

    save();
  };

  sdDevFocus = function (pid, focus) {
    const p = team().roster.find(x => String(x.id) === String(pid));
    const a = assignment(pid);
    if (!p || !a || !sdCanDevelop(p) || !options(p).includes(focus)) return;

    a.focus = focus;
    a.automated = false;
    save();
  };

  function playerCard(p) {
    const a = assignment(p.id);
    const room = potential(p) - num(p.ovr);

    return `
      <div class="card">
        <div class="row">
          <div style="flex:1;">
            <b>${safe(p.name)}</b>
            <p class="muted">
              ${safe(p.pos)}
              · Year ${safe(p.yr)}
              · ${safe(p.dev || "Normal")} Dev
            </p>
          </div>

          <div style="text-align:right;">
            <h3>${num(p.ovr)} OVR</h3>
            <small>
              ${potential(p)} Potential
            </small>
          </div>
        </div>

        <p class="muted">
          ${room > 0
            ? room + " OVR growth remaining"
            : "Potential reached"}
        </p>

        <button ${!a && room <= 0 ? 'disabled' : ''} onclick="sdDevAssign('${safe(p.id)}')">
          ${a ? "Remove Training" : "Train Player"}
        </button>
      </div>
    `;
  }

  function activeCard(a, t) {
    const p = t.roster.find(
      x => String(x.id) ===
           String(a.playerId)
    );

    if (!p) return "";

    const ceiling = potential(p);
    const needed = required(p);
    const finished = num(p.ovr) >= ceiling;

    const pct = finished
      ? 100
      : Math.min(
          100,
          Math.round(
            num(a.progress) / needed * 100
          )
        );

    const editable = sdCanDevelop(p);
    const coordinator = c(t[trainingUnit(p).slot]);
    const manager = a.automated || !editable ? coordinator?.name || 'AI coordinator' : 'You';
    const focuses = options(p).map(f => `
      <option
        value="${safe(f)}"
        ${a.focus === f ? "selected" : ""}
      >${safe(f)}</option>
    `).join("");

    return `
      <div class="card">
        <div class="row">
          <div style="flex:1;">
            <h3>${safe(p.name)} · ${safe(p.pos)}</h3>
            <p>
              ${num(p.ovr)} OVR
              · ${ceiling} Potential
              · ${safe(p.dev || "Normal")} Dev
            </p>
          </div>

          ${editable ? `<button onclick="sdDevAssign('${safe(p.id)}')">Remove</button>` : ''}
        </div>

        <p class="muted">Managed by ${safe(manager)}</p>
        ${editable ? `<label>Training focus
          <select onchange="sdDevFocus('${safe(p.id)}', this.value)">${focuses}</select>
        </label>` : `<p>Training focus · ${safe(a.focus)}</p>`}

        <div class="row" style="
          justify-content:space-between;
          margin-top:14px;
        ">
          <span>Progress to next OVR</span>
          <b>${pct}%</b>
        </div>

        <div style="
          background:#333;
          border-radius:8px;
          height:12px;
          overflow:hidden;
          margin-top:6px;
        ">
          <div style="
            width:${pct}%;
            height:100%;
            background:#42b983;
          "></div>
        </div>

        <p class="muted">
          ${finished
            ? "Potential reached"
            : num(a.sessions) + " sessions completed"}
          · +${num(a.totalGained)}
          OVR from focused training
        </p>
      </div>
    `;
  }

  function developmentScreen() {
    const t = team();
    const d = sdDevState();

    const active = teamAssignments(t);
    const eligible = t.roster.filter(sdCanDevelop).sort(compareTrainingCandidates);

    const history = d.history.filter(
      h =>
        String(h.teamId) === String(t.id) &&
        Number(h.year) === Number(S.year)
    );

    const totalGrowth = history.reduce(
      (sum, h) => sum + num(h.gained),
      0
    );

    const improved = new Set(
      history.map(h => h.playerId)
    ).size;

    return `
      <h2>Player Development Center</h2>

      <p class="muted">
        Offense and defense each have three slots. AI coordinators fill open slots on their side when you simulate a week.
        Your selections take priority over AI plans.
      </p>

      <div class="grid">
        <div class="card">
          <small>Players Improved</small>
          <h2>${improved}</h2>
        </div>

        <div class="card">
          <small>Training OVR Gained</small>
          <h2>+${totalGrowth}</h2>
        </div>
      </div>

      ${units.map(unit => {
        const plans = active.filter(({ player }) => trainingUnit(player) === unit);
        return `<section>
          <h3>${unit.label} · ${plans.length}/${TRAINING_SLOTS} slots</h3>
          ${plans.length ? plans.map(({ plan }) => activeCard(plan, t)).join("") : '<p class="muted">No active plans.</p>'}
        </section>`;
      }).join("")}

      <details style="margin:16px 0;">
        <summary style="
          cursor:pointer;
          padding:14px;
          border:1px solid #555;
          border-radius:10px;
          font-weight:bold;
        ">
          Eligible Players (${eligible.length})
        </summary>

        <div class="grid" style="margin-top:12px;">
          ${eligible.map(playerCard).join("")}
        </div>
      </details>

      <details style="margin:16px 0;">
        <summary style="
          cursor:pointer;
          padding:14px;
          border:1px solid #555;
          border-radius:10px;
          font-weight:bold;
        ">
          Development History (${history.length})
        </summary>

        <div style="margin-top:12px;">
          ${history.length
            ? history.slice(-30).reverse().map(h => `
                <div class="card">
                  <b>${safe(h.name)}</b>
                  · ${safe(h.pos)}
                  <p>
                    Week ${safe(h.week)}:
                    ${num(h.from)} →
                    ${num(h.to)} OVR
                  </p>
                  <small>${safe(h.focus)}</small>
                </div>
              `).join("")
            : `<div class="card">
                 No improvements recorded yet.
               </div>`}
        </div>
      </details>
    `;
  }

  sdDevelopment = developmentScreen;

  console.info(
    "[Saturday Dynasty] Player Development v2 ready."
  );
})();
