/**
 * SubscriptionNotice — global modal shown when the backend rejects an action because
 * of the subscription (feature not in plan, plan limit reached, plan expired).
 * Listens for the 'subscription-restricted' event dispatched by the axios interceptor.
 */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lock, Crown, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { UPGRADE_MESSAGE } from '../config/permissions'

export default function SubscriptionNotice() {
  const navigate = useNavigate()
  const { refreshUser } = useAuth()
  const [notice, setNotice] = useState(null)

  useEffect(() => {
    const handler = (event) => {
      setNotice(event.detail || { message: UPGRADE_MESSAGE })
      // The plan may have changed or expired since the last load; re-sync the menu.
      refreshUser?.().catch(() => {})
    }
    window.addEventListener('subscription-restricted', handler)
    return () => window.removeEventListener('subscription-restricted', handler)
  }, [refreshUser])

  if (!notice) return null
  const close = () => setNotice(null)

  return (
    <div className="modal-overlay" onClick={close} style={{ zIndex: 3000 }}>
      <div className="modal" style={{ maxWidth: 440 }} onClick={e => e.stopPropagation()} role="alertdialog" aria-modal="true">
        <div className="modal-header">
          <span className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Lock size={16} /> Upgrade Required
          </span>
          <button className="btn-ghost" onClick={close} aria-label="Close"><X size={16} /></button>
        </div>
        <div className="modal-body" style={{ textAlign: 'center', padding: '20px 24px' }}>
          <p style={{ margin: 0, fontSize: 14, color: '#475569', lineHeight: 1.55 }}>{notice.message || UPGRADE_MESSAGE}</p>
          {notice.limit > 0 && (
            <p style={{ margin: '10px 0 0', fontSize: 12, color: '#94A3B8' }}>
              Used {notice.used} of {notice.limit}
            </p>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={close}>Close</button>
          <button className="btn btn-primary" onClick={() => { close(); navigate('/system/subscription') }}>
            <Crown size={14} /> Upgrade Plan
          </button>
        </div>
      </div>
    </div>
  )
}
