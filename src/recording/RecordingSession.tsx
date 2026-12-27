import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  ArrowLeft, ArrowRight, Check, FileUp,
  Mic, Pause, RotateCcw, SkipBack, SkipForward, Square, Volume2,
} from "lucide-react";
import { SelectField } from "../ui/SelectField";
import { engines } from "../catalog";
import type { AudioVariant, Job, Project, Studio } from "../contracts";
import { RecordingExamplePreparation, recordingExamplePreparation } from "../setup/RecordingExamplePreparation";
import { AudioImports } from "./AudioImports";
import { TakeAudio, takePlaybackKey, type TakeAudioActions } from "./TakeAudio";
import { FinishSession, type ReviewClip } from "./FinishSession";
import { useTakeReview } from "./take-review";
import { RecordingProgress, InputMonitor } from "./RecordingProgress";
import { AUDIO_FILE_ACCEPT, importAudio, openMicrophone, SpeechCapture, type Take } from "./capture";
import { evaluationPassages, expressionPrompts, longPromptsForLevel, promptsForLevel, professionalPassages, professionalPrompts,
  recordingPrompts, referencePrompts, trainingPrompts, type Prompt, type RecordingLevel } from "./corpus";
import "./recording.css";

const scriptSections = [
  { id: "training", label: "Training" },
  { id: "long", label: "Long reads" },
  { id: "reference", label: "References" },
  { id: "expression", label: "Expressions" },
  { id: "evaluation", label: "Listening test" },
] as const;
type Section = (typeof scriptSections)[number]["id"];
type RecordingEntry = "training" | "long" | "expression" | "evaluation";

function isPassage(section: Section) {
  return section === "long" || section === "evaluation";
}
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
  { id: "quality", name: "Quality", detail: "Full script, with names of your own and longer reads." },
  { id: "professional", name: "Professional", detail: "30 min target, with promo delivery and extended reads." },
] as const;

