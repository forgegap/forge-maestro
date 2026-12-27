import { useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, AudioLines, ChevronLeft, ChevronRight, Headphones, Mic, Play, RotateCcw, ScanLine } from "lucide-react";
import type { Clip } from "../contracts";
import { SelectField } from "../ui/SelectField";
import { TakeAudio, TakePreview, type TakeAudioActions } from "./TakeAudio";
import "./finish-session.css";

export type ReviewClip = Pick<Clip, "recordingId" | "enhancement" | "audioVariant"> & {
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
  plan: string;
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

const pageSize = 3;
const sections = [
  { id: "saved", label: "Saved takes" },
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
    <li className="rec-review-take card" aria-labelledby={id}>
      <div className="rec-review-row">
        {clip.section !== "import" && <span className="fg-data">{clip.id}</span>}
        <div className="rec-review-line">
          <p id={id}>{clip.text || "Your own sentence"}</p>
          <div className="rec-review-details">
            <span>{label}</span>
            <span>{saved ? time(duration) : "Not recorded"}</span>
          </div>
        </div>
        <div className="rec-review-actions">
          <button
            type="button"
            className="button button-secondary"
            aria-label={`${openText}: ${clip.text || "Your own sentence"}`}
            onClick={() => onOpenLine(clip.id)}
          >{saved && <RotateCcw size={13} aria-hidden="true" />}{openText}</button>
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
  mode, clips, plan, totalLines, recordedLines, savedMs, targetMs, scan,
  onFinish, onReview, onBack, onLongReads, onCheck, soundScan, onCheckSounds, audioActions, onOpenLine,
}: FinishSessionProps) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [section, setSection] = useState<Section>(clips.some(clip => clip.durationMs !== undefined) ? "saved" : "all");
  const [pageIndex, setPageIndex] = useState(0);
  const pageTop = useRef<HTMLDivElement>(null);
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const checking = scan.status === "checking";
  const checkingSounds = soundScan?.status === "checking";
  const pending = clips.filter(clip => clip.enhancement === "pending").length;

  useLayoutEffect(() => {
    heading.current?.focus();
  }, [mode]);

  const imported = clips.filter(clip => clip.section === "import").length;
  const preview = clips.find(clip => clip.durationMs !== undefined);
  if (mode === "finish") {
    return (
      <section className="rec-session-end rec-finish" aria-labelledby={headingId} key="finish">
        <button type="button" className="rec-back" onClick={onBack}>
          <ArrowLeft size={15} aria-hidden="true" /> Back to recording
        </button>
        <h1 className="fg-display-md" id={headingId} ref={heading} tabIndex={-1}>Finish session</h1>
        <div className="rec-finish-copy card">
          <div className="rec-finish-summary">
            <svg width="76" height="76" viewBox="0 0 76 76" aria-hidden="true">
              <circle cx="38" cy="38" r="35" stroke="var(--fg-well)" strokeWidth="6" fill="none" />
              {!!recordedLines && <circle cx="38" cy="38" r="35" stroke="var(--fg-coral)" strokeWidth="6" fill="none"
                transform="rotate(-90 38 38)" pathLength={totalLines} strokeDasharray={`${recordedLines} ${totalLines}`} strokeLinecap="round" />}
            </svg>
            <div>
              <h2 className="fg-title">{recordedLines} of {totalLines} prompts saved</h2>
              <p>{time(savedMs)}{targetMs !== undefined && ` / ${time(targetMs)}`} of audio · {plan}{imported > 0 && ` · ${imported} imported`}</p>
              {targetMs !== undefined && <p>{savedMs >= targetMs
                ? "You’ve reached the recommended duration. Review your takes before training."
                : "You can continue recording toward your target or resume later."}</p>}
            </div>
          </div>
          {preview && <TakePreview key={`${preview.id}-${preview.recordingId}-${preview.audioVariant}`} clip={preview} actions={audioActions} waveformOnly />}
          {pending > 0 && <p role="status">Removing noise from {pending} {pending === 1 ? "take" : "takes"}. You can review them while enhancement finishes.</p>}
          <div className="rec-finish-actions">
            <button type="button" className="button button-secondary" onClick={onReview}>
              <Headphones size={16} aria-hidden="true" /> Review recordings
            </button>
            {onLongReads && <button type="button" className="button button-ghost" onClick={onLongReads}>
              <Mic size={16} aria-hidden="true" /> Continue long reads
            </button>}
            <button type="button" className="button button-primary" onClick={onFinish}>
              Finish session <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>
    );
  }

  const flagged = (clip: ReviewClip) => Boolean(clip.quality?.flags.length || clip.soundFlags?.length || clip.checkFailed);
  const signalFlaggedCount = clips.filter(clip => clip.quality?.flags.length || clip.checkFailed).length;
  const flaggedCount = clips.filter(flagged).length;
  const filtered = clips.filter(clip => {
    const match = section === "saved" ? clip.durationMs !== undefined : section === "all" || clip.section === section;
    return match && (!flaggedOnly || flagged(clip));
  });
  const pages = Math.ceil(filtered.length / pageSize);
  const page = Math.max(0, Math.min(pages - 1, pageIndex));
  const start = page * pageSize;
  function turnPage(next: number) {
    audioActions.onStop();
    setPageIndex(next);
    pageTop.current?.focus();
    pageTop.current?.scrollIntoView({ block: "start" });
  }

  return (
    <section className="rec-session-end rec-review" aria-labelledby={headingId} key="review">
      <header className="rec-review-header">
        <div>
          <button type="button" className="rec-back" onClick={onBack}>
            <ArrowLeft size={15} aria-hidden="true" />
            Back to recording
          </button>
          <h1 className="fg-display-md" id={headingId} ref={heading} tabIndex={-1}>Review recordings</h1>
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
            {scan.notice && <p className="rec-review-notice" role="status">{scan.notice}</p>}
            {checking && <p className="rec-review-notice">Checked {scan.checked} of {scan.total} takes</p>}
            {scan.status === "complete" && <p className="rec-review-notice" role="status">
              {scan.checked} {scan.checked === 1 ? "take" : "takes"} checked. {signalFlaggedCount > 0
                ? `${signalFlaggedCount} worth a listen.`
                : "No signal issues flagged."}
            </p>}
          </div>
          <button type="button" className="button button-secondary" title="Check recording levels and noise" onClick={onCheck} disabled={!scan.total || checking}>
            <ScanLine size={16} aria-hidden="true" />
            {checking ? "Checking takes" : scan.status === "complete" ? "Check again" : "Check saved takes"}
          </button>
          {checking && <progress className="rec-review-scan-progress" aria-label="Saved takes checked" value={scan.checked} max={scan.total} />}
        </section>
        {onCheckSounds && (
          <section className="rec-review-check" aria-label="Background sounds check">
            <div>
              <p className="rec-note">First use downloads a local sound model.</p>
              {soundScan?.notice && <p className="rec-review-notice" role="status">{soundScan.notice}</p>}
            </div>
            <button
              type="button"
              className="button button-secondary"
              title="Check for clicks, horns and animal sounds" onClick={onCheckSounds}
              disabled={!scan.total || checkingSounds}
            >
              <AudioLines size={16} aria-hidden="true" />
              {checkingSounds ? "Checking background sounds" : "Check background sounds"}
            </button>
          </section>
        )}
      </div>
      <div className="rec-review-toolbar" tabIndex={-1} ref={pageTop}>
        <SelectField aria-label="Recording scripts" value={section} onChange={event => {
          audioActions.onStop();
          setSection(event.target.value as Section);
          setPageIndex(0);
        }}>
          {sections.filter(item => item.id !== "import" || imported > 0).map(item => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </SelectField>
        <button
          type="button"
          className="button button-ghost rec-review-listen"
          aria-pressed={flaggedOnly}
          disabled={!flaggedOnly && flaggedCount === 0}
          onClick={() => { audioActions.onStop(); setFlaggedOnly(!flaggedOnly); setPageIndex(0); }}
        >
          <Headphones size={14} aria-hidden="true" />
          Listen again{flaggedCount > 0 && ` (${flaggedCount})`}
        </button>
      </div>
      {filtered.length > 0 ? (
        <ol start={start + 1} className="rec-review-takes" aria-label="Recording lines">
          {filtered.slice(start, start + pageSize).map(clip => <ReviewTake key={clip.id} clip={clip} audioActions={audioActions} onOpenLine={onOpenLine} />)}
        </ol>
      ) : (
        <p className="rec-review-empty">
          <Mic size={18} aria-hidden="true" />
          {flaggedOnly ? "No flagged takes in this section." : "No recordings in this section."}
        </p>
      )}
      {pages > 1 && <nav aria-label="Recording pages" className="rec-pages">
        <button className="icon-button" aria-label="Previous page" disabled={page === 0} onClick={() => turnPage(page - 1)}>
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <div className="rec-toggle">
          {Array.from({ length: Math.min(7, pages) }, (_, i) => i + Math.max(0, Math.min(page - 3, pages - 7))).map(index =>
            <button key={index} aria-current={index === page ? "page" : undefined} onClick={() => turnPage(index)}>{index + 1}</button>)}
        </div>
        <button className="icon-button" aria-label="Next page" disabled={page === pages - 1} onClick={() => turnPage(page + 1)}>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        <span className="fg-data" role="status">{start + 1} to {Math.min(start + pageSize, filtered.length)} of {filtered.length}</span>
      </nav>}
    </section>
  );
}
