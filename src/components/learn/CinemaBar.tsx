'use client';

/**
 * CinemaBar — the one caption system for the Learn mode.
 *
 * A floating subtitle track and a shallow control layer carry the tour. It
 * renders for BOTH paces —
 *
 *   GUIDED: the camera flies stop to stop, the caption STREAMS in word by
 *           word AS THE VOICE SPEAKS IT (real playback progress, not an
 *           estimate), and the tour advances itself when the voice
 *           finishes; ⏸ drops into free roam.
 *   ROAM:   the card shows whatever the user clicked (authored stop or
 *           synthesized caption); the primary action becomes RESUME, and
 *           an optional ↺ narrates the card on demand.
 *
 * Four laws shape the experience:
 *
 *   1. THE SYNC LAW — the narrator is the clock. useSyncedCaption maps
 *      word k onto the audio element's actual currentTime/duration, so
 *      captions can never outrun the voice; pausing freezes them where
 *      the voice cut, and a resumed line re-streams as it is re-read.
 *   2. THE PICTURE LAW — captions float directly over the flowsheet and
 *      reveal one cue at a time. A single full-width timeline carries the
 *      video rhythm below them, without a competing player window.
 *   3. THE YOUTUBE LAW — the transport row fades and collapses after a
 *      few idle seconds; any pointer move, key, wheel, or touch brings it
 *      back instantly. Hovering or focusing the bar keeps it up; pausing
 *      keeps it up. The caption and the progress dots always stay.
 *   4. THE GUIDE LAW — Orion's nameplate (the Belt: three stars in his
 *      ammonia green) rides the controls; on the first stop, where his
 *      voice introduces him, the plate reads ORION · YOUR GUIDE.
 */

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { MessageCircle, Pause, Play, RotateCcw, RotateCw, Send, SkipBack, SkipForward, Volume1, Volume2, VolumeX, X } from 'lucide-react';
import { C } from '@/lib/design/tokens';
import type { TourDirector } from '@/lib/ui/tourDirector';
import { useSyncedCaption } from '@/lib/ui/useSyncedCaption';
import { OrionPlate } from '@/components/learn/OrionMark';
import { isNarrativeBeat } from '@/lib/narrative/types';

/** idle time before the transport row vanishes — YouTube's beat */
const CHROME_HIDE_MS = 2800;
/** Captions must never inherit the diagram or theme ink. */
const SUBTITLE_INK = '#FFF9E6';

/** the music bed's volume — a CONTROL, not just a switch. Click opens the
 *  level popover; the icon reads the level (muted / low / full); dragging
 *  rides a smooth ramp on the running bed, zero stops it, and the choice
 *  persists like every other audio pref. The open state is LIFTED so the
 *  bar can yield the keyboard-hint line under the popover. */