const deliveryNotes: Record<string, string> = {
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

export default function RecordingSession({ project, onDone, initialSection = "training", initialSource = "record", canIdentifyBackgroundSounds, jobs, onRefresh }: {
  project: Project;
  onDone: () => void;
  initialSection?: RecordingEntry;
  initialSource?: Source;
  canIdentifyBackgroundSounds: boolean;
  jobs: Job[];
  onRefresh: () => Promise<Studio>;
}) {
  const [clips, setClips] = useState(() => Object.fromEntries(project.clips.map((clip) => [clip.id, clip])));
  const clipsRef = useRef(clips);
  const [source, setSource] = useState<Source>(initialSource);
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
  const longReads = longPromptsForLevel(level);
  const queues = { training: trainingQueue, reference: referencePrompts, expression: expressionPrompts,
    long: level === "professional" ? longReads : [...longReads, ...professionalPassages.filter(line => clips[line.id])],
    evaluation: evaluationPassages };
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
  const [busyClips, setBusyClips] = useState<ReadonlySet<string>>(new Set());
  const clipActionsRef = useRef(new Set<string>());
  const [examplePending, setExamplePending] = useState(false);
  const [exampleSetupOpen, setExampleSetupOpen] = useState(false);
  const [exampleJobId, setExampleJobId] = useState<string | null>(null);
  const [customText, setCustomText] = useState<Record<string, string>>(
    () => Object.fromEntries(recordingPrompts.filter((prompt) => prompt.cue).map((prompt) => [prompt.id, clips[prompt.id]?.text ?? ""])),
  );
  const customTextRef = useRef(customText);
  const levels = useRef<number[]>([]);
  const player = useRef<HTMLAudioElement | null>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const microphone = useRef<CaptureHandle | null>(null);
  const buffer = useRef<SpeechCapture | null>(null);
  const target = useRef<ActivePrompt | null>(null);
  const request = useRef(0);
  const playback = useRef<{ audio: HTMLAudioElement; url: string } | null>(null);
  const playbackRequest = useRef(0);
  const pendingExample = useRef<{ jobId: string; token: number } | null>(null);
  const saving = useRef(false);
  const failedTake = useRef<{ take: Take; active: ActivePrompt; next: AfterSave } | null>(null);
  const mounted = useRef(false);
  const updateAt = useRef(0);
  const selected = useRef<HTMLButtonElement>(null);
  const disabled = phase === "connecting" || phase === "saving" || importing || settingLevel;
  const queue = queues[section];
  const prompt = queue[index];
  const text = (prompt.cue ? customText[prompt.id] : prompt.text) ?? "";
  const deliveryNote = prompt.direction ?? deliveryNotes[prompt.style];
  const current = clips[prompt.id];
  const exampleReady = recordingExamplePreparation(jobs)?.state === "succeeded";
  const exampleJob = jobs.find(job => job.id === exampleJobId);
  const examplePlaying = playingClip === "recording-example";
  const canAdvance = index < queue.length - 1;
  const script = section === "training" ? plannedLines : queue;
  const recordedCount = script.filter(item => clips[item.id]).length;
  const guide = engines[project.engine].recording;
  const samples = Object.values(clips).filter(clip => !/^T\d/i.test(clip.id));
  const enhancingCount = Object.values(clips).filter(clip => clip.enhancement === "pending").length;
  const savedMs = samples.reduce((sum, clip) => sum + clip.durationMs, 0);
  const plannedCount = plannedLines.filter(line => clips[line.id]).length;
  const takeReview = useTakeReview(project.id, samples);
  const captureActive = phase === "listening" && recorded.hasSpeech;
  const passage = isPassage(section);
  const unit = passage ? "passage" : "line";
  const liveMs = section === "evaluation" ? 0 : Math.max(0, recorded.seconds * 1000 - (current?.durationMs ?? 0));
  const longReadsSaved = longReads.filter(line => clips[line.id]).length;
  const passageSamples = passage ? script.flatMap(line => clips[line.id] ? [clips[line.id]] : []) : [];
  const passageMs = passageSamples.reduce((total, clip) => total + clip.durationMs, 0);
  const passageStyles = new Set(passageSamples.map(clip => clip.style)).size;
  const currentPace = passage && current?.durationMs > 0
    ? Math.round(current.text.trim().split(/\s+/u).length * 60_000 / current.durationMs)
    : null;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current++;
      playbackRequest.current++;
      cancelExample();
      microphone.current?.close();
      microphone.current = null;
      player.current?.pause();
      playback.current?.audio.pause();
      if (playback.current) URL.revokeObjectURL(playback.current.url);
      playback.current = null;
      buffer.current = null;
    };
  }, []);

  useEffect(() => {
    updateClips(project.clips);
  }, [project.clips]);

  useEffect(() => {
    const pending = pendingExample.current;
    if (!pending || pending.jobId !== exampleJob?.id) return;
    if (exampleJob.state === "queued" || exampleJob.state === "running") return;
    pendingExample.current = null;
    setExampleJobId(null);
    if (exampleJob.state === "succeeded") {
      void playBytes("recording-example", pending.token, () => window.maestro.getAudio({ jobId: exampleJob.id }));
    } else {
      setExamplePending(false);
      if (exampleJob.state === "failed") setError(exampleJob.error ?? "Could not create the example. Try again.");
    }
  }, [exampleJob]);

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
    if (view !== "capture" || source !== "record") return;
    const row = button.getBoundingClientRect();
    const viewport = list.getBoundingClientRect();
    if (row.top < viewport.top) list.scrollTop -= viewport.top - row.top;
    if (row.bottom > viewport.bottom) {
      // Leave the previous row in view to keep the reader oriented after advancing.
      list.scrollTop += row.top - viewport.top - row.height - 4;
    }
  }, [index, section, source, view]);

  function cancelExample() {
    const pending = pendingExample.current;
    pendingExample.current = null;
    if (pending) void window.maestro.cancelJob({ jobId: pending.jobId }).catch(() => {});
  }

  function stopPlayback() {
    player.current?.pause();
    player.current = null;
    playbackRequest.current++;
    cancelExample();
    setExampleJobId(null);
    setExamplePending(false);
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
    levels.current = [];
    setRecorded({ hasSpeech: false, seconds: 0 });
    setPhase("idle");
  }

  function selectPrompt(nextSection: Section, nextIndex: number) {
    stopPlayback();
    setExampleSetupOpen(false);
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
    levels.current = [];
    updateAt.current = 0;
    setRecorded({ hasSpeech: false, seconds: 0 });
    setPhase("listening");
    return true;
  }

  function move(delta: number) {
    failedTake.current = null;
    stopCapture();
    setNotice("");
    setError("");
    const active = position.current;
    const next = Math.max(0, Math.min(queuesRef.current[active.section].length - 1, active.index + delta));
    selectPrompt(active.section, next);
  }

  function jump(nextSection: Section, requestedIndex?: number) {
    failedTake.current = null;
    stopCapture();
    setNotice("");
    setError("");
    const nextMissing = queuesRef.current[nextSection].findIndex((item) => !clipsRef.current[item.id]);
    selectPrompt(nextSection, requestedIndex ?? Math.max(0, nextMissing));
  }

  function updateClips(nextClips: Clip[]) {
    const previous = clipsRef.current;
    const next = Object.fromEntries(nextClips.map(clip => [clip.id, clip]));
    for (const clip of nextClips) {
      const old = previous[clip.id];
      if (old && (old.recordingId !== clip.recordingId || old.audioVariant !== clip.audioVariant)) {
        takeReview.invalidate(clip.id);
      }
    }
    clipsRef.current = next;
    setClips(next);
  }

  async function refreshSavedClip(clip: Clip) {
    const state = await onRefresh().catch(() => undefined);
    if (!mounted.current) return;
    const saved = state?.projects.find(item => item.id === project.id);
    updateClips(saved?.clips ?? Object.values({ ...clipsRef.current, [clip.id]: clip }));
  }

  async function storeTake(id: string, text: string, style: string, take: Take) {
    const clip = await window.maestro.saveClip({
      projectId: project.id, promptId: id, text, style, durationMs: take.durationMs, wav: take.wav,
    });
    if (!mounted.current) return;
    takeReview.invalidate(clip.id);
    await refreshSavedClip(clip);
  }

  async function changeClip(id: string, variant?: AudioVariant) {
    if (clipActionsRef.current.has(id)) return;
    clipActionsRef.current.add(id);
    setBusyClips(new Set(clipActionsRef.current));
    setError("");
    try {
      const input = { projectId: project.id, promptId: id };
      const clip = variant
        ? await window.maestro.selectClipVariant({ ...input, variant })
        : await window.maestro.enhanceClip(input);
      if (mounted.current) await refreshSavedClip(clip);
    } catch (cause) {
      if (mounted.current) setError(messageFor(cause));
    } finally {
      clipActionsRef.current.delete(id);
      if (mounted.current) setBusyClips(new Set(clipActionsRef.current));
    }
  }

  async function chooseLevel(next: RecordingLevel) {
    if (level === next || disabled || phase === "listening") return;
    setSettingLevel(true);
    setError("");
    try {
      await window.maestro.setRecordingLevel({ projectId: project.id, level: next });
      if (!mounted.current) return;
      const nextQueue = promptsForLevel(next);
      const long = longPromptsForLevel(next);
      queuesRef.current = { ...queuesRef.current, training: nextQueue,
        long: next === "professional" ? long : [...long, ...professionalPassages.filter(line => clipsRef.current[line.id])] };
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
    if (phase === "listening" && isPassage(position.current.section)) {
      setError("Save the finished passage or discard the current take before switching sources.");
      return;
    }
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
        if (isPassage(active.section) || !arm(currentPrompt())) stopCapture();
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
    // Hold a rolling window of real worklet levels without re-rendering on every block.
    levels.current.push(activity.level);
    if (levels.current.length > 224) levels.current.shift();
    const now = performance.now();
    if (now - updateAt.current > 68) {
      updateAt.current = now;
      setRecorded({ hasSpeech: activity.hasSpeech, seconds: activity.seconds });
    }
    const manual = isPassage(target.current.section);
    if (manual && activity.atLimit) {
      stopCapture();
      setError(`This take reached the ${guide.maxClipSeconds}-second limit. Try the passage again or choose a shorter one. Any previous take is still saved.`);
      return;
    }
    if (activity.atLimit || (!manual && autoRef.current && activity.shouldAdvance)) {
      const take = buffer.current.take();
      if (take) void save(take, target.current, activity.atLimit ? "pause" : "advance");
    }
  }

  async function start() {
    if (!currentPrompt().text || saving.current || failedTake.current) return;
    setExampleSetupOpen(false);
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
      setError(`Read the ${unit} first, or skip it and come back later.`);
    } else {
      move(1);
    }
  }

  async function play(clipId: string, atMs?: number, variant?: AudioVariant) {
    const audioVariant = variant ?? clipsRef.current[clipId]?.audioVariant ?? "original";
    const key = takePlaybackKey(clipId, audioVariant);
    if (playingClip === key && atMs === undefined) {
      stopPlayback();
      return;
    }
    stopCapture();
    stopPlayback();
    setNotice("");
    setError("");
    const token = ++playbackRequest.current;
    await playBytes(key, token, () => window.maestro.getClip({ projectId: project.id, promptId: clipId, variant: audioVariant }), atMs);
  }

  async function playExample() {
    if (examplePending || examplePlaying) {
      stopPlayback();
      return;
    }
    if (phase !== "idle" || !text.trim()) return;
    stopPlayback();
    setNotice("");
    setError("");
    const token = ++playbackRequest.current;
    setExamplePending(true);
    try {
      const job = await window.maestro.startRecordingExample({ text });
      if (!mounted.current || token !== playbackRequest.current) {
        if (job.state === "queued" || job.state === "running") void window.maestro.cancelJob({ jobId: job.id }).catch(() => {});
        return;
      }
      pendingExample.current = { jobId: job.id, token };
      setExampleJobId(job.id);
    } catch (cause) {
      if (mounted.current && token === playbackRequest.current) {
        stopPlayback();
        setError(messageFor(cause));
      }
    }
  }

  async function playBytes(clipId: string, token: number, load: () => Promise<ArrayBuffer | Uint8Array>, atMs?: number) {
    try {
      const bytes = await load();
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
      if (playback.current?.audio === audio) {
        setPlayingClip(clipId);
        if (clipId === "recording-example") setExamplePending(false);
      }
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
      if (active && isPassage(active.section)) {
        setError("Save the passage when you finish reading, or discard the current take.");
        return;
      }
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
    const line = [...trainingPrompts, ...professionalPrompts].find(prompt => prompt.id === id);
    const long = queuesRef.current.long.findIndex(prompt => prompt.id === id);
    const evaluation = evaluationPassages.findIndex(prompt => prompt.id === id);
    if (id.startsWith("I-") && clipsRef.current[id]) {
      returnToCapture();
      setSource("import");
      setView("capture");
      return;
    }
    if (ref < 0 && expression < 0 && long < 0 && evaluation < 0 && !line) return;
    returnToCapture();
    setSource("record");
    if (ref >= 0) {
      jump("reference", ref);
    } else if (expression >= 0) {
      jump("expression", expression);
    } else if (long >= 0) {
      jump("long", long);
    } else if (evaluation >= 0) {
      jump("evaluation", evaluation);
    } else if (line) {
      const plannedAt = plannedLines.findIndex(prompt => prompt.id === id);
      const extra = plannedAt >= 0 ? null : line;
      setExtraLine(extra);
      queuesRef.current = { ...queuesRef.current, training: extra ? [...plannedLines, extra] : plannedLines };
      jump("training", plannedAt >= 0 ? plannedAt : plannedLines.length);
    }
    setView("capture");
  }

  function reviewAudio(id: string) {
    const clip = clips[id];
    return { recordingId: clip?.recordingId, durationMs: clip?.durationMs, enhancement: clip?.enhancement, audioVariant: clip?.audioVariant };
  }

  function reviewClips(): ReviewClip[] {
    const selectedPlan = new Set(plannedLines.map(line => line.id));
    const training = [...trainingPrompts, ...professionalPrompts]
      .filter(line => selectedPlan.has(line.id) || clips[line.id])
      .map(line => ({ id: line.id, text: clips[line.id]?.text || customText[line.id] || line.text || line.cue || "",
        style: line.style, section: "training" as const, ...reviewAudio(line.id), ...takeReview.get(line.id) }));
    const references = referencePrompts.map(line => ({ ...line, section: "reference" as const,
      ...reviewAudio(line.id), ...takeReview.get(line.id) }));
    const expressions = expressionPrompts.map(line => ({
      id: line.id, text: clips[line.id]?.text || customText[line.id] || line.text || line.cue || "",
      style: line.style, section: "expression" as const, ...reviewAudio(line.id), ...takeReview.get(line.id),
    }));
    const imports = samples.filter(clip => clip.id.startsWith("I-"))
      .map(clip => ({ ...clip, section: "import" as const, ...takeReview.get(clip.id) }));
    const long = queues.long.map(line => ({ ...line, section: "long" as const,
      ...reviewAudio(line.id), ...takeReview.get(line.id) }));
    const evaluation = evaluationPassages.map(line => ({ ...line, section: "evaluation" as const,
      ...reviewAudio(line.id) }));
    return [...training, ...long, ...references, ...expressions, ...evaluation, ...imports];
  }

  const audioActions: TakeAudioActions = {
    projectId: project.id, playingClip, busyClips, onStop: stopPlayback,
    onPlayerStart: audio => {
      if (player.current !== audio) stopPlayback();
      player.current = audio;
    },
    onPlay: (id, atMs, variant) => void play(id, atMs, variant),
    onSelect: (id, variant) => void changeClip(id, variant),
    onEnhance: id => void changeClip(id),
  };

  const startButton = <button type="button" className="button button-primary" onClick={() => void start()}
    disabled={disabled || !text.trim() || !!failedTake.current}>
    {current ? <RotateCcw size={17} aria-hidden="true" /> : <Mic size={17} aria-hidden="true" />}
    {current ? "Record again" : "Start recording"}
  </button>;

  const phaseText =
    phase === "connecting" ? "Allow microphone access" :
    phase === "saving" ? "Saving take" :
    phase === "listening" ? recorded.hasSpeech ? "Recording" : "Listening for speech" :
    examplePlaying ? "Playing example" : "Microphone off";
  const plan = plans.find(option => option.id === level) ?? plans[1];
  const listening = phase === "listening";
  const totalLines = plannedLines.length + (level === "professional" ? longReads.length : 0);
  const recordedLines = plannedCount + (level === "professional" ? longReadsSaved : 0);

  return (
    <section className="recording-session" aria-label="Recording studio">
      {view !== "capture" && <>
        <FinishSession mode={view} clips={reviewClips()}
          totalLines={totalLines} recordedLines={recordedLines} plan={plan.name}
          savedMs={savedMs} targetMs={level === "professional" ? guide.targetMs[level] : undefined} scan={takeReview.scan} soundScan={takeReview.soundScan} audioActions={audioActions}
          onFinish={() => { stopPlayback(); onDone(); }} onReview={() => setView("review")}
          onBack={showCapture} onLongReads={(level === "quality" || level === "professional") && longReadsSaved < longReads.length
            ? () => { returnToCapture(); setSource("record"); jump("long"); setView("capture"); }
            : undefined}
          onCheck={() => void takeReview.check()}
          onCheckSounds={canIdentifyBackgroundSounds ? () => void takeReview.checkSounds() : undefined}
          onOpenLine={openReviewLine} />
        {error && <p className="rec-feedback rec-error" role="alert">{error}</p>}
      </>}
      <div className="rec-capture-view" data-source={source} hidden={view !== "capture"}>
        <header className="rec-page-header">
          <h1 className="fg-display-md" ref={captureHeading} tabIndex={-1}>Recording studio</h1>
          <button type="button" className="button button-secondary" onClick={() => void leaveCapture("finish")} disabled={disabled}>
            Finish recording <ArrowRight size={16} aria-hidden="true" />
          </button>
        </header>
        {enhancingCount > 0 && <p role="status" className="rec-note">Removing noise from {enhancingCount} {enhancingCount === 1 ? "take" : "takes"}…</p>}
        {source === "record" && <div className="rec-planbar">
          <label className="rec-plan-field">
            Recording plan
            <SelectField value={level} title={plan.detail} disabled={disabled || listening}
              onChange={event => void chooseLevel(event.target.value as RecordingLevel)}>
              {plans.map(option => <option key={option.id} value={option.id} title={option.detail}>{option.name}</option>)}
            </SelectField>
          </label>
          <RecordingProgress savedMs={savedMs} liveMs={liveMs} targetMs={guide.targetMs[level]}
            recorded={recordedLines} total={totalLines} recording={captureActive && section !== "evaluation"} />
        </div>}

        <div className="rec-layout">
          <div className="rec-stage">
            <div className="rec-stage-top">
              <div className="rec-toggle" role="group" aria-label="Audio source">
                <button type="button" aria-pressed={source === "record"} disabled={disabled} onClick={() => void chooseSource("record")}>
                  Record audio
                </button>
                <button type="button" aria-pressed={source === "import"} disabled={disabled} onClick={() => void chooseSource("import")}>
                  Import files
                </button>
              </div>
              {source === "record" && (passage
                ? <span className="rec-note">Manual advance</span>
                : <label className="rec-switch">
                    Hands-free
                    <input type="checkbox" role="switch" checked={auto}
                      onChange={event => { autoRef.current = event.target.checked; setAuto(event.target.checked); }} />
                  </label>)}
            </div>
            <div className="rec-mode" hidden={source !== "import"}>
              <AudioImports maxSeconds={guide.maxClipSeconds} saved={samples.filter(clip => clip.id.startsWith("I-"))}
                audioActions={audioActions} onBusy={setImporting} onSave={async draft => {
                  const take = await importAudio(draft.file, guide.maxClipSeconds);
                  if (mounted.current) await storeTake(draft.id, draft.transcript.trim(), "Neutral", take);
                }} />
              {error && <p className="rec-feedback rec-error" role="alert">{error}</p>}
            </div>
            {source === "record" && <>
              <div className="rec-record-mode card fg-lit" data-live={listening}>
                <div className="rec-prompt-meta">
                  <span className="fg-eyebrow">{prompt.id} · {prompt.style}</span>
                  <button type="button" className="button button-ghost rec-example-trigger"
                    aria-expanded={!exampleReady ? exampleSetupOpen : undefined}
                    disabled={disabled || phase !== "idle" || !text.trim() ||
                      (exampleReady && !examplePending && !examplePlaying && jobs.some(job => job.state === "queued" || job.state === "running"))}
                    onClick={() => exampleReady ? void playExample() : setExampleSetupOpen(open => !open)}>
                    {examplePending || examplePlaying ? <Square size={14} aria-hidden="true" /> : <Volume2 size={15} aria-hidden="true" />}
                    {examplePending ? "Cancel example" : examplePlaying ? "Stop example" : "Hear example"}
                  </button>
                </div>
                <div className="rec-prompt" key={prompt.id}>
                  {prompt.cue ? (
                    <div className="rec-custom">
                      <label htmlFor="maestro-custom-line">{prompt.cue}</label>
                      <textarea
                        className="field" id="maestro-custom-line"
                        value={text}
                        maxLength={500}
                        rows={3}
                        placeholder="Write the sentence you’ll read aloud"
                        disabled={disabled || phase === "listening"}
                        onChange={(event) => {
                          stopPlayback();
                          const next = { ...customText, [prompt.id]: event.target.value };
                          customTextRef.current = next;
                          setCustomText(next);
                        }}
                      />
                    </div>
                  ) : passage ? <p className="rec-passage-text">{text}</p> : <h2 className="fg-display-md">{text}</h2>}
                  {deliveryNote && <p className="rec-note">{deliveryNote}</p>}
                  {examplePending && <p className="rec-example-status" role="status">{exampleJob?.stage ?? "Preparing example…"}</p>}
                  {!exampleReady && exampleSetupOpen && phase === "idle" && <RecordingExamplePreparation jobs={jobs} compact disabled={disabled} />}
                </div>

                {current && phase === "idle" ? <>
                  <TakeAudio clip={current} actions={audioActions} disabled={disabled} />
                  {currentPace !== null && <p className="rec-note">Saved pace of about {currentPace} words per minute, including pauses.</p>}
                </> : <InputMonitor live={listening} status={phaseText} seconds={recorded.seconds} levels={levels.current}
                  hint={passage ? `Save when finished. Max ${guide.maxClipSeconds} seconds.`
                    : auto ? "Pause speaking to save and advance." : "Choose Save and next when ready."} />}

                <div className="rec-actions">
                  {listening ? <>
                    <button type="button" className="button button-secondary" onClick={() => {
                      if (passage) { stopCapture(); setError(""); setNotice("Current recording discarded."); }
                      else void pause();
                    }}>
                      {passage ? <><Square size={17} aria-hidden="true" /> Discard take</> : <><Pause size={17} aria-hidden="true" /> Pause</>}
                    </button>
                    <button type="button" className="button button-primary" onClick={nextLine}>
                      <Check size={16} aria-hidden="true" /> {passage ? "Save passage" : canAdvance ? "Save and next" : "Save take"}
                    </button>
                  </> : <>
                    {startButton}
                    <button type="button" className="button button-secondary" onClick={() => importInput.current?.click()} disabled={disabled || !text.trim()}>
                      <FileUp size={16} aria-hidden="true" /> Import take
                    </button>
                  </>}
                  <input type="file" accept={AUDIO_FILE_ACCEPT} aria-label={`Import a take for this ${unit}`} hidden ref={importInput} onChange={(event) => void importRecording(event)} />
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

              </div>
              <footer className="rec-controls">
                <button type="button" className="button button-ghost" onClick={() => move(-1)} disabled={disabled || index === 0}>
                  <SkipBack size={15} aria-hidden="true" /> Previous
                </button>
                <span>{section === "training" && index >= script.length ? "From another plan" : `${index + 1} of ${script.length}`}</span>
                <button type="button" className="button button-ghost" disabled={disabled || !canAdvance} onClick={() => move(1)}>
                  {current && !listening ? "Next" : "Skip"} {unit} <SkipForward size={15} aria-hidden="true" />
                </button>
              </footer>
            </>}
          </div>

          {source === "record" && <aside className="rec-queue" aria-label="Recording script">
            <h2 className="fg-title-sm">Recording script</h2>
            <SelectField aria-label="Script section" value={section} disabled={disabled}
              onChange={event => jump(event.target.value as Section)}>
              {scriptSections.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            </SelectField>
            {section === "expression" && <p className="rec-expression-note">Reactions and expressive takes count toward training.</p>}
            {section === "long" && <p className="rec-expression-note">{level === "professional"
              ? "Take breaks between reads. Include both promo and everyday delivery."
              : "Practice sustained pacing, breaths and emphasis."}</p>}
            {section === "evaluation" && <p className="rec-expression-note">Compare these takes in Voice Library. They are excluded from training.</p>}
            {(section !== "training" || level === "professional") && <div className="rec-section-progress">
              <progress value={recordedCount} max={script.length} aria-label={`Recorded ${unit}s`} />
              <span>{recordedCount} of {script.length} {unit}s saved{passageMs > 0
                ? ` · ${formatDuration(passageMs)} recorded · ${passageStyles} ${passageStyles === 1 ? "delivery" : "deliveries"}` : ""}</span>
            </div>}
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
                    title={[item.id, item.coverage, item.text || item.cue].filter(Boolean).join(" · ")}
                  >
                    <span className="fg-data">
                      {clips[item.id] && index !== i ? <Check size={15} aria-label="Saved" /> : String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="rec-line">{clips[item.id]?.text ?? (item.text || item.cue || "Your own sentence")}</span>
                  </button>
                </li>
              ))}
            </ol>
            <details className="rec-model-tip">
              <summary>Recording tips</summary>
              <p>{plan.detail} {guide.tip}</p>
              <p>{samples.length} {samples.length === 1 ? "clip" : "clips"} saved · {guide.minimumClips} to start training</p>
              <p>{formatDuration(savedMs + liveMs)} of {formatDuration(guide.targetMs[level])} recommended audio{liveMs > 0 ? " including this take" : ""}</p>
              <progress aria-label="Training audio" value={Math.min(savedMs + liveMs, guide.targetMs[level])} max={guide.targetMs[level]} />
            </details>
          </aside>}
        </div>
        <button type="button" className="rec-back" onClick={() => void leaveCapture("project")} disabled={disabled}>
          <ArrowLeft size={16} aria-hidden="true" /> {project.name}
        </button>
      </div>
    </section>
  );
}
