import { useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, AudioLines, Check, Headphones, Mic, Play, ScanLine } from "lucide-react";
import type { Clip } from "../contracts";
import { TakeAudio, type TakeAudioActions } from "./TakeAudio";
import "./finish-session.css";

export type ReviewClip = Pick<Clip, "enhancement" | "audioVariant"> & {
  id: string;
  text: string;
  style: string;
  section: "training" | "long" | "reference" | "expression" | "evaluation" | "import";
  durationMs?: number;
  quality?: { score: number; flags: { label: string; atMs?: number }[] };
  soundFlags?: { label: string; atMs?: number }[];
  checkFailed?: boolean;
};

type FinishSessionProps = {
  mode: "finish" | "review";
  clips: ReviewClip[];
  totalLines: number;
  recordedLines: number;
  savedMs: number;
  targetMs?: number;
  scan: {
    checked: number;
    total: number;
    status: "idle" | "checking" | "complete";
    notice?: string;
  };
  onFinish: () => void;
  onReview: () => void;
  onBack: () => void;
  onLongReads?: () => void;
  onCheck: () => void;
  soundScan?: { status: "idle" | "checking" | "complete" | "error"; notice?: string };
  onCheckSounds?: () => void;
  audioActions: TakeAudioActions;
  onOpenLine: (clipId: string) => void;
};

const sections = [
  { id: "all", label: "All lines" },
  { id: "training", label: "Training" },
  { id: "long", label: "Long reads" },
  { id: "reference", label: "References" },
  { id: "expression", label: "Expressions" },
  { id: "evaluation", label: "Listening test" },
  { id: "import", label: "Imports" },
] as const;
type Section = (typeof sections)[number]["id"];

