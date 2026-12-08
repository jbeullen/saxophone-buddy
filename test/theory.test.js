const test = require('node:test');
const assert = require('node:assert');
const T = require('../theory.js');

const names = (chord, inst) => T.arpeggio(T.parseChord(chord), inst).notes.map((n) => n.name);

test('concert spellings', () => {
  assert.deepStrictEqual(names('Cmaj', 'concert'), ['C', 'E', 'G']);
  assert.deepStrictEqual(names('Cmin7b5', 'concert'), ['C', 'Eb', 'Gb', 'Bb']);
  assert.deepStrictEqual(names('Cmaj7#11', 'concert'), ['C', 'E', 'G', 'B', 'F#']);
  assert.deepStrictEqual(names('C/E', 'concert'), ['E', 'G', 'C']);
  assert.deepStrictEqual(names('Cdim7', 'concert'), ['C', 'Eb', 'Gb', 'A']);
  assert.deepStrictEqual(names('C6/9', 'concert'), ['C', 'E', 'G', 'A', 'D']);
  assert.deepStrictEqual(names('C7sus4', 'concert'), ['C', 'F', 'G', 'Bb']);
});

test('tenor and alto transposition', () => {
  assert.deepStrictEqual(names('Bb7', 'tenor'), ['C', 'E', 'G', 'Bb']);
  assert.deepStrictEqual(names('Ab', 'tenor'), ['Bb', 'D', 'F']);
  assert.deepStrictEqual(names('Cmaj7', 'alto'), ['A', 'C#', 'E', 'G#']);
  assert.strictEqual(T.arpeggio(T.parseChord('Db7'), 'alto').written.text, 'Bb7');
  assert.strictEqual(T.arpeggio(T.parseChord('C/E'), 'tenor').written.text, 'D/F#');
});

test('written notes stay in sax range', () => {
  for (const c of ['Ab13', 'B7alt', 'Gbmaj9', 'E13', 'F#m11']) {
    for (const inst of ['alto', 'tenor', 'soprano', 'bari']) {
      for (const n of T.arpeggio(T.parseChord(c), inst).notes) {
        assert.ok(n.midi >= 58 && n.midi <= 90, `${c} ${inst} ${n.name}${n.octave}`);
      }
    }
  }
});

test('rejects nonsense', () => {
  assert.ok(T.parseChord('H7').error);
  assert.ok(T.parseChord('Cxyz').error);
});

test('written notes sound at the right concert pitch', () => {
  // Written C major arpeggio on each horn; sounding pitch must be the concert chord.
  const sounds = { alto: 9, tenor: 14, soprano: 2, bari: 21 };
  for (const [inst, drop] of Object.entries(sounds)) {
    for (const n of T.arpeggio(T.parseChord('F7'), inst).notes) {
      assert.strictEqual(n.midi - n.concertMidi, drop);
      assert.ok([5, 9, 0, 3].includes(n.concertMidi % 12), `${inst} ${n.name}`);
    }
  }
});

test('chords typed in written pitch convert back to concert', () => {
  assert.strictEqual(T.toConcert('D7', 'tenor').text, 'C7');
  assert.strictEqual(T.toConcert('Am7b5', 'alto').text, 'Cm7b5');
  assert.strictEqual(T.toConcert('D/F#', 'tenor').text, 'C/E');
  assert.strictEqual(T.toConcert('G7alt', 'soprano').text, 'F7alt');
  assert.strictEqual(T.toConcert('Cmaj7', 'bari').text, 'Ebmaj7');
  assert.strictEqual(T.toConcert('Cmaj7', 'concert').text, 'Cmaj7');
  // Round trip: typed written chord shows up unchanged on the sax card.
  for (const c of ['D7', 'F#m7', 'Bbmaj7#11', 'Ebm6', 'A/C#']) {
    const concert = T.toConcert(c, 'tenor').text;
    assert.strictEqual(T.arpeggio(T.parseChord(concert), 'tenor').written.text, c);
  }
});

test('slash chords put the bass alone at the bottom of the piano voicing', () => {
  const pcs = (c) => {
    const v = T.pianoVoicing(T.parseChord(c));
    return { bass: v.bass.map((m) => m % 12), upper: v.upper.map((m) => m % 12), top: Math.max(...v.bass), low: Math.min(...v.upper) };
  };
  const e = pcs('C/E');
  const g = pcs('C/G');
  assert.deepStrictEqual(e.bass, [4, 4]);
  assert.deepStrictEqual(g.bass, [7, 7]);
  assert.ok(!e.upper.includes(4) && !g.upper.includes(7));
  assert.ok(e.low > e.top && g.low > g.top);
});

