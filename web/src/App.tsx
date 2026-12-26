import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api, setCSRF, type FleetState, type Me } from './api'
import { Icon, Mark, type IconName } from './icons'
import { Toaster, notify } from './ui'
import { Login } from './pages/Login'
import { Home } from './pages/Home'
import { Hosts } from './pages/Hosts'
import { BundleEditor } from './pages/BundleEditor'
import { Settings } from './pages/Settings'
const Rules = lazy(() => import('./pages/Rules').then((m) => ({ default: m.Rules })))

export type Theme = 'light' | 'dark' | 'auto'

export interface PageProps {
  state: FleetState
  refresh: () => Promise<void>
  navigate: (path: string) => void
  search: string
  theme: Theme
  setTheme: (t: Theme) => void
}

const nav: { path: string; label: string; enShort?: string; icon: IconName }[] = [
  { path: '/', label: '订阅', enShort: 'Subs', icon: 'link' },
  { path: '/hosts', label: '机器', icon: 'hosts' },
  { path: '/rules', label: '规则', icon: 'rules' },
  { path: '/settings', label: '设置', icon: 'gear' },
]

function isNavActive(itemPath: string, currentPath: string) {
  if (itemPath === '/') {
    return (
      currentPath === '/' ||
      currentPath === '/subscriptions' ||
      currentPath === '/bundles' ||
      currentPath.startsWith('/bundles/')
    )
  }
  return currentPath === itemPath || currentPath.startsWith(itemPath + '/')
}

