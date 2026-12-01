
/* Saturday Dynasty postseason schedule, bracket, and results. */

(function () {
  'use strict';

  const MAX_REPORTS = 40;

  const html = value =>
    String(value ?? '').replace(
      /[&<>"']/g,
      ch => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      }[ch])
    );

  function currentSchool() {
    try {
      return typeof team === 'function'
        ? team()
        : null;
    } catch (_) {
      return null;
    }
  }

  function stageName(phase) {
    return ({
      conference: 'Conference Championship',
      Bowl: 'Bowl Game',
      'CFP First Round': 'CFP First Round',
      'CFP Quarterfinal': 'CFP Quarterfinal',
      'CFP Semifinal': 'CFP Semifinal',
      'CFP National Championship':
        'National Championship'
    })[phase] || phase || 'Postseason';
  }

  function collect(year, schoolId, schoolName) {
    const games = Array.isArray(S.postseason)
      ? S.postseason
      : [];

    const results = games
      .filter(g =>
        g &&
        g.played &&
        (
          g.year === year ||
          (g.year == null && S.year === year)
        ) &&
        (
          String(g.a) === String(schoolId) ||
          String(g.b) === String(schoolId)
        )
      )
      .map(g => {
        const first =
          String(g.a) === String(schoolId);

        const opponentId = first ? g.b : g.a;

        const opponent = (S.teams || []).find(
          t => String(t.id) === String(opponentId)
        );

        const ours = Number(
          first ? g.sa : g.sb
        );

        const theirs = Number(
          first ? g.sb : g.sa
        );

        return {
          stage: stageName(g.phase),
          opponent: opponent?.name ||
            'Unknown opponent',
          ours,
          theirs,
          win: ours > theirs,
          tie: ours === theirs
        };
      });

    return {
      year,
      schoolId,
      schoolName,
      games: results
    };
  }

  function ensureReports() {
    if (!Array.isArray(S.sdPostseasonReports)) {
      S.sdPostseasonReports = [];
    }

    return S.sdPostseasonReports;
  }

  /*
   Capture the school BEFORE the offseason
   and coaching carousel run.
  */

  const previousEndSeason = endSeason;

  endSeason = function () {
    const year = S?.year;
    const school = currentSchool();
    const schoolId = school?.id;
    const schoolName =
      school?.name || 'Your Team';

    const result = previousEndSeason.apply(
      this,
      arguments
    );

    if (schoolId != null && S.seasonHistory.some(season => season.year === year)) {
      const report = collect(
        year,
        schoolId,
        schoolName
      );

      const reports = ensureReports();

      const oldIndex = reports.findIndex(
        r =>
          r.year === year &&
          String(r.schoolId) ===
          String(schoolId)
      );

      if (oldIndex >= 0) {
        reports.splice(oldIndex, 1);
      }

      reports.push(report);

      if (reports.length > MAX_REPORTS) {
        reports.splice(
          0,
          reports.length - MAX_REPORTS
        );
      }
    }

    return result;
  };

  function reportMarkup(report) {
    if (!report) {
      return `
        <div class="card">
          <p>
            No postseason report recorded yet.
            Finish a season to generate one.
          </p>
        </div>
      `;
    }

    const games = Array.isArray(report.games)
      ? report.games
      : [];

    const title = `
      <h3>
        ${html(report.year)}
        ${html(report.schoolName)}
        — Your Postseason
      </h3>
    `;

    if (!games.length) {
      return `
        <div class="card">
          ${title}
          <p>
            Your school did not play in a
            conference championship, bowl,
            or CFP game this season.
          </p>
        </div>
      `;
    }

    return `
      <div class="card">
        ${title}

        ${games.map(g => `
          <div
            class="row"
            style="
              padding:10px 0;
              border-bottom:1px solid #ffffff24;
              gap:12px;
              align-items:center;
            "
          >
            <strong style="min-width:28px">
              ${
                g.tie
                  ? 'T'
                  : g.win
                    ? 'W'
                    : 'L'
              }
            </strong>

            <div style="flex:1;min-width:0">
              <strong>
                ${html(g.stage)}
              </strong>

              <div class="muted">
                vs. ${html(g.opponent)}
              </div>
            </div>

            <strong style="white-space:nowrap">
              ${
                Number.isFinite(g.ours)
                  ? g.ours
                  : '—'
              }
              –
              ${
                Number.isFinite(g.theirs)
                  ? g.theirs
                  : '—'
              }
            </strong>
          </div>
        `).join('')}
      </div>
    `;
  }

  function bracketMarkup(state, results) {
    const name = id => html(S.teams[id].name);
    const games = state.fixtures.filter(game => game.phase.startsWith('CFP'));
    return `
      <h3>College Football Playoff</h3>
      <details class="card">
        <summary>Selection and seeds</summary>
        <ol>${state.field.map((id, i) => `
          <li>${name(id)}${i < 4 ? ' · First-round bye' : ''}</li>
        `).join('')}</ol>
      </details>
      <div class="grid">
        ${POSTSEASON_STAGES.slice(1, 5).map(stage => `
          <div class="card">
            <h4>${stage.label}</h4>
            ${games.filter(game => game.stage === stage.id).map(game => {
              const score = results.get(game.id);
              return `<p>${name(game.a)} vs. ${name(game.b)}
                <br><small>${score ? score.sa + '–' + score.sb + ' · ' + name(score.winner) + ' wins' : 'Upcoming'}</small></p>`;
            }).join('') || '<p class="muted">Matchups pending</p>'}
          </div>
        `).join('')}
      </div>
    `;
  }

  function allReportsMarkup() {
    const reports = ensureReports();
    const school = currentSchool();
    const state = S.postseasonState;
    const active = state?.year === S.year && !S.ended;
    const fixtures = active ? state.fixtures : [];
    const conferences = fixtures.filter(game => game.phase === 'conference');
    const bowls = fixtures.filter(game => game.phase === 'Bowl');
    const results = new Map(S.postseason.filter(game => game.year === S.year)
      .map(game => [game.id, game]));
    const next = active && upcomingPostseasonGame(school.id);
    const reunion = formerCoordinatorMatchup(next);
    const currentReport = active && collect(S.year, school.id, school.name);
    const eliminated = currentReport && currentReport.games.some(game =>
      game.stage.startsWith('CFP') && !game.win
    );
    const older = reports.filter(report => !active || report.year !== S.year);

    return `
      <h2>My Postseason</h2>
      ${active ? `
        ${seasonAdvanceCard()}
        <div class="card">
          <h3>Next Opponent</h3>
          <p>${next
            ? html(S.teams[next.a === school.id ? next.b : next.a].name) + ' · ' +
              stageName(next.phase) + ' · Week ' + next.week
            : 'No game currently scheduled for your school.'}</p>
          ${reunion ? `<p class="gold">Coaching Tree Matchup · Former coordinator ${html(reunion.staff.name)}</p>` : ''}
          ${state.stage === 'conference' ? '<p>CFP selection and bowl assignments follow the conference championships.</p>' : ''}
          ${state.stage === 'firstRound' && state.field.slice(0, 4).includes(school.id)
            ? '<p>Your school has a first-round bye.</p>' : ''}
          ${eliminated ? '<p>Your school was eliminated from the CFP.</p>' : ''}
        </div>
        ${currentReport.games.length ? reportMarkup(currentReport) : ''}
        ${conferences.length ? `
          <details class="card">
            <summary>Conference Championships</summary>
            ${conferences.map(game => fixtureMarkup(game, results.get(game.id), game.slot)).join('')}
          </details>
        ` : ''}
        ${state.field.length ? bracketMarkup(state, results) : ''}
        ${bowls.length ? bowlMarkup(bowls, results) : ''}
      ` : ''}
      ${older.length ? '<h3>Past Seasons</h3>' + older.slice().reverse().map(reportMarkup).join('') : ''}
      ${!active && !older.length ? reportMarkup(null) : ''}
    `;
  }

  function fixtureMarkup(game, score, label = '') {
    return `<p>${label ? '<strong>' + html(label) + '</strong><br>' : ''}
      ${html(S.teams[game.a].name)} vs. ${html(S.teams[game.b].name)}
      <small> · ${score ? score.sa + '–' + score.sb : 'Upcoming'}</small></p>`;
  }

  function bowlMarkup(fixtures, results) {
    return `
      <details class="card">
        <summary>Bowl Schedule &amp; Results</summary>
        ${POSTSEASON_STAGES.slice(1, 5).map(stage => {
          const games = fixtures.filter(game => game.stage === stage.id);
          if (!games.length) return '';
          return `<h4>${stage.label} Week</h4>
            ${games.map(game => fixtureMarkup(game, results.get(game.id))).join('')}`;
        }).join('')}
      </details>
    `;
  }

  /*
   Remove visible Audit controls.
   Diagnostic functions remain available.
  */

  function cleanAuditControls() {
    const header =
      document.querySelector('header');

    if (header) {
      header.querySelectorAll(
        'button'
      ).forEach(button => {
        if (
          /^audit$/i.test(
            button.textContent.trim()
          ) ||
          /runAudit\s*\(/.test(
            button.getAttribute('onclick') || ''
          )
        ) {
          button.remove();
        }
      });
    }

    const navEl =
      document.getElementById('nav');

    if (navEl) {
      navEl.querySelectorAll(
        'button'
      ).forEach(button => {
        if (
          /audit/i.test(
            button.textContent.trim()
          )
        ) {
          button.remove();
        }
      });
    }
  }

  /*
   Add postseason screen to navigation.
  */

  const previousRender = render;

  render = function () {
    const result = previousRender.apply(
      this,
      arguments
    );

    if (!S) return result;

    cleanAuditControls();

    const navEl =
      document.getElementById('nav');

    const main =
      document.getElementById('main');

    if (!main) return result;

    if (
      navEl &&
      !Array.from(
        navEl.querySelectorAll('button')
      ).some(
        b =>
          b.textContent.trim() ===
          'My Postseason'
      )
    ) {
      const button =
        document.createElement('button');

      button.textContent = 'My Postseason';

      if (tab === 'My Postseason') {
        button.className = 'active';
      }

      button.onclick = () => {
        tab = 'My Postseason';
        render();
      };

      navEl.appendChild(button);
    }

    if (tab === 'My Postseason') {
      main.innerHTML = allReportsMarkup();

    } else if (tab === 'Office' && S.week <= 12) {
      const report = ensureReports().at(-1);

      if (report?.games.length) {
        const panel = document.createElement('section');
        panel.id = 'sd-latest-postseason';
        panel.innerHTML = reportMarkup(report);
        main.appendChild(panel);
      }
    }

    return result;
  };

})();