test('inversions start on the 3rd, 5th or 7th and keep ascending', () => {
  const run = (c, inv) => T.arpeggio(T.parseChord(c), 'concert', inv);
  assert.deepStrictEqual(run('Cmaj7', 1).notes.map((n) => n.name), ['E', 'G', 'B', 'C']);
  assert.deepStrictEqual(run('Cmaj7', 2).notes.map((n) => n.name), ['G', 'B', 'C', 'E']);
  assert.deepStrictEqual(run('Cmaj7', 3).notes.map((n) => n.name), ['B', 'C', 'E', 'G']);
  assert.strictEqual(run('C', 3).inversion, 2); // a triad has no 3rd inversion
  assert.strictEqual(run('C/E', 2).inversion, 0); // the slash bass decides
  for (const c of ['C13', 'Cm11', 'F7alt', 'Bb6/9']) {
    for (const inv of [1, 2, 3]) {
      const midis = run(c, inv).notes.map((n) => n.midi);
      assert.ok(midis.every((m, i) => i === 0 || m > midis[i - 1]), `${c} inversion ${inv}`);
    }
  }
});

test('smooth line connects chords by the nearest chord tone and always moves', () => {
  const prog = T.splitProgression('Dm7 G7 Cmaj7 Cmaj7 Cm7 F7 Bbmaj7 Ebmaj7 Am7b5 D7b9 Gm6 Gm6').map(T.parseChord);
  for (const inst of ['tenor', 'alto', 'concert']) {
    for (const per of [1, 2, 4, 8]) {
      let from = null;
      for (let pass = 0; pass < 3; pass++) {
        const line = T.smoothLine(prog, inst, per, from);
        const all = line.chords.flat();
        assert.strictEqual(all.length, prog.length * per);
        all.forEach((n, i) => {
          assert.ok(n.midi >= 62 && n.midi <= 86, `${inst} ${n.name}${n.octave} out of range`);
          if (i > 0) assert.notStrictEqual(n.midi, all[i - 1].midi, `${inst} repeats a note`);
          if (i > 0) assert.ok(Math.abs(n.midi - all[i - 1].midi) <= 9, `${inst} leap ${all[i - 1].name} to ${n.name}`);
        });
        from = line.end;
      }
    }
  }
  // Each note belongs to its chord.
  const line = T.smoothLine(prog, 'tenor', 4);
  line.chords.forEach((notes, i) => {
    const pcs = T.arpeggio(prog[i], 'tenor').notes.map((n) => n.midi % 12);
    for (const n of notes) assert.ok(pcs.includes(n.midi % 12));
  });
});

test('guide-tone line uses 3rds and 7ths, holds common tones and stays centred', () => {
  const prog = T.splitProgression('Dm7 G7 Cmaj7 Cmaj7').map(T.parseChord);
  // One per chord in concert: F (3 of Dm7) is held as the 7th of G7, then E (3 of Cmaj7).
  assert.deepStrictEqual(T.guideLine(prog, 'concert', 1).chords.map((c) => c.map((n) => n.name)), [['F'], ['F'], ['E'], ['E']]);
  const cycle = T.splitProgression('Cm7 F7 Bbm7 Eb7 Abm7 Db7 F#m7 B7 Em7 A7 Dm7 G7').map(T.parseChord);
  for (const inst of ['tenor', 'alto']) {
    let from = null;
    for (let pass = 0; pass < 6; pass++) {
      const line = T.guideLine(cycle, inst, 2, from);
      line.chords.forEach((notes) => {
        assert.strictEqual(notes.length, 2);
        assert.deepStrictEqual(notes.map((n) => n.deg).sort(), [3, 7]);
        for (const n of notes) assert.ok(n.midi >= 62 && n.midi <= 80, `${inst} ${n.name}${n.octave} drifted`);
      });
      from = line.end;
    }
  }
  // No 7th: the 6th stands in; sus chords use the 4th.
  const g = (c) => T.guideLine([T.parseChord(c)], 'concert', 2).chords[0].map((n) => n.label).sort();
  assert.deepStrictEqual(g('Cm6'), ['6', '♭3']);
  assert.deepStrictEqual(g('C7sus4'), ['4', '♭7']);
});

test('bass: concert names, bass-clef range, sounds an octave lower', () => {
  assert.deepStrictEqual(names('Cmaj7', 'bass'), ['C', 'E', 'G', 'B']);
  for (const sym of ['Cmaj7', 'F#m7b5', 'Bb7#9', 'E7', 'C/E', 'Abmaj7#11']) {
    for (const n of T.arpeggio(T.parseChord(sym), 'bass').notes) {
      assert.ok(n.midi >= 40 && n.midi <= 67, `${sym} ${n.display} ${n.midi}`);
      assert.strictEqual(n.concertMidi, n.midi - 12);
    }
  }
  // Cmaj7 starts on C3, the second space of the bass staff.
  assert.strictEqual(T.arpeggio(T.parseChord('Cmaj7'), 'bass').notes[0].midi, 48);
  const chords = 'Dm7 G7 Cmaj7 A7'.split(' ').map(T.parseChord);
  let from = null;
  for (let pass = 0; pass < 4; pass++) {
    const smooth = T.smoothLine(chords, 'bass', 4, from);
    for (const n of smooth.chords.flat()) assert.ok(n.midi >= 40 && n.midi <= 64);
    from = smooth.end;
  }
  for (const n of T.guideLine(chords, 'bass', 2).chords.flat()) assert.ok(n.midi >= 40 && n.midi <= 64);
});
