/**
 * CINEMA POLISH GATE — the laws behind the finished theatre.
 *
 * Run: bun scripts/cinema-polish-tests.ts
 *
 * The user's three notes on the finished player, pinned as laws:
 *
 *   A. STREAM LAW  — real audio drives captions; the silent fallback uses
 *      the authored documentary duration rather than rushing a paragraph
 *   B. SYNC LAW    — the narrator is the clock: word k appears when the
 *      audio element reaches it (real currentTime/duration), pauses freeze
 *      the caption, resumed lines re-stream, a finished voice completes it
 *   C. PICTURE LAW — captions float over the diagram, word by word. One
 *      compact story rail owns progress and transport without colliding
 *      with the drawing chrome.
 *   D. CHROME LAW  — auxiliary controls soften on idle, while pause and
 *      stop remain discoverable throughout playback.
 *   E. PANEL LAW   — starting a tour collapses the side panel on every
 *      surface; the user's toggle still works mid-tour
 *   F. GUIDE LAW   — Orion's identity is a system, not a label: the Belt
 *      (three stars) nameplate rides every caption, widens to YOUR GUIDE
 *      on his introduction stop, and his name recurs at every launch point
 *   G. WIRING      — all four tour surfaces carry the cinema system, and
 *      the caption renders the SYNCED stream (not the whole stop text)
 *   H. FIX PACK A  — the music bed is a VOLUME (not a switch), the camera
 *      BREATHES between stops (pull back → dwell → dive, overview stops
 *      wide), fit is a flight not a cut, and the hero voice card is a
 *      fixed-dark player whose waveform is the REAL voice
 */

import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { dwellFor, streamFor } from '../src/lib/ui/tourDirector';
import { captionWordCountAtProgress } from '../src/lib/ui/useSyncedCaption';

let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(name: string, cond: boolean, detail = '') {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    failures.push(`${name} ${detail}`);
    console.log(`  ✗ ${name}  ${detail}`);
  }
}

const src = (...p: string[]) => readFileSync(join(__dirname, '..', 'src', ...p), 'utf8');

// ---------------------------------------------------------------------------
console.log('\nA. STREAM LAW (the estimate is calibrated to the real voice)');
// ---------------------------------------------------------------------------
{
  const w = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(' ');

  check('voice estimate: ~600 ms per word (20 words → 12000 ms)', streamFor(w(20), { voice: true }) === 12000);
  check('voice estimate: short captions get a floor (2 words → 1600 ms)', streamFor(w(2), { voice: true }) === 1600);
  check('voice estimate: long captions get a ceiling (60 words → 20000 ms)', streamFor(w(60), { voice: true }) === 20000);
  check('voice estimate: single word is a beat, not a flash (→ 600 ms)', streamFor('one', { voice: true }) === 600);

  // Google is the dedicated provider; ZAI remains a calibrated fallback.
  const tts = src('app', 'api', 'tts', 'route.ts');
  const google = src('lib', 'audio', 'providers', 'google.ts');
  check('the dedicated Google speech provider is available', /gemini-3\.8-flash-tts/.test(google));
  check('the ZAI fallback is calibrated to documentary pace', /speed: 1\.5/.test(tts));
  check('the estimate is the fallback, not the law (sync law owns the reveal)', /progress is[\s\S]*?unreadable/.test(src('lib', 'ui', 'tourDirector.ts')));

  // voice off: the reveal is 60% of the reading dwell — readable as it grows,
  // with the remaining 40% to finish reading before auto-advance
  const law = (n: number) => Math.min(9000, Math.max(1200, dwellFor(w(n)) * 0.6));
  check('voice off: 10 words → 60% of dwell (3180 ms)', streamFor(w(10), { voice: false }) === 3180 && law(10) === 3180);
  check('voice off: 2 words → 60% of the dwell floor (1884 ms)', streamFor(w(2), { voice: false }) === law(2) && law(2) === 1884);
  check('voice off: 50 words → 60% of the clamped dwell (8400 ms)', streamFor(w(50), { voice: false }) === law(50) && law(50) === 8400);

  // relationships: the spoken estimate is gentler than silent reading pace
  const t = w(24);
  const sv = streamFor(t, { voice: true });
  const sr = streamFor(t, { voice: false });
  check('voice pace is gentler than reading pace (24 words)', sv > sr);
  check('silent reveal finishes with reading time to spare (≤ 60% of dwell)', sr <= dwellFor(t) * 0.6 + 1e-9);

  // streaming text never prints the whole paragraph in one go (≥ 2 beats)
  const beats = (ms: number) => ms / 600 >= 2;
  check('a 10-word voice caption is at least 2 reveal beats (never instant)', beats(streamFor(w(10), { voice: true })));
}

