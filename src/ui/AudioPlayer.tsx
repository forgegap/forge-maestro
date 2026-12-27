import { useEffect, useId, useRef, useState } from 'react'
import { Pause, Play, Volume2, VolumeX } from 'lucide-react'
import './audio-player.css'

const bars = 216

// Downsample once per local clip. A failed preview must never block playback.
async function envelope(url: string, signal: AbortSignal) {
  const data = await (await fetch(url, { signal })).arrayBuffer()
  const decoder = new OfflineAudioContext(1, 1, 16000)
  const clip = await decoder.decodeAudioData(data)
  signal.throwIfAborted()
  const samples = clip.getChannelData(0)
  const peaks = new Float32Array(bars)
  for (let i = 0; i < samples.length; i++) {
    const bin = Math.floor(i * bars / samples.length)
    peaks[bin] = Math.max(peaks[bin], Math.abs(samples[i]))
  }
  const max = Math.max(.01, ...peaks)
  return Array.from(peaks, (peak, i) => {
    const height = Math.max(.75, 25 * Math.sqrt(peak / max)).toFixed(2)
    return 'M' + (i * 3 + 1.5) + ' ' + -height + 'V' + height
  }).join('')
}

export function AudioWaveform({ url, fraction = 0 }: { url: string; fraction?: number }) {
  const [path, setPath] = useState('')
  const id = useId()
  useEffect(() => {
    const controller = new AbortController()
    setPath('')
    envelope(url, controller.signal).then(setPath).catch(() => {})
    return () => controller.abort()
  }, [url])
  return <svg className="audio-waveform" viewBox="0 -32 648 64" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <path id={id} d={path || 'M0 0H648'} strokeWidth="1.8" strokeLinecap="round" />
      <clipPath id={id + '-played'}><rect y="-32" height="64" width={648 * fraction} /></clipPath>
    </defs>
    <use href={'#' + id} stroke="var(--subtle)" opacity=".55" />
    <use href={'#' + id} stroke="currentColor" clipPath={'url(#' + id + '-played)'} />
  </svg>
}

function time(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}

type PlayerProps = {
  url: string
  label: string
  disabled?: boolean
  onPlay?: (audio: HTMLAudioElement) => void
  onEnded?: () => void
  onError?: () => void
  onDuration?: (seconds: number) => void
}

export function AudioPlayer({ url, label, disabled, onPlay, onEnded, onError, onDuration }: PlayerProps) {
  const player = useRef<HTMLAudioElement>(null)
  const [length, setLength] = useState(0)
  const [at, setAt] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [failed, setFailed] = useState(false)
  const [volume, setVolume] = useState(1)
  const [rate, setRate] = useState(1)
  const fraction = length ? at / length : 0

  useEffect(() => {
    const audio = player.current!
    setFailed(false)
    setPlaying(false)
    setLength(0)
    setAt(0)
    return () => audio.pause()
  }, [url])
  useEffect(() => {
    if (disabled) player.current?.pause()
  }, [disabled])

  function error() {
    setFailed(true)
    onError?.()
  }

  function toggle() {
    const audio = player.current!
    if (!audio.paused) audio.pause()
    else {
      setFailed(false)
      audio.play().catch(cause => { if (cause.name !== 'AbortError') error() })
    }
  }

  return <div className="audio-player">
    <audio ref={player} src={url} aria-label={label} preload="metadata"
      onLoadedMetadata={({ currentTarget: audio }) => {
        if (!Number.isFinite(audio.duration)) return
        audio.playbackRate = rate
        setLength(audio.duration)
        onDuration?.(audio.duration)
      }}
      onPlay={event => {
        if (disabled) return event.currentTarget.pause()
        setPlaying(true)
        onPlay?.(event.currentTarget)
      }}
      onTimeUpdate={event => setAt(event.currentTarget.currentTime)}
      onPause={() => setPlaying(false)} onEnded={onEnded} onError={error}
    />
    <button type="button" className="button button-primary transport-toggle" onClick={toggle}
      disabled={disabled} aria-label={(playing ? 'Pause ' : 'Play ') + label}>
      {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
    </button>
    <div className="transport-seek">
      <AudioWaveform url={url} fraction={fraction} />
      {at > 0 && <i style={{ left: (fraction * 100) + '%' }} />}
      <input type="range" aria-label="Playback position" aria-valuetext={time(at) + ' of ' + time(length)}
        min={0} max={length} step={.01} value={at} disabled={disabled || !length}
        onChange={event => {
          player.current!.currentTime = event.target.valueAsNumber
          setAt(event.target.valueAsNumber)
        }} />
    </div>
    <span className="transport-time fg-data">{time(at)}<span> / {time(length)}</span></span>
    <div className="transport-volume">
      <button type="button" className="icon-button" aria-label={muted ? 'Unmute' : 'Mute'} disabled={disabled}
        onClick={() => {
          player.current!.muted = !muted
          setMuted(!muted)
        }}>{muted || !volume ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
      <div className="transport-settings">
        <input type="range" aria-label="Playback volume" min={0} max={1} step={.01} value={muted ? 0 : volume}
          disabled={disabled} onChange={event => {
            player.current!.muted = false
            player.current!.volume = event.target.valueAsNumber
            setMuted(false)
            setVolume(event.target.valueAsNumber)
          }} />
        <select className="field" aria-label="Playback speed" value={rate} disabled={disabled} onChange={event => {
          player.current!.playbackRate = Number(event.target.value)
          setRate(Number(event.target.value))
        }}>
          {[.25, .5, .75, 1, 1.25, 1.5, 1.75, 2].map(n => <option key={n} value={n}>{n}×</option>)}
        </select>
      </div>
    </div>
    {failed && <p className="error" role="alert">Couldn’t play this audio. Try again.</p>}
  </div>
}
