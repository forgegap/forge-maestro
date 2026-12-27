import "./recording-progress.css";

type RecordingProgressProps = {
  savedMs: number;
  liveMs: number;
  targetMs: number;
  recorded: number;
  total: number;
  recording: boolean;
};

function duration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)} min ${seconds % 60} sec`;
}

export function RecordingProgress({ savedMs, liveMs, targetMs, recorded, total, recording }: RecordingProgressProps) {
  const percent = total ? Math.round(recorded * 100 / total) : 0;
  return <div className="rec-plan-progress">
    <div>
      <span>{recorded} of {total} prompts · {duration(savedMs + (recording ? liveMs : 0))}{recording && " incl. current take"}</span>
      <span className="fg-data">{percent}%</span>
    </div>
    <div className="rec-progress-track" role="progressbar" aria-label="Training prompts saved" aria-valuenow={recorded}
      aria-valuemax={total} aria-valuetext={`${recorded} of ${total} prompts. ${duration(savedMs)} of ${duration(targetMs)} recommended audio.`}>
      {recorded > 0 && <span style={{ width: `${recorded * 100 / total}%` }} />}
    </div>
  </div>;
}

export function InputMonitor({ live, status, seconds, levels, hint }: {
  live: boolean;
  status: string;
  seconds: number;
  levels: number[];
  hint: string;
}) {
  const tenths = Math.floor(seconds * 10);
  const timer = [Math.floor(tenths / 600), Math.floor(tenths / 10) % 60].map(n => String(n).padStart(2, "0")).join(":");
  return <div className="rec-monitor">
    <div className="rec-monitor-header">
      <span className="rec-monitor-status" role="status">{status}</span>
      <span className="rec-monitor-hint">{hint}</span>
      <span className="fg-data">{timer}.{tenths % 10}</span>
    </div>
    <div className="rec-scope" aria-hidden="true">
      {live && levels.length > 0 && <svg viewBox="0 0 672 80" preserveAspectRatio="none">
        <path d={levels.map((level, i) => {
          const height = Math.max(1, Math.round(level * 34));
          return `M${3 * i + 1} ${40 - height}v${2 * height}`;
        }).join("")} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        <line x1={levels.length * 3 - 1} y1="5" x2={levels.length * 3 - 1} y2="76" stroke="currentColor" />
        <circle cx={levels.length * 3 - 1} cy="5" r="3.5" fill="currentColor" />
      </svg>}
    </div>
  </div>;
}