// ---------------------------------------------------------------------------
console.log('\nB. SYNC LAW (the narrator is the clock)');
// ---------------------------------------------------------------------------
{
  const narr = src('lib', 'audio', 'narration.ts');
  const sync = src('lib', 'ui', 'useSyncedCaption.ts');
  const dir = src('lib', 'ui', 'tourDirector.ts');

  // the narrator exposes REAL playback, not just state
  check('narrator exposes the script it is on (scriptOn)', /scriptOn\(\)/.test(narr));
  check('scriptOn covers loading AND speaking (caption waits for the voice)', /'loading' \|\| this\.state === 'speaking'/.test(narr));
  check('narrator exposes real playback progress', /progress\(\)/.test(narr));
  check('progress is currentTime / duration, guarded', /el\.currentTime \/ d/.test(narr) && /!Number\.isFinite\(d\) \|\| d <= 0/.test(narr));
  check('progress only exists while speaking', /this\.state !== 'speaking'\) return null/.test(narr));

  // Captions are a view of the director's position, including seeks and pauses.
  check('the caption has no private playback clock', !/narrator\./.test(sync) && !/requestAnimationFrame/.test(sync));
  check('the title occupies the spoken lead-in', captionWordCountAtProgress('Title', 'one two', 0.2) === 0);
  check('spoken expansion weights the reveal', captionWordCountAtProgress('Title', 'V-103 flows', 0.5) === 1);
  check('backward seeks rewind the caption', captionWordCountAtProgress('Title', 'one two', 0.8) === 2 && captionWordCountAtProgress('Title', 'one two', 0.2) === 0);
  check('the last word appears at terminal progress', captionWordCountAtProgress('Title', 'one two', 1) === 2);
  check('the director freezes progress while paused', /pace !== 'guided' \|\| !playing\) return/.test(dir));
  check('terminal completion has one guard', /completionArmedRef/.test(dir));
  check('reduced motion shows the whole caption at once', /prefers-reduced-motion/.test(sync));

  // the auto-advance gives the viewer a breath now that the caption
  // completes WITH the voice (not seconds before it)
  check('auto-advance breathes 0.9 s after the voice finishes', /setTimeout\(advance, 900\)/.test(dir));

  // the old fixed-pace hook is gone — no parallel caption laws
  check('the old fixed-pace hook is retired', !existsSync(join(__dirname, '..', 'src', 'lib', 'ui', 'useStreamedText.ts')));
}

