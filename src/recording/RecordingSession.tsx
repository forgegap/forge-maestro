import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  ArrowLeft, ArrowRight, AudioLines, Check, ChevronLeft, ChevronRight, Circle, FileUp,
  Headphones, Mic, Pause, Play, RotateCcw, SkipForward, Square,
} from "lucide-react";
import { engines } from "../catalog";
import type { Project } from "../contracts";
import { AudioImports } from "./AudioImports";
import { FinishSession, type ReviewClip } from "./FinishSession";
import { useTakeReview } from "./take-review";
import { RecordingProgress } from "./RecordingProgress";
import { AUDIO_FILE_ACCEPT, importAudio, openMicrophone, SpeechCapture, type Take } from "./capture";
import { expressionPrompts, promptsForLevel, recordingPrompts, referencePrompts, trainingPrompts, type Prompt, type RecordingLevel } from "./corpus";
import "./recording.css";

type Section = "training" | "reference" | "expression";
type Source = "record" | "import";
type View = "capture" | "finish" | "review";
type Phase = "idle" | "connecting" | "listening" | "saving";
type AfterSave = "advance" | "pause";
type ActivePrompt = { prompt: Prompt; text: string; section: Section; index: number };
type CaptureHandle = Awaited<ReturnType<typeof openMicrophone>>;
type Clip = Project["clips"][number];

const plans = [
  { id: "quick", name: "Quick clone", detail: "A short script for a first listen." },
  { id: "balanced", name: "Balanced", detail: "More sounds and ways of speaking." },
  { id: "quality", name: "Best quality", detail: "The full script, with names of your own." },
] as const;

const deliveryNotes: Record<string, string> = {
  Neutral: "Use your everyday speaking voice. Let the punctuation guide you.",
  Upbeat: "Let the good news lift your voice. Keep your normal pace.",
  Surprised: "Let the discovery change your pitch and timing naturally.",
  Reassuring: "Speak gently, as if you’re helping a friend feel at ease.",
  Urgent: "Use a clear, purposeful delivery. Keep your volume comfortable.",
  Disappointed: "Let the energy drop a little and give the line room to land.",
  Annoyed: "Use a little tension and emphasis without raising your voice.",
  "Quiet and confidential": "Lower your voice slightly while keeping it fully voiced.",
  Reflective: "Give yourself a little room between thoughts.",
  Amused: "Let a small smile color the words as you read.",
};

function messageFor(error: unknown) {
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return "Microphone access was denied. Allow ForgeMaestro to use the microphone in your system settings.";
  }
  if (error instanceof DOMException && error.name === "NotFoundError") {
    return "No microphone was found. Connect one or import a recording.";
  }
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

