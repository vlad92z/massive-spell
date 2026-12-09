import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { MainMenu } from './routes/MainMenu'
import { QuickPlayScreen } from './routes/QuickPlayScreen'
import { SoloStartScreen } from './routes/SoloStartScreen'
import { ArenaScreen } from './routes/ArenaScreen'
import { ArenaLibrary } from './features/arena/components/ArenaLibrary'
import { useAppAudioState } from './hooks/useUIState'
import { useBackgroundMusic } from './hooks/useBackgroundMusic'
import type { CombatEngine } from './types/combatEngine'
import { localCombatEngine } from './utils/localCombatEngine'

const ArenaBalance = import.meta.env.DEV
  ? lazy(() => import('./features/arena/components/ArenaBalance').then((module) => ({ default: module.ArenaBalance })))
  : null

function App({ combatEngine = localCombatEngine }: { combatEngine?: CombatEngine }) {
  const { isMusicMuted, soundVolume, hasMusicSessionStarted } = useAppAudioState()
  // Play background music everywhere
  useBackgroundMusic(hasMusicSessionStarted && !isMusicMuted, soundVolume)

  // Attempt to resume audio context on first user interaction to enable autoplay
  useEffect(() => {
    const resumeAudioContext = async () => {
      // Try to resume any suspended audio contexts
      if (typeof window !== 'undefined' && window.AudioContext) {
        const contexts = (window as Window & { __audioContexts?: AudioContext[] }).__audioContexts
        if (contexts) {
          for (const context of contexts) {
            if (context.state === 'suspended') {
              await context.resume().catch(() => {})
            }
          }
        }
      }
    }

    const events = ['click', 'touchstart', 'keydown']
    events.forEach(event => {
      document.addEventListener(event, resumeAudioContext, { once: true })
    })

    return () => {
      events.forEach(event => {
        document.removeEventListener(event, resumeAudioContext)
      })
    }
  }, [])

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<MainMenu />} />
        <Route path="/quick-play" element={<QuickPlayScreen combatEngine={combatEngine} />} />
        <Route path="/solo" element={<SoloStartScreen combatEngine={combatEngine} />} />
        <Route path="/arena" element={<ArenaScreen />} />
        <Route path="/arena/library" element={<ArenaLibrary />} />
        {ArenaBalance && <Route path="/arena/balance" element={<Suspense fallback={null}><ArenaBalance /></Suspense>} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
