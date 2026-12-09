import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ClickSoundButton } from '../components/ClickSoundButton'
import { useUIActions } from '../hooks/useUIState'
import { useClickSound } from '../hooks/useClickSound'
import { useShowSettingsOverlay } from '../hooks/useUIState'
import { SettingsOverlay } from '../components/SettingsOverlay'
import { DisciplineRuneArt } from '../features/gameplay/components/DisciplineRuneArt'
import { BREAKPOINTS } from '../styles/tokens'

type MenuAction = 'quick-play' | 'arena' | 'settings'

const menuItems: ReadonlyArray<{
  id: MenuAction
  title: string
  className: string
}> = [
  { id: 'quick-play', title: 'Quick Play', className: 'woodland-button woodland-button--primary' },
  { id: 'arena', title: 'Arena', className: 'woodland-button' },
  { id: 'settings', title: 'Settings', className: 'woodland-button' },
]

export function MainMenu() {
  const navigate = useNavigate()
  const playClickSound = useClickSound()
  const showSettingsOverlay = useShowSettingsOverlay()
  const { closeSettingsOverlay, openSettingsOverlay } = useUIActions()
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined') {
      return false
    }
    return window.innerWidth < BREAKPOINTS.tablet
  })
  const [activeElement, setActiveElement] = useState<MenuAction | null>(null)
  const buttonRefs = useRef<Record<MenuAction, HTMLButtonElement | null>>({
    'quick-play': null,
    arena: null,
    settings: null,
  })

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }

    const handleResize = () => {
      setIsMobileViewport(window.innerWidth < BREAKPOINTS.tablet)
    }

    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  const handleQuickPlay = useCallback(() => {
    closeSettingsOverlay()
    navigate('/quick-play')
  }, [closeSettingsOverlay, navigate])

  const handleArena = useCallback(() => {
    closeSettingsOverlay()
    navigate('/arena')
  }, [closeSettingsOverlay, navigate])

  const handleSettings = useCallback(() => {
    buttonRefs.current.settings?.focus()
    openSettingsOverlay()
  }, [openSettingsOverlay])

  const selectMenuItem = useCallback((item: MenuAction) => {
    setActiveElement(item)
    buttonRefs.current[item]?.focus()
  }, [])

  const menuActions = useMemo<Record<MenuAction, () => void>>(
    () => ({
      'quick-play': handleQuickPlay,
      arena: handleArena,
      settings: handleSettings,
    }),
    [handleArena, handleQuickPlay, handleSettings],
  )

  useEffect(() => {
    if (showSettingsOverlay) {
      setActiveElement(null)
    }
  }, [showSettingsOverlay])

  useEffect(() => closeSettingsOverlay, [closeSettingsOverlay])

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }

    const handleMouseMove = () => {
      setActiveElement((current) => (current === null ? current : null))
    }

    window.addEventListener('mousemove', handleMouseMove)
    return () => window.removeEventListener('mousemove', handleMouseMove)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }

    const menuOrder = menuItems.map(({ id }) => id)

    const moveSelection = (direction: 'up' | 'down') => {
      if (activeElement === null) {
        selectMenuItem(menuOrder[0])
        playClickSound()
        return
      }

      const currentIndex = menuOrder.indexOf(activeElement)
      const offset = direction === 'down' ? 1 : -1
      const nextIndex = (currentIndex + offset + menuOrder.length) % menuOrder.length
      const next = menuOrder[nextIndex]

      if (next !== activeElement) {
        selectMenuItem(next)
        playClickSound()
      }
    }

    const triggerActiveAction = (element: MenuAction) => {
      playClickSound()
      menuActions[element]()
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (isMobileViewport || showSettingsOverlay) {
        return
      }

      switch (event.key) {
        case 'ArrowUp': {
          event.preventDefault()
          moveSelection('up')
          break
        }
        case 'ArrowDown': {
          event.preventDefault()
          moveSelection('down')
          break
        }
        case 'Enter':
        case ' ': // Space
        case 'Spacebar': {
          event.preventDefault()
          if (activeElement === null) {
            selectMenuItem(menuOrder[0])
            playClickSound()
          } else {
            triggerActiveAction(activeElement)
          }
          break
        }
        case 'Escape': {
          event.preventDefault()
          selectMenuItem('settings')
          playClickSound()
          handleSettings()
          break
        }
        default:
          break
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeElement, handleSettings, isMobileViewport, menuActions, playClickSound, selectMenuItem, showSettingsOverlay])

  return (
    <main className="woodland-screen woodland-menu woodland-menu--main">
      <div className="woodland-menu__body">
        <header>
          <span className="woodland-menu__emblem" aria-hidden="true"><DisciplineRuneArt discipline="frost" /></span>
          <h1 className="woodland-menu__title woodland-heading">Massive<br />{' '}Spell</h1>
        </header>
        {isMobileViewport ? (
          <div className="woodland-panel px-6 py-5">
            <h2 className="text-xl">Desktop spellbook required</h2>
            <p className="woodland-muted mt-2 text-sm">Please use a tablet or desktop device to play Massive Spell.</p>
          </div>
        ) : (
          <nav className="woodland-menu__actions" aria-label="Main menu">
            {menuItems.map(({ id, title, className }) => (
              <ClickSoundButton
                key={id}
                ref={(element) => {
                  buttonRefs.current[id] = element
                }}
                title={title}
                className={className}
                action={menuActions[id]}
                isActive={activeElement === id}
                onFocus={(event) => {
                  if (event.currentTarget.matches(':focus-visible')) {
                    setActiveElement(id)
                  }
                }}
                onPointerDown={() => setActiveElement(null)}
              />
            ))}
          </nav>
        )}
      </div>

      {showSettingsOverlay && (
        <SettingsOverlay />
      )}
    </main>
  )
}
