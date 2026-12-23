const FIELD_UNIFORMS = [
  { jersey: '#244878', pants: '#e1af4e', helmet: '#f5d27d' },
  { jersey: '#e8ecf1', pants: '#a83938', helmet: '#b74342' }
];

function openFieldSettings() {
  const dialog = document.getElementById('modal');
  if (dialog.open) return;

  const career = S;
  const value = normalizeFieldQuarterLength(career.fieldQuarterLength);
  const duration = formatFieldTime(value);
  dialog.innerHTML = `<form class="creator">
    <h2>On-field Settings</h2>
    <label for="field-quarter-length">Quarter length</label>
    <output id="field-quarter-value" for="field-quarter-length">${duration}</output>
    <input id="field-quarter-length" type="range" min="${FIELD_QUARTER.min}" max="${FIELD_QUARTER.max}"
      step="${FIELD_QUARTER.step}" value="${value}" aria-valuetext="${duration}" aria-describedby="field-quarter-help">
    <p id="field-quarter-help" class="muted">Sets the clock in Play on the Field. Simulate Week uses its usual scoring model.</p>
    <div class="row">
      <button type="button" onclick="this.closest('dialog').close()">Cancel</button>
      <button type="submit" class="field-submit">Save Quarter Length</button>
    </div>
  </form>`;
  const slider = dialog.querySelector('#field-quarter-length');
  const output = dialog.querySelector('output');
  slider.addEventListener('input', () => {
    output.value = formatFieldTime(slider.valueAsNumber);
    slider.setAttribute('aria-valuetext', output.value);
  });
  dialog.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    dialog.close();
    if (S !== career) return;
    career.fieldQuarterLength = normalizeFieldQuarterLength(slider.valueAsNumber);
    save();
  });
  dialog.showModal();
}