// ---------------------------------------------------------------------------
console.log('\nC. FLOATING SUBTITLE LAW (the picture stays visible)');
// ---------------------------------------------------------------------------
{
  const cinema = src('components', 'learn', 'CinemaBar.tsx');

  check('the player sits at the bottom of the stage (absolute inset-x-0 bottom-0)', /absolute inset-x-0 bottom-0/.test(cinema));
  check('the subtitle clears the shared story rail', /bottom-\[var\(--tour-caption-bottom\)\]/.test(cinema));
  check('the subtitle keeps readable theme-independent contrast', /SUBTITLE_INK/.test(cinema) && /textShadow/.test(cinema));
  check('the subtitle remains unboxed above a compact control rail', !/max-w-\[880px\]/.test(cinema) && /max-w-\[720px\]/.test(cinema));
  check('progress is a compact chapter dock, not a continuous bar', /Story stops/.test(cinema) && /tour\.steps\.map/.test(cinema) && !/Walkthrough progress/.test(cinema));

  check('one story rail owns progress and transport', /data-story-rail/.test(cinema));
  check('the stop count is rendered once', (cinema.match(/STOP \{/g) ?? []).length === 1);
  check('the duplicated guided/roam badge is gone', !/>GUIDED</.test(cinema) && !/>ROAM</.test(cinema));
  check('the active chapter uses radial beat progress', /conic-gradient/.test(cinema));
  check('rewind ten is persistent', cinema.indexOf('Rewind 10 seconds') >= 0 && cinema.indexOf('Rewind 10 seconds') < cinema.indexOf('data-aux-controls'));
  check('forward ten is persistent', cinema.indexOf('Forward 10 seconds') >= 0 && cinema.indexOf('Forward 10 seconds') < cinema.indexOf('data-aux-controls'));
  check('persistent transport order is rewind, pause, forward, stop',
    cinema.indexOf('Rewind 10 seconds') < cinema.indexOf('Pause — explore freely') &&
    cinema.indexOf('Pause — explore freely') < cinema.indexOf('Forward 10 seconds') &&
    cinema.indexOf('Forward 10 seconds') < cinema.indexOf('End tour'));
  check('seek controls call the director with exact ten-second deltas',
    /director\.seekBy\(-10\)/.test(cinema) && /director\.seekBy\(10\)/.test(cinema));

  // the visual order is subtitle, then one integrated story rail
  const captionAt = cinema.indexOf('Subtitles live on the picture');
  const timelineAt = cinema.indexOf('Story stops');
  const pauseAt = cinema.indexOf('Pause — explore freely');
  check('the floating caption leads the story rail', captionAt !== -1 && captionAt < timelineAt);
  check('pause belongs to the same rail as progress', pauseAt !== -1 && pauseAt > timelineAt);
}

// ---------------------------------------------------------------------------
console.log('\nD. CHROME LAW (the YouTube rule: idle hides, activity wakes)');
// ---------------------------------------------------------------------------
{
  const cinema = src('components', 'learn', 'CinemaBar.tsx');

  check('idle beat is 2.8 s (CHROME_HIDE_MS = 2800)', /CHROME_HIDE_MS = 2800/.test(cinema));
  check('activity anywhere wakes the chrome (window listeners)', /window\.addEventListener\(e, wake/.test(cinema));

  // every input channel a viewer has must count as activity
  for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) {
    check(`wakes on ${ev}`, new RegExp(`'${ev}'`).test(cinema));
  }

  check('idle only softens auxiliary controls', /data-aux-controls/.test(cinema) && /chromeHidden \? 0/.test(cinema));
  check('pause remains present outside the auxiliary control cluster', cinema.indexOf('Pause — explore freely') < cinema.indexOf('data-aux-controls'));
  check('stop remains present outside the auxiliary control cluster', cinema.indexOf('End tour') < cinema.indexOf('data-aux-controls'));
  check('hovering the bar keeps the chrome up', /!hovering/.test(cinema));
  check('keyboard focus inside the bar keeps the chrome up', /!focusWithin/.test(cinema));
  check('only GUIDED playback hides chrome (paused/roam always shows)', /guided && idle/.test(cinema));
  check('the fade respects reduced motion', /motion-reduce:transition-none/.test(cinema));

  // what stays on screen when the chrome rests
  check('the caption stays when auxiliary controls soften', /bottom-\[var\(--tour-caption-bottom\)\]/.test(cinema));
  check('the chapter dock stays visible', /aria-label="Story stops"/.test(cinema));
  check('voice status stays visible beside the chapter dock (warming the voice…)', /warming the voice/.test(cinema));

  const canvas = src('components', 'flowsheet', 'Canvas.tsx');
  const workspace = src('components', 'workspace', 'Workspace.tsx');
  check('the flowsheet exposes a cinematic safe-zone mode', /cinematic\?: boolean/.test(canvas));
  check('the process legend yields while a tour is active', /cinematic \? 'opacity-0/.test(canvas));
  check('zoom controls lift clear of mobile captions and retain desktop placement',
    /cinematic \? 'bottom-\[180px\] sm:bottom-\[72px\]/.test(canvas));
  check('the reference workspace activates the safe zone', /cinematic=\{director\.tour !== null\}/.test(workspace));
  check('documentary playback hides the ordinary flow layer', /active=\{documentarySeconds === null && flowOn\}/.test(canvas));
  check('documentary playback hides the ordinary flow control', /\{!cinematic && \(/.test(canvas));
  check('documentary clicks pause at the selected unit instead of entering roam mode',
    /director\.pauseAt\(f\)/.test(workspace) && !/director\.roamTo\(f\)/.test(workspace));
}

// ---------------------------------------------------------------------------
console.log('\nE. PANEL LAW (tours take the width; the user keeps the toggle)');
// ---------------------------------------------------------------------------
{
  const hook = src('lib', 'ui', 'useCinemaPanel.ts');
  const flash = src('components', 'flash', 'FlashWorkspace.tsx');
  const dist = src('components', 'distillation', 'DistillationWorkspace.tsx');
  const ref = src('components', 'workspace', 'Workspace.tsx');
  const plant = src('app', 'plant', 'p', '[id]', 'page.tsx');

  check('the law is derived state (showPanel = touring ? pinned : panelOpen)', /touring \? pinned : panelOpen/.test(hook));
  check('a fresh tour starts collapsed (pin resets on tour start)', /if \(touring\) setPinned\(false\)/.test(hook));
  check('the toggle works mid-tour (flips the pin)', /if \(touring\) setPinned\(\(p\) => !p\)/.test(hook));

  for (const [name, s] of [
    ['reference', ref],
    ['flash', flash],
    ['distillation', dist],
    ['saved plant', plant],
  ] as const) {
    check(`${name}: mounts the cinema panel law`, /useCinemaPanel\(/.test(s));
    check(`${name}: tours never force the panel open`, !/setPanelOpen\(true\)/.test(s) && !/openPanel\(true\);\s*\n\s*director\.start/.test(s));
    check(`${name}: the panel toggle still exists`, /togglePanel/.test(s));
  }

  // the saved plant page never had a toggle — it does now
  check('saved plant: the panel is conditional on showPanel', /\{showPanel && \(/.test(plant));
  check('saved plant: header carries the PanelRight toggle', /<PanelRight size=\{15\} \/>/.test(plant));
}

// ---------------------------------------------------------------------------
console.log('\nF. GUIDE LAW (Orion sticks — a mark, not a label)');
// ---------------------------------------------------------------------------
{
  const mark = src('components', 'learn', 'OrionMark.tsx');
  const cinema = src('components', 'learn', 'CinemaBar.tsx');
  const index = src('components', 'learn', 'TourIndex.tsx');

  // the Belt — three stars, one mark, zero animation
  check('the Belt is three stars (Alnitak, Alnilam, Mintaka)', (mark.match(/star\(/g) ?? []).length >= 3);
  check('the nameplate is a neutral action surface (white-in-light / charcoal-in-dark — no brand color)', /background: C\.accent, borderColor: C\.accentLine/.test(mark));
  check('the name reads on the plate (onAccent ink on the action surface)', /ORION\{guide \? ' · YOUR GUIDE' : ''\}/.test(mark));

  // the plate rides every caption, and widens on his introduction stop
  check('the bar mounts the nameplate', /<OrionPlate guide=\{firstStop\} \/>/.test(cinema));
  check('the introduction stop is stop 1 (where the voice says his name)', /stop\.source === 'stop' && stop\.idx === 0/.test(cinema));

  // the identity travels: the panel header carries the Belt
  check('the tour index header reads ORION ON TOUR', /ORION ON TOUR/.test(index));
  check('the tour index carries the Belt mark (neutral ink — no green in chrome)', /<Belt color=\{C\.inkSoft\}/.test(index));

  // and every launch point says his name
  const tutor = src('components', 'workspace', 'TutorPanel.tsx');
  const flash = src('components', 'flash', 'FlashWorkspace.tsx');
  const dist = src('components', 'distillation', 'DistillationWorkspace.tsx');
  const plant = src('app', 'plant', 'p', '[id]', 'page.tsx');
  check('reference launch copy names Orion (narrated by Orion)', /narrated by Orion/.test(tutor));
  check('flash launch copy names Orion (walkthrough with Orion)', /walkthrough with Orion/.test(flash));
  check('distillation launch copy names Orion', /walkthrough with Orion/.test(dist));
  check('saved-plant launch copy names Orion (Orion flies the camera)', /Orion flies the camera/.test(plant));
}

// ---------------------------------------------------------------------------
console.log('\nG. WIRING (the synced caption streams on every surface)');
// ---------------------------------------------------------------------------
{
  const cinema = src('components', 'learn', 'CinemaBar.tsx');

  check('CinemaBar renders the SYNCED text, not the stop text', /\{shown\}/.test(cinema) && !/\{stop\.text\}/.test(cinema));
  check('the caret rides the tail while streaming', /streaming &&/.test(cinema) && /caret/.test(cinema));
  check('the caption consumes director beat progress', /useSyncedCaption\(\s*stop,\s*director\.beatProgress/.test(cinema));
  check('caption cues replace and stream instead of accumulating as a paragraph', /captionTextAtWord/.test(src('lib', 'ui', 'useSyncedCaption.ts')));

  // globals: the caret blink joins the reduced-motion opt-outs
  const css = src('app', 'globals.css');
  const reducedBlock = css.match(/@media \(prefers-reduced-motion: reduce\) \{[^}]*\.bd-unit-in[^}]*\}/);
  check('the caret blink is disabled under reduced motion', !!reducedBlock && /\.caret/.test(reducedBlock[0]));
}

// ---------------------------------------------------------------------------
console.log('\nH. FIX PACK A (music level · breathing camera · the hero player)');
// ---------------------------------------------------------------------------
{
  const audio = src('lib', 'audio', 'tourAudio.ts');
  const music = src('lib', 'audio', 'music.ts');
  const narr = src('lib', 'audio', 'narration.ts');
  const dir = src('lib', 'ui', 'tourDirector.ts');
  const units = src('lib', 'content', 'units.ts');
  const tour = src('lib', 'projects', 'tour.ts');
  const build = src('components', 'builder', 'BuildCanvas.tsx');
  const fcanvas = src('components', 'flowsheet', 'Canvas.tsx');
  const hero = src('components', 'home', 'MeetOrion.tsx');

  // the bed is a VOLUME, not a switch
  check('prefs carry a music level 0..1 (the old boolean migrates)', /musicLevel/.test(audio) && /p\.music === false/.test(audio));
  check('level 0 IS off — the bed effect keys on the derived boolean', /const musicOn = prefs\.musicLevel > 0/.test(audio));
  check('dragging the level never restarts the bed (separate effects)', /\}, \[active, musicOn\]\);/.test(audio) && /\}, \[prefs\.musicLevel, musicIntensity\]\);/.test(audio));
  check('pause stops the music bed with guided playback', /shouldRunTourAudio\(tour !== null, pace, playing\)/.test(dir));
  check('TourMusic.setLevel ramps the master gain smoothly', /setLevel\(v: number\)/.test(music) && /linearRampToValueAtTime\(Math\.max\(lv, 0\.0001\)/.test(music));
  check('ducking stays proportional (the duck node sits before the level)', /this\.duck\.connect\(this\.out\)/.test(music));

  // the breathing camera
  check("TourStep framing: 'fit' stops hold the whole sheet", /framing\?: 'unit' \| 'fit'/.test(units));
  check('the director breathes: pull back → dwell → dive', /PULL_MS/.test(dir) && /DWELL_MS/.test(dir) && /BREATH_MS/.test(dir));
  check('user actions cancel pending camera phases (the user owns the camera)', /clearCamPhase/.test(dir));
  check('wide stops skip the pull-back — a breath, then the dive', /s\.framing === 'fit'/.test(dir));
  check('auto-tours open wide (overview) and land wide (outro)', /framing: 'fit'/.test(tour));
  check('safeTour forces open-wide/land-wide on AI tours too', /steps\[0\]\.framing = 'fit'/.test(tour) && /steps\[steps\.length - 1\]\.framing = 'fit'/.test(tour));
  check('BuildCanvas.fit is a flight, not a cut (shared tween)', /tweenView\(viewRef\.current, to/.test(build));
  check('FlowsheetCanvas.fit is a flight, not a cut (eased rAF)',
    /cameraEase\(t, t0, 560\)/.test(fcanvas) && /from\.w \+ \(target\.w - from\.w\) \* e/.test(fcanvas));

  // the narrator's voice can be SEEN
  check('narrator.amplitude() exposes the live loudness (0..1)', /amplitude\(\): number \| null/.test(narr));
  check('amplitude only exists while the voice is speaking', /this\.state !== 'speaking' \|\| !this\.analyser/.test(narr));
  check('the analyser is wired only when the context can run (else native playback)', /ctx\.state !== 'running'/.test(narr) && /analyserDead/.test(narr));

  // the hero voice card is a FIXED-SKIN player object (dark skin on dark
  // pages, bone skin on light pages) with the real ribbon
  check('the hero card is a fixed-skin player object (P_DARK near-black + P_LIGHT bone)', /const P_DARK = \{/.test(hero) && /#0B0B0D/.test(hero) && /const P_LIGHT = \{/.test(hero) && /#FCFCFA/.test(hero));
  check('the skin follows the page theme (dark class observer)', /usePlayerSkin/.test(hero) && /classList\.contains\('dark'\)/.test(hero));
  check('the hero waveform is driven by the REAL voice amplitude', /narrator\.amplitude\(\)/.test(hero));
  check('no caption streaming in the hero — the player is the demo', !/useSyncedCaption/.test(hero));
  check('the hero transport: nameplate + play/pause + replay + volume + space', /ORION · YOUR GUIDE/.test(hero) && /· space/.test(hero) && /vc-btn--primary/.test(hero));
}

// ---------------------------------------------------------------------------
console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.log('\nFAILURES:');
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
