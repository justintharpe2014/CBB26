const DELEGATION_PRIORITY_LIMIT = 3;
const DELEGATION_CONTACT_COST = 10;
const CUSTOM_RECRUITS_PER_CLASS = 3;

function recruitingActionsOpen() {
  return !S.ended && !currentOffseason() && S.postseasonState?.stage !== 'rollover';
}

function recruitingDelegationPlan(school = team()) {
  const plan = S.recruitingDelegation;
  return plan?.schoolId === school.id && plan.coachId === S.user && plan.role === user().role ? plan : null;
}

function delegationRecruitOpen(recruit, school) {
  return recruit.committed === null && !recruit.signed && sdCanRecruitProspect(recruit) && recruitEligible(recruit, school);
}

function openRecruitingDelegation() {
  const school = team();
  const plan = recruitingDelegationPlan(school);
  const slots = plan?.slots || [];
  const targets = S.recruits.filter(r => (r.offer || r.target) && delegationRecruitOpen(r, school));
  const positions = recruitingPositions().filter(pos => sdCanRecruitProspect({ pos }));
  const options = [
    ...positions.map(pos => ['position:' + pos, 'Find a ' + pos]),
    ...targets.map(r => ['retain:' + r.id, 'Keep recruiting ' + r.name + ' · ' + r.pos])
  ];
  const latest = plan?.last;
  const dialog = document.getElementById('modal');
  dialog.innerHTML = `<form id="delegation-form" class="creator" onsubmit="saveRecruitingDelegation(this);return false">
    <div class="row"><h2>Recruiting Delegation</h2><button type="button" onclick="this.closest('dialog').close()">Close</button></div>
    <p>Pick up to three priorities. Your staff will use your remaining hours when you advance the week.
      They can offer and contact prospects. Visits, promises and NIL stay in your hands.</p>
    <label><input type="checkbox" name="enabled" ${plan?.enabled ? 'checked' : ''}> Delegate weekly recruiting</label>
    <label>Weekly hours limit
      <select name="budget">${[30, 60, 90, 120, 150].map(n =>
        `<option ${n === (plan?.budget || 60) ? 'selected' : ''}>${n}</option>`).join('')}</select>
    </label>
    ${Array.from({ length: DELEGATION_PRIORITY_LIMIT }, (_, i) => `<label>Priority ${i + 1}
      <select name="priority${i + 1}" aria-label="Priority ${i + 1}"><option value="">None</option>${options.map(([value, label]) =>
        `<option value="${esc(value)}" ${value === slots[i] ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>
      </label>`).join('')}
    ${latest ? `<section><h3>Last Staff Report</h3><p>${latest.year} · Week ${latest.week} · ${latest.spent} hours</p>
      <ul>${latest.entries.map(entry => `<li>${esc(entry.message)}</li>`).join('')}</ul></section>` : ''}
    <button type="submit">Save Delegation Plan</button>
  </form>`;
  if (!dialog.open) dialog.showModal();
}

function saveRecruitingDelegation(form) {
  const data = new FormData(form);
  const slots = [...new Set(Array.from({ length: DELEGATION_PRIORITY_LIMIT }, (_, i) => data.get('priority' + (i + 1))))]
    .filter(value => {
      if (!value) return false;
      const [kind, key] = value.split(':');
      if (kind === 'position') return recruitingPositions().includes(key) && sdCanRecruitProspect({ pos: key });
      const prospect = S.recruits.find(r => r.id === key);
      return kind === 'retain' && prospect && (prospect.target || prospect.offer) && delegationRecruitOpen(prospect, team());
    });
  const enabled = data.has('enabled');
  if (enabled && !slots.length) return alert('Choose at least one recruiting priority.');
  const budget = Number(data.get('budget'));
  if (![30, 60, 90, 120, 150].includes(budget)) return;
  S.recruitingDelegation = {
    ...recruitingDelegationPlan(), schoolId: team().id, coachId: S.user, role: user().role,
    enabled, budget, slots
  };
  form.closest('dialog').close();
  save();
}

function runRecruitingDelegation(school) {
  const plan = recruitingDelegationPlan(school);
  if (!plan?.enabled || S.ended || currentOffseason() ||
      plan.last?.year === S.year && plan.last.week === S.week) return;
  const available = Math.min(plan.budget, S.hours);
  let remaining = available;
  let offers = S.recruits.filter(r => r.offer && r.committed === null && !r.signed).length;
  const full = recruitingClassCounts()[school.id] >= ANNUAL_SIGNING_LIMIT;
  const entries = [];
  const reserved = new Set(plan.slots.filter(slot => slot.startsWith('retain:')).map(slot => slot.split(':')[1]));
  const handled = new Set();
  for (const [i, slot] of plan.slots.entries()) {
    const [kind, key] = slot.split(':');
    const direct = kind === 'retain' && S.recruits.find(r => r.id === key);
    if (direct?.committed === school.id) {
      entries.push({ message: direct.name + ' has committed to your school.' });
      continue;
    }
    const recruit = kind === 'retain' ? direct : S.recruits.filter(r =>
      r.pos === key && !reserved.has(r.id) && !handled.has(r.id) && delegationRecruitOpen(r, school) &&
      (r.offer || offers < 35)
    ).map(r => ({ r, score: influence(r, school) + (r.offer ? 20 : 0) + r.stars * 2 }))
      .sort((a, b) => b.score - a.score || a.r.rank - b.r.rank)[0]?.r;

    const label = kind === 'retain' ? direct?.name || 'Your target' : 'Find a ' + key;
    if (!recruit || !delegationRecruitOpen(recruit, school) || (!recruit.offer && offers >= 35) || full) {
      const destination = direct?.committed != null && S.teams[direct.committed];
      entries.push({ review: true, message: destination ? `${label} chose ${destination.name}. Pick a new priority.`
        : `${label} · ${full ? 'Signing class is full.' : 'No available target or offer slot. Review this priority.'}` });
      continue;
    }
    const allocation = Math.floor(remaining / (plan.slots.length - i) / DELEGATION_CONTACT_COST) * DELEGATION_CONTACT_COST;
    if (allocation < DELEGATION_CONTACT_COST) {
      entries.push({ review: true, message: label + ' · Staff ran out of recruiting hours.' });
      continue;
    }
    const role = sdCanRecruitProspect(recruit, 'OC') ? 'oc' : sdCanRecruitProspect(recruit, 'DC') ? 'dc' : 'coach';
    const staff = c(school[role]);
    const base = 4 + Math.round((staff?.recruit || 60) / 24);
    const gain = recruitContactGain(school, recruit, base) * (allocation / DELEGATION_CONTACT_COST);
    recruit.interest[school.id] = influence(recruit, school) + gain;
    if (!recruit.offer) offers++;
    recruit.offer = recruit.target = true;
    if (role !== 'coach' && staff?.id !== S.user) recruit.assigned = role;
    S.hours -= allocation;
    remaining -= allocation;
    handled.add(recruit.id);
    entries.push({ recruitId: recruit.id, message: `${recruit.name} · ${recruit.pos} · ${allocation} hours` });
  }
  plan.last = { year: S.year, week: S.week, spent: available - remaining, entries };
}

function finishRecruitingDelegation(school) {
  const report = recruitingDelegationPlan(school)?.last;
  if (report?.year !== S.year || report.week !== S.week) return;
  for (const entry of report.entries) {
    if (!entry.recruitId) continue;
    const recruit = S.recruits.find(r => r.id === entry.recruitId);
    if (recruit?.committed == null || entry.outcomeRecorded) continue;
    entry.outcomeRecorded = true;
    entry.review = recruit.committed !== school.id;
    entry.message += entry.review ? ` · Chose ${S.teams[recruit.committed].name}` : ' · Committed to your school';
  }
}

function openCreateRecruit() {
  if (!recruitingActionsOpen()) return;
  const count = S.recruits.filter(recruit => recruit.created).length;
  const dialog = document.getElementById('modal');
  dialog.innerHTML = `<form class="creator" onsubmit="createCustomRecruit(this);return false">
    <div class="row"><h2>Create a Recruit</h2><button type="button" onclick="this.closest('dialog').close()">Close</button></div>
    <p>Add a high school senior to this class. They will need to be scouted and recruited like any other prospect.
      ${CUSTOM_RECRUITS_PER_CLASS - count} creation slots left this year.</p>
    <label>Recruit name<input name="name" maxlength="48" required></label>
    <label>Position<select name="position">
      ${recruitingPositions().filter(pos => sdCanRecruitProspect({ pos })).map(pos => `<option>${esc(pos)}</option>`).join('')}
    </select></label>
    <label>Home state<select name="home">${US_STATE_CODES.map(state => `<option>${state}</option>`).join('')}</select></label>
    <label>Stars<select name="stars">${[2, 3, 4, 5].map(n => `<option ${n === 3 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <button ${count >= CUSTOM_RECRUITS_PER_CLASS ? 'disabled' : ''} type="submit">Add to Recruiting Board</button>
  </form>`;
  if (!dialog.open) dialog.showModal();
}

const US_STATE_CODES = 'AK AL AR AZ CA CO CT DE FL GA HI IA ID IL IN KS KY LA MA MD ME MI MN MO MS MT NC ND NE NH NJ NM NV NY OH OK OR PA RI SC SD TN TX UT VA VT WA WI WV WY DC'.split(' ');

function createCustomRecruit(form) {
  if (!recruitingActionsOpen() || S.recruits.filter(r => r.created).length >= CUSTOM_RECRUITS_PER_CLASS) return;
  const data = new FormData(form);
  const name = String(data.get('name') || '').trim();
  const pos = data.get('position'), stars = Number(data.get('stars')), home = data.get('home');
  if (!name || name.length > 48 || !recruitingPositions().includes(pos) || !sdCanRecruitProspect({ pos }) ||
      ![2, 3, 4, 5].includes(stars) || !US_STATE_CODES.includes(home)) return;
  if (S.recruits.some(r => r.name.toLowerCase() === name.toLowerCase() && r.pos === pos && r.home === home)) {
    return alert('This recruit already exists.');
  }
  const index = S.recruits.findIndex(r => r.stars < stars);
  const rank = index < 0 ? S.recruits.length + 1 : index + 1;
  const recruit = { ...makeProspect(pos, stars, rank, home), name, created: true };
  S.recruits.splice(rank - 1, 0, recruit);
  for (let i = rank; i < S.recruits.length; i++) S.recruits[i].rank = i + 1;
  board = 'All';
  filter = name;
  recruitingPosition = pos;
  form.closest('dialog').close();
  save();
  showRecruit(recruit.id);
}
