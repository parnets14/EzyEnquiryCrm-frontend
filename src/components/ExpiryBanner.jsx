/**
 * ExpiryBanner â€” slim notice at the top of every page for company users when the
 * subscription has expired or is about to (within 7 days). Super Admin never sees it.
 */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { getSubscription, isSubscriptionExpired, onPermissionsChange } from '../config/permissions'

export default function ExpiryBanner() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [, tick] = useState(0)
  useEffect(() => onPermissionsChange(() => tick(t => t + 1)), [])

  if (!user || user.role === 'Super Admin') return null
  const sub = getSubscription()
  if (!sub) return null

  const expired = isSubscriptionExpired()
  const daysLeft = sub.expires_at ? Math.ceil((new Date(sub.expires_at).getTime() - new Date().getTime()) / 86400000) : null
  if (!expired && !(daysLeft !== null && daysLeft <= 7)) return null

  return (
    <div
      role="status"
      style={{
        display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
        padding: '10px 14px', marginBottom: 16, borderRadius: 10, fontSize: 13,
        background: expired ? '#FEF2F2' : '#FFFBEB',
        border: `1px solid ${expired ? '#FECACA' : '#FDE68A'}`,
        color: expired ? '#991B1B' : '#92400E',
      }}
    >
      <AlertTriangle size={16} style={{ flexShrink: 0 }} />
      <span style={{ flex: 1 }}>
        {expired
          ? `Your ${sub.plan_name} subscription has expired. Premium modules are locked and your data is kept safe. Renew or upgrade to restore access.`
          : `Your ${sub.plan_name} subscription expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}.`}
      </span>
      <button className="btn btn-primary btn-sm" onClick={() => navigate('/system/subscription')}>
        {expired ? 'Renew / Upgrade' : 'Renew Plan'}
      </button>
    </div>
  )
}
