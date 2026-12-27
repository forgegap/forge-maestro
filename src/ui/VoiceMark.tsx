export function VoiceMark({ index = 0 }: { index?: number }) {
  return <span className={'voice-mark v' + (index % 3)} aria-hidden="true">
    {[6, 12, 18, 10, 5].map((height, i) => <i key={i} style={{ height }} />)}
  </span>
}
