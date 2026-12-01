function recordRecruitingLoss(prospect, school, signingDay = false) {
  if (prospect.committed === null || prospect.committed === school.id ||
      (!prospect.target && !prospect.offer) || !sdCanRecruitProspect(prospect)) return;
  const destination = S.teams[prospect.committed];
  if (!destination) return;
  const losses = S.recruitingLosses ||= [];
  losses.push({
    year: S.year, week: S.week, signingDay, name: prospect.name, position: prospect.pos, stars: prospect.stars,
    school: school.name, destination: destination.name
  });
  addNews(`Recruiting loss: ${prospect.stars}★ ${prospect.pos} ${prospect.name} committed to ${destination.name}.`);
}

function recruitingLossesMarkup() {
  const losses = S.recruitingLosses || [];
  if (!losses.length) return '';
  const latest = losses.at(-1);
  return `<details class="card office-fold">
    <summary>Recent recruiting losses · ${esc(latest.name)} to ${esc(latest.destination)}</summary>
    <ul>${losses.slice(-30).reverse().map(loss => `
      <li>${loss.year} · ${loss.stars}★ ${esc(loss.position)} ${esc(loss.name)}
        committed to ${esc(loss.destination)} · Pursued by ${esc(loss.school)}</li>
    `).join('')}</ul>
  </details>`;
}