function time(milliseconds: number) {
  const seconds = Math.floor(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function ReviewTake({
  clip, audioActions, onOpenLine,
}: {
  clip: ReviewClip;
  audioActions: TakeAudioActions;
  onOpenLine: (id: string) => void;
}) {
  const duration = clip.durationMs;
  const saved = duration !== undefined;
  const id = useId();
  const qualityFlags = clip.quality?.flags ?? [];
  const flags = [...qualityFlags, ...(clip.soundFlags ?? [])];
  const label = clip.section === "import" ? "Imported take"
    : clip.section === "expression" ? `Expression · ${clip.style}`
    : clip.section === "evaluation" ? `Listening test · ${clip.style}` : clip.style;
  const openText = clip.section === "import" ? "Open imports" : saved ? "Re-record" : "Open line";

  return (
    <li className="rec-review-take" aria-labelledby={id}>
      <div className="rec-review-line">
        <p id={id}>{clip.text || "Your own sentence"}</p>
        <div className="rec-review-details">
          <span>{label}</span>
          <span>{saved ? time(duration) : "Not recorded"}</span>
        </div>
      </div>
      {clip.quality && (
        <div className="rec-review-result">
          <span>{clip.quality.score}/100</span>
          <span className={qualityFlags.length ? "rec-review-flagged" : "rec-review-clear"}>
            {qualityFlags.length ? "Listen again" : "No signal issues flagged"}
          </span>
        </div>
      )}
      {clip.checkFailed && <p className="rec-review-unavailable">Couldn't check this take</p>}
      <div className="rec-review-actions">
        <button
          type="button"
          className="button button-ghost"
          aria-label={`${openText}: ${clip.text || "Your own sentence"}`}
          onClick={() => onOpenLine(clip.id)}
        >{openText}</button>
      </div>
      {saved && <TakeAudio clip={clip} actions={audioActions} />}
      {!!flags.length && (
        <ul className="rec-review-flags" aria-label="Check findings">
          {flags.map((flag) => (
            <li key={`${flag.label}-${flag.atMs ?? "whole"}`}>
              {flag.atMs !== undefined && saved ? (
                <button
                  type="button"
                  className="rec-review-flag"
                  aria-label={`Listen near ${time(flag.atMs)} for ${flag.label}`}
                  onClick={() => audioActions.onPlay(clip.id, flag.atMs)}
                >
                  <Play size={12} aria-hidden="true" />
                  {flag.label} <time>{time(flag.atMs)}</time>
                </button>
              ) : <span className="rec-review-flag">{flag.label}</span>}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export function FinishSession({
  mode, clips, totalLines, recordedLines, savedMs, targetMs, scan,
  onFinish, onReview, onBack, onLongReads, onCheck, soundScan, onCheckSounds, audioActions, onOpenLine,
}: FinishSessionProps) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [section, setSection] = useState<Section>("all");
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const checking = scan.status === "checking";
  const checkingSounds = soundScan?.status === "checking";
  const pending = clips.filter(clip => clip.enhancement === "pending").length;

  useLayoutEffect(() => {
    heading.current?.focus();
  }, [mode]);

  if (mode === "finish") {
    return (
      <section className="rec-session-end rec-finish" aria-labelledby={headingId} key="finish">
        <div className="rec-finish-copy">
          <button type="button" className="rec-back" onClick={onBack}>
            <ArrowLeft size={15} aria-hidden="true" />
            Back to recording
          </button>
          <h1 id={headingId} ref={heading} tabIndex={-1}>Finish session</h1>
          <p>{targetMs !== undefined
            ? savedMs >= targetMs ? "You’ve reached the recommended duration. Review your takes before training." : "You can continue recording toward your target or resume later."
            : recordedLines === totalLines && totalLines > 0
              ? "You’ve recorded every training line in this plan."
              : "You can pick up where you left off at any time."}</p>
          <dl className="rec-finish-summary">
            <div><dt>{targetMs === undefined ? "Training lines saved" : "Training prompts saved"}</dt><dd>{recordedLines} of {totalLines}</dd></div>
            <div><dt>Saved audio</dt><dd>{time(savedMs)}{targetMs !== undefined && ` / ${time(targetMs)}`}</dd></div>
          </dl>
          {pending > 0 && <p role="status">Removing noise from {pending} {pending === 1 ? "take" : "takes"}. You can review them while enhancement finishes.</p>}
          <div className="rec-finish-actions">
            <button type="button" className="button button-primary" onClick={onFinish}>
              Finish session
              <ArrowRight size={16} aria-hidden="true" />
            </button>
            <button type="button" className="button button-secondary" onClick={onReview}>
              <Headphones size={16} aria-hidden="true" />
              Review recordings
            </button>
            {onLongReads && <button type="button" className="button button-ghost" onClick={onLongReads}>
              <Mic size={16} aria-hidden="true" /> Continue long reads
            </button>}
          </div>
        </div>
        <div className="rec-finish-art" aria-hidden="true">
          <span className="rec-finish-ring rec-finish-ring-outer" />
          <span className="rec-finish-ring rec-finish-ring-inner" />
          <span className="rec-finish-orb">
            {savedMs > 0 ? <Check size={43} strokeWidth={2.2} /> : <AudioLines size={43} strokeWidth={1.7} />}
          </span>
        </div>
      </section>
    );
  }

  const flagged = (clip: ReviewClip) => Boolean(clip.quality?.flags.length || clip.soundFlags?.length || clip.checkFailed);
  const signalFlaggedCount = clips.filter(clip => clip.quality?.flags.length || clip.checkFailed).length;
  const flaggedCount = clips.filter(flagged).length;
  const filtered = clips.filter(clip => (section === "all" || clip.section === section) && (!flaggedOnly || flagged(clip)));

  return (
    <section className="rec-session-end rec-review" aria-labelledby={headingId} key="review">
      <header className="rec-review-header">
        <div>
          <button type="button" className="rec-back" onClick={onBack}>
            <ArrowLeft size={15} aria-hidden="true" />
            Back to recording
          </button>
          <h1 id={headingId} ref={heading} tabIndex={-1}>Review recordings</h1>
          <p>Compare original and enhanced takes, choose training audio and check for recording issues.</p>
          {pending > 0 && <p className="rec-review-notice" role="status">Removing noise from {pending} {pending === 1 ? "take" : "takes"}…</p>}
        </div>
        <button type="button" className="button button-primary" onClick={onFinish}>
          Finish session
          <ArrowRight size={16} aria-hidden="true" />
        </button>
      </header>
      <div className="rec-review-checks">
        <section className="rec-review-check" aria-label="Take quality check">
          <div>
            <h2>Take quality</h2>
            <p>Get an estimate for each take based on recording levels and noise.</p>
            {scan.notice && <p className="rec-review-notice" role="status">{scan.notice}</p>}
            {checking && <p className="rec-review-notice">Checked {scan.checked} of {scan.total} takes</p>}
            {scan.status === "complete" && <p className="rec-review-notice" role="status">
              {scan.checked} {scan.checked === 1 ? "take" : "takes"} checked. {signalFlaggedCount > 0
                ? `${signalFlaggedCount} worth a listen.`
                : "No signal issues flagged."}
            </p>}
          </div>
          <button type="button" className="button button-secondary" onClick={onCheck} disabled={!scan.total || checking}>
            <ScanLine size={16} aria-hidden="true" />
            {checking ? "Checking takes" : scan.status === "complete" ? "Check again" : "Check saved takes"}
          </button>
          {checking && <progress className="rec-review-scan-progress" aria-label="Saved takes checked" value={scan.checked} max={scan.total} />}
        </section>
        {onCheckSounds && (
          <section className="rec-review-check" aria-label="Background sounds check">
            <div>
              <h2>Background sounds</h2>
              <p>Look for possible clicks, car horns and animal sounds. The first check downloads a sound model and runtime. Your audio stays on this device.</p>
              {soundScan?.notice && <p className="rec-review-notice" role="status">{soundScan.notice}</p>}
            </div>
            <button
              type="button"
              className="button button-secondary"
              onClick={onCheckSounds}
              disabled={!scan.total || checkingSounds}
            >
              <AudioLines size={16} aria-hidden="true" />
              {checkingSounds ? "Checking background sounds" : "Check background sounds"}
            </button>
          </section>
        )}
      </div>
      <div className="rec-review-toolbar">
        <div role="group" aria-label="Recording scripts" className="rec-review-filters">
          {sections.filter(item => item.id !== "import" || clips.some(clip => clip.section === "import")).map(item => (
            <button
              key={item.id}
              type="button"
              aria-pressed={section === item.id}
              onClick={() => { setSection(item.id); if (list.current) list.current.scrollTop = 0; }}
            >{item.label}</button>
          ))}
        </div>
        <button
          type="button"
          className="rec-review-listen"
          aria-pressed={flaggedOnly}
          disabled={!flaggedOnly && flaggedCount === 0}
          onClick={() => { setFlaggedOnly(!flaggedOnly); if (list.current) list.current.scrollTop = 0; }}
        >
          <Headphones size={14} aria-hidden="true" />
          Listen again{flaggedCount > 0 && ` (${flaggedCount})`}
        </button>
      </div>
      {filtered.length > 0 ? (
        <ol ref={list} className="rec-review-takes" aria-label="Recording lines">
          {filtered.map(clip => <ReviewTake key={clip.id} clip={clip} audioActions={audioActions} onOpenLine={onOpenLine} />)}
        </ol>
      ) : (
        <p className="rec-review-empty">
          <Mic size={18} aria-hidden="true" />
          {flaggedOnly ? "No flagged takes in this section." : "No recordings in this section."}
        </p>
      )}
    </section>
  );
}
