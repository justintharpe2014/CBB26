// Player-specific ratings stay reproducible across saves and roster moves.
const SCOUTING_GROUPS = {
  QB: { skills: ['Throw power', 'Short accuracy', 'Speed', 'Deep accuracy', 'Acceleration', 'Awareness'],
    styles: [['Pocket passer', 'Throw power', 'Deep accuracy'], ['Dual threat', 'Short accuracy', 'Speed'], ['Mobile passer', 'Speed', 'Acceleration']] },
  HB: { skills: ['Speed', 'Vision', 'Carrying', 'Acceleration', 'Elusiveness', 'Power'],
    styles: [['Power back', 'Power', 'Carrying'], ['Elusive back', 'Speed', 'Elusiveness'], ['Patient runner', 'Vision', 'Acceleration']] },
  WR: { skills: ['Speed', 'Catching', 'Route running', 'Acceleration', 'Release', 'Awareness'],
    styles: [['Deep threat', 'Speed', 'Acceleration'], ['Route runner', 'Route running', 'Release'], ['Possession receiver', 'Catching', 'Awareness']] },
  TE: { skills: ['Catching', 'Run block', 'Speed', 'Route running', 'Strength', 'Pass block'],
    styles: [['Receiving tight end', 'Catching', 'Route running'], ['Blocking tight end', 'Run block', 'Pass block'], ['Balanced tight end', 'Strength', 'Catching']] },
  OL: { skills: ['Pass block', 'Run block', 'Strength', 'Footwork', 'Awareness', 'Impact block'],
    styles: [['Pass protector', 'Pass block', 'Footwork'], ['Run blocker', 'Run block', 'Impact block'], ['Balanced lineman', 'Strength', 'Awareness']] },
  DL: { skills: ['Pass rush', 'Block shedding', 'Strength', 'Acceleration', 'Tackling', 'Pursuit'],
    styles: [['Edge rusher', 'Pass rush', 'Acceleration'], ['Run stopper', 'Block shedding', 'Tackling'], ['Power rusher', 'Pass rush', 'Strength']] },
  LB: { skills: ['Tackling', 'Speed', 'Zone coverage', 'Pursuit', 'Block shedding', 'Pass rush'],
    styles: [['Field general', 'Tackling', 'Pursuit'], ['Coverage linebacker', 'Speed', 'Zone coverage'], ['Blitz linebacker', 'Pass rush', 'Block shedding']] },
  DB: { skills: ['Speed', 'Man coverage', 'Zone coverage', 'Acceleration', 'Tackling', 'Play recognition'],
    styles: [['Man defender', 'Man coverage', 'Speed'], ['Zone defender', 'Zone coverage', 'Play recognition'], ['Run support', 'Tackling', 'Acceleration']] },
  K: { skills: ['Kick power', 'Kick accuracy', 'Awareness'],
    styles: [['Power specialist', 'Kick power'], ['Accuracy specialist', 'Kick accuracy']] }
};
const SCOUTING_POSITIONS = {
  RB: 'HB', FB: 'HB', OT: 'OL', OG: 'OL', C: 'OL', DE: 'DL', DT: 'DL',
  OLB: 'LB', MLB: 'LB', CB: 'DB', FS: 'DB', SS: 'DB', S: 'DB', P: 'K'
};

function scoutingHash(value) {
  let hash = 2166136261;
  const text = String(value);
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return hash >>> 0;
}

function scoutingIdentity(player) {
  return player.scoutingKey || player.id;
}

function scoutingGroup(pos) {
  const group = SCOUTING_POSITIONS[pos] || pos;
  return Object.hasOwn(SCOUTING_GROUPS, group) ? group : 'WR';
}

function scoutingStyle(player) {
  const { styles } = SCOUTING_GROUPS[scoutingGroup(player.pos)];
  return styles[scoutingHash(scoutingIdentity(player)) % styles.length];
}

function scoutingAttribute(player, skill) {
  const group = SCOUTING_GROUPS[scoutingGroup(player.pos)];
  if (!group.skills.includes(skill)) return player.ovr;
  const style = scoutingStyle(player);
  const range = scoutingHash(scoutingIdentity(player) + ':' + skill) % 17 - 8;
  const physical = ['Speed', 'Acceleration'].includes(skill) && ['HB', 'WR', 'DB'].includes(scoutingGroup(player.pos));
  return Math.max(20, Math.min(99, Math.round(player.ovr + range + (style.includes(skill) ? 8 : -1) + (physical ? 5 : 0))));
}

function scoutingVerdict(player, transfer = false) {
  const trait = { Normal: 3, Impact: 5, Star: 6, Elite: 8 }[player.dev] || 3;
  if (transfer) {
    const seasons = Math.max(1, 5 - (player.yr || 3));
    const normalGrowth = Math.min(99 - player.ovr, seasons * 4);
    const reachableGrowth = Math.min(Math.max(0, (player.pot ?? player.ovr) - player.ovr), trait * seasons);
    const difference = reachableGrowth - normalGrowth;
    return difference >= 5 ? 'Gem' : difference <= -5 ? 'Bust' : 'As expected';
  }

  const baseline = (player.stars || 2) * 11 + 25;
  const projected = .75 * (player.ovr - baseline) + .25 * ((player.pot ?? player.ovr) - Math.min(99, baseline + 13)) + (trait - 4) * .6;
  return projected >= 8 ? 'Gem' : projected <= -8 ? 'Bust' : 'As expected';
}

function scoutingBadge(player, progress, transfer = false) {
  if (progress < 100) return '';
  const verdict = scoutingVerdict(player, transfer);
  return `<strong class="tag ${verdict === 'Gem' ? 'green' : verdict === 'Bust' ? 'gold' : ''}">${verdict}</strong>`;
}

function scoutingReport(player, progress = 0, transfer = false) {
  const { skills } = SCOUTING_GROUPS[scoutingGroup(player.pos)];
  const visible = progress >= 70 ? skills.length : progress >= 35 ? Math.ceil(skills.length / 2) : 0;
  return `<section class="card scout-report">
    <h3>Scouting Report</h3>
    <p>${progress}% scouted · ${transfer || progress >= 35 ? player.ovr : '—'} OVR
      · ${progress >= 70 ? player.pot : '—'} Potential · ${progress >= 100 ? esc(player.dev) : 'Unknown development'}</p>
    ${progress >= 35 ? `<p><strong>${scoutingStyle(player)[0]}</strong> ${scoutingBadge(player, progress, transfer)}</p>` : ''}
    <dl class="scout-ratings">${skills.map((skill, index) =>
      `<div><dt>${skill}</dt><dd>${index < visible ? scoutingAttribute(player, skill) : '—'}</dd></div>`
    ).join('')}</dl>
    ${progress >= 100 && transfer ? '<small>Portal verdict compares development upside for this overall and year of eligibility.</small>' : ''}
  </section>`;
}