function drawField(canvas, match, time) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  if (!w || !h) return [];
  const scale = Math.min(w / 58, h / 42);
  const center = fieldClamp((match.throwing?.target.y ?? match.carrier.y) + 9, 12, 96);
  const left = (w - FIELD_WIDTH * scale) / 2;
  const x = yard => left + yard * scale;
  const y = yard => h / 2 + (center - yard) * scale;
  const rect = (color, x, y, width, height) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  };
  const oval = (color, x, y, width, height) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, width, height, 0, 0, Math.PI * 2);
    ctx.fill();
  };

  rect('#111d2a', 0, 0, w, h);
  rect('#587166', left - scale * .65, 0, (FIELD_WIDTH + 1.3) * scale, h);
  for (let yard = -10; yard < 110; yard += 5) {
    const color = yard < 0 ? '#233b62' : yard >= 100 ? '#672f35' : yard % 10 ? '#25704e' : '#2a7955';
    rect(color, left, y(yard + 5), FIELD_WIDTH * scale, scale * 5 + 1);
  }
  for (let yard = 0; yard <= 100; yard++) {
    if (y(yard) < -scale || y(yard) > h + scale) continue;
    if (yard % 5 === 0) {
      rect('#ffffffa0', left, y(yard), FIELD_WIDTH * scale, scale * (yard % 50 === 0 ? .24 : .12));
      if (yard % 10 === 0 && yard > 0 && yard < 100) {
        ctx.font = '700 ' + 2.35 * scale + 'px system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#e9f4e6bb';
        for (const lane of [6, 47]) ctx.fillText(Math.min(yard, 100 - yard), x(lane), y(yard) - scale * .7);
      }
    } else {
      for (const lane of [1, 20, 33, 51]) rect('#ffffff75', x(lane), y(yard), scale, scale * .11);
    }
  }
  for (const side of [0, FIELD_WIDTH]) rect('#e4ede5', x(side), 0, scale * .16, h);
  if (match.stage !== 'final') {
    rect('#80bcfd', left, y(match.spot), FIELD_WIDTH * scale, scale * .2);
    rect('#ffd56e', left, y(match.line), FIELD_WIDTH * scale, scale * .25);
  }

  const figure = (player, uniform, selected) => {
    const px = x(player.x);
    const py = y(player.y);
    const s = scale * (['LT', 'LG', 'C', 'RG', 'RT', 'DT'].includes(player.pos) ? 1.15 : 1);
    const stride = match.stage === 'live' && player.motion ? Math.sin(time * .017 + player.index) * .48 : 0;
    if (selected) {
      oval('#07131dbc', px, py + s * .5, s * 1.8, s * 1.18);
      ctx.strokeStyle = '#ffe298';
      ctx.lineWidth = Math.max(1, scale * .24);
      ctx.stroke();
    }
    oval('#07181070', px + s * .24, py + s * .45, s * 1.12, s * .78);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(player.heading || 0);
    for (const side of [-1, 1]) {
      const leg = (1.02 + stride * side) * s;
      rect(uniform.pants, side * s * .52 - s * .2, s * .09, s * .39, leg);
      rect('#132230', side * s * .52 - s * .24, leg, s * .47, s * .26);
      oval(uniform.jersey, side * s * .76, -.23 * s, s * .43, s * .43);
    }
    oval(uniform.jersey, 0, 0, s * .72, s * .65);
    oval('#25303f', 0, -s * .56, s * .52, s * .54);
    oval(uniform.helmet, 0, -s * .54, s * .44, s * .47);
    rect('#f3f5ea', -s * .12, -s * .9, s * .24, s * .37);
    ctx.restore();
  };
  for (const defender of match.defense) figure(defender, FIELD_UNIFORMS[1 - match.possession], defender === match.controlled);
  for (const player of match.offense) figure(player, FIELD_UNIFORMS[match.possession], player === match.controlled);

  const flight = match.throwing;
  const progress = flight ? flight.elapsed / flight.duration : 0;
  const ballX = flight ? flight.from.x + (flight.target.x - flight.from.x) * progress : match.carrier.x + .9;
  const ballY = flight ? flight.from.y + (flight.target.y - flight.from.y) * progress : match.carrier.y;
  const lift = flight ? Math.sin(progress * Math.PI) * 3 * scale : 0;
  oval('#4c240f', x(ballX), y(ballY) - lift, scale * .62, scale * .4);
  rect('#f5ded1', x(ballX) - scale * .23, y(ballY) - lift - scale * .08, scale * .46, scale * .16);

  const markers = [];
  if (match.canPass && match.userOffense) {
    FIELD_TARGETS.forEach((key, index) => {
      const receiver = match.receivers[index];
      const px = x(receiver.x);
      const py = y(receiver.y) - 2.15 * scale;
      const radius = Math.max(12 * w / canvas.clientWidth, scale * 1.45);
      markers.push({ x: px, y: py, radius, index });
      oval('#101c30', px, py, radius, radius);
      ctx.strokeStyle = '#f8cd7f';
      ctx.lineWidth = Math.max(1, scale * .2);
      ctx.stroke();
      ctx.fillStyle = '#fff1c7';
      ctx.font = '800 ' + radius * 1.15 + 'px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(key, px, py);
      ctx.textBaseline = 'alphabetic';
    });
  }
  return markers;
}

