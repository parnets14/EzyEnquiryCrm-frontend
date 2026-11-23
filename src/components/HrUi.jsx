/**
 * Small shared building blocks for the HR pages (dashboard, leave, onboarding,
 * exit, settings, My Space) so they look and behave the same.
 */
import { useState, useCallback, useRef, useEffect } from 'react'
import { X, Loader2 } from 'lucide-react'

export const ORANGE = '#F26522'
export const NAVY = '#1E2D4A'

export const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })
export const fmtDate = (d) => {
  if (!d) return '—'
  const x = new Date(d)
  return isNaN(x) ? '—' : x.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}
export const isoDay = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '')
export const todayISO = () => new Date().toISOString().slice(0, 10)

/** API responses are { success, data } — return the payload whichever way it arrives. */
export const unwrap = (res) => res?.data ?? res
export const errMsg = (err, fallback = 'Something went wrong') =>
  err?.response?.data?.message || err?.message || fallback

/** Tiny toast: const { toast, Toast } = useToast(); render <Toast />; call toast('Saved'). */
export function useToast() {
  const [t, setT] = useState(null)
  const timer = useRef()
  const toast = useCallback((msg, type = 'success') => {
    setT({ msg, type })
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setT(null), 3800)
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])
  const Toast = () => t ? (
    <div role="status" style={{
      position: 'fixed', top: 18, right: 18, zIndex: 3000, maxWidth: 380, padding: '12px 16px', borderRadius: 10,
      color: '#fff', fontSize: 13, fontWeight: 600, boxShadow: '0 8px 24px rgba(0,0,0,.2)',
      background: t.type === 'error' ? '#DC2626' : '#059669',
    }}>{t.msg}</div>
  ) : null
  return { toast, Toast }
}

export function PageHeader({ title, desc, actions, crumbs = [] }) {
  return (
    <>
      <div className="breadcrumb">
        <span>HR &amp; Admin</span>
        {crumbs.map(c => <span key={c} style={{ display: 'contents' }}><span className="breadcrumb-sep">›</span><span>{c}</span></span>)}
        <span className="breadcrumb-sep">›</span><span className="breadcrumb-active">{title}</span>
      </div>
      <div className="page-header">
        <div className="page-header-left">
          <div className="page-title">{title}</div>
          {desc && <div className="page-desc">{desc}</div>}
        </div>
        {actions && <div className="page-header-actions">{actions}</div>}
      </div>
    </>
  )
}

export function StatCard({ icon: Icon, label, value, sub, color = 'blue' }) {
  return (
    <div className="stat-card" style={{ padding: '14px 16px' }}>
      <div className={`stat-icon ${color}`}>{Icon && <Icon />}</div>
      <div className="stat-info">
        <div className="stat-label">{label}</div>
        <div className="stat-value" style={{ fontSize: 20 }}>{value}</div>
        {sub && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{sub}</div>}
      </div>
    </div>
  )
}

export function Modal({ title, onClose, children, footer, width = 560 }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: width }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <span className="modal-title">{title}</span>
          <button className="btn-ghost" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  )
}

export function Field({ label, children, hint, required }) {
  return (
    <div className="form-group">
      <label className="form-label">{label}{required && ' *'}</label>
      {children}
      {hint && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{hint}</div>}
    </div>
  )
}

const BADGE = {
  Pending: 'badge-yellow', Approved: 'badge-green', Rejected: 'badge-red', Cancelled: 'badge-gray',
  Issued: 'badge-blue', Signed: 'badge-green', Waived: 'badge-gray',
  Active: 'badge-green', Probation: 'badge-orange', Confirmed: 'badge-green', Notice: 'badge-yellow', Exited: 'badge-gray',
  Resigned: 'badge-yellow', Cleared: 'badge-blue', Settled: 'badge-green',
  Paid: 'badge-green', Processed: 'badge-blue',
}
export const StatusBadge = ({ status }) => <span className={`badge ${BADGE[status] || 'badge-gray'}`}>{status}</span>

export const Spinner = () => <div style={{ padding: 40, textAlign: 'center' }}><Loader2 className="spin" size={22} style={{ animation: 'spin 1s linear infinite' }} /></div>

export const Empty = ({ icon: Icon, title, hint }) => (
  <div style={{ padding: '44px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
    {Icon && <Icon size={34} style={{ opacity: .3, marginBottom: 10 }} />}
    <div style={{ fontWeight: 700, color: 'var(--text)' }}>{title}</div>
    {hint && <div style={{ fontSize: 12.5, marginTop: 4 }}>{hint}</div>}
  </div>
)

/** Progress bar */
export const Bar = ({ percent, color = ORANGE }) => (
  <div style={{ height: 6, background: '#EEF2F7', borderRadius: 4, overflow: 'hidden' }}>
    <div style={{ width: `${Math.min(100, Math.max(0, percent))}%`, height: '100%', background: color, transition: 'width .3s' }} />
  </div>
)
