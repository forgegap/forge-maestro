import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  ArrowLeft, ArrowRight, AudioLines, Check, ChevronLeft, ChevronRight, Circle, FileUp,
  Headphones, Mic, Pause, Play, RotateCcw, SkipForward, Square,
} from "lucide-react";
import type { Project } from "../contracts";
import { importWav, openMicrophone, SpeechCapture, type Take } from "./capture";
import { referencePrompts, trainingPrompts, type Prompt } from "./corpus";
import "./recording.css";

type Section = "training" | "reference";
type Phase = "idle" | "connecting" | "listening" | "saving";
type AfterSave = "advance" | "pause";
type ActivePrompt = { prompt: Prompt; text: string; section: Section; index: number };
type CaptureHandle = Awaited<ReturnType<typeof openMicrophone>>;
type Clip = Project["clips"][number];

const queues = {
  training: [...trainingPrompts.filter((prompt) => !prompt.cue), ...trainingPrompts.filter((prompt) => prompt.cue)],
  reference: referencePrompts,
};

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
    return "No microphone was found. Connect one or import a WAV recording.";
  }
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

function formatDuration(milliseconds: number) {
  const seconds = Math.floor(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export default function RecordingSession({ project, onDone }: { project: Project; onDone: () => void }) {
  const [clips, setClips] = useState(() => Object.fromEntries(project.clips.map((clip) => [clip.id, clip])));
  const clipsRef = useRef(clips);
  const firstMissing = queues.training.findIndex((prompt) => !clips[prompt.id]);
  const [section, setSection] = useState<Section>("training");
  const [index, setIndex] = useState(Math.max(0, firstMissing));
  const position = useRef({ section, index });
  const [phase, setPhase] = useState<Phase>("idle");
  const [auto, setAuto] = useState(true);
  const autoRef = useRef(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [recorded, setRecorded] = useState({ hasSpeech: false, seconds: 0 });
  const [playing, setPlaying] = useState(false);
  const [customText, setCustomText] = useState<Record<string, string>>(
    () => Object.fromEntries(queues.training.filter((prompt) => prompt.cue).map((prompt) => [prompt.id, clips[prompt.id]?.text ?? ""])),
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
  const disabled = phase === "connecting" || phase === "saving";
  const queue = queues[section];
  const prompt = queue[index];
  const text = (prompt.cue ? customText[prompt.id] : prompt.text) ?? "";
  const current = clips[prompt.id];
  const canAdvance = index < queue.length - 1;
  const recordedCount = queue.filter((item) => clips[item.id]).length;
  const totalDuration = Object.values(clips).reduce((sum, clip) => sum + clip.durationMs, 0);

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
    const button = selected.current;
    const list = button?.closest("ol");
    if (!button || !list) return;
    const row = button.getBoundingClientRect();
    const viewport = list.getBoundingClientRect();
    if (row.top < viewport.top) list.scrollTop -= viewport.top - row.top;
    if (row.bottom > viewport.bottom) list.scrollTop += row.bottom - viewport.bottom;
  }, [index, section]);

  function stopPlayback() {
    playbackRequest.current++;
    if (playback.current) {
      playback.current.audio.pause();
      URL.revokeObjectURL(playback.current.url);
      playback.current = null;
    }
    setPlaying(false);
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
    const activePrompt = queues[activeSection][activeIndex];
    const activeText = activePrompt.cue ? customTextRef.current[activePrompt.id] ?? "" : activePrompt.text;
    return { prompt: activePrompt, text: activeText.trim(), section: activeSection, index: activeIndex };
  }

  function arm(active: ActivePrompt) {
    if (!microphone.current || !active.text) return false;
    target.current = active;
    buffer.current = new SpeechCapture(microphone.current.sampleRate);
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
    const next = Math.max(0, Math.min(queues[active.section].length - 1, active.index + delta));
    selectPrompt(active.section, next);
  }

  function jump(nextSection: Section, requestedIndex?: number) {
    failedTake.current = null;
    stopCapture();
    stopPlayback();
    setNotice("");
    setError("");
    const nextMissing = queues[nextSection].findIndex((item) => !clipsRef.current[item.id]);
    selectPrompt(nextSection, requestedIndex ?? Math.max(0, nextMissing));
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
      const clip = {
        id: active.prompt.id,
        text: active.text,
        style: active.prompt.style,
        durationMs: take.durationMs,
      } satisfies Clip;
      await window.maestro.saveClip({
        projectId: project.id,
        promptId: clip.id,
        text: clip.text,
        style: clip.style,
        durationMs: clip.durationMs,
        wav: take.wav,
      });
      if (!mounted.current) return false;
      clipsRef.current = { ...clipsRef.current, [clip.id]: clip };
      setClips(clipsRef.current);
      const nextPrompt = queues[active.section].findIndex((item, i) => i > active.index && !clipsRef.current[item.id]);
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

  async function play() {
    if (playing) {
      stopPlayback();
      return;
    }
    stopCapture();
    stopPlayback();
    setNotice("");
    setError("");
    const token = ++playbackRequest.current;
    const active = currentPrompt();
    try {
      const bytes = await window.maestro.getClip({ projectId: project.id, promptId: active.prompt.id });
      if (!mounted.current || token !== playbackRequest.current) return;
      const file = new Uint8Array(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes);
      const url = URL.createObjectURL(new Blob([file], { type: "audio/wav" }));
      const audio = new Audio(url);
      playback.current = { audio, url };
      audio.onended = () => {
        if (playback.current?.audio === audio) stopPlayback();
      };
      await audio.play();
      if (playback.current?.audio === audio) setPlaying(true);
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
      const take = await importWav(file);
      if (mounted.current) await save(take, active, "pause");
    } catch (cause) {
      if (mounted.current) {
        stopCapture();
        setError(messageFor(cause));
      }
    }
  }

  async function finish() {
    if (disabled || saving.current) return;
    const failed = failedTake.current;
    if (failed && !await save(failed.take, failed.active, "pause")) return;
    const active = target.current;
    const take = buffer.current?.take();
    if (take && active && !await save(take, active, "pause")) return;
    stopCapture();
    stopPlayback();
    onDone();
  }

  const phaseText =
    phase === "connecting" ? "Allow microphone access" :
    phase === "saving" ? "Saving take" :
    phase === "listening" ? recorded.hasSpeech ? "Recording" : "Listening for speech" :
    current ? "Take saved" : "Microphone off";

  return (
    <section className="recording-session" aria-label="Recording studio">
      <header className="rec-page-header">
        <div>
          <button type="button" className="rec-back" onClick={() => void finish()} disabled={disabled}>
            <ArrowLeft size={16} aria-hidden="true" /> {project.name}
          </button>
          <h1>Recording studio</h1>
          <p>Read each line in your own voice. Your recordings stay on this device.</p>
        </div>
        <button type="button" className="button button-secondary" onClick={() => void finish()} disabled={disabled}>
          Finish session <ArrowRight size={16} aria-hidden="true" />
        </button>
      </header>

      <div className="rec-layout">
        <div className="rec-stage">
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
              <span>Line {index + 1} of {queue.length}</span>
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
            <p>{deliveryNotes[prompt.style] ?? "Speak naturally and leave a short pause at the end."}</p>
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
              <button type="button" className="button button-secondary" onClick={() => void play()} disabled={disabled}>
                {playing ? <Square size={15} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                {playing ? "Stop playback" : "Play take"}
              </button>
            )}
            <button type="button" className="button button-ghost" onClick={() => importInput.current?.click()} disabled={disabled || !text.trim()}>
              <FileUp size={16} aria-hidden="true" /> Import WAV
            </button>
            <input type="file" accept=".wav,audio/wav,audio/x-wav" aria-label="Import a WAV take" hidden ref={importInput} onChange={(event) => void importRecording(event)} />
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

        <aside className="rec-queue" aria-label="Recording script">
          <header className="rec-queue-header">
            <div><AudioLines size={19} aria-hidden="true" /><h2>Recording script</h2></div>
            <span>{formatDuration(totalDuration)} recorded</span>
          </header>
          <div className="rec-sections" aria-label="Script sections">
            <button type="button" aria-pressed={section === "training"} onClick={() => jump("training")} disabled={disabled}>Training</button>
            <button type="button" aria-pressed={section === "reference"} onClick={() => jump("reference")} disabled={disabled}>References</button>
          </div>
          <div className="rec-progress">
            <progress value={recordedCount} max={queue.length} aria-label="Recorded lines" />
            <span>{recordedCount} of {queue.length} lines saved</span>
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
                  <span><strong>{item.id}</strong><span>{clips[item.id]?.text ?? (item.text || "Your own sentence")}</span></span>
                </button>
              </li>
            ))}
          </ol>
          <div className="rec-quiet-tip">
            <Headphones size={17} aria-hidden="true" />
            <p>Use a quiet room, a steady mic position and your natural accent.</p>
          </div>
        </aside>
      </div>
    </section>
  );
}
