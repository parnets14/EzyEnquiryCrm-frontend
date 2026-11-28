/**
 * UpgradeRequired — shown when a module / feature is not part of the company's
 * subscription plan (or the subscription has expired). Used by <RequireAccess>
 * for direct URL access, and by <SubscriptionNotice> for blocked actions.
 */
import { useNavigate } from 'react-router-dom'
import { Lock, Crown } from 'lucide-react'
import { UPGRADE_MESSAGE, EXPIRED_MESSAGE, getSubscription, isSubscriptionExpired } from '../config/permissions'

export default function UpgradeRequired({ message, compact = false, onNavigate }) {
  const navigate = useNavigate()
  const sub = getSubscription()
  const expired = isSubscriptionExpired()
  const text = message || (expired ? EXPIRED_MESSAGE : UPGRADE_MESSAGE)

  const goUpgrade = () => {
    if (onNavigate) onNavigate()
    navigate('/system/subscription')
  }

  return (
    <div
      role="alert"
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        textAlign: 'center', padding: compact ? '24px 16px' : '64px 24px', minHeight: compact ? 0 : '60vh', gap: 14,
      }}
    >
      <div
        style={{
          width: 72, height: 72, borderRadius: '50%',
          background: 'rgba(242,101,34,0.12)', color: '#F26522',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <Lock size={32} />
      </div>
      <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#1E2D4A' }}>
        {expired ? 'Subscription Expired' : 'Upgrade Required'}
      </h2>
      <p style={{ margin: 0, fontSize: 14, color: '#64748B', maxWidth: 460, lineHeight: 1.5 }}>{text}</p>
      {sub?.plan_name && (
        <p style={{ margin: 0, fontSize: 12, color: '#94A3B8' }}>
          Current plan: <b>{sub.plan_name}</b>
        </p>
      )}
      <button
        type="button"
        className="btn btn-primary"
        onClick={goUpgrade}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 4 }}
      >
        <Crown size={15} /> Upgrade Plan
      </button>
    </div>
  )
}
