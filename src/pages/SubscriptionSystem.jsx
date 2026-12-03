/**
 * SubscriptionSystem — company-side subscription page.
 * Shows the current plan, usage against plan limits, the plan catalogue (managed by the
 * Super Admin) and lets the Company Owner upgrade / downgrade.
 *
 * Paid plans use a DUMMY QR payment (test only). "Payment Done" is recorded by the backend as
 * 'Test Paid (Simulated)' and is never treated as a verified payment. Downgrades keep all
 * company data; only access changes.
 */
import { useState, useEffect, useCallback } from 'react'
import { Crown, Check, CreditCard, RefreshCw, AlertCircle, CheckCircle, ChevronLeft, ChevronRight, ShieldCheck } from 'lucide-react'
import { subscriptionApi } from '../api/systemApi'
import { useAuth } from '../context/AuthContext'

const PAGE_SIZE = 10

const PLAN_STYLE = {
  Free:     { color: '#64748B', bgColor: '#F8FAFC', badge: 'badge-gray' },
  Silver:   { color: '#06B6D4', bgColor: '#ECFEFF', badge: 'badge-cyan' },
  Gold:     { color: '#F59E0B', bgColor: '#FFFBEB', badge: 'badge-yellow' },
  Platinum: { color: '#8B5CF6', bgColor: '#F5F3FF', badge: 'badge-purple' },
}
const styleOf = (key) => PLAN_STYLE[key] || PLAN_STYLE.Free

const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'
const limitText = (n) => (Number(n) > 0 ? Number(n).toLocaleString('en-IN') : 'Unlimited')

// Decorative placeholder (not scannable) for the test payment step.
function DummyQr({ size = 160 }) {
  const n = 25
  const cells = []
  let seed = 11
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }
  const inFinder = (x, y) => (x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!inFinder(x, y) && rnd() > 0.52) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />)
  }
  const finder = (x, y) => (
    <g key={`f${x}${y}`}><rect x={x} y={y} width="7" height="7" /><rect x={x + 1} y={y + 1} width="5" height="5" fill="#fff" /><rect x={x + 2} y={y + 2} width="3" height="3" /></g>
  )
  return (
    <svg width={size} height={size} viewBox={`-1 -1 ${n + 2} ${n + 2}`} role="img" aria-label="Dummy test QR code" style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 8 }}>
      <g fill="#111827">{cells}{finder(0, 0)}{finder(n - 7, 0)}{finder(0, n - 7)}</g>
    </svg>
  )
}