function MusicLevel({
  audio,
  open,
  setOpen,
}: {
  audio: TourDirector['audio'];
  open: boolean;
  setOpen: (v: boolean) => void;
}) {
  const popRef = useRef<HTMLDivElement>(null);
  const level = audio.prefs.musicLevel;

  // click-outside and Escape close the popover
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pct = Math.round(level * 100);
  return (
    <div className="relative" ref={popRef}>
      <CtrlBtn
        label={level === 0 ? 'Music muted — open the level control' : `Music level ${pct}%`}
        onClick={() => setOpen(!open)}
        on={level > 0}
      >
        {level === 0 ? (
          <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
        ) : level < 0.5 ? (
          <Volume1 className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </CtrlBtn>
      {open && (
        <div
          className="glass-strong absolute bottom-full right-0 z-40 mb-2 w-40 rounded-[14px] p-2.5"
          role="group"
          aria-label="Music volume"
        >
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={pct}
            onChange={(e) => audio.setMusicLevel(Number(e.target.value) / 100)}
            className="vc-range w-full"
            aria-label="Music volume"
          />
          <div
            className="mt-1 flex items-center justify-between font-mono text-[9px] font-bold tracking-[0.1em]"
            style={{ color: C.inkFaint }}
          >
            <span>MUSIC</span>
            <span>{level === 0 ? 'MUTED' : `${pct}%`}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function CtrlBtn({
  label,
  onClick,
  on,
  dim,
  children,
  primary,
  disabled,
}: {
  label: string;
  onClick: () => void;
  on?: boolean;
  dim?: boolean;
  children: React.ReactNode;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="hover-band flex items-center justify-center rounded-lg border transition-colors disabled:opacity-35"
      style={{
        height: primary ? 30 : 28,
        width: primary ? undefined : 28,
        paddingLeft: primary ? 12 : undefined,
        paddingRight: primary ? 12 : undefined,
        borderColor: primary ? C.accentLine : C.bandLine,
        background: primary ? C.accent : 'transparent',
        color: primary ? C.onAccent : on ? C.ink : dim ? C.inkFaint : C.inkSoft,
        fontSize: primary ? 11.5 : undefined,
        fontWeight: primary ? 700 : undefined,
        letterSpacing: primary ? '0.04em' : undefined,
      }}
    >
      {children}
    </button>
  );
}

export function CinemaBar({ director }: { director: TourDirector }) {
  const { tour, idx, pace, playing, stop, audio } = director;
  const touring = tour !== null;

  // ---- the YouTube law: chrome hides on idle, wakes on any activity ------
  const [idle, setIdle] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  // the music popover's open state — lifted so the hint line can yield to it
  const [volOpen, setVolOpen] = useState(false);
  const [askText, setAskText] = useState('');
  const [askOpen, setAskOpen] = useState(false);

  useEffect(() => {
    let t: number | null = null;
    const arm = () => {
      if (t != null) window.clearTimeout(t);
      t = window.setTimeout(() => setIdle(true), CHROME_HIDE_MS);
    };
    const wake = () => {
      setIdle(false);
      arm(); // harmless between tours: hidden requires `touring`
    };
    // activity anywhere on the stage counts, exactly like a video player.
    // Listeners live for the component's whole life — so the very click (or
    // key) that starts a tour always wakes the chrome BEFORE the tour does.
    const evs = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    for (const e of evs) window.addEventListener(e, wake, { passive: true });
    if (touring) arm(); // the tour just started — show the controls, let them rest
    return () => {
      if (t != null) window.clearTimeout(t);
      for (const e of evs) window.removeEventListener(e, wake);
    };
  }, [touring]);

  const guided = pace === 'guided' && playing;
  const beat = isNarrativeBeat(tour?.steps[idx]) ? tour.steps[idx] : null;
  const canAsk = beat !== null;
  const last = tour ? idx === tour.steps.length - 1 : false;
  const speaking = audio.narration === 'speaking';
  const status =
    audio.narration === 'loading'
      ? 'warming the voice…'
      : audio.narration === 'blocked'
        ? 'tap ↺ to start the voice-over'
        : audio.narration === 'error'
          ? 'narration unavailable right now'
          : '';

  // paused or roaming → the chrome stays (like any player paused)
  const chromeHidden = touring && guided && idle && !hovering && !focusWithin;

  // ---- the sync law: words arrive as the voice says them -----------------
  // (hooks run unconditionally — the bar may appear mid-life at any stop)
  const caption = useSyncedCaption(stop, director.beatProgress);
  const staticCaption = stop?.source !== 'stop' || !beat || director.authoredRoam;
  const shown = staticCaption ? stop?.text ?? '' : caption.shown;
  const streaming = !staticCaption && caption.streaming;
  const submitQuestion = (event: FormEvent) => {
    event.preventDefault();
    const question = askText.trim();
    if (question.length < 3 || director.question.status === 'asking') return;
    void director.askQuestion(question);
    setAskText('');
  };

  if (!tour || !stop) return null;
  // the first stop is Orion's introduction — the voice says his name there,
  // so the nameplate says it too
  const firstStop = stop.source === 'stop' && stop.idx === 0;

  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-0 z-30"
      style={{ '--tour-caption-bottom': '76px' } as CSSProperties}
    >
      {/* Subtitles live on the picture. The controls are deliberately a
          separate, shallow layer so the plant stays the main character. */}
      <div
        className="absolute inset-x-0 bottom-[var(--tour-caption-bottom)] flex justify-center px-5 text-center"
        aria-live="polite"
      >
        <div key={`${stop.ref.type}:${stop.ref.id}:${stop.source}:${stop.idx ?? 's'}`} className="max-w-[720px]">
          <div
            className="text-[9px] font-bold uppercase tracking-[0.14em]"
            style={{ color: SUBTITLE_INK, textShadow: '0 2px 10px rgba(0,0,0,0.98)' }}
          >
            {stop.title}
          </div>
          <p
            className="mt-0.5 min-h-[1.55em] text-[15px] font-semibold leading-snug sm:text-[17px]"
            style={{ color: SUBTITLE_INK, textShadow: '0 2px 14px rgba(0,0,0,0.98)' }}
          >
            {shown}
            {streaming && shown && (
              <span
                className="caret ml-0.5 inline-block h-[15px] w-[5px] align-[-2px]"
                style={{ background: SUBTITLE_INK }}
                aria-hidden="true"
              />
            )}
          </p>
        </div>
      </div>

      <div
        className="pointer-events-auto relative px-2 pb-2 sm:px-4 sm:pb-3"
        role="region"
        aria-label={`Guided tour — stop ${idx + 1} of ${tour.steps.length}`}
        onPointerEnter={() => setHovering(true)}
        onPointerLeave={() => setHovering(false)}
        onFocusCapture={() => setFocusWithin(true)}
        onBlurCapture={() => setFocusWithin(false)}
      >
        {canAsk && askOpen && (
          <form
            onSubmit={submitQuestion}
            className="glass-strong absolute bottom-[52px] right-2 z-40 w-[min(360px,calc(100vw-1rem))] rounded-[16px] p-2 sm:right-4"
          >
            <div className="flex h-9 items-center gap-2 rounded-md border px-2" style={{ borderColor: C.bandLine, background: C.canvas }}>
              <MessageCircle className="h-3.5 w-3.5 shrink-0" style={{ color: C.inkFaint }} aria-hidden="true" />
              <input
                value={askText}
                onChange={(event) => setAskText(event.target.value)}
                disabled={director.question.status === 'asking'}
                placeholder={director.question.status === 'asking' ? 'Orion is tracing that through the plant…' : 'Ask Orion about this moment'}
                aria-label="Ask Orion about the current plant"
                className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:opacity-70 disabled:cursor-wait"
                style={{ color: C.ink }}
                maxLength={500}
                autoFocus
              />
              <button type="submit" disabled={askText.trim().length < 3 || director.question.status === 'asking'} aria-label="Ask Orion" title="Ask Orion" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border disabled:opacity-30" style={{ background: C.accent, color: C.onAccent, borderColor: C.accentLine }}>
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            {director.question.status === 'error' && <p className="mt-1 text-[10.5px]" role="status" style={{ color: C.warn }}>{director.question.message}</p>}
          </form>
        )}

        {/* One story rail owns progress and transport. The diagram chrome
            yields this safe zone, so no independent bottom layers collide. */}
        <div
          data-story-rail
          className="glass-strong relative mx-auto flex min-h-10 max-w-[980px] items-center gap-2 rounded-[16px] px-2.5 py-1.5"
        >
          <div className="hidden shrink-0 sm:block">
            <OrionPlate guide={firstStop} />
          </div>

          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="shrink-0 font-mono text-[9px] font-bold tracking-[0.13em]" style={{ color: C.inkFaint }}>
              STOP {String(idx + 1).padStart(2, '0')} / {String(tour.steps.length).padStart(2, '0')}
            </span>
            <div className="flex items-center gap-1" role="group" aria-label="Story stops">
              {tour.steps.map((step, stepIndex) => (
                <button
                  key={`${stepIndex}:${step.title}`}
                  type="button"
                  aria-label={`Go to stop ${stepIndex + 1}: ${step.title}`}
                  title={`${stepIndex + 1}. ${step.title}`}
                  onClick={() => director.jump(stepIndex)}
                  className="flex h-2.5 w-2.5 shrink-0 items-center justify-center rounded-full transition-colors"
                  style={{
                    background: stepIndex === idx
                      ? `conic-gradient(${C.gas} ${Math.round(director.beatProgress * 360)}deg, ${C.bandLine} 0deg)`
                      : stepIndex < idx
                        ? C.inkSoft
                        : C.bandLine,
                  }}
                >
                  <span className="h-1 w-1 rounded-full" style={{ background: stepIndex === idx ? C.paper : C.canvas }} />
                </button>
              ))}
            </div>
          </div>

          {/* Pause and stop are safety controls: they never disappear. */}
          <div className="flex shrink-0 items-center gap-1">
            <CtrlBtn label="Rewind 10 seconds" onClick={() => director.seekBy(-10)}>
              <span className="relative">
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="absolute -bottom-1 -right-1 font-mono text-[7px] font-bold leading-none" aria-hidden="true">10</span>
              </span>
            </CtrlBtn>
            {guided ? (
              <CtrlBtn label="Pause — explore freely" onClick={director.pause}>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              </CtrlBtn>
            ) : (
              <CtrlBtn label="Resume the guided tour" onClick={director.resume} primary>
                <Play className="h-3 w-3" aria-hidden="true" />
                <span className="ml-1 hidden sm:inline">RESUME</span>
              </CtrlBtn>
            )}
            <CtrlBtn label="Forward 10 seconds" onClick={() => director.seekBy(10)}>
              <span className="relative">
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="absolute -bottom-1 -right-1 font-mono text-[7px] font-bold leading-none" aria-hidden="true">10</span>
              </span>
            </CtrlBtn>
            <CtrlBtn label="End tour" onClick={director.end}>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </CtrlBtn>
            {speaking && <span className="bd-pulse h-1.5 w-1.5 rounded-full" style={{ background: C.gas }} aria-hidden="true" />}
          </div>

          <div
            data-aux-controls
            className="hidden shrink-0 items-center gap-1 transition-opacity duration-300 motion-reduce:transition-none sm:flex"
            style={{ opacity: chromeHidden ? 0 : 1, pointerEvents: chromeHidden ? 'none' : 'auto' }}
            aria-hidden={chromeHidden}
          >
            <CtrlBtn label="Previous stop" onClick={director.prev} disabled={stop.source === 'stop' && idx === 0}>
              <SkipBack className="h-3.5 w-3.5" aria-hidden="true" />
            </CtrlBtn>
            <CtrlBtn label={last ? 'Finish the tour' : 'Next stop'} onClick={director.next} disabled={stop.source === 'stop' && last}>
              <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
            </CtrlBtn>
            <span className="mx-0.5 h-5 w-px" style={{ background: C.bandLine }} aria-hidden="true" />
            <CtrlBtn
              label={audio.prefs.voice ? 'Narration on — turn off narration only' : 'Narration off — turn narration on'}
              onClick={audio.toggleVoice}
              on={audio.prefs.voice}
            >
              {audio.prefs.voice ? <Volume2 className="h-3.5 w-3.5" aria-hidden="true" /> : <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />}
            </CtrlBtn>
            {canAsk && (
              <CtrlBtn label="Ask Orion about this moment" onClick={() => setAskOpen(!askOpen)} on={askOpen}>
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
              </CtrlBtn>
            )}
            <MusicLevel audio={audio} open={volOpen} setOpen={setVolOpen} />
            <CtrlBtn label={guided ? 'Replay narration' : 'Narrate this card'} onClick={guided ? audio.replay : director.speakCurrent}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </CtrlBtn>
          </div>

          <span className="sr-only" aria-live="polite">
            {guided ? status : 'paused — click any unit on the sheet'}
          </span>
        </div>
      </div>
    </div>
  );
}
