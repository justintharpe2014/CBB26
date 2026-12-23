function trackDynastyRoster(school) {
  if (school.dynastyRosterBaseline?.year === S.year) return;
  school.dynastyRosterBaseline = {
    year: S.year,
    players: Object.fromEntries(school.roster.map(p => [p.id, p.ovr]))
  };
}

function recordDynastySeasonDetails(school, coach) {
  const baseline = school.dynastyRosterBaseline?.year === S.year ? school.dynastyRosterBaseline.players : {};
  const lineup = playerStatLineup(school);
  const starters = new Set(Object.entries(lineup).flatMap(([pos, group]) => group.slice(0, STAT_STARTERS[pos] || 1)));
  const departures = {};
  const players = Object.fromEntries(school.roster.map(p => {
    if (p.yr >= 4) {
      const pos = sdProjectionPosition(p.pos);
      if (starters.has(p) && sdCanRecruitProspect(p)) departures[pos] = (departures[pos] || 0) + 1;
    }
    return [p.id, { name: p.name, pos: p.pos, eligibility: p.yr, origin: p.origin, ovr: p.ovr,
      departing: p.yr >= 4, growth: Number.isFinite(baseline[p.id]) ? p.ovr - baseline[p.id] : undefined }];
  }));
  const replacement = Object.entries(departures).sort((a, b) => b[1] - a[1])[0];
  (school.dynastySeasonDetails ||= {})[S.year] = {
    players, replacement, coachId: coach.id,
    goals: (coach.goals?.year === S.year ? coach.goals.goals || [] : []).map(({ id, label }) => ({ id, label }))
  };
}

function finishDynastySeasonDetails(school, coach, year) {
  const review = school.dynastySeasonDetails?.[year];
  if (!review) return;
  if (coach.goals?.year === year) {
    const awarded = coach.goals.awarded || [];
    review.goals = review.goals.map(goal => ({ ...goal, met: awarded.includes(goal.id) }));
  }
  review.offseasonGrowth = school.roster.flatMap(p => {
    const previous = review.players[p.id];
    return previous && p.ovr > previous.ovr ? [{ id: p.id, name: p.name, pos: p.pos, growth: p.ovr - previous.ovr }] : [];
  }).sort((a, b) => b.growth - a.growth).slice(0, 3);
}

function dynastyPlayerButton(id, label = 'Player Career', replaceModal = false) {
  return `<button type="button" data-career-player="${esc(String(id))}" onclick="openPlayerCareer(this.dataset.careerPlayer, ${replaceModal})">${esc(label)}</button>`;
}

function dynastyStatView(pos) {
  const position = playerStatPosition(pos);
  if (position === 'QB') return STAT_VIEWS.Passing;
  if (position === 'HB' || position === 'FB') return STAT_VIEWS.Rushing;
  return Object.values(STAT_VIEWS).find(view => view.positions.includes(position)) || STAT_VIEWS.Receiving;
}

const DYNASTY_RECORD_NAMES = {
  passYards: 'passing yards', rushYards: 'rushing yards', recYards: 'receiving yards',
  tackles: 'tackles', fgMade: 'field goals made', puntYards: 'punt yards', starts: 'starts'
};

function dynastyCareerRows(id) {
  const rows = new Map();
  for (const school of S.teams) {
    const add = (year, data) => {
      const key = school.id + ':' + year;
      rows.set(key, { school, year, ...rows.get(key), ...data });
    };
    for (const [year, review] of Object.entries(school.dynastySeasonDetails || {})) {
      if (review.players[id]) add(Number(year), review.players[id]);
    }
    for (const season of school.playerStatHistory || []) {
      const packed = season.players.find(row => String(row[0]) === id);
      if (packed) add(season.year, unpackPlayerStats(packed));
    }
    const current = school.roster.find(p => String(p.id) === id);
    if (current) {
      // Retirement archives the season before leaving the calendar on the same year.
      const archived = school.playerStatHistory?.some(season => season.year === S.year);
      if (!archived) {
        const baseline = school.dynastyRosterBaseline?.year === S.year ? school.dynastyRosterBaseline.players[id] : undefined;
        add(S.year, { ...current, eligibility: current.yr, active: true,
          growth: Number.isFinite(baseline) ? current.ovr - baseline : undefined });
      } else if (!rows.has(school.id + ':' + S.year)) {
        add(S.year, current);
      }
    }
  }
  return [...rows.values()].sort((a, b) => a.year - b.year);
}

