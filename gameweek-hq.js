/* Upcoming matchup summary in the Office. */

function officeMatchupMarkup(school) {
  const game = S.week > 12 ? upcomingPostseasonGame(school.id)
    : S.games.find(g => !g.played && (g.a === school.id || g.b === school.id));
  if (!game) return '';

  const home = game.a === school.id;
  const opponent = S.teams[home ? game.b : game.a];
  const reunion = formerCoordinatorMatchup(game);
  const context = game.stage
    ? (game.phase === 'conference' ? 'Conference championship' : game.phase) + ' · Week ' + game.week
    : home ? 'Home' : 'Away';
  return `<p class="office-opponent"><strong>${game.stage || home ? 'vs.' : 'at'} ${esc(opponent.name)}</strong>
    <span>${opponent.wins}–${opponent.losses} · ${esc(context)}</span></p>
    ${reunion ? `<p class="gold">Coaching Tree Matchup · Former coordinator ${esc(reunion.staff.name)}</p>` : ''}
    ${game.rivalry ? `<p class="muted">${esc(game.rivalry)}</p>` : ''}`;
}
