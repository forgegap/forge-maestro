import { useId, type CSSProperties } from "react";
import { AudioLines, Check } from "lucide-react";
import "./recording-progress.css";

type RecordingProgressProps = {
  savedMs: number;
  liveMs: number;
  targetMs: number;
  clipCount: number;
  minimumClips: number;
  recording: boolean;
};

function duration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 60), String(seconds % 60).padStart(2, "0")].join(":");
}

export function RecordingProgress({ savedMs, liveMs, targetMs, clipCount, minimumClips, recording }: RecordingProgressProps) {
  const id = useId();
  const activeMs = recording ? liveMs : 0;
  const total = savedMs + activeMs;
  const ratio = Math.min(total / targetMs, 1);
  const savedRatio = Math.min(savedMs / targetMs, 1);
  const complete = savedRatio === 1 && clipCount >= minimumClips;
  const orbStyle = {
    "--rec-saved-angle": `${savedRatio * 360}deg`,
    "--rec-total-angle": `${ratio * 360}deg`,
    "--rec-core-scale": .84 + ratio * .16,
    "--rec-halo-strength": .22 + ratio * .78,
  } as CSSProperties;

  return <section className="rec-sample-progress" aria-labelledby={id}>
    <h2 id={id}>Training audio</h2>
    <div
      className="rec-sample-orb"
      style={orbStyle}
      data-recording={recording}
      data-progress={total > 0}
      role="progressbar"
      aria-labelledby={id}
      aria-valuenow={Math.round(ratio * 100)}
      aria-valuetext={`${duration(savedMs)} saved${recording ? `, ${duration(activeMs)} in current take` : ""}. Recommended duration ${duration(targetMs)}.`}
    >
      <div className="rec-sample-orbit" aria-hidden="true" />
      <div className="rec-sample-arc" aria-hidden="true" />
      <div className="rec-sample-marker" aria-hidden="true" />
      <div className="rec-sample-core" aria-hidden="true">
        <div className="rec-sample-light" />
        {complete ? <Check size={28} /> : <AudioLines size={28} />}
      </div>
    </div>
    <p className="rec-sample-time">{duration(total)} <span>/ {duration(targetMs)} recommended</span></p>
    <p className="rec-sample-details">
      {clipCount} {clipCount === 1 ? "clip" : "clips"} saved
      {clipCount < minimumClips ? ` · ${minimumClips} to start training` : ""}
    </p>
    {recording && activeMs > 0 && <p className="rec-sample-live">Includes the current take</p>}
  </section>;
}
