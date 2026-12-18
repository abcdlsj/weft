import { useTranslation } from 'react-i18next'
import { Icon } from '../icons'
import { Bundles } from './Bundles'
import { Subscriptions } from './Subscriptions'
import type { PageProps } from '../App'

export function Home(props: PageProps & { tab: 'subscriptions' | 'bundles' }) {
  const { t } = useTranslation()
  const { state, navigate, tab } = props
  const { stats, subscriptions } = state
  const offlineCount = Math.max(0, stats.hostsTotal - stats.hostsOnline)
  const deviceCount = new Set(subscriptions.flatMap((s) => (s.devices ?? []).map((d) => d.device))).size

  return (
    <>
      <div className="fleet-strip" aria-label={t('集群状态')}>
        <button
          type="button"
          className="fleet-strip-item"
          onClick={() => navigate('/hosts')}
        >
          <span className="live-dot" data-warn={offlineCount > 0} />
          <span className="fleet-strip-label">{t('在线机器')}</span>
          <strong className="num">
            {stats.hostsOnline}
            <span className="muted">/{stats.hostsTotal}</span>
          </strong>
        </button>

        <span className="fleet-strip-sep" aria-hidden="true" />

        <button
          type="button"
          className="fleet-strip-item"
          onClick={() => navigate('/hosts')}
        >
          <span className="fleet-strip-label">{t('可用节点')}</span>
          <strong className="num">
            {stats.nodesAlive}
            <span className="muted">/{stats.nodesTotal}</span>
          </strong>
        </button>

        <span className="fleet-strip-sep" aria-hidden="true" />

        <div className="fleet-strip-item fleet-strip-static">
          <span className="fleet-strip-label">{t('订阅拉取')}</span>
          <strong className="num">{stats.subHits}</strong>
          <span className="muted num small">· {t('{{devices}} 台设备', { devices: deviceCount })}</span>
        </div>

        <div className="home-seg" role="tablist" aria-label={t('订阅')}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'subscriptions'}
            className={tab === 'subscriptions' ? 'active' : undefined}
            onClick={() => navigate('/')}
          >
            <Icon name="link" size={14} />
            <span>{t('订阅链接')}</span>
            <span className="home-seg-count num">{state.subscriptions.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'bundles'}
            className={tab === 'bundles' ? 'active' : undefined}
            onClick={() => navigate('/bundles')}
          >
            <Icon name="layers" size={14} />
            <span>{t('节点编排')}</span>
            <span className="home-seg-count num">{state.bundles.length}</span>
          </button>
        </div>
      </div>

      {tab === 'bundles' ? <Bundles {...props} /> : <Subscriptions {...props} />}
    </>
  )
}
