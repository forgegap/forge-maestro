import './styles.css'
import { createRoot } from 'react-dom/client'
import App from './App'

document.documentElement.classList.toggle('mac', /mac/i.test(navigator.platform))

const motion = window.matchMedia('(prefers-reduced-motion: no-preference)')
document.addEventListener('pointermove', event => {
  if (!motion.matches || event.pointerType !== 'mouse') return
  const card = event.target instanceof Element && event.target.closest<HTMLElement>('.fg-lit,button.card')
  if (!card) return
  const bounds = card.getBoundingClientRect()
  card.style.setProperty('--light-x', (event.clientX - bounds.left) + 'px')
  card.style.setProperty('--light-y', (event.clientY - bounds.top) + 'px')
})

createRoot(document.getElementById('root')!).render(<App />)