function dynastyProgramRecord(school, id, metric) {
  const totals = new Map();
  const add = (key, value) => totals.set(String(key), (totals.get(String(key)) || 0) + value);
  const field = PLAYER_STAT_FIELDS.indexOf(metric);
  for (const season of school.playerStatHistory || []) {
    for (const row of season.players) {
      if (metric === 'starts') {
        add(row[0], row[4] || 0);
        continue;
      }
      for (let i = 5; i < row.length; i += 2) {
        if (row[i] === field) add(row[0], row[i + 1]);
      }
    }
  }
  if (school.playerStatYear === S.year && !school.playerStatHistory?.some(season => season.year === S.year)) {
    for (const p of school.roster) add(p.id, p.stats?.[metric] || 0);
  }
  const amount = totals.get(id) || 0;
  return amount > 0 && ![...totals.values()].some(other => other > amount) ? amount : 0;
}

function openPlayerCareer(id, replaceModal = false) {
  const dialog = document.getElementById('modal');
  if (dialog.open && !replaceModal) return;
  const rows = dynastyCareerRows(id);
  const player = rows.at(-1);
  if (!player) return;
  const view = dynastyStatView(player.pos);
  const origin = rows.find(row => row.origin)?.origin;
  const active = rows.findLast(row => row.active);
  const lineup = active && playerStatLineup(active.school)[playerStatPosition(active.pos)];
  const depthIndex = lineup?.findIndex(p => String(p.id) === id) ?? -1;
  const role = active?.injury ? 'Injured' : active?.redshirt ? 'Redshirt' : depthIndex < 0 ? ''
    : depthIndex < (STAT_STARTERS[playerStatPosition(active.pos)] || 1) ? 'Starter' : 'Reserve';
  const colleges = [...new Set(rows.map(row => row.school))];
  const records = colleges.flatMap(school => {
    const amount = dynastyProgramRecord(school, id, view.metric);
    return amount ? [`${esc(school.name)} career ${DYNASTY_RECORD_NAMES[view.metric]} record · ${amount.toLocaleString()}`] : [];
  });

  dialog.innerHTML = `<div class="row"><div><h2>${esc(player.name)}</h2>
      <small>${esc(player.pos)}${active ? ' · ' + active.ovr + ' OVR' : ''}${role ? ' · ' + role : ''}</small></div>
      <button onclick="this.closest('dialog').close()">Close</button></div>
    ${origin ? `<p>${origin.stars}★ recruit · National #${origin.rank}${origin.year ? ' · Signed ' + origin.year + ' class' : ''}${S.teams[origin.schoolId] ? ' · ' + esc(S.teams[origin.schoolId].name) : ''}</p>` : ''}
    ${records.map(record => `<p class="gold">${record}</p>`).join('')}
    <h3>Career by Season</h3>
    <div class="sd-needs-table">
      <table aria-label="Player career by season"><thead><tr><th>Season</th><th>School</th><th>OVR</th><th>Growth</th><th>Starts</th>
        ${view.columns.map(([label]) => `<th>${label}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(row => `<tr><th scope="row">${row.year}${row.eligibility ? ' · Yr ' + row.eligibility : ''}</th>
        <td>${esc(row.school.name)}</td><td>${row.ovr ?? '—'}</td>
        <td>${row.growth == null ? '—' : (row.growth > 0 ? '+' : '') + row.growth}</td><td>${row.stats?.starts || 0}</td>
        ${view.columns.map(([, field]) => `<td>${(row.stats?.[field] || 0).toLocaleString()}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>
    ${active ? scoutingReport(active, 100).replace('Scouting Report', 'Player Ratings') : ''}`;
  if (!dialog.open) dialog.showModal();
}

function openDynastySeasonRecap(schoolId, year) {
  const school = S.teams[schoolId];
  const row = school && programHistoryRows(school).find(entry => entry.year === year);
  const dialog = document.getElementById('modal');
  if (!row || dialog.open) return;
  const review = school.dynastySeasonDetails?.[year];
  const archived = schoolSeasonPlayerStats(school, year);
  const standout = archived.players.reduce((best, p) =>
    !best || heismanProduction(playerStatPosition(p.pos), p.stats) > heismanProduction(playerStatPosition(best.pos), best.stats) ? p : best, null);
  const statLine = standout && dynastyStatView(standout.pos).columns
    .filter(([, field]) => standout.stats[field])
    .map(([label, field]) => standout.stats[field].toLocaleString() + ' ' + label).join(' · ');
  const players = Object.entries(review?.players || {});
  const graduates = players.filter(([, p]) => p.departing);
  const growth = players.filter(([, p]) => p.growth > 0).sort((a, b) => b[1].growth - a[1].growth).slice(0, 3);
  const goalResults = review?.goals?.filter(goal => typeof goal.met === 'boolean') || [];
  const growList = entries => `<ul>${entries.map(p => `<li>${esc(p.name)} · ${esc(p.pos)} · +${p.growth} OVR</li>`).join('')}</ul>`;
  const replacement = review?.replacement;
  const planning = school.id === team().id && year === S.year - 1 && !S.ended;
  const canReplace = replacement && sdCanRecruitProspect({pos:replacement[0]});

  dialog.innerHTML = `<div class="row"><h2>${year} Season Recap</h2><button onclick="this.closest('dialog').close()">Close</button></div>
    <p>${esc(school.name)}</p>
    ${programSeasonMarkup(row, false)}
    ${standout ? `<div class="row"><p><strong>Season standout</strong><br>${esc(standout.name)} · ${esc(standout.pos)} · ${standout.stats.starts || 0} starts
      ${statLine ? '<br><small>' + esc(statLine) + '</small>' : ''}</p>
      ${dynastyPlayerButton(standout.id, 'View Career', true)}</div>` : ''}
    ${growth.length ? `<h3>Most Improved This Season</h3>${growList(growth.map(([, p]) => p))}` : ''}
    ${review?.offseasonGrowth?.length ? `<h3>Biggest Offseason Gains</h3>${growList(review.offseasonGrowth)}` : ''}
    ${graduates.length ? `<details><summary>Departing seniors · ${graduates.length}</summary><ul>
      ${graduates.map(([, p]) => `<li>${esc(p.name)} · ${esc(p.pos)} · ${p.ovr} OVR</li>`).join('')}</ul></details>` : ''}
    ${goalResults.length ? `<details><summary>AD goals · ${goalResults.filter(goal => goal.met).length} of ${goalResults.length} met</summary>
      <ul>${goalResults.map(goal => `<li>${esc(goal.label)} · ${goal.met ? 'Met' : 'Missed'}</li>`).join('')}</ul></details>` : ''}
    ${row.recruiting?.goal ? `<p>AD recruiting goal · Top ${row.recruiting.goal.target} · ${row.recruiting.goal.met ? 'Met' : 'Missed'}</p>` : ''}
    ${planning ? `<h3>Offseason Priority</h3>${canReplace
      ? `<p>Replace ${replacement[1]} departing ${replacement[0]} starter${replacement[1] === 1 ? '' : 's'}.</p>
        <button onclick="this.closest('dialog').close();sdFindPosition('${replacement[0]}',!!currentOffseason())">Find Replacements</button>`
      : '<p>Set the depth chart for the upcoming season.</p><button onclick="this.closest(\'dialog\').close();openDynastyScreen(\'Depth Chart\')">Review Returning Players</button>'}` : ''}`;
  dialog.showModal();
}

function officeDynastyInbox(school, coach) {
  const items = [];
  const realignment = (S.conferenceMoves || []).find(move => move.year === S.year && move.schoolId === school.id);
  if (realignment && S.week <= 2) items.push([conferenceMoveMessage(realignment), 'Schools']);
  const delegation = recruitingDelegationPlan(school)?.last;
  const staffAlert = delegation?.year === S.year && delegation.week === S.week - 1 &&
    delegation.entries.find(entry => entry.review);
  if (staffAlert) items.push([staffAlert.message, 'Recruiting Delegation']);
  const canManage = p => sdCanRecruitProspect(p);
  const injured = school.roster.filter(p => p.injury && canManage(p)).sort((a, b) => b.ovr - a.ovr)[0];
  if (injured) items.push([`${injured.name} is injured. Check the ${injured.pos} depth chart.`, 'Depth Chart']);
  if (S.jobs?.length || S.careerOffers?.length) items.push(['The carousel has job offers for you.', 'Carousel']);
  const move = (S.coachingTree || []).flatMap(entry => entry.moves.map(move => ({ ...move, coachId: entry.coachId })))
    .filter(move => move.from === school.id && (move.year === S.year || currentOffseason() && move.year === S.year - 1)).at(-1);
  if (move && coach.role === 'HC') {
    const staff = c(move.coachId);
    const destination = S.teams[move.to];
    if (staff) items.push([destination
      ? `${staff.name} left for ${destination.name} as ${coachingTreeRole(move.role)}.`
      : `${staff.name} left your staff.`, 'Coaching Tree']);
  }
  const contested = S.recruits.flatMap(prospect => {
    const ours = prospect.interest?.[school.id];
    if (!prospect.offer || prospect.committed !== null || prospect.signed || !canManage(prospect) ||
        !Number.isFinite(ours) || !recruitEligible(prospect, school)) return [];
    const rivals = Object.entries(prospect.interest || {}).filter(([id, value]) =>
      Number(id) !== school.id && Number.isFinite(value)).sort((a, b) => b[1] - a[1]);
    return rivals.length && Math.abs(rivals[0][1] - ours) <= 20
      ? [{ prospect, rival: S.teams[Number(rivals[0][0])], gap: Math.abs(rivals[0][1] - ours) }] : [];
  }).sort((a, b) => a.gap - b.gap || a.prospect.rank - b.prospect.rank)[0];
  if (contested) items.push([`${contested.prospect.name} is in a close recruiting race${contested.rival ? ' with ' + contested.rival.name : ''}.`, 'Recruit', contested.prospect.id]);
  const offseason = currentOffseason();
  if (offseason?.portalWeek) items.push([`The portal is open for week ${offseason.portalWeek} of 4.`, 'Transfer Portal']);
  else if (offseason && school.history?.some(record => record.year === S.year - 1)) {
    items.push(['Review last season before opening the portal.', 'Season Recap', S.year - 1]);
  }
  const next = currentUserGame();
  if (next && !offseason) items.push(['Review your next opponent before kickoff.', 'Scouting Report']);

  return items.length ? `<section class="card office-inbox"><h3>Coach’s Inbox</h3>
    ${items.slice(0, 3).map(([message, action, id]) => {
      const click = action === 'Recruit' ? 'showRecruit(this.dataset.value)'
        : action === 'Season Recap' ? 'openDynastySeasonRecap(team().id, Number(this.dataset.value))'
        : action === 'Recruiting Delegation' ? 'openRecruitingDelegation()'
        : action === 'Scouting Report' ? 'openWeeklyScouting()' : 'openDynastyScreen(this.dataset.value)';
      return `<div class="row"><p>${esc(message)}</p>
        <button data-value="${esc(String(id ?? action))}" onclick="${click}">${action === 'Recruit' ? 'Open Prospect' : action === 'Scouting Report' ? 'Review Matchup' : esc(action)}</button></div>`;
    }).join('')}</section>` : '';
}

function leagueDynastyNotebook(school) {
  const movements = S.teams.flatMap(program => {
    const [current, prior] = (program.reputationHistory || []).slice(-2).reverse();
    const baseline = prior?.rating ?? program.startingReputation;
    if (!current || !Number.isFinite(baseline) || current.year !== S.year - 1) return [];
    const change = Math.round((current.rating - baseline) * 10) / 10;
    return change ? [{ program, change, prestigeChange: prior && current.prestige !== prior.prestige }] : [];
  });
  const rivals = new Set(S.games.filter(game => game.rivalry && (game.a === school.id || game.b === school.id))
    .map(game => game.a === school.id ? game.b : game.a));
  const risers = movements.filter(entry => entry.change > 0).sort((a, b) => b.change - a.change).slice(0, 3);
  const fallers = movements.filter(entry => entry.change < 0).sort((a, b) => a.change - b.change).slice(0, 3);
  const movementRow = ({ program, change, prestigeChange }) => `<li><button onclick="selectProgramHistorySchool(${program.id})">${esc(program.name)}</button>
    <span>${change > 0 ? '+' : ''}${change.toFixed(1)} reputation${prestigeChange ? ' · Now ' + program.prestige + '★' : ''}${rivals.has(program.id) ? ' · Rival' : ''}</span></li>`;
  const coaches = S.teams.flatMap(program => {
    const last = program.history?.at(-1);
    const incoming = c(program.coach);
    if (!last || last.year !== S.year - 1 || !last.coachId || !incoming || last.coachId === incoming.id) return [];
    return [{ program, last, incoming, former: c(last.coachId)?.name }];
  }).sort((a, b) => Number(rivals.has(b.program.id)) - Number(rivals.has(a.program.id)) || b.program.prestige - a.program.prestige);
  const featuredRivals = movements.filter(entry => rivals.has(entry.program.id))
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, 3);
  const departures = coaches.slice(0, 6);
  const conferenceMoves = (S.conferenceMoves || []).filter(move => move.year === S.year);
  if (!movements.length && !departures.length && !conferenceMoves.length) return '';
  return `<details class="card office-fold"><summary>League Notebook</summary>
    ${conferenceMoves.length ? `<h3>Conference Realignment</h3><ul>${conferenceMoves.map(move =>
      `<li>${esc(conferenceMoveMessage(move))}</li>`).join('')}</ul>` : ''}
    ${featuredRivals.length ? `<h3>Rivals</h3><ul>${featuredRivals.map(movementRow).join('')}</ul>` : ''}
    ${risers.length ? `<h3>Programs on the Rise</h3><ul>${risers.map(movementRow).join('')}</ul>` : ''}
    ${fallers.length ? `<h3>Programs Losing Ground</h3><ul>${fallers.map(movementRow).join('')}</ul>` : ''}
    ${departures.length ? `<h3>New Head Coaches</h3><ul>${departures.map(({ program, last, incoming, former }) => {
      const offense = c(program.oc)?.scheme;
      const defense = c(program.dc)?.scheme;
      const switches = [last.offenseScheme && offense && last.offenseScheme !== offense ? offense + ' offense' : '',
        last.defenseScheme && defense && last.defenseScheme !== defense ? defense + ' defense' : ''].filter(Boolean);
      return `<li>${esc(incoming.name)} took over at ${esc(program.name)} after a ${last.w}–${last.l} season${former ? ' under ' + esc(former) : ''}.
        ${switches.length ? 'New schemes · ' + esc(switches.join(' and ')) : ''}</li>`;
    }).join('')}</ul>` : ''}
  </details>`;
}
