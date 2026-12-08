# Saxophone Buddy

A mobile-first web page that turns chord symbols into saxophone arpeggios.

- Type chords (`Cmaj`, `Cmin7b5`, `Cmaj7#11`, `C/E`, `F7alt`, `Bb13`, `C6/9`, …), one at a time or a whole progression separated by spaces, either in concert pitch (as on a lead sheet) or as written on your sax part.
- Pick your instrument: alto (E♭), tenor (B♭), soprano (B♭), baritone (E♭), concert pitch, or bass (bass clef, sounding an octave below the written note; the piano then leaves the bass notes to you).
- Each chord shows its written arpeggio on a treble staff. Every note head is a circle with its name inside (`A♭`, `F♯`), coloured by chord degree, with the degree (R, 3, ♭7, ♯11…) underneath.
- Pick an inversion: start each arpeggio on the root, 3rd, 5th or 7th. Slash chords always start on their bass note.
- Or pick "Smooth": one connected line in quarter notes through the whole progression. Each chord continues from the nearest chord tone, so changes are mostly a half or whole step, and the line turns around at a chord change near the edge of the range.
- Or pick "Guide": a guide-tone line of each chord's 3rd and 7th (the 6th or root when there is no 7th, the 4th for sus chords), two per chord, holding common tones and moving by the smallest step.
- Loop the progression on a recorded grand piano (chords, the arpeggio, or both), with tempo, beats per chord, a drum groove (swing, brushes, bossa, ballad or rock) and an optional click. Swing, brushes and ballad also swing the arpeggio's eighth notes.
- Tap a chord card to hear its arpeggio once.

No build step and no dependencies. Serve the folder with any static server:

```sh
npm start        # python3 -m http.server 8000
npm test         # chord parsing and transposition tests
```

It also works on GitHub Pages: enable Pages for the branch and open `index.html`.

## Files

- `theory.js`: chord parser, note spelling, saxophone transposition and range fitting
- `audio.js`: piano playback from the recorded samples, with a small synth as fallback while they load
- `samples/piano/`: Salamander Grand Piano recordings
- `samples/drums/`: Virtuosity Drums recordings and FluidR3_GM brush samples

## Credits

Piano: [Salamander Grand Piano](https://github.com/Tonejs/audio) by Alexander Holm, CC BY 3.0.

Drums: [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums) by Versilian Studios, played by Austin McMahon, CC0 1.0.
Brushes: rendered from the FluidR3_GM soundfont (brush kit), Copyright (c) 2000-2002 Frank Wen, MIT License.
- `app.js`: UI, staff drawing and the playback scheduler