function showFieldMatch(dialog, match, submit) {
  dialog.innerHTML = [
    '<div class="field-room"><div class="field-top"><h2 id="field-title" tabindex="-1">On the Field</h2>',
    '<button type="button" data-field="leave">Exit</button></div>',
    '<div class="field-score"><div><span>' + esc(match.teams[0].name) + '</span><strong data-score="0">0</strong></div>',
    '<div class="field-clock"><strong data-clock></strong><span data-down></span></div>',
    '<div><strong data-score="1">0</strong><span>' + esc(match.teams[1].name) + '</span></div></div>',
    '<canvas class="field-canvas" aria-label="Animated college football field"></canvas>',
    '<p class="field-note" data-field-note aria-live="polite"></p>',
    '<div class="field-controls"><div class="field-stick" aria-label="Movement joystick"><span></span></div>',
    '<div class="field-buttons"><div data-ready>',
    '<button data-field="run">Run</button><button data-field="pass">Pass</button>',
    '<button data-field="kick">Field goal</button><button data-field="punt">Punt</button>',
    '<button data-field="defend">Defend</button><button data-field="watch">Watch snap</button></div>',
    '<div data-live hidden><button data-field="quick-pass">Quick Pass</button>',
    '<button data-field="sprint">Sprint</button>',
    '<div class="field-targets" data-targets hidden>' + FIELD_TARGETS.map((key, index) =>
      '<button data-field="target-' + index + '" aria-label="Pass to receiver ' + key + '">' + key + '</button>'
    ).join('') + '</div>',
    '<button data-field="switch">Switch</button><button data-field="tackle">Tackle</button></div>',
    '<div data-point-choice hidden><button data-field="extra">Kick Extra Point</button>',
    '<button data-field="two">Go for Two</button></div>',
    '<button class="field-submit" data-field="finish" hidden>Save Result &amp; Advance</button>',
    '</div></div></div>'
  ].join('');
  dialog.classList.add('field-dialog');
  dialog.setAttribute('aria-labelledby', 'field-title');
  const find = selector => dialog.querySelector(selector);
  const button = id => find('[data-field="' + id + '"]');
  const canvas = find('canvas');
  const stick = find('.field-stick');
  const knob = stick.firstElementChild;
  const note = find('[data-field-note]');
  const down = find('[data-down]');
  const clock = find('[data-clock]');
  const scores = [...dialog.querySelectorAll('[data-score]')];
  const keys = new Set();
  const drag = { x: 0, y: 0 };
  const events = new AbortController();
  const { signal } = events;
  const page = document.documentElement;
  const pageY = window.scrollY;
  page.style.setProperty('--field-page-top', -pageY + 'px');
  page.classList.add('field-match-open');
  let last = 0;
  let animation;
  let sprint = false;
  let finalizing = false;
  let markers = [];

  const attach = (target, type, listener) => target.addEventListener(type, listener, { signal });
  const setText = (node, value) => { if (node.textContent !== value) node.textContent = value; };
  const visible = (id, show) => {
    const action = button(id);
    if (action.hidden === show) action.hidden = !show;
  };
  const leave = () => {
    if (confirm('Leave this game without saving its result?')) dialog.close();
  };
  const keysToActions = {
    '1': () => match.userOffense && match.pass(0),
    '2': () => match.userOffense && match.pass(1),
    '3': () => match.userOffense && match.pass(2),
    '4': () => match.userOffense && match.pass(3),
    q: () => match.switchDefender(), e: () => match.tackle()
  };
  const movement = new Set(['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd', 'shift']);
  attach(window, 'keydown', event => {
    const key = event.key.toLowerCase();
    if (movement.has(key)) {
      keys.add(key);
      event.preventDefault();
    } else if (!event.repeat && Object.hasOwn(keysToActions, key)) {
      keysToActions[key]();
      event.preventDefault();
    }
  });
  attach(window, 'keyup', event => keys.delete(event.key.toLowerCase()));
  attach(window, 'blur', () => { keys.clear(); sprint = false; });
  const steer = event => {
    const bounds = stick.getBoundingClientRect();
    const x = (event.clientX - bounds.x - bounds.width / 2) / (bounds.width * .34);
    const y = (bounds.y + bounds.height / 2 - event.clientY) / (bounds.height * .34);
    const size = Math.max(1, Math.hypot(x, y));
    drag.x = x / size;
    drag.y = y / size;
    knob.style.transform = 'translate(' + drag.x * 24 + 'px,' + -drag.y * 24 + 'px)';
  };
  attach(stick, 'pointerdown', event => { stick.setPointerCapture(event.pointerId); steer(event); });
  attach(stick, 'pointermove', event => { if (stick.hasPointerCapture(event.pointerId)) steer(event); });
  attach(stick, 'lostpointercapture', () => {
    drag.x = drag.y = 0;
    knob.style.transform = '';
  });
  attach(button('sprint'), 'pointerdown', event => {
    button('sprint').setPointerCapture(event.pointerId);
    sprint = true;
  });
  attach(button('sprint'), 'lostpointercapture', () => { sprint = false; });
  attach(canvas, 'click', event => {
    if (!match.userOffense || !match.canPass) return;
    const bounds = canvas.getBoundingClientRect();
    const tap = {
      x: (event.clientX - bounds.x) * canvas.width / bounds.width,
      y: (event.clientY - bounds.y) * canvas.height / bounds.height
    };
    const target = markers
      .map(marker => ({ ...marker, distance: fieldDistance(marker, tap) }))
      .filter(marker => marker.distance <= marker.radius * 1.6)
      .sort((a, b) => a.distance - b.distance)[0];
    if (target) match.pass(target.index);
  });
  dialog.addEventListener('touchmove', event => event.preventDefault(), { passive: false, signal });
  attach(dialog, 'click', event => {
    const id = event.target.closest('[data-field]')?.dataset.field;
    if (!id || id === 'sprint') return;
    if (id === 'leave') leave();
    else if (id === 'finish' && match.stage === 'final' && !finalizing) {
      finalizing = true;
      dialog.close();
      submit();
    } else if (id === 'quick-pass' && match.userOffense) match.quickPass();
    else if (id.startsWith('target-') && match.userOffense) match.pass(Number(id.at(-1)));
    else if (id === 'extra' || id === 'two') match.chooseConversion(id);
    else if (id === 'switch') match.switchDefender();
    else if (id === 'tackle') match.tackle();
    else match.start(id);
  });
  attach(dialog, 'cancel', event => { event.preventDefault(); leave(); });
  const resize = new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
  });
  resize.observe(canvas);
  attach(dialog, 'close', () => {
    cancelAnimationFrame(animation);
    resize.disconnect();
    events.abort();
    dialog.classList.remove('field-dialog');
    dialog.removeAttribute('aria-labelledby');
    page.classList.remove('field-match-open');
    page.style.removeProperty('--field-page-top');
    window.scrollTo(0, pageY);
  });

  const update = time => {
    const x = drag.x || Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'));
    const y = drag.y || Number(keys.has('w') || keys.has('arrowup')) - Number(keys.has('s') || keys.has('arrowdown'));
    const length = Math.max(1, Math.hypot(x, y));
    match.tick(last ? Math.min(.035, (time - last) / 1000) : 0, { x: x / length, y: y / length, sprint: sprint || keys.has('shift') });
    last = time;

    const ready = match.stage === 'ready';
    const live = match.stage === 'live';
    const final = match.stage === 'final';
    const choosePoint = match.stage === 'point-choice';
    const seconds = Math.ceil(match.clock);
    const distance = match.line === 100 ? 'Goal' : match.line - match.spot;
    const territory = match.spot > 50 ? 'OPP ' + (100 - match.spot) : match.spot === 50 ? '50' : 'OWN ' + match.spot;
    const quarter = match.quarter > 4 ? 'OT' : 'Q' + match.quarter;
    const timeLeft = formatFieldTime(seconds);
    setText(clock, final ? 'FINAL' : match.quarter > 4 ? quarter : quarter + ' · ' + timeLeft);
    const situation = ['1st', '2nd', '3rd', '4th'][match.down - 1] + ' & ' + distance + ' · ' + territory;
    setText(down, final ? '' : choosePoint ? 'Point after touchdown' : match.twoPointTry ? '2-PT TRY · ' + territory : situation);
    const carrier = live && !match.throwing ? match.carrier.player?.name : null;
    const detail = carrier ? carrier + ' · ' + match.message : match.message;
    setText(note, final ? (match.score[0] > match.score[1] ? 'You won' : 'You lost') + ' · ' + detail : detail);
    scores.forEach((node, i) => setText(node, String(match.score[i])));
    find('[data-ready]').hidden = !ready;
    find('[data-live]').hidden = !live;
    find('[data-point-choice]').hidden = !choosePoint;
    visible('extra', choosePoint && !match.mustGoForTwo);
    visible('two', choosePoint);
    visible('run', match.userOffense);
    visible('pass', match.userOffense);
    visible('kick', match.userOffense && match.spot >= 55 && !match.twoPointTry);
    visible('punt', match.userOffense && match.down === 4 && match.quarter <= 4);
    visible('defend', match.userDefense);
    visible('watch', !match.userOffense && !match.userDefense);
    visible('switch', match.userDefense);
    visible('tackle', match.userDefense);
    setText(button('tackle'), match.canDiveAtQuarterback ? 'Sack QB' : 'Tackle');
    visible('sprint', match.userOffense || match.userDefense);
    const passing = match.userOffense && match.canPass;
    visible('quick-pass', passing);
    find('[data-targets]').hidden = !passing;
    visible('finish', final);
    stick.classList.toggle('field-stick-inactive', final || choosePoint || (!match.userOffense && !match.userDefense));
    markers = drawField(canvas, match, time);
    if (!final) animation = requestAnimationFrame(update);
  };

  dialog.showModal();
  find('h2').focus({ preventScroll: true });
  animation = requestAnimationFrame(update);
}