export default function SubscriptionSystem() {
  const { user, refreshUser } = useAuth()
  const isOwner = user?.role === 'Company Owner'

  const [tab,            setTab]            = useState('plans')
  const [page,           setPage]           = useState(1)
  const [history,        setHistory]        = useState([])
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [plans,          setPlans]          = useState([])
  const [showUpgrade,    setShowUpgrade]    = useState(null)   // plan key
  const [upgrading,      setUpgrading]      = useState(false)
  const [successMsg,     setSuccessMsg]     = useState('')
  const [errorMsg,       setErrorMsg]       = useState('')
  const [currentInfo,    setCurrentInfo]    = useState(null)
  const [loadingCurrent, setLoadingCurrent] = useState(true)

  const toast = (msg, type = 'success') => {
    if (type === 'success') { setSuccessMsg(msg); setTimeout(() => setSuccessMsg(''), 6000) }
    else                    { setErrorMsg(msg);   setTimeout(() => setErrorMsg(''),   6000) }
  }

  const fetchCurrent = useCallback(async () => {
    setLoadingCurrent(true)
    try {
      const [cur, pl] = await Promise.all([subscriptionApi.getCurrent(), subscriptionApi.plans()])
      setCurrentInfo(cur?.data || cur)
      setPlans((pl?.data || pl)?.plans || [])
    } catch (err) {
      setCurrentInfo({ plan: 'Free', subscription: null, company_name: '', entitlements: null, usage: {} })
      toast(err?.response?.data?.message || 'Could not load subscription details.', 'error')
    } finally {
      setLoadingCurrent(false)
    }
  }, [])

  const fetchHistory = useCallback(async () => {
    setLoadingHistory(true)
    try {
      const res = await subscriptionApi.list()
      const d = res?.data || res
      setHistory(Array.isArray(d) ? d : [])
    } catch {
      setHistory([])
    } finally {
      setLoadingHistory(false)
    }
  }, [])

  useEffect(() => { fetchCurrent() }, [fetchCurrent])
  useEffect(() => { if (tab === 'history') fetchHistory() }, [tab, fetchHistory])

  const ent            = currentInfo?.entitlements
  const usage          = currentInfo?.usage || {}
  const currentPlanKey = ent?.plan_key || currentInfo?.plan || 'Free'
  const currentPlan    = plans.find(p => p.key === currentPlanKey) || { key: currentPlanKey, name: currentPlanKey, price: 0, facilities: [], limits: {} }
  const currentStyle   = styleOf(currentPlanKey)
  const expired        = Boolean(ent?.is_expired)
  const expiryStr      = ent?.expires_at ? fmtDate(ent.expires_at) : null
  const targetPlan     = plans.find(p => p.key === showUpgrade)
  const targetPaid     = Number(targetPlan?.price) > 0
  const isDowngrade    = targetPlan && (targetPlan.sort_order || 0) < (currentPlan.sort_order || 0)

  // Upgrade / downgrade / renew. Paid plans: dummy QR + "Payment Done".
  const handleChangePlan = async () => {
    if (!targetPlan) return
    setUpgrading(true)
    try {
      await subscriptionApi.create({ plan: targetPlan.key, payment_done: targetPaid })
      setShowUpgrade(null)
      toast(`Your plan is now ${targetPlan.name}. Reloading your menu…`)
      await refreshUser()          // reload permissions + plan
      // Reload so every screen reloads its data with the new plan.
      setTimeout(() => window.location.assign('/dashboard'), 900)
    } catch (err) {
      toast(err.response?.data?.message || 'Plan change failed. Please try again.', 'error')
    } finally {
      setUpgrading(false)
    }
  }

  if (loadingCurrent) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 300 }}>
        <RefreshCw style={{ width: 24, animation: 'spin 1s linear infinite', color: 'var(--primary)' }} />
      </div>
    )
  }

  const usageRows = [
    ['Users', usage.users, ent?.limits?.users],
    ['Products', usage.products, ent?.limits?.products],
    ['Customers', usage.customers, ent?.limits?.customers],
    ['Enquiries', usage.enquiries, ent?.limits?.enquiries],
  ]

  return (
    <>
      <div className="breadcrumb">
        <span>System</span><span className="breadcrumb-sep">›</span>
        <span className="breadcrumb-active">Subscription</span>
      </div>

      {successMsg && (
        <div className="alert alert-info" style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
          <CheckCircle style={{ color: 'var(--success)', width: 16, flexShrink: 0 }} />
          <span style={{ fontWeight: 600 }}>{successMsg}</span>
          <button style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', fontSize: 16 }} onClick={() => setSuccessMsg('')}>✕</button>
        </div>
      )}
      {errorMsg && (
        <div className="alert alert-danger" style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertCircle style={{ color: 'var(--danger)', width: 16, flexShrink: 0 }} />
          <span style={{ fontWeight: 600 }}>{errorMsg}</span>
          <button style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', fontSize: 16 }} onClick={() => setErrorMsg('')}>✕</button>
        </div>
      )}

      {/* ── Current plan banner ── */}
      <div style={{
        background: `linear-gradient(135deg, ${currentStyle.color} 0%, ${currentStyle.color}CC 100%)`,
        borderRadius: 12, padding: '20px 24px', marginBottom: 20, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ width: 52, height: 52, borderRadius: 12, background: 'rgba(255,255,255,.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Crown style={{ width: 26 }} />
          </div>
          <div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>{currentPlan.name} Plan {expired && '· Expired'}</div>
            <div style={{ fontSize: 13, opacity: 0.85 }}>
              {currentInfo?.company_name || 'Your Company'}
              {expiryStr ? ` · ${expired ? 'Expired' : 'Expires'} ${expiryStr}` : ' · No expiry'}
            </div>
            <div style={{ fontSize: 12, opacity: 0.75, marginTop: 2 }}>
              Payment: {ent?.payment_status || 'Free'}
            </div>
          </div>
        </div>
        <button className="btn btn-ghost" style={{ color: '#fff', border: '1px solid rgba(255,255,255,.4)' }} onClick={fetchCurrent}>
          <RefreshCw style={{ width: 13 }} />
        </button>
      </div>

      {/* ── Usage vs limits ── */}
      <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)', marginBottom: 20 }}>
        {usageRows.map(([label, used, limit]) => {
          const pct = limit > 0 ? Math.min(100, ((used || 0) / limit) * 100) : 0
          return (
            <div key={label} className="stat-card" style={{ padding: '14px 16px' }}>
              <div className="stat-info" style={{ width: '100%' }}>
                <div className="stat-label">{label}</div>
                <div className="stat-value" style={{ fontSize: 16 }}>{used ?? 0} / {limitText(limit)}</div>
                {limit > 0 && (
                  <div style={{ height: 5, borderRadius: 3, background: 'var(--border)', marginTop: 6 }}>
                    <div style={{ width: `${pct}%`, height: '100%', borderRadius: 3, background: pct >= 90 ? 'var(--danger)' : 'var(--primary)' }} />
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {!isOwner && (
        <div className="alert alert-info" style={{ marginBottom: 16 }}>
          <span>Only the Company Owner can change the subscription plan.</span>
        </div>
      )}

      {/* ── Tabs ── */}
      <div className="tabs">
        {[['plans', 'Plans & Pricing'], ['history', 'Billing History']].map(([key, label]) => (
          <button key={key} className={`tab-btn${tab === key ? ' active' : ''}`} onClick={() => { setTab(key); setPage(1) }}>{label}</button>
        ))}
      </div>

      {/* ══════════════ PLANS TAB ══════════════ */}
      {tab === 'plans' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
          {plans.map(plan => {
            const st = styleOf(plan.key)
            const isCurrent = plan.key === currentPlanKey && !expired
            const price = Number(plan.price) || 0
            const lower = (plan.sort_order || 0) < (currentPlan.sort_order || 0)
            return (
              <div key={plan.key} className="card" style={{
                position: 'relative',
                border: isCurrent ? `2px solid ${st.color}` : undefined,
                boxShadow: isCurrent ? `0 0 0 4px ${st.color}18` : undefined,
              }}>
                {isCurrent && (
                  <div style={{ position: 'absolute', top: -13, right: 16, background: 'var(--success)', color: '#fff', fontSize: 11, fontWeight: 700, padding: '3px 12px', borderRadius: 20 }}>
                    ✓ Active Plan
                  </div>
                )}
                <div className="card-body" style={{ padding: 20 }}>
                  <div style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <Crown style={{ width: 20, color: st.color }} />
                      <span style={{ fontWeight: 800, fontSize: 16, color: st.color }}>{plan.name} Plan</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{plan.description}</div>
                  </div>

                  <div style={{ marginBottom: 16, padding: 12, borderRadius: 8, background: st.bgColor }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                      <span style={{ fontSize: 28, fontWeight: 800, color: st.color }}>{price === 0 ? 'Free' : `₹${price.toLocaleString('en-IN')}`}</span>
                      {price > 0 && <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>/ {plan.duration_days === 30 || !plan.duration_days ? 'month' : `${plan.duration_days} days`}</span>}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                      Users: {limitText(plan.limits?.users)}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
                    {(plan.facilities || []).map(text => (
                      <div key={text} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12 }}>
                        <Check style={{ width: 14, color: 'var(--success)', flexShrink: 0, marginTop: 1 }} />
                        <span>{text}</span>
                      </div>
                    ))}
                  </div>

                  {isCurrent ? (
                    <button className="btn" style={{ width: '100%', justifyContent: 'center', background: st.bgColor, color: st.color, border: `1px solid ${st.color}`, cursor: 'default' }} disabled>
                      ✓ Current Plan
                    </button>
                  ) : (
                    <button className="btn btn-primary" disabled={!isOwner}
                      style={{ width: '100%', justifyContent: 'center', background: st.color }}
                      onClick={() => setShowUpgrade(plan.key)}>
                      {plan.key === currentPlanKey ? 'Renew Plan' : lower ? 'Downgrade' : 'Upgrade Now'}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* ══════════════ BILLING HISTORY TAB ══════════════ */}
      {tab === 'history' && (() => {
        const total      = history.length
        const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
        const safePage   = Math.min(page, totalPages)
        const paged      = history.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
        return (
          <div className="card">
            <div className="card-header">
              <span className="card-title">Billing History</span>
              <button className="btn btn-secondary btn-xs" onClick={fetchHistory} disabled={loadingHistory}>
                <RefreshCw style={{ width: 13, animation: loadingHistory ? 'spin 1s linear infinite' : 'none' }} />
              </button>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Plan</th><th>Price</th><th>Payment</th><th>Start Date</th><th>Expiry</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {loadingHistory ? (
                    <tr><td colSpan={6} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>Loading…</td></tr>
                  ) : history.length === 0 ? (
                    <tr><td colSpan={6} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>No billing history yet.</td></tr>
                  ) : paged.map(h => (
                    <tr key={h._id}>
                      <td><span className={`badge ${styleOf(h.plan).badge}`}>{h.plan_name || h.plan}</span></td>
                      <td style={{ fontWeight: 600 }}>{Number(h.price) > 0 ? `₹${Number(h.price).toLocaleString('en-IN')}` : 'Free'}</td>
                      <td style={{ fontSize: 12 }}>{h.payment_status || '—'}</td>
                      <td style={{ fontSize: 12 }}>{fmtDate(h.starts_at)}</td>
                      <td style={{ fontSize: 12 }}>{h.expires_at ? fmtDate(h.expires_at) : 'No expiry'}</td>
                      <td><span className={`badge ${h.status === 'Active' ? 'badge-green' : 'badge-gray'}`}>{h.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {totalPages > 1 && (
              <div className="pagination">
                <span className="pagination-info">{(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, total)} of {total}</span>
                <button className="pagination-btn" disabled={safePage === 1} onClick={() => setPage(p => Math.max(1, p - 1))}><ChevronLeft size={13} /></button>
                <button className="pagination-btn" disabled={safePage === totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}><ChevronRight size={13} /></button>
              </div>
            )}
          </div>
        )
      })()}

      {/* ══════════════ UPGRADE / DOWNGRADE MODAL ══════════════ */}
      {targetPlan && (
        <div className="modal-overlay" onClick={() => !upgrading && setShowUpgrade(null)}>
          <div className="modal" style={{ maxWidth: 480 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <span className="modal-title">
                {targetPlan.key === currentPlanKey ? 'Renew' : isDowngrade ? 'Downgrade to' : 'Upgrade to'} {targetPlan.name} Plan
              </span>
              <button className="btn-ghost" onClick={() => setShowUpgrade(null)}>✕</button>
            </div>
            <div className="modal-body">
              {isDowngrade && (
                <div className="alert alert-info" style={{ marginBottom: 14 }}>
                  <AlertCircle />
                  <span>Modules not included in the {targetPlan.name} plan will be locked. <b>Your data is kept</b> and is available again if you upgrade.</span>
                </div>
              )}
              {targetPaid ? (
                <div style={{ textAlign: 'center' }}>
                  <div className="alert alert-info" style={{ marginBottom: 12, textAlign: 'left' }}>
                    <ShieldCheck />
                    <span><b>Test mode.</b> Dummy QR for testing. No money is charged; this is recorded as a simulated payment, not a verified one.</span>
                  </div>
                  <div style={{ fontSize: 14, marginBottom: 8 }}>
                    <b>{targetPlan.name}</b> · <b>₹{Number(targetPlan.price).toLocaleString('en-IN')}</b>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center' }}><DummyQr /></div>
                </div>
              ) : (
                <div style={{ fontSize: 14 }}>The Free plan needs no payment.</div>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" disabled={upgrading} onClick={() => setShowUpgrade(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={upgrading} onClick={handleChangePlan}>
                {upgrading
                  ? <><RefreshCw style={{ width: 13, animation: 'spin 1s linear infinite' }} /> Processing…</>
                  : <><CreditCard style={{ width: 14 }} /> {targetPaid ? 'Payment Done' : 'Confirm'}</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
