import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Link } from 'react-router-dom'
import { MainMenu } from './routes/MainMenu'
import { QuickPlayScreen } from './routes/QuickPlayScreen'
import { SoloStartScreen } from './routes/SoloStartScreen'
import { ArenaBestiary } from './routes/ArenaScreen'
import { ArenaMenu } from './routes/ArenaMenu'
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
        <Route path="/arena" element={<ArenaMenu />} />
        <Route path="/arena/bestiary" element={<ArenaBestiary />} />
        <Route path="/arena/library" element={<ArenaLibrary />} />
        {ArenaBalance && <Route path="/arena/balance" element={<Suspense fallback={<main className="woodland-screen relative px-4 pb-8 pt-24 sm:px-6 md:px-10 md:pb-10"><div className="woodland-menu__toolbar"><Link to="/arena" className="woodland-button">Back</Link></div><div className="mx-auto max-w-7xl space-y-6"><h1 className="woodland-heading text-4xl sm:text-5xl">Balance</h1><p role="status" className="woodland-muted text-sm">Loading balance data…</p></div></main>}><ArenaBalance /></Suspense>} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
