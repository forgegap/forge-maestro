import { useEffect, useRef, useState } from "react";
import type { Clip } from "../contracts";
import { analyzeTake, type TakeIssueCode } from "./take-quality";

type Flag = { label: string; atMs?: number };
type TakeResult = { score: number; flags: Flag[] } | null;
type Status = "idle" | "checking" | "complete";
type SoundStatus = Status | "error";

const issueLabels: Record<TakeIssueCode, string> = {
  "background-noise": "Background noise",
  "low-signal": "Low recording level",
  clipping: "Clipping",
  transient: "Possible click or impact",
};

export function useTakeReview(projectId: string, clips: Clip[]) {
  const [results, setResults] = useState<Record<string, TakeResult>>({});
  const [sounds, setSounds] = useState<Record<string, Flag[]>>({});
  const [status, setStatus] = useState<Status>("idle");
  const [soundStatus, setSoundStatus] = useState<SoundStatus>("idle");
  const [soundSkipped, setSoundSkipped] = useState(0);
  const signalRequest = useRef(0);
  const soundRequest = useRef(0);
  const checking = useRef(false);
  const checkingSounds = useRef(false);
  const versions = useRef(new Map<string, number>());

  useEffect(() => () => {
    signalRequest.current++;
    soundRequest.current++;
  }, []);

  function invalidate(id: string) {
    versions.current.set(id, (versions.current.get(id) ?? 0) + 1);
    setResults(current => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    setSounds(current => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  async function check() {
    if (!clips.length || checking.current) return;
    const pending = clips.filter(clip => !(clip.id in results));
    const todo = pending.length ? pending : clips;
    if (!pending.length) setResults({});
    checking.current = true;
    const token = ++signalRequest.current;
    setStatus("checking");
    try {
      for (const clip of todo) {
        if (token !== signalRequest.current) return;
        const version = versions.current.get(clip.id);
        let result: TakeResult;
        try {
          const bytes = await window.maestro.getClip({ projectId, promptId: clip.id, variant: clip.audioVariant ?? "original" });
          const pcm = bytes instanceof ArrayBuffer ? bytes : new Uint8Array(bytes).buffer;
          const resultData = analyzeTake(pcm, { expressive: clip.style.toLowerCase() !== "neutral" });
          result = {
            score: resultData.score,
            flags: resultData.issues.map(issue => ({ label: issueLabels[issue.code], atMs: issue.atMs })),
          };
        } catch {
          result = null;
        }
        if (token !== signalRequest.current) return;
        if (version === versions.current.get(clip.id)) setResults(current => ({ ...current, [clip.id]: result }));
      }
      setStatus("complete");
    } finally {
      checking.current = false;
    }
  }

  async function checkSounds() {
    if (!clips.length || checkingSounds.current) return;
    const pending = clips.filter(clip => !(clip.id in sounds));
    const todo = pending.length ? pending : clips;
    if (!pending.length) setSounds({});
    setSoundSkipped(0);
    checkingSounds.current = true;
    const token = ++soundRequest.current;
    setSoundStatus("checking");
    try {
      for (let i = 0; i < todo.length; i += 24) {
        if (token !== soundRequest.current) return;
        const batch = todo.slice(i, i + 24);
        const previous = new Map(batch.map(clip => [clip.id, versions.current.get(clip.id)]));
        const checked = await window.maestro.checkTakeSounds({ projectId, clipIds: batch.map(clip => clip.id) });
        if (token !== soundRequest.current) return;
        const eligible = Object.entries(checked).filter(([id]) => previous.has(id) && previous.get(id) === versions.current.get(id));
        setSounds(current => ({ ...current, ...Object.fromEntries(eligible) }));
        setSoundSkipped(count => count + batch.filter(clip => !(clip.id in checked)).length);
      }
      setSoundStatus("complete");
    } catch {
      if (token === soundRequest.current) setSoundStatus("error");
    } finally {
      checkingSounds.current = false;
    }
  }

  const total = clips.length;
  const checked = Object.keys(results).length;
  const soundChecked = Object.keys(sounds).length;

  function get(id: string) {
    const result = results[id];
    const possibleSounds = (sounds[id] ?? []).map(flag => ({ ...flag, label: "Possible " + flag.label.toLowerCase() }));
    return {
      quality: result ?? undefined,
      soundFlags: possibleSounds,
      checkFailed: result === null,
    };
  }

  return {
    get, check, checkSounds, invalidate,
    scan: { checked, total, status: status === "complete" && checked < total ? "idle" as const : status },
    soundScan: {
      status: soundStatus === "complete" && soundChecked < total ? "idle" as const : soundStatus,
      notice: soundStatus === "checking" ? `${soundChecked} of ${total} takes checked`
        : soundStatus === "error" ? "Could not finish the sound check. You can still check take quality."
        : soundStatus === "complete" && soundSkipped > 0 ? `${soundSkipped} ${soundSkipped === 1 ? "take could" : "takes could"} not be checked.`
        : soundStatus === "complete" && soundChecked === total ? "Background sounds checked." : undefined,
    },
  };
}
