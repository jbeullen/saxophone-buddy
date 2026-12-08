(function () {
  'use strict';

  const T = window.SaxTheory;
  const A = window.SaxAudio;
  const $ = (sel) => document.querySelector(sel);
  const STORE_KEY = 'sax-buddy-v1';

  const state = {
    chords: T.splitProgression('Cm7 F7 Bbmaj7 Ebmaj7 Am7b5 D7b9 Gm6 Gm6'),
    instrument: 'tenor',
    bpm: 120,
    beats: 4,
    mode: 'both',
    inversion: 0, // 0 root position, 1-3 start on the 3rd, 5th, 7th, 'smooth' for a voice-led line, 'guide' for guide tones
    inputPitch: 'concert', // or 'written': chords typed as they appear on a sax part
    drums: 'swing', // off | swing | bossa | ballad | rock
    click: false,
    follow: true,
  };

  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (saved && typeof saved === 'object') Object.assign(state, saved);
  } catch (e) {}

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  // ---------- Parsed view of the progression ----------

  let parsed = [];
  let lineEnd = null; // where the line of the first pass ends
  // Line modes play one connected line through the progression instead of a separate arpeggio per chord.
  const lineMode = () => (state.inversion === 'smooth' || state.inversion === 'guide' ? state.inversion : null);
  function buildLine(from = null) {
    const chords = parsed.map((p) => p.chord || null);
    return lineMode() === 'guide'
      ? T.guideLine(chords, state.instrument, Math.min(2, state.beats), from) // two guide tones per chord
      : T.smoothLine(chords, state.instrument, state.beats, from); // one quarter note per beat
  }

  function reparse() {
    const inversion = lineMode() ? 0 : state.inversion;
    parsed = state.chords.map((text) => {
      const chord = T.parseChord(text);
      if (chord.error) return { text, error: chord.error };
      return { text, chord, arp: T.arpeggio(chord, state.instrument, inversion) };
    });
    lineEnd = null;
    if (lineMode()) {
      const line = buildLine();
      parsed.forEach((p, i) => (p.line = line.chords[i]));
      lineEnd = line.end;
    }
    if (player.playing) player.resetLine();
  }

  // The notes a card shows and the arpeggio plays.
  const cardNotes = (p) => (lineMode() ? p.line : p.arp.notes);

  // ---------- Segmented controls ----------

  function segmented(el, options, get, set) {
    el.innerHTML = '';
    for (const o of options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = o.html;
      b.addEventListener('click', () => {
        set(o.value);
        paint();
      });
      el.appendChild(b);
    }
    const paint = () => {
      [...el.children].forEach((b, i) => b.setAttribute('aria-pressed', String(options[i].value === get())));
    };
    paint();
    return paint;
  }

  segmented(
    $('#instrument'),
    ['alto', 'tenor', 'soprano', 'bari', 'concert', 'bass'].map((id) => {
      const i = T.INSTRUMENTS[id];
      const sub = { concert: 'C / piano', bass: '𝄢 8vb' }[id] || i.key;
      return { value: id, html: `${i.name}<small>${sub}</small>` };
    }),
    () => state.instrument,
    (v) => {
      state.instrument = v;
      save();
      renderAll();
      renderPitchControl();
    }
  );

  // Does the selected instrument read different chord names from the lead sheet?
  const transposes = () => T.INSTRUMENTS[state.instrument].semis !== 0;

  // Concert (lead sheet) or written pitch for the instrument that's selected.
  const pitchEl = $('#input-pitch');
  function renderPitchControl() {
    const inst = T.INSTRUMENTS[state.instrument];
    const transposing = transposes();
    pitchEl.parentElement.hidden = !transposing;
    const written = transposing && state.inputPitch === 'written';
    segmented(
      pitchEl,
      [
        { value: 'concert', html: 'Concert<small>lead sheet</small>' },
        { value: 'written', html: `${inst.name} ${inst.key}<small>my part</small>` },
      ],
      () => state.inputPitch,
      (v) => {
        state.inputPitch = v;
        save();
        renderPitchControl();
      }
    );
    $('#entry-hint').textContent = written
      ? `Type chords as written on your ${inst.name.toLowerCase()} part. They're converted to concert pitch for the piano.`
      : 'Type concert-pitch chords from a lead sheet, one or several separated by spaces. Try Cmaj, Cmin7b5, Cmaj7#11, C/E, F7alt.';
  }
  renderPitchControl();

  segmented(
    $('#beats'),
    [1, 2, 4, 8].map((n) => ({ value: n, html: String(n) })),
    () => state.beats,
    (v) => {
      state.beats = v;
      save();
      if (lineMode()) renderAll();
    }
  );

  segmented(
    $('#mode'),
    [
      { value: 'chords', html: 'Chords' },
      { value: 'arp', html: 'Arpeggio' },
      { value: 'both', html: 'Both' },
    ],
    () => state.mode,
    (v) => {
      state.mode = v;
      save();
    }
  );

  segmented(
    $('#drums'),
    [
      { value: 'off', html: 'Off' },
      { value: 'swing', html: 'Swing' },
      { value: 'brushes', html: 'Brushes' },
      { value: 'bossa', html: 'Bossa' },
      { value: 'ballad', html: 'Ballad' },
      { value: 'rock', html: 'Rock' },
    ],
    () => state.drums,
    (v) => {
      state.drums = v;
      save();
    }
  );

  segmented(
    $('#inversion'),
    [
      { value: 0, html: 'Root<small>root pos.</small>' },
      { value: 1, html: '3rd<small>1st inv.</small>' },
      { value: 2, html: '5th<small>2nd inv.</small>' },
      { value: 3, html: '7th<small>3rd inv.</small>' },
      { value: 'smooth', html: 'Smooth<small>voice-led</small>' },
      { value: 'guide', html: 'Guide<small>3 &amp; 7</small>' },
    ],
    () => state.inversion,
    (v) => {
      state.inversion = v;
      save();
      renderAll();
    }
  );

  // ---------- Chord symbol markup ----------

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function symbolHtml(label) {
    return (
      esc(label.root) +
      (label.suffix ? `<sup>${esc(label.suffix)}</sup>` : '') +
      (label.bass ? '/' + esc(label.bass) : '')
    );
  }
  const symbolText = (label) => label.root + label.suffix + (label.bass ? '/' + label.bass : '');

  // ---------- Staff drawing ----------

  const SVG_W = 360;
  const HALF = 6; // half a staff space
  const STAFF_LINES = [30, 32, 34, 36, 38]; // E4 G4 B4 D5 F5
  // Treble clef outline from the Noto Music font (SIL Open Font License), 1000 units per em.
  const CLEF_PATH =
    'M314 801Q300 854 291 906Q282 958 282 1012Q282 1059 288 1100Q295 1142 307 1177Q320 1217 341 1252Q362 1288 385 1311Q409 1334 427 1334Q451 1334 493 1249Q514 1206 524 1156Q534 1106 534 1049Q534 978 515 907Q496 837 459 775Q423 713 372 666L407 498Q422 500 432 501Q442 502 447 502Q508 502 556 467Q604 433 632 377Q661 321 661 254Q661 177 621 115Q582 54 503 25Q508 8 532 -117Q538 -147 541 -164Q544 -182 545 -195Q546 -208 546 -225Q546 -275 521 -314Q497 -354 455 -376Q414 -398 363 -398Q311 -398 271 -378Q231 -359 208 -324Q185 -290 185 -245Q185 -197 211 -165Q238 -133 287 -133Q329 -133 355 -163Q382 -194 382 -236Q382 -272 357 -299Q332 -326 292 -326H282Q308 -365 364 -365Q433 -365 472 -320Q511 -275 511 -205Q511 -188 507 -159Q503 -131 493 -91Q483 -51 477 -25Q472 1 470 12Q436 2 390 2Q304 2 222 52Q142 102 96 184Q50 266 50 361Q50 451 91 530Q132 609 192 675Q253 741 314 801ZM341 826Q364 838 390 870Q416 903 440 945Q464 987 479 1029Q494 1072 494 1106Q494 1142 483 1163Q472 1184 445 1184Q421 1184 398 1162Q376 1140 358 1103Q341 1067 331 1022Q321 977 321 930Q321 898 327 872Q334 846 341 826ZM398 379Q371 373 347 353Q323 334 308 306Q294 279 294 248Q294 223 307 196Q320 170 339 154Q352 142 365 136Q380 129 380 123Q380 120 370 117Q332 126 301 151Q271 176 253 211Q236 247 236 287Q236 330 253 370Q271 410 302 442Q334 474 374 490L345 641Q229 547 174 456Q120 366 120 277Q120 212 154 156Q188 100 247 65Q306 31 380 31Q400 31 420 35Q441 39 464 45ZM495 55Q593 97 593 227Q593 270 571 305Q549 341 512 362Q475 383 429 383Z';
  // Bass clef outline (Noto Music, SIL OFL), drawn with its baseline on the second line from the bottom.
  const BASS_CLEF_PATH = 'M50 123Q216 231 288 301Q336 348 373 408.5Q410 469 431.5 536.0Q453 603 453 669Q453 728 435 773.5Q417 819 383 845.0Q349 871 302 871Q284 871 264.5 867.0Q245 863 224 855Q181 839 158 813.5Q135 788 135 765Q135 756 143 752.0Q151 748 158 748Q168 748 183 752Q190 754 196.5 755.0Q203 756 210 756Q248 756 272 733.5Q296 711 296 674Q296 638 266 612.0Q236 586 195 586Q146 586 111 617.0Q76 648 76 697Q76 756 109 802.0Q142 848 198.5 874.0Q255 900 324 900Q400 900 460 867.0Q520 834 555.5 776.5Q591 719 591 646Q591 551 538 464Q511 419 476.5 379.0Q442 339 389 297.5Q336 256 256 208.0Q176 160 57 101ZM687 809.0Q710 809 726 793.0Q742 777 742 754.0Q742 731 726 715.5Q710 700 687 700.0Q664 700 648 715.5Q632 731 632 754.0Q632 777 648 793.0Q664 809 687 809.0ZM687 589.0Q710 589 726 573.0Q742 557 742 534.0Q742 511 726 495.5Q710 480 687 480.0Q664 480 648 495.5Q632 511 632 534.0Q632 557 648 573.0Q664 589 687 589.0Z';
  // The staff is drawn on a treble grid; bass-clef notes sit 12 steps (G2 -> E4) higher on it.
  const gridShift = () => (T.INSTRUMENTS[state.instrument].clef === 'bass' ? 12 : 0);

  const ACC = { '-2': '𝄫', '-1': '♭', '1': '♯', '2': '𝄪' };

  // All cards share one vertical range so the staves line up.
  function staffRange() {
    let hi = 41;
    let lo = 27;
    for (const p of parsed) {
      if (p.error) continue;
      for (const n of cardNotes(p)) {
        hi = Math.max(hi, n.step + gridShift() + 2);
        lo = Math.min(lo, n.step + gridShift() - 2);
      }
    }
    return { hi, lo };
  }

  function staffSvg(notes, range) {
    const yOf = (step) => 4 + (range.hi - step) * HALF;
    const SVG_H = yOf(range.lo) + 22;
    const x0 = 62;
    const avail = SVG_W - x0 - 16;
    const gap = Math.min(52, avail / Math.max(notes.length, 1));
    const parts = [];
    parts.push(
      `<svg class="staff" viewBox="0 0 ${SVG_W} ${SVG_H}" role="img" aria-label="${esc(
        notes.map((n) => n.display).join(', ')
      )}">`
    );
    for (const s of STAFF_LINES) {
      const y = yOf(s);
      parts.push(`<line class="line" x1="4" x2="${SVG_W - 4}" y1="${y}" y2="${y}"/>`);
    }
    parts.push(`<line class="line" x1="${SVG_W - 4}" x2="${SVG_W - 4}" y1="${yOf(38)}" y2="${yOf(30)}"/>`);
    if (gridShift()) {
      // Bass (F) clef: the dots straddle the F line.
      parts.push(`<path class="clef" transform="translate(6 ${yOf(32)}) scale(0.048 -0.048)" d="${BASS_CLEF_PATH}"/>`);
    } else {
      // Treble (G) clef: the curl sits on the G line.
      parts.push(`<path class="clef" transform="translate(6 ${yOf(32)}) scale(0.048 -0.048)" d="${CLEF_PATH}"/>`);
    }

    notes.forEach((n0, i) => {
      const n = { ...n0, step: n0.step + gridShift() };
      const x = x0 + gap * (i + 0.5);
      const y = yOf(n.step);
      const g = [`<g class="n ${n.family}" data-i="${i}">`];
      // Ledger lines
      for (let s = 28; s >= n.step; s -= 2) g.push(`<line class="line" x1="${x - 16}" x2="${x + 16}" y1="${yOf(s)}" y2="${yOf(s)}"/>`);
      for (let s = 40; s <= n.step; s += 2) g.push(`<line class="line" x1="${x - 16}" x2="${x + 16}" y1="${yOf(s)}" y2="${yOf(s)}"/>`);
      if (n.acc) g.push(`<text class="acc" x="${x - 14}" y="${y + 6}" font-size="17" text-anchor="end">${ACC[n.acc]}</text>`);
      g.push(`<circle class="head" cx="${x}" cy="${y}" r="12"/>`);
      const letter = T.LETTERS[n.letter];
      const accSmall = n.acc ? `<tspan font-size="10" dx="0.5">${ACC[n.acc]}</tspan>` : '';
      g.push(
        `<text class="letter" x="${x}" y="${y + 4.2}" font-size="${n.acc ? 11.5 : 13}" text-anchor="middle">${letter}${accSmall}</text>`
      );
      g.push(`<text class="deg" x="${x}" y="${SVG_H - 6}" text-anchor="middle">${esc(n.label)}</text>`);
      g.push('</g>');
      parts.push(g.join(''));
    });
    parts.push('</svg>');
    return parts.join('');
  }

  // ---------- Rendering ----------

  const cardsEl = $('#cards');
  const stripEl = $('#strip');

  function renderAll() {
    reparse();
    renderStrip();
    renderCards();
  }

  function renderStrip() {
    stripEl.innerHTML = '';
    parsed.forEach((p, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (p.error ? ' bad' : '');
      b.dataset.i = i;
      if (p.error) {
        b.textContent = p.text;
      } else {
        b.innerHTML = `${esc(symbolText(p.arp.written))}${
          !transposes() ? '' : `<small>${esc(symbolText(p.arp.concert))}</small>`
        }`;
      }
      b.addEventListener('click', () => {
        const card = cardsEl.children[i];
        if (card) card.scrollIntoView({ behavior: smooth(), block: 'center' });
        if (player.playing) player.jump(i);
      });
      stripEl.appendChild(b);
    });
  }

  const smooth = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

  function renderCards() {
    cardsEl.innerHTML = '';
    if (!parsed.length) {
      cardsEl.innerHTML = '<div class="empty">No chords yet. Type one above, or load an example.</div>';
      return;
    }
    const inst = T.INSTRUMENTS[state.instrument];
    const range = staffRange();
    parsed.forEach((p, i) => {
      const card = document.createElement('article');
      card.className = 'card' + (p.error ? ' error-card' : '');
      const tools = `<div class="tools">
          <button class="icon" type="button" data-act="left" aria-label="Move earlier" ${i === 0 ? 'disabled' : ''}>←</button>
          <button class="icon" type="button" data-act="right" aria-label="Move later" ${i === parsed.length - 1 ? 'disabled' : ''}>→</button>
          <button class="icon del" type="button" data-act="del" aria-label="Remove chord">✕</button>
        </div>`;
      if (p.error) {
        card.innerHTML = `<div class="card-head"><span class="num">${i + 1}</span><div class="names"><div class="chord-name">${esc(
          p.text
        )}</div><div class="concert">${esc(p.error)}</div></div>${tools}</div>`;
      } else {
        const INV = ['', ' · 1st inversion', ' · 2nd inversion', ' · 3rd inversion'];
        const sub =
          (state.instrument === 'concert'
            ? 'Concert pitch'
            : state.instrument === 'bass'
            ? 'Bass · sounds an octave lower'
            : `${inst.name} in ${inst.key} · concert ${esc(symbolText(p.arp.concert))}`) +
          ({ smooth: ' · smooth line', guide: ' · guide tones' }[lineMode()] || INV[p.arp.inversion]);
        card.innerHTML = `<div class="card-head"><span class="num">${i + 1}</span><div class="names"><div class="chord-name">${symbolHtml(
          p.arp.written
        )}</div><div class="concert">${sub}</div></div>${tools}</div>${staffSvg(cardNotes(p), range)}`;
      }
      card.addEventListener('click', (e) => {
        const act = e.target.closest('button')?.dataset.act;
        if (!act) {
          if (!p.error && !e.target.closest('button')) previewArp(p);
          return;
        }
        if (act === 'del') state.chords.splice(i, 1);
        if (act === 'left' && i > 0) [state.chords[i - 1], state.chords[i]] = [state.chords[i], state.chords[i - 1]];
        if (act === 'right' && i < state.chords.length - 1)
          [state.chords[i + 1], state.chords[i]] = [state.chords[i], state.chords[i + 1]];
        save();
        renderAll();
      });
      cardsEl.appendChild(card);
    });
  }

  // Tapping a card plays that arpeggio once.
  function previewArp(p) {
    if (player.playing) return;
    A.ensure();
    const t0 = A.now() + 0.05;
    const notes = cardNotes(p);
    // Line notes share the chord's beats out evenly; a plain arpeggio plays in eighths.
    const step = lineMode() ? (60 / state.bpm) * (state.beats / Math.max(1, notes.length)) : 60 / state.bpm / 2;
    notes.forEach((n, j) => {
      A.note(n.concertMidi, t0 + j * step, step * 1.6, 0.75);
      visualQueue.push({ time: t0 + j * step, chord: parsed.indexOf(p), note: j });
    });
    visualQueue.push({ time: t0 + notes.length * step + 0.3, chord: -1, note: -1 });
    startVisuals();
  }

  // ---------- Entry ----------

  $('#entry').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#chord-input');
    const tokens = T.splitProgression(input.value);
    if (!tokens.length) return;
    const bad = tokens.map((t) => T.parseChord(t)).filter((c) => c.error);
    const errEl = $('#entry-error');
    if (bad.length) {
      errEl.textContent = bad.map((b) => b.error).join(' · ');
      errEl.hidden = false;
      return;
    }
    errEl.hidden = true;
    const written = transposes() && state.inputPitch === 'written';
    state.chords.push(...(written ? tokens.map((t) => T.toConcert(t, state.instrument).text) : tokens));
    input.value = '';
    save();
    renderAll();
    cardsEl.lastElementChild?.scrollIntoView({ behavior: smooth(), block: 'nearest' });
  });

  document.querySelectorAll('[data-preset]').forEach((b) =>
    b.addEventListener('click', () => {
      state.chords = T.splitProgression(b.dataset.preset);
      save();
      renderAll();
      if (player.playing) player.jump(0);
    })
  );
  $('#clear').addEventListener('click', () => {
    player.stop();
    state.chords = [];
    save();
    renderAll();
  });

  const clickBox = $('#click');
  const followBox = $('#follow');
  clickBox.checked = state.click;
  followBox.checked = state.follow;
  clickBox.addEventListener('change', () => {
    state.click = clickBox.checked;
    save();
  });
  followBox.addEventListener('change', () => {
    state.follow = followBox.checked;
    save();
  });

  // ---------- Tempo ----------

  const bpmRange = $('#bpm');
  const bpmValue = $('#bpm-value');
  function setBpm(v) {
    state.bpm = Math.max(40, Math.min(240, Math.round(v)));
    bpmRange.value = state.bpm;
    bpmValue.textContent = state.bpm;
    save();
  }
  bpmRange.addEventListener('input', () => setBpm(Number(bpmRange.value)));
  $('#slower').addEventListener('click', () => setBpm(state.bpm - 5));
  $('#faster').addEventListener('click', () => setBpm(state.bpm + 5));
  setBpm(state.bpm);

  // ---------- Player (look-ahead scheduler) ----------

  const visualQueue = [];
  let rafId = 0;
  let wakeLock = null;

  const player = {
    playing: false,
    chord: 0,
    slot: 0, // eighth-note slot inside the current chord
    nextTime: 0,
    timer: 0,

    start() {
      if (!parsed.some((p) => !p.error)) return;
      A.ensure();
      this.playing = true;
      this.chord = 0;
      this.slot = 0;
      this.count = 0; // eighth notes since play, for the drum pattern
      this.resetLine();
      this.nextTime = A.now() + 0.08;
      this.timer = setInterval(() => this.tick(), 25);
      this.tick();
      startVisuals();
      setPlayIcon();
      try {
        navigator.wakeLock?.request('screen').then((l) => (wakeLock = l), () => {});
      } catch (e) {}
    },

    stop() {
      if (!this.playing) return;
      this.playing = false;
      clearInterval(this.timer);
      visualQueue.length = 0;
      visualQueue.push({ time: 0, chord: -1, note: -1 });
      setPlayIcon();
      if (lineMode()) renderAll(); // show the first pass again
      try {
        wakeLock?.release();
      } catch (e) {}
      wakeLock = null;
    },

    // The line being played (smooth or guide tones). It continues on each repeat, so after the first pass
    // it differs from the first-pass line built in reparse().
    resetLine() {
      this.line = parsed.map((p) => p.line);
      this.end = lineEnd;
      this.passes = 0;
    },

    jump(i) {
      this.chord = i;
      this.slot = 0;
      visualQueue.length = 0;
      this.nextTime = A.now() + 0.05;
    },

    tick() {
      const ahead = A.now() + 0.12;
      while (this.nextTime < ahead) {
        const groove = DRUM_PATTERNS[state.drums];
        const eighth = 60 / state.bpm / 2;
        // Swing: the off-beat eighth moves late, towards a triplet. It flattens out at fast tempos.
        const swing = groove && groove.swing && this.count % 2 ? (eighth / 3) * Math.min(1, Math.max(0, (280 - state.bpm) / 80)) : 0;
        this.schedule(this.nextTime + swing);
        this.playDrums(this.nextTime + swing);
        this.count++;
        this.nextTime += eighth;
      }
    },

    playDrums(time) {
      const groove = DRUM_PATTERNS[state.drums];
      if (!groove) return;
      const slot = this.count % groove.length;
      for (const [at, name, gain] of groove.hits) if (at === slot) A.drum(name, time, gain);
    },

    schedule(time) {
      if (!parsed.length) return this.stop();
      if (this.chord >= parsed.length) this.chord = 0;
      const p = parsed[this.chord];
      const slots = state.beats * 2;
      const eighth = 60 / state.bpm / 2;

      if (lineMode() && this.chord === 0 && this.slot === 0 && this.passes++ > 0 && this.end) {
        // Next time round, the line carries on from where it ended.
        const next = buildLine(this.end);
        this.line = next.chords;
        this.end = next.end;
        visualQueue.push({ time, relayout: next.chords });
      }

      if (!p.error) {
        const notes = p.arp.notes;
        if (this.slot === 0 && state.mode !== 'arp') {
          const v = T.pianoVoicing(p.chord);
          const len = slots * eighth * 0.97;
          const vel = state.mode === 'both' ? 0.5 : 0.7;
          if (!bassPlays()) {
            A.note(v.bass[0], time, len, 0.85);
            A.note(v.bass[1], time, len, 0.6);
          }
          v.upper.forEach((m) => A.note(m, time + 0.012, len, vel));
        } else if (this.slot % 4 === 0 && state.mode !== 'arp' && !bassPlays()) {
          // Re-strike the bass every two beats so it keeps sounding under long chords.
          const v = T.pianoVoicing(p.chord);
          const len = Math.min(4, slots - this.slot) * eighth * 0.97;
          A.note(v.bass[0], time, len, 0.7);
          A.note(v.bass[1], time, len, 0.45);
        }
        let noteIdx = -1;
        if (state.mode !== 'chords' && lineMode()) {
          // The line's notes share the chord's beats out evenly (quarter notes for smooth,
          // two halves of the chord for guide tones).
          const line = this.line[this.chord] || [];
          const per = line.length ? Math.max(1, Math.floor(slots / line.length)) : slots;
          const q = Math.floor(this.slot / per);
          if (line[q]) {
            noteIdx = q; // stays lit while the note sounds
            if (this.slot % per === 0) A.note(line[q].concertMidi, time, per * eighth * 0.95, 0.8);
          }
        } else if (state.mode !== 'chords') {
          const pattern = arpPattern(notes.length);
          noteIdx = pattern[this.slot % pattern.length];
          A.note(notes[noteIdx].concertMidi, time, eighth * 1.5, 0.8);
        }
        visualQueue.push({ time, chord: this.chord, note: noteIdx });
      } else {
        visualQueue.push({ time, chord: this.chord, note: -1 });
      }

      if (state.click && this.slot % 2 === 0) A.click(time, this.slot === 0);

      this.slot++;
      if (this.slot >= slots || p.error) {
        this.slot = 0;
        this.chord = (this.chord + 1) % parsed.length;
      }
    },
  };

  // ---------- Drum grooves ----------
  // Hits per eighth note: [eighth within the pattern, drum, gain]. Beats fall on even eighths.
  const DRUM_PATTERNS = {
    swing: {
      length: 8,
      swing: true,
      hits: [
        // Ride "ding, ding-a ding, ding-a", hi-hat foot on 2 and 4, feathered bass drum.
        [0, 'ride', 0.75], [2, 'ride', 1], [3, 'ride', 0.55], [4, 'ride', 0.75], [6, 'ride', 1], [7, 'ride', 0.55],
        [2, 'foot', 0.9], [6, 'foot', 0.9],
        [0, 'kick', 0.25], [2, 'kick', 0.18], [4, 'kick', 0.25], [6, 'kick', 0.18],
      ],
    },
    brushes: {
      length: 8,
      swing: true,
      hits: [
        // Left hand sweeps across the head each half bar, right hand taps the swing pattern.
        [0, 'swirl', 0.9], [4, 'swirl', 0.9],
        [0, 'tap', 0.6], [2, 'slap', 0.8], [3, 'tap', 0.45], [4, 'tap', 0.6], [6, 'slap', 0.8], [7, 'tap', 0.45],
        [2, 'foot', 0.8], [6, 'foot', 0.8],
        [0, 'kick', 0.2], [4, 'kick', 0.2],
      ],
    },
    ballad: {
      length: 8,
      swing: true,
      hits: [
        // Brushes: a slow sweep on every beat, a soft slap on 2 and 4.
        [0, 'swirl', 0.8], [2, 'swirl', 0.7], [4, 'swirl', 0.8], [6, 'swirl', 0.7],
        [2, 'slap', 0.5], [6, 'slap', 0.5], [7, 'tap', 0.3],
        [2, 'foot', 0.6], [6, 'foot', 0.6],
        [0, 'kick', 0.25],
      ],
    },
    bossa: {
      length: 16, // two bars
      swing: false,
      hits: [
        ...[...Array(16).keys()].map((i) => [i, 'hat', i % 2 ? 0.4 : 0.6]),
        // Bass drum: dotted quarter + eighth, twice a bar.
        ...[0, 3, 4, 7, 8, 11, 12, 15].map((i) => [i, 'kick', i % 4 === 0 ? 0.8 : 0.5]),
        // Cross-stick: the bossa clave over two bars.
        ...[0, 3, 6, 10, 13].map((i) => [i, 'stick', 0.8]),
      ],
    },
    rock: {
      length: 8,
      swing: false,
      hits: [
        ...[...Array(8).keys()].map((i) => [i, 'hat', i % 2 ? 0.5 : 0.8]),
        [0, 'kick', 1], [4, 'kick', 0.9], [5, 'kick', 0.6],
        [2, 'snare', 1], [6, 'snare', 1],
      ],
    },
  };

  // With a bass part playing, the piano leaves the bass notes to it.
  const bassPlays = () => state.instrument === 'bass' && state.mode === 'both';

  // Up then down: 0 1 2 3 2 1 0 1 2 ...
  function arpPattern(n) {
    if (n <= 1) return [0];
    const up = [...Array(n).keys()];
    return up.concat(up.slice(1, -1).reverse());
  }

  // ---------- Visual sync ----------

  let shown = { chord: -1, note: -1 };
  function startVisuals() {
    if (rafId) return;
    const loop = () => {
      const now = A.now();
      let ev = null;
      while (visualQueue.length && visualQueue[0].time <= now) {
        ev = visualQueue.shift();
        if (ev.relayout) {
          // A new pass of the line: redraw the cards with the notes now being played.
          parsed.forEach((p, i) => (p.line = ev.relayout[i]));
          renderCards();
          shown = { chord: -1, note: -1 };
          ev = null;
        }
      }
      if (ev) showPosition(ev.chord, ev.note);
      if (player.playing || visualQueue.length) rafId = requestAnimationFrame(loop);
      else {
        rafId = 0;
        showPosition(-1, -1);
      }
    };
    rafId = requestAnimationFrame(loop);
  }

  function showPosition(chord, note) {
    if (chord !== shown.chord) {
      stripEl.querySelectorAll('.chip.now').forEach((c) => c.classList.remove('now'));
      cardsEl.querySelectorAll('.card.now').forEach((c) => c.classList.remove('now'));
      if (chord >= 0) {
        stripEl.children[chord]?.classList.add('now');
        const card = cardsEl.children[chord];
        card?.classList.add('now');
        if (card && state.follow && player.playing) card.scrollIntoView({ behavior: smooth(), block: 'nearest' });
      }
    }
    if (chord !== shown.chord || note !== shown.note) {
      cardsEl.querySelectorAll('g.n.on').forEach((g) => g.classList.remove('on'));
      if (chord >= 0 && note >= 0) cardsEl.children[chord]?.querySelector(`g.n[data-i="${note}"]`)?.classList.add('on');
    }
    shown = { chord, note };
  }

  // ---------- Play button ----------

  const playBtn = $('#play');
  function setPlayIcon() {
    playBtn.innerHTML = player.playing
      ? '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="1.5"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>';
    playBtn.setAttribute('aria-label', player.playing ? 'Stop' : 'Play');
  }
  playBtn.addEventListener('click', () => (player.playing ? player.stop() : player.start()));
  setPlayIcon();

  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && e.target === document.body) {
      e.preventDefault();
      playBtn.click();
    }
  });

  // ---------- Piano recordings ----------

  const pianoStatus = $('#piano-status');
  const STATUS_TEXT = { loading: '· loading piano…', failed: '· simple piano' };
  const showStatus = (s) => (pianoStatus.textContent = STATUS_TEXT[s] || '');
  A.onStatus(showStatus);
  A.prefetch();
  A.prefetchDrums();
  showStatus(A.status());

  renderAll();
})();