function useLocation() {
  const [loc, setLoc] = useState(() => ({
    pathname: window.location.pathname,
    search: window.location.search,
  }))
  useEffect(() => {
    const onPop = () =>
      setLoc({ pathname: window.location.pathname, search: window.location.search })
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const navigate = useCallback((next: string) => {
    const url = new URL(next, window.location.origin)
    const full = url.pathname + url.search
    if (full !== window.location.pathname + window.location.search) {
      window.history.pushState(null, '', full)
      setLoc({ pathname: url.pathname, search: url.search })
      if (url.pathname !== window.location.pathname) {
        window.scrollTo({ top: 0 })
      }
    }
  }, [])
  return [loc, navigate] as const
}

export default function App() {
  const { t, i18n } = useTranslation()
  const [me, setMe] = useState<Me | null>(null)
  const [state, setState] = useState<FleetState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loc, navigate] = useLocation()
  const [theme, setTheme] = useTheme()
  const [updateReady, setUpdateReady] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const poll = useRef<number | null>(null)
  const baselineVersion = useRef<string | null>(null)

  // The poll, the visibility refresh and the refresh after a mutation overlap;
  // a reply older than the one on screen would briefly undo the mutation.
  const refreshSeq = useRef(0)
  const shownSeq = useRef(0)
  const inFlight = useRef(0)
  const refresh = useCallback(async () => {
    const seq = ++refreshSeq.current
    inFlight.current += 1
    setRefreshing(true)
    try {
      const next = await api.state()
      if (seq < shownSeq.current) return
      shownSeq.current = seq
      setState(next)
      setError(null)
    } catch (e) {
      if (seq >= shownSeq.current) setError((e as Error).message)
    } finally {
      inFlight.current -= 1
      if (inFlight.current === 0) setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    api
      .me()
      .then((m) => {
        setCSRF(m.csrf ?? '')
        setMe(m)
        if (m.authenticated) void refresh()
      })
      .catch(() => setMe({ authenticated: false, needsSetup: false, demo: false }))
  }, [refresh])

  useEffect(() => {
    const onUpdate = () => setUpdateReady(true)
    window.addEventListener('weft:update', onUpdate)
    const checkVersion = () => {
      api
        .version()
        .then(({ version }) => {
          if (baselineVersion.current && baselineVersion.current !== version) setUpdateReady(true)
          else baselineVersion.current = version
        })
        .catch(() => {})
    }
    checkVersion()
    const versionPoll = window.setInterval(checkVersion, 5 * 60 * 1000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkVersion()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('weft:update', onUpdate)
      window.clearInterval(versionPoll)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  useEffect(() => {
    if (!me?.authenticated) return
    poll.current = window.setInterval(refresh, 15000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      if (poll.current) window.clearInterval(poll.current)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [me?.authenticated, refresh])

  const cycleTheme = () => {
    const next: Theme = theme === 'auto' ? 'light' : theme === 'light' ? 'dark' : 'auto'
    setTheme(next)
  }

  const themeIcon: IconName = theme === 'dark' ? 'moon' : theme === 'light' ? 'sun' : 'monitor'
  const themeLabel = theme === 'dark' ? t('深色') : theme === 'light' ? t('浅色') : t('跟随系统')

  if (!me) {
    return (
      <div className="boot">
        <Mark size={26} />
      </div>
    )
  }

  if (!me.authenticated) {
    return (
      <>
        <Login
          needsSetup={me.needsSetup}
          demo={me.demo}
          theme={theme}
          onCycleTheme={cycleTheme}
          onDone={() => {
            api.me().then((m) => {
              setCSRF(m.csrf ?? '')
              setMe(m)
              void refresh()
            })
          }}
        />
        <Toaster />
      </>
    )
  }

  if (!state) {
    return (
      <div className="boot">
        <Mark size={26} />
        <p>{error ?? t('正在读取集群状态')}</p>
        {error && (
          <button className="quiet" onClick={() => void refresh()}>
            <Icon name="refresh" size={14} />
            <span>{t('重试')}</span>
          </button>
        )}
      </div>
    )
  }

  const path = loc.pathname
  const page = renderPage(path, { state, refresh, navigate, search: loc.search, theme, setTheme })
  const online = state.stats.hostsOnline
  const offlineCount = Math.max(0, state.stats.hostsTotal - state.stats.hostsOnline)
  const latestSeen = state.hosts.length ? Math.max(...state.hosts.map((h) => h.lastSeen)) : 0

  return (
    <div className="app">
      <header className="top-bar">
        <div className="top-inner">
          <a className="brand" href="/" onClick={(e) => (e.preventDefault(), navigate('/'))}>
            <Mark size={22} />
            <span>Weft</span>
            {state.demo && <span className="brand-tag">{t('演示数据')}</span>}
          </a>

          <nav className="main-nav" aria-label="Main">
            {nav.map((item) => {
              const active = isNavActive(item.path, path)
              return (
                <a
                  key={item.path}
                  href={item.path}
                  aria-current={active ? 'page' : undefined}
                  onClick={(e) => {
                    e.preventDefault()
                    navigate(item.path)
                  }}
                >
                  <Icon name={item.icon} size={15} className="nav-icon" />
                  <span>{t(item.label)}</span>
                  {item.path === '/hosts' && offlineCount > 0 && (
                    <span
                      className="nav-alert num"
                      title={t('{{n}} 台离线或异常', { n: offlineCount })}
                    >
                      {offlineCount}
                    </span>
                  )}
                </a>
              )
            })}
          </nav>

          <div className="top-aside">
            <button
              type="button"
              className="live-chip"
              title={t('刷新')}
              onClick={() => void refresh()}
            >
              <span className="live-dot" data-warn={offlineCount > 0} />
              <span className="num">
                {state.demo ? t('演示实例') : t('{{n}} 台在线', { n: online })}
              </span>
              <span className="live-sep">·</span>
              <span className="num muted">{latestSeen ? agoShort(latestSeen) : '—'}</span>
              {refreshing && <Icon name="refresh" size={12} className="spin" />}
            </button>

            <button
              type="button"
              className="icon top-icon-btn mobile-refresh-btn"
              onClick={() => void refresh()}
              aria-label={t('刷新')}
              title={t('刷新')}
            >
              <span className="live-dot mobile-live-dot" data-warn={offlineCount > 0} />
              <Icon name="refresh" size={16} className={refreshing ? 'spin' : undefined} />
            </button>

            <button
              type="button"
              className="icon top-icon-btn"
              onClick={cycleTheme}
              aria-label={`${t('切换主题')} (${themeLabel})`}
              title={`${t('主题')}: ${themeLabel}`}
            >
              <Icon name={themeIcon} size={16} />
            </button>

            <button
              type="button"
              className="icon top-icon-btn"
              aria-label={t('结束会话')}
              title={t('结束会话')}
              onClick={() => {
                setCSRF('')
                api.logout().catch(() => {}).finally(() => window.location.reload())
              }}
            >
              <Icon name="logout" size={16} />
            </button>
          </div>
        </div>
      </header>

      <main className="page-container">
        <Suspense
          fallback={
            <div className="boot">
              <Mark size={24} />
            </div>
          }
        >
          {page}
        </Suspense>
      </main>

      <nav className="mobile-nav" aria-label="Main">
        {nav.map((item) => {
          const active = isNavActive(item.path, path)
          const mobileLabel =
            item.enShort && i18n.language === 'en' ? item.enShort : t(item.label)
          return (
            <a
              key={item.path}
              href={item.path}
              aria-current={active ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault()
                navigate(item.path)
              }}
            >
              <span className="mobile-nav-icon">
                <Icon name={item.icon} size={19} />
                {item.path === '/hosts' && offlineCount > 0 && (
                  <span
                    className="mobile-nav-badge num"
                    aria-label={t('{{n}} 台离线或异常', { n: offlineCount })}
                  >
                    {offlineCount > 9 ? '9+' : offlineCount}
                  </span>
                )}
              </span>
              <span className="mobile-nav-label">{mobileLabel}</span>
            </a>
          )
        })}
      </nav>

      {updateReady && (
        <div className="update" role="status">
          <span>{t('新版本已就绪')}</span>
          <button
            className="primary small"
            onClick={() => window.dispatchEvent(new CustomEvent('weft:apply-update'))}
          >
            {t('刷新面板')}
          </button>
        </div>
      )}
      <Toaster />
    </div>
  )
}

function renderPage(path: string, props: PageProps) {
  if (path === '/' || path === '/subscriptions') return <Home {...props} tab="subscriptions" />
  if (path === '/hosts') return <Hosts {...props} />
  if (path === '/bundles/new') return <BundleEditor {...props} />
  if (path.startsWith('/bundles/')) return <BundleEditor {...props} id={path.slice('/bundles/'.length)} />
  if (path === '/bundles') return <Home {...props} tab="bundles" />
  if (path === '/rules') return <Rules {...props} />
  if (path === '/settings') return <Settings {...props} />
  return <Home {...props} tab="subscriptions" />
}

function agoShort(ts: number) {
  if (!ts) return '—'
  const s = Math.max(0, Math.floor(Date.now() / 1000 - ts))
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m`
  return `${Math.floor(s / 3600)}h`
}

function syncThemeColor(resolved: 'light' | 'dark') {
  const color = resolved === 'dark' ? '#141416' : '#faf9f7'
  const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
  if (metas.length === 0) {
    const meta = document.createElement('meta')
    meta.name = 'theme-color'
    meta.content = color
    document.head.appendChild(meta)
    return
  }
  metas.forEach((meta, i) => {
    if (i === 0) {
      meta.removeAttribute('media')
      meta.setAttribute('content', color)
    } else {
      meta.remove()
    }
  })
}

function useTheme() {
  const stored = (localStorage.getItem('weft-theme') as Theme) || 'auto'
  const [theme, setTheme] = useState<Theme>(stored)
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const resolved = theme === 'auto' ? (media.matches ? 'dark' : 'light') : theme
      document.documentElement.dataset.theme = resolved
      syncThemeColor(resolved)
    }
    apply()
    media.addEventListener('change', apply)
    localStorage.setItem('weft-theme', theme)
    return () => media.removeEventListener('change', apply)
  }, [theme])
  return [theme, setTheme] as const
}

export { notify }