function formatDuration(milliseconds: number) {
  const seconds = Math.floor(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export default function RecordingSession({ project, onDone, initialSection = "training" }: {
  project: Project;
  onDone: () => void;
  initialSection?: "training" | "expression";
}) {
  const [clips, setClips] = useState(() => Object.fromEntries(project.clips.map((clip) => [clip.id, clip])));
  const clipsRef = useRef(clips);
  const [source, setSource] = useState<Source>("record");
  const [view, setView] = useState<View>("capture");
  const [extraLine, setExtraLine] = useState<Prompt | null>(null);
  const captureHeading = useRef<HTMLHeadingElement>(null);
  const returningToCapture = useRef(false);
  const ending = useRef(false);
  const [importing, setImporting] = useState(false);
  const [level, setLevel] = useState<RecordingLevel>(project.recordingLevel ?? "balanced");
  const [settingLevel, setSettingLevel] = useState(false);
  const plannedLines = promptsForLevel(level);
  const trainingQueue = extraLine && !plannedLines.some(line => line.id === extraLine.id) ? [...plannedLines, extraLine] : plannedLines;
  const queues = { training: trainingQueue, reference: referencePrompts, expression: expressionPrompts };
  const queuesRef = useRef(queues);
  const [section, setSection] = useState<Section>(initialSection);
  const [index, setIndex] = useState(() => Math.max(0, queues[initialSection].findIndex(prompt => !clips[prompt.id])));
  const position = useRef({ section, index });
  const [phase, setPhase] = useState<Phase>("idle");
  const [auto, setAuto] = useState(true);
  const autoRef = useRef(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [recorded, setRecorded] = useState({ hasSpeech: false, seconds: 0 });
  const [playingClip, setPlayingClip] = useState<string | null>(null);
  const [customText, setCustomText] = useState<Record<string, string>>(
    () => Object.fromEntries(recordingPrompts.filter((prompt) => prompt.cue).map((prompt) => [prompt.id, clips[prompt.id]?.text ?? ""])),
  );
  const customTextRef = useRef(customText);
  const meter = useRef<HTMLDivElement>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const microphone = useRef<CaptureHandle | null>(null);
  const buffer = useRef<SpeechCapture | null>(null);
  const target = useRef<ActivePrompt | null>(null);
  const request = useRef(0);
  const playback = useRef<{ audio: HTMLAudioElement; url: string } | null>(null);
  const playbackRequest = useRef(0);
  const saving = useRef(false);
  const failedTake = useRef<{ take: Take; active: ActivePrompt; next: AfterSave } | null>(null);
  const mounted = useRef(false);
  const updateAt = useRef(0);
  const selected = useRef<HTMLButtonElement>(null);
  const disabled = phase === "connecting" || phase === "saving" || importing || settingLevel;
  const queue = queues[section];
  const prompt = queue[index];
  const text = (prompt.cue ? customText[prompt.id] : prompt.text) ?? "";
  const current = clips[prompt.id];
  const canAdvance = index < queue.length - 1;
  const script = section === "training" ? plannedLines : queue;
  const recordedCount = script.filter(item => clips[item.id]).length;
  const guide = engines[project.engine].recording;
  const samples = Object.values(clips).filter(clip => !/^T\d/i.test(clip.id));
  const savedMs = samples.reduce((sum, clip) => sum + clip.durationMs, 0);
  const plannedCount = plannedLines.filter(line => clips[line.id]).length;
  const takeReview = useTakeReview(project.id, samples);
  const captureActive = phase === "listening" && recorded.hasSpeech;
  const liveMs = Math.max(0, recorded.seconds * 1000 - (current?.durationMs ?? 0));

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current++;
      playbackRequest.current++;
      microphone.current?.close();
      microphone.current = null;
      playback.current?.audio.pause();
      if (playback.current) URL.revokeObjectURL(playback.current.url);
      playback.current = null;
      buffer.current = null;
    };
  }, []);

  useEffect(() => {
    if (view === "capture" && returningToCapture.current) {
      returningToCapture.current = false;
      captureHeading.current?.focus();
    }
  }, [view]);

  useEffect(() => {
    const button = selected.current;
    const list = button?.closest("ol");
    if (!button || !list) return;
    const row = button.getBoundingClientRect();
    const viewport = list.getBoundingClientRect();
    if (row.top < viewport.top) list.scrollTop -= viewport.top - row.top;
    if (row.bottom > viewport.bottom) list.scrollTop += row.bottom - viewport.bottom;
  }, [index, section, view]);

  function stopPlayback() {
    playbackRequest.current++;
    if (playback.current) {
      playback.current.audio.pause();
      URL.revokeObjectURL(playback.current.url);
      playback.current = null;
    }
    setPlayingClip(null);
  }

  function stopCapture() {
    request.current++;
    microphone.current?.close();
    microphone.current = null;
    target.current = null;
    buffer.current = null;
    if (meter.current) meter.current.style.setProperty("--level", "0");
    setRecorded({ hasSpeech: false, seconds: 0 });
    setPhase("idle");
  }

  function selectPrompt(nextSection: Section, nextIndex: number) {
    position.current = { section: nextSection, index: nextIndex };
    setSection(nextSection);
    setIndex(nextIndex);
  }

  function currentPrompt(): ActivePrompt {
    const { section: activeSection, index: activeIndex } = position.current;
    const activePrompt = queuesRef.current[activeSection][activeIndex];
    const activeText = activePrompt.cue ? customTextRef.current[activePrompt.id] ?? "" : activePrompt.text;
    return { prompt: activePrompt, text: activeText.trim(), section: activeSection, index: activeIndex };
  }

  function arm(active: ActivePrompt) {
    if (!microphone.current || !active.text) return false;
    target.current = active;
    buffer.current = new SpeechCapture(microphone.current.sampleRate, guide.maxClipSeconds);
    updateAt.current = 0;
    setRecorded({ hasSpeech: false, seconds: 0 });
    setPhase("listening");
    return true;
  }

  function move(delta: number) {
    failedTake.current = null;
    stopCapture();
    stopPlayback();
    setNotice("");
    setError("");
    const active = position.current;
    const next = Math.max(0, Math.min(queuesRef.current[active.section].length - 1, active.index + delta));
    selectPrompt(active.section, next);
  }

  function jump(nextSection: Section, requestedIndex?: number) {
    failedTake.current = null;
    stopCapture();
    stopPlayback();
    setNotice("");
    setError("");
    const nextMissing = queuesRef.current[nextSection].findIndex((item) => !clipsRef.current[item.id]);
    selectPrompt(nextSection, requestedIndex ?? Math.max(0, nextMissing));
  }

  async function storeTake(id: string, text: string, style: string, take: Take) {
    const clip = await window.maestro.saveClip({
      projectId: project.id, promptId: id, text, style, durationMs: take.durationMs, wav: take.wav,
    });
    if (!mounted.current) return;
    takeReview.invalidate(clip.id);
    clipsRef.current = { ...clipsRef.current, [clip.id]: clip };
    setClips(clipsRef.current);
  }

  async function chooseLevel(next: RecordingLevel) {
    if (level === next || disabled || phase === "listening") return;
    setSettingLevel(true);
    setError("");
    try {
      await window.maestro.setRecordingLevel({ projectId: project.id, level: next });
      if (!mounted.current) return;
      const nextQueue = promptsForLevel(next);
      queuesRef.current = { ...queuesRef.current, training: nextQueue };
      setExtraLine(null);
      setLevel(next);
      selectPrompt("training", Math.max(0, nextQueue.findIndex(prompt => !clipsRef.current[prompt.id])));
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      setSettingLevel(false);
    }
  }

  async function chooseSource(next: Source) {
    if (source === next || disabled) return;
    if (phase === "listening" && !await pause()) return;
    stopPlayback();
    setNotice("");
    setError("");
    setSource(next);
  }

  async function save(take: Take, active: ActivePrompt, next: AfterSave) {
    if (saving.current) return false;
    saving.current = true;
    failedTake.current = null;
    buffer.current = null;
    target.current = null;
    setError("");
    setPhase("saving");
    try {
      const newLine = !clipsRef.current[active.prompt.id];
      await storeTake(active.prompt.id, active.text, active.prompt.style, take);
      if (!mounted.current) return false;
      const planComplete = newLine && active.section === "training"
        && plannedLines.some(line => line.id === active.prompt.id)
        && plannedLines.every(line => clipsRef.current[line.id]);
      if (planComplete) {
        stopCapture();
        setView("finish");
        return true;
      }
      const nextPrompt = queuesRef.current[active.section].findIndex((item, i) => i > active.index && !clipsRef.current[item.id]);
      if (next === "advance" && nextPrompt >= 0) {
        selectPrompt(active.section, nextPrompt);
        if (!arm(currentPrompt())) stopCapture();
        setNotice("Take saved.");
      } else {
        stopCapture();
        setNotice(next === "advance" ? "Take saved. You’ve reached the end of this section." : "Take saved.");
      }
      return true;
    } catch (cause) {
      if (mounted.current) {
        failedTake.current = { take, active, next };
        stopCapture();
        setError(messageFor(cause));
      }
      return false;
    } finally {
      saving.current = false;
    }
  }

  function onSamples(samples: Float32Array) {
    if (!buffer.current || !target.current) return;
    const activity = buffer.current.push(samples);
    const now = performance.now();
    if (now - updateAt.current > 68) {
      updateAt.current = now;
      if (meter.current) meter.current.style.setProperty("--level", activity.level.toFixed(3));
      setRecorded({ hasSpeech: activity.hasSpeech, seconds: activity.seconds });
    }
    if (activity.atLimit || (autoRef.current && activity.shouldAdvance)) {
      const take = buffer.current.take();
      if (take) void save(take, target.current, activity.atLimit ? "pause" : "advance");
    }
  }

  async function start() {
    if (!currentPrompt().text || saving.current || failedTake.current) return;
    stopPlayback();
    setNotice("");
    setError("");
    const token = ++request.current;
    setPhase("connecting");
    try {
      const handle = await openMicrophone(onSamples);
      if (!mounted.current || token !== request.current) {
        handle.close();
        return;
      }
      microphone.current = handle;
      if (!arm(currentPrompt())) stopCapture();
    } catch (cause) {
      if (mounted.current && token === request.current) {
        stopCapture();
        setError(messageFor(cause));
      }
    }
  }

  async function pause() {
    const take = buffer.current?.take();
    const active = target.current;
    if (take && active) {
      return save(take, active, "pause");
    }
    stopCapture();
    setNotice("Recording paused.");
    return true;
  }

  function nextLine() {
    const active = target.current;
    const take = buffer.current?.take();
    if (active && take) {
      void save(take, active, canAdvance ? "advance" : "pause");
    } else if (current) {
      move(1);
    } else if (phase === "listening") {
      setError("Read the line first, or choose Skip line to move on.");
    } else {
      move(1);
    }
  }

  async function play(clipId: string, atMs?: number) {
    if (playingClip === clipId && atMs === undefined) {
      stopPlayback();
      return;
    }
    stopCapture();
    stopPlayback();
    setNotice("");
    setError("");
    const token = ++playbackRequest.current;
    try {
      const bytes = await window.maestro.getClip({ projectId: project.id, promptId: clipId });
      if (!mounted.current || token !== playbackRequest.current) return;
      const file = new Uint8Array(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes);
      const url = URL.createObjectURL(new Blob([file], { type: "audio/wav" }));
      const audio = new Audio(url);
      if (atMs !== undefined) audio.currentTime = Math.max(0, atMs / 1000 - 0.35);
      playback.current = { audio, url };
      audio.onended = () => {
        if (playback.current?.audio === audio) stopPlayback();
      };
      await audio.play();
      if (playback.current?.audio === audio) setPlayingClip(clipId);
    } catch (cause) {
      if (mounted.current && token === playbackRequest.current) {
        stopPlayback();
        setError(messageFor(cause));
      }
    }
  }

  async function importRecording(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || saving.current) return;
    const active = currentPrompt();
    stopCapture();
    stopPlayback();
    setNotice("");
    setError("");
    setPhase("saving");
    try {
      const take = await importAudio(file, guide.maxClipSeconds);
      if (mounted.current) await save(take, active, "pause");
    } catch (cause) {
      if (mounted.current) {
        stopCapture();
        setError(messageFor(cause));
      }
    }
  }

  async function leaveCapture(destination: "finish" | "project") {
    if (disabled || saving.current || ending.current) return;
    ending.current = true;
    try {
      const failed = failedTake.current;
      if (failed && !await save(failed.take, failed.active, "pause")) return;
      const active = target.current;
      const take = buffer.current?.take();
      if (take && active && !await save(take, active, "pause")) return;
      stopCapture();
      stopPlayback();
      if (destination === "project") onDone();
      else setView("finish");
    } finally {
      ending.current = false;
    }
  }

  function showCapture() {
    returnToCapture();
    setView("capture");
  }

  function returnToCapture() {
    stopPlayback();
    setError("");
    returningToCapture.current = true;
  }

  function openReviewLine(id: string) {
    const ref = referencePrompts.findIndex(line => line.id === id);
    const expression = expressionPrompts.findIndex(line => line.id === id);
    const line = trainingPrompts.find(prompt => prompt.id === id);
    if (id.startsWith("I-") && clipsRef.current[id]) {
      returnToCapture();
      setSource("import");
      setView("capture");
      return;
    }
    if (ref < 0 && expression < 0 && !line) return;
    returnToCapture();
    setSource("record");
    if (ref >= 0) {
      jump("reference", ref);
    } else if (expression >= 0) {
      jump("expression", expression);
    } else if (line) {
      const plannedAt = plannedLines.findIndex(prompt => prompt.id === id);
      const extra = plannedAt >= 0 ? null : line;
      setExtraLine(extra);
      queuesRef.current = { ...queuesRef.current, training: extra ? [...plannedLines, extra] : plannedLines };
      jump("training", plannedAt >= 0 ? plannedAt : plannedLines.length);
    }
    setView("capture");
  }

  function reviewClips(): ReviewClip[] {
    const selectedPlan = new Set(plannedLines.map(line => line.id));
    const training = trainingPrompts
      .filter(line => selectedPlan.has(line.id) || clips[line.id])
      .map(line => ({ id: line.id, text: clips[line.id]?.text || customText[line.id] || line.text || line.cue || "",
        style: line.style, section: "training" as const, durationMs: clips[line.id]?.durationMs, ...takeReview.get(line.id) }));
    const references = referencePrompts.map(line => ({ ...line, section: "reference" as const,
      durationMs: clips[line.id]?.durationMs, ...takeReview.get(line.id) }));
    const expressions = expressionPrompts.map(line => ({
      id: line.id, text: clips[line.id]?.text || customText[line.id] || line.text || line.cue || "",
      style: line.style, section: "expression" as const, durationMs: clips[line.id]?.durationMs, ...takeReview.get(line.id),
    }));
    const imports = samples.filter(clip => clip.id.startsWith("I-"))
      .map(clip => ({ ...clip, section: "import" as const, ...takeReview.get(clip.id) }));
    return [...training, ...references, ...expressions, ...imports];
  }

  const phaseText =
    phase === "connecting" ? "Allow microphone access" :
    phase === "saving" ? "Saving take" :
    phase === "listening" ? recorded.hasSpeech ? "Recording" : "Listening for speech" :
    current ? "Take saved" : "Microphone off";

  return (
    <section className="recording-session" aria-label="Recording studio">
      {view !== "capture" && <>
        <FinishSession mode={view} clips={reviewClips()} totalLines={plannedLines.length} recordedLines={plannedCount}
          savedMs={savedMs} scan={takeReview.scan} soundScan={takeReview.soundScan} playingClip={playingClip}
          onFinish={() => { stopPlayback(); onDone(); }} onReview={() => setView("review")}
          onBack={showCapture} onCheck={() => void takeReview.check()} onCheckSounds={() => void takeReview.checkSounds()}
          onPlay={(id, atMs) => void play(id, atMs)} onOpenLine={openReviewLine} />
        {error && <p className="rec-feedback rec-error" role="alert">{error}</p>}
      </>}
      <div className="rec-capture-view" hidden={view !== "capture"}>
      <header className="rec-page-header">
        <div>
          <button type="button" className="rec-back" onClick={() => void leaveCapture("project")} disabled={disabled}>
            <ArrowLeft size={16} aria-hidden="true" /> {project.name}
          </button>
          <h1 ref={captureHeading} tabIndex={-1}>Recording studio</h1>
          <p>Read from a script or bring your own takes. Your recordings stay on this device.</p>
        </div>
        <button type="button" className="button button-secondary" onClick={() => void leaveCapture("finish")} disabled={disabled}>
          Finish recording <ArrowRight size={16} aria-hidden="true" />
        </button>
      </header>

      <fieldset className="rec-plans" disabled={disabled || phase === "listening"}>
        <legend>Recording plan</legend>
        <div className="rec-plan-options">
          {plans.map(plan => <label key={plan.id} className="rec-plan">
            <input name="recording-plan" type="radio" checked={level === plan.id} onChange={() => void chooseLevel(plan.id)} />
            <span><strong>{plan.name}</strong><small>{plan.detail}</small></span>
          </label>)}
        </div>
      </fieldset>

      <div className="rec-layout">
        <div className="rec-stage" data-source={source}>
          <div className="rec-source" role="group" aria-label="Audio source">
            <button type="button" aria-pressed={source === "record"} disabled={disabled} onClick={() => void chooseSource("record")}>
              <Mic size={16} aria-hidden="true" /> Record audio
            </button>
            <button type="button" aria-pressed={source === "import"} disabled={disabled} onClick={() => void chooseSource("import")}>
              <FileUp size={16} aria-hidden="true" /> Import files
            </button>
          </div>
          <div className="rec-mode" hidden={source !== "import"}>
            <AudioImports maxSeconds={guide.maxClipSeconds} saved={samples.filter(clip => clip.id.startsWith("I-"))}
              playingClip={playingClip} onPlay={id => void play(id)} onBusy={setImporting} onSave={async draft => {
                const take = await importAudio(draft.file, guide.maxClipSeconds);
                if (mounted.current) await storeTake(draft.id, draft.transcript.trim(), "Neutral", take);
              }} />
            {error && <p className="rec-feedback rec-error" role="alert">{error}</p>}
          </div>
          <div className="rec-mode rec-record-mode" hidden={source !== "record"}>
          <div className="rec-stage-top">
            <div className="rec-mark"><Mic size={22} aria-hidden="true" /></div>
            <label className="rec-switch">
              <input
                type="checkbox"
                checked={auto}
                onChange={(event) => { autoRef.current = event.target.checked; setAuto(event.target.checked); }}
              />
              <span className="rec-switch-track" aria-hidden="true" />
              Hands-free
            </label>
          </div>

          <div className="rec-prompt" key={prompt.id}>
            <div className="rec-prompt-meta">
              <span className="rec-delivery">{prompt.style}</span>
              <span>{section === "training" && index >= script.length ? "From another plan" : `Line ${index + 1} of ${script.length}`}</span>
            </div>
            {prompt.cue ? (
              <div className="rec-custom">
                <label htmlFor="maestro-custom-line">{prompt.cue}</label>
                <textarea
                  id="maestro-custom-line"
                  value={text}
                  maxLength={500}
                  rows={3}
                  placeholder="Write the sentence you’ll read aloud"
                  disabled={disabled || phase === "listening"}
                  onChange={(event) => {
                    const next = { ...customText, [prompt.id]: event.target.value };
                    customTextRef.current = next;
                    setCustomText(next);
                  }}
                />
              </div>
            ) : <h2>{text}</h2>}
            <p>{prompt.direction ?? deliveryNotes[prompt.style] ?? "Speak naturally and leave a short pause at the end."}</p>
          </div>

          <div className="rec-monitor">
            <div className="rec-monitor-header">
              <span className="rec-monitor-status" data-live={phase === "listening"} role="status">
                <span className="rec-monitor-dot" aria-hidden="true" /> {phaseText}
              </span>
              <span className="rec-time">{formatDuration(phase === "listening" ? recorded.seconds * 1000 : current?.durationMs ?? 0)}</span>
            </div>
            <div className="rec-meter" aria-hidden="true" ref={meter}><div /></div>
            <p>{auto ? "After you read, a short pause saves your take and advances." : "Read the line, then choose Save and next."}</p>
          </div>

          <div className="rec-actions">
            {phase === "listening" ? (
              <button type="button" className="button button-secondary" onClick={() => void pause()}>
                <Pause size={17} aria-hidden="true" /> Pause
              </button>
            ) : (
              <button type="button" className="button button-primary" onClick={() => void start()} disabled={disabled || !text.trim() || !!failedTake.current}>
                {current ? <RotateCcw size={17} aria-hidden="true" /> : <Mic size={17} aria-hidden="true" />}
                {current ? "Record again" : "Start recording"}
              </button>
            )}
            {current && (
              <button type="button" className="button button-secondary" onClick={() => void play(current.id)} disabled={disabled || phase === "listening"}>
                {playingClip === current.id ? <Square size={15} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                {playingClip === current.id ? "Stop playback" : "Play take"}
              </button>
            )}
            <button type="button" className="button button-ghost" onClick={() => importInput.current?.click()} disabled={disabled || phase === "listening" || !text.trim()}>
              <FileUp size={16} aria-hidden="true" /> Import take
            </button>
            <input type="file" accept={AUDIO_FILE_ACCEPT} aria-label="Import a take for this line" hidden ref={importInput} onChange={(event) => void importRecording(event)} />
          </div>

          {error ? (
            <div className="rec-feedback-row">
              <p className="rec-feedback rec-error" role="alert">{error}</p>
              {failedTake.current && (
                <button type="button" className="button button-secondary" onClick={() => {
                  const failed = failedTake.current;
                  if (failed) void save(failed.take, failed.active, failed.next);
                }}>Try saving again</button>
              )}
            </div>
          ) : notice ? <p className="rec-feedback" role="status"><Check size={15} aria-hidden="true" /> {notice}</p> : null}

          <footer className="rec-controls">
            <button type="button" className="button button-ghost" onClick={() => move(-1)} disabled={disabled || index === 0}>
              <ChevronLeft size={17} aria-hidden="true" /> Previous line
            </button>
            <div>
              {phase === "listening" && canAdvance && (
                <button type="button" className="button button-ghost" onClick={() => move(1)}>
                  <SkipForward size={15} aria-hidden="true" /> Skip line
                </button>
              )}
              <button type="button" className="button button-secondary" onClick={nextLine} disabled={disabled || (!canAdvance && phase !== "listening")}>
                {phase === "listening" ? (canAdvance ? "Save and next" : "Save take") : "Next line"}
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            </div>
          </footer>
          </div>
        </div>

        <aside className="rec-sidebar" aria-label="Recording progress and script">
          <RecordingProgress savedMs={savedMs} liveMs={liveMs} targetMs={guide.targetMs[level]}
            clipCount={samples.length} minimumClips={guide.minimumClips} recording={captureActive} />
          <div className="rec-quiet-tip rec-model-tip"><Headphones size={17} aria-hidden="true" /><p>{guide.tip}</p></div>
        <section className="rec-queue" hidden={source !== "record"} aria-label="Recording script">
          <header className="rec-queue-header">
            <div><AudioLines size={19} aria-hidden="true" /><h2>Recording script</h2></div>
          </header>
          <div className="rec-sections" role="group" aria-label="Script sections">
            <button type="button" aria-pressed={section === "training"} onClick={() => jump("training")} disabled={disabled}>Training</button>
            <button type="button" aria-pressed={section === "reference"} onClick={() => jump("reference")} disabled={disabled}>References</button>
            <button type="button" aria-pressed={section === "expression"} onClick={() => jump("expression")} disabled={disabled}>Expressions</button>
          </div>
          {section === "expression" && <p className="rec-expression-note">Optional takes for exclamations and expressive delivery. Saved takes count as training audio.</p>}
          <div className="rec-progress">
            <progress value={recordedCount} max={script.length} aria-label="Recorded lines" />
            <span>{recordedCount} of {script.length} lines saved</span>
          </div>
          <ol className="rec-prompt-list">
            {queue.map((item, i) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="rec-prompt-row"
                  ref={i === index ? selected : undefined}
                  aria-current={i === index ? "step" : undefined}
                  onClick={() => jump(section, i)}
                  disabled={disabled}
                >
                  <span className="rec-row-check">
                    {clips[item.id] ? <Check size={15} aria-label="Saved" /> : <Circle size={13} aria-hidden="true" />}
                  </span>
                  <span><strong>{item.id}</strong><span>{clips[item.id]?.text ?? (item.text || (section === "expression" ? "Your own expression" : "Your own sentence"))}</span></span>
                </button>
              </li>
            ))}
          </ol>
        </section>
        </aside>
      </div>
      </div>
    </section>
  );
}
