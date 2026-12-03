/**
 * AdminSubscriptionManagement — Super Admin console for subscriptions.
 *   Companies tab : every registered company with plan, payment, dates, status and enabled
 *                   modules; view details, change plan (upgrade / downgrade), extend expiry,
 *                   suspend / reactivate the subscription.
 *   Plans tab     : edit price, duration, usage limits, module access, features and the
 *                   facilities text for Free / Silver / Gold / Platinum.
 * No company registration approval is needed (self-service sign-ups activate after OTP).
 * Downgrading never deletes company data; it only changes what the company can open.
 */
import { useState, useEffect, useCallback, useMemo } from 'react'
import { Crown, RefreshCw, Search, Eye, Repeat, CalendarPlus, X, Save, AlertCircle, CheckCircle } from 'lucide-react'
import { subscriptionApi } from '../api/systemApi'

const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'
const inr = (n) => (Number(n) > 0 ? `₹${Number(n).toLocaleString('en-IN')}` : 'Free')
const BADGE = { Free: 'badge-gray', Silver: 'badge-cyan', Gold: 'badge-yellow', Platinum: 'badge-purple' }
const STATUS_BADGE = { Active: 'badge-green', Expired: 'badge-red', Suspended: 'badge-orange', Cancelled: 'badge-gray' }

export default function AdminSubscriptionManagement() {
  const [tab, setTab] = useState('companies')
  const [rows, setRows] = useState([])
  const [plans, setPlans] = useState([])
  const [catalog, setCatalog] = useState({ modules: [], features: [] })
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [planFilter, setPlanFilter] = useState('All')
  const [msg, setMsg] = useState({ type: '', text: '' })

  const [viewing, setViewing] = useState(null)      // { company_id, data }
  const [changing, setChanging] = useState(null)    // company row
  const [extending, setExtending] = useState(null)  // company row

  const flash = (type, text) => { setMsg({ type, text }); setTimeout(() => setMsg({ type: '', text: '' }), 6000) }
  const errText = (err, fallback) => err?.response?.data?.message || fallback

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [all, pl] = await Promise.all([subscriptionApi.adminAll(), subscriptionApi.adminPlans()])
      setRows((all?.data || all)?.subscriptions || [])
      const p = pl?.data || pl
      setPlans(p?.plans || [])
      setCatalog({ modules: p?.modules || [], features: p?.features || [] })
    } catch (err) {
      flash('error', errText(err, 'Failed to load subscriptions.'))
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { load() }, [load])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter(r =>
      (planFilter === 'All' || r.plan === planFilter) &&
      (!q || [r.company_name, r.company_code, r.owner_name, r.mobile, r.email].some(v => String(v || '').toLowerCase().includes(q))),
    )
  }, [rows, search, planFilter])

  const openView = async (row) => {
    setViewing({ company_id: row.company_id, row, data: null })
    try {
      const res = await subscriptionApi.adminCompany(row.company_id)
      setViewing({ company_id: row.company_id, row, data: res?.data || res })
    } catch (err) {
      flash('error', errText(err, 'Could not load the company subscription.'))
      setViewing(null)
    }
  }

  const setStatus = async (row, status) => {
    try {
      await subscriptionApi.adminSetStatus(row.company_id, status)
      flash('success', `${row.company_name}: subscription ${status === 'Active' ? 'reactivated' : status.toLowerCase()}.`)
      load()
    } catch (err) { flash('error', errText(err, 'Status change failed.')) }
  }

  return (
    <>
      <div className="breadcrumb">
        <span>System</span><span className="breadcrumb-sep">›</span>
        <span className="breadcrumb-active">Subscription Management</span>
      </div>

      {msg.text && (
        <div className={`alert ${msg.type === 'error' ? 'alert-danger' : 'alert-info'}`} style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
          {msg.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle size={16} style={{ color: 'var(--success)' }} />}
          <span style={{ fontWeight: 600 }}>{msg.text}</span>
        </div>
      )}

      <div className="tabs">
        {[['companies', 'Companies & Subscriptions'], ['plans', 'Plans, Pricing & Access']].map(([key, label]) => (
          <button key={key} className={`tab-btn${tab === key ? ' active' : ''}`} onClick={() => setTab(key)}>{label}</button>
        ))}
        <button className="btn btn-secondary btn-sm" style={{ marginLeft: 'auto' }} onClick={load} disabled={loading}>
          <RefreshCw size={13} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} /> Refresh
        </button>
      </div>

      {/* ═════════ Companies ═════════ */}
      {tab === 'companies' && (
        <div className="card">
          <div className="card-header" style={{ gap: 10, flexWrap: 'wrap' }}>
            <span className="card-title">{filtered.length} compan{filtered.length === 1 ? 'y' : 'ies'}</span>
            <div style={{ display: 'flex', gap: 8, marginLeft: 'auto', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative' }}>
                <Search size={13} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
                <input className="form-control" style={{ paddingLeft: 28, width: 220 }} placeholder="Search company, owner, mobile…" value={search} onChange={e => setSearch(e.target.value)} />
              </div>
              <select className="form-control" style={{ width: 130 }} value={planFilter} onChange={e => setPlanFilter(e.target.value)}>
                <option value="All">All plans</option>
                {plans.map(p => <option key={p.key} value={p.key}>{p.name}</option>)}
              </select>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Company</th><th>Contact</th><th>Plan</th><th>Payment</th><th>Registered</th>
                  <th>Start</th><th>Expiry</th><th>Status</th><th>Modules</th><th style={{ width: 150 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={10} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>Loading…</td></tr>
                ) : filtered.length === 0 ? (
                  <tr><td colSpan={10} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>No companies found.</td></tr>
                ) : filtered.map(r => (
                  <tr key={r.company_id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{r.company_name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{r.company_code} · {r.biz_type}</div>
                    </td>
                    <td style={{ fontSize: 12 }}>
                      <div>{r.owner_name || '—'}</div>
                      <div style={{ color: 'var(--text-muted)' }}>{r.mobile}</div>
                      <div style={{ color: 'var(--text-muted)' }}>{r.email}</div>
                    </td>
                    <td><span className={`badge ${BADGE[r.plan] || 'badge-gray'}`}>{r.plan}</span></td>
                    <td style={{ fontSize: 12 }}>{r.payment_status}</td>
                    <td style={{ fontSize: 12 }}>{fmtDate(r.registered_at)}</td>
                    <td style={{ fontSize: 12 }}>{fmtDate(r.started_at)}</td>
                    <td style={{ fontSize: 12 }}>{r.expires_at ? fmtDate(r.expires_at) : 'No expiry'}</td>
                    <td><span className={`badge ${STATUS_BADGE[r.subscription_status] || 'badge-gray'}`}>{r.subscription_status}</span></td>
                    <td style={{ fontSize: 12 }} title={(r.enabled_modules || []).join(', ')}>{(r.enabled_modules || []).length} modules</td>
                    <td>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button className="btn btn-secondary btn-xs" title="View subscription" onClick={() => openView(r)}><Eye size={13} /></button>
                        <button className="btn btn-secondary btn-xs" title="Change plan (upgrade / downgrade)" onClick={() => setChanging(r)}><Repeat size={13} /></button>
                        <button className="btn btn-secondary btn-xs" title="Extend expiry" onClick={() => setExtending(r)}><CalendarPlus size={13} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ═════════ Plans ═════════ */}
      {tab === 'plans' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {plans.map(plan => (
            <PlanEditor key={plan.key} plan={plan} catalog={catalog}
              onSaved={(text) => { flash('success', text); load() }}
              onError={(text) => flash('error', text)} />
          ))}
        </div>
      )}

      {viewing && <ViewModal viewing={viewing} onClose={() => setViewing(null)} onStatus={setStatus} />}
      {changing && (
        <ChangePlanModal row={changing} plans={plans} onClose={() => setChanging(null)}
          onDone={(text) => { setChanging(null); flash('success', text); load() }}
          onError={(text) => flash('error', text)} />
      )}
      {extending && (
        <ExtendModal row={extending} onClose={() => setExtending(null)}
          onDone={(text) => { setExtending(null); flash('success', text); load() }}
          onError={(text) => flash('error', text)} />
      )}
    </>
  )
}

/* ── Plan editor: price, duration, limits, modules, features, facilities ── */
function PlanEditor({ plan, catalog, onSaved, onError }) {
  const allModules = (plan.raw_modules || []).includes('*')
  const [f, setF] = useState(() => ({
    price: plan.price, duration_days: plan.duration_days, is_active: plan.is_active,
    description: plan.description || '',
    limits: { users: plan.limits?.users || 0, products: plan.limits?.products || 0, customers: plan.limits?.customers || 0, enquiries: plan.limits?.enquiries || 0 },
    modules: new Set(allModules ? catalog.modules.map(m => m.key) : plan.enabled_modules),
    features: new Set(plan.features || []),
    facilities: (plan.facilities || []).join('\n'),
  }))
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  const toggle = (setName, key) => setF(prev => {
    const next = new Set(prev[setName]); next.has(key) ? next.delete(key) : next.add(key)
    return { ...prev, [setName]: next }
  })

  const grouped = useMemo(() => {
    const g = {}
    for (const m of catalog.modules) (g[m.category] ||= []).push(m)
    return g
  }, [catalog.modules])

  const save = async () => {
    setSaving(true)
    try {
      const everyModule = catalog.modules.length > 0 && catalog.modules.every(m => f.modules.has(m.key))
      const res = await subscriptionApi.adminUpdatePlan(plan.key, {
        price: Number(f.price), duration_days: parseInt(f.duration_days, 10) || 0,
        is_active: f.is_active, description: f.description,
        limits: f.limits,
        enabled_modules: everyModule ? ['*'] : [...f.modules],
        features: [...f.features],
        facilities: f.facilities.split('\n'),
      })
      onSaved(`${plan.name}: ${(res?.data || res)?.companies_updated ?? 0} company record(s) refreshed.`)
    } catch (err) {
      onError(err?.response?.data?.message || 'Could not save the plan.')
    } finally { setSaving(false) }
  }

  return (
    <div className="card">
      <div className="card-header" style={{ cursor: 'pointer' }} onClick={() => setOpen(o => !o)}>
        <span className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Crown size={16} /> {plan.name}
          <span className={`badge ${BADGE[plan.key] || 'badge-gray'}`}>{inr(f.price)}</span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 400 }}>
            {plan.company_count} compan{plan.company_count === 1 ? 'y' : 'ies'} · {f.modules.size} modules · {f.features.size} features
          </span>
        </span>
        <span style={{ fontSize: 12, color: 'var(--primary)' }}>{open ? 'Hide' : 'Edit'}</span>
      </div>
      {open && (
        <div className="card-body">
          <div className="form-row">
            <div className="form-group"><label className="form-label">Price (₹)</label>
              <input className="form-control" type="number" min="0" value={f.price} onChange={e => setF(p => ({ ...p, price: e.target.value }))} /></div>
            <div className="form-group"><label className="form-label">Duration (days, 0 = never expires)</label>
              <input className="form-control" type="number" min="0" value={f.duration_days} onChange={e => setF(p => ({ ...p, duration_days: e.target.value }))} /></div>
            <div className="form-group"><label className="form-label">Available for sign-up</label>
              <select className="form-control" value={f.is_active ? 'yes' : 'no'} onChange={e => setF(p => ({ ...p, is_active: e.target.value === 'yes' }))}>
                <option value="yes">Active</option><option value="no">Hidden</option></select></div>
          </div>

          <div className="form-label" style={{ marginTop: 8 }}>Usage limits (0 = unlimited)</div>
          <div className="form-row">
            {[['users', 'Users'], ['products', 'Products'], ['customers', 'Customers'], ['enquiries', 'Enquiries']].map(([k, label]) => (
              <div className="form-group" key={k}><label className="form-label">{label}</label>
                <input className="form-control" type="number" min="0" value={f.limits[k]} onChange={e => setF(p => ({ ...p, limits: { ...p.limits, [k]: e.target.value } }))} /></div>
            ))}
          </div>

          <div className="form-group"><label className="form-label">Description</label>
            <input className="form-control" value={f.description} onChange={e => setF(p => ({ ...p, description: e.target.value }))} /></div>

          <div className="form-label" style={{ marginTop: 8 }}>Module access</div>
          {Object.entries(grouped).map(([category, mods]) => (
            <div key={category} style={{ marginBottom: 8 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>{category}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px' }}>
                {mods.map(m => (
                  <label key={m.key} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                    <input type="checkbox" checked={f.modules.has(m.key)} onChange={() => toggle('modules', m.key)} /> {m.label}
                  </label>
                ))}
              </div>
            </div>
          ))}

          <div className="form-label" style={{ marginTop: 8 }}>Features</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px', marginBottom: 12 }}>
            {catalog.features.map(ft => (
              <label key={ft.key} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                <input type="checkbox" checked={f.features.has(ft.key)} onChange={() => toggle('features', ft.key)} /> {ft.label}
              </label>
            ))}
          </div>

          <div className="form-group"><label className="form-label">Facilities shown to customers (one per line)</label>
            <textarea className="form-control" rows={6} value={f.facilities} onChange={e => setF(p => ({ ...p, facilities: e.target.value }))} /></div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn btn-primary" disabled={saving} onClick={save}>
              <Save size={14} /> {saving ? 'Saving…' : 'Save Plan'}
            </button>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
            Saving applies to every company on this plan immediately. Existing company data is never deleted.
          </div>
        </div>
      )}
    </div>
  )
}

/* ── Modal shell ── */
function Shell({ title, onClose, children, footer, wide }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: wide ? 720 : 460 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <span className="modal-title">{title}</span>
          <button className="btn-ghost" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  )
}

function ViewModal({ viewing, onClose, onStatus }) {
  const { row, data } = viewing
  const ent = data?.entitlements
  return (
    <Shell wide title={`${row.company_name} — Subscription`} onClose={onClose}
      footer={<>
        {row.subscription_status === 'Suspended'
          ? <button className="btn btn-secondary" onClick={() => { onStatus(row, 'Active'); onClose() }}>Reactivate</button>
          : <button className="btn btn-secondary" onClick={() => { onStatus(row, 'Suspended'); onClose() }}>Suspend subscription</button>}
        <button className="btn btn-primary" onClick={onClose}>Close</button>
      </>}>
      {!data ? <div style={{ padding: 20, textAlign: 'center' }}>Loading…</div> : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px 20px', fontSize: 13, marginBottom: 12 }}>
            <div><b>Plan:</b> {ent?.plan_name}</div>
            <div><b>Status:</b> {ent?.status}</div>
            <div><b>Payment:</b> {ent?.payment_status}</div>
            <div><b>Price:</b> {inr(ent?.price)}</div>
            <div><b>Started:</b> {fmtDate(ent?.started_at)}</div>
            <div><b>Expires:</b> {ent?.expires_at ? fmtDate(ent.expires_at) : 'No expiry'}</div>
            <div><b>Users:</b> {data.usage?.users} / {ent?.limits?.users || '∞'}</div>
            <div><b>Products:</b> {data.usage?.products} / {ent?.limits?.products || '∞'}</div>
            <div><b>Customers:</b> {data.usage?.customers} / {ent?.limits?.customers || '∞'}</div>
            <div><b>Enquiries:</b> {data.usage?.enquiries} / {ent?.limits?.enquiries || '∞'}</div>
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Enabled modules ({ent?.enabled_modules?.length})</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 12 }}>
            {(ent?.enabled_modules || []).map(m => <span key={m} className="badge badge-gray">{m}</span>)}
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>History</div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Plan</th><th>Type</th><th>Payment</th><th>Start</th><th>Expiry</th><th>Status</th></tr></thead>
              <tbody>
                {(data.history || []).map(h => (
                  <tr key={h._id}>
                    <td>{h.plan_name || h.plan}</td><td>{h.change_type || '—'}</td><td style={{ fontSize: 12 }}>{h.payment_status || '—'}</td>
                    <td style={{ fontSize: 12 }}>{fmtDate(h.starts_at)}</td><td style={{ fontSize: 12 }}>{h.expires_at ? fmtDate(h.expires_at) : 'No expiry'}</td><td>{h.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Shell>
  )
}

function ChangePlanModal({ row, plans, onClose, onDone, onError }) {
  const [plan, setPlan] = useState(row.plan)
  const [months, setMonths] = useState('')
  const [amount, setAmount] = useState('')
  const [saving, setSaving] = useState(false)
  const target = plans.find(p => p.key === plan)
  const current = plans.find(p => p.key === row.plan)
  const down = (target?.sort_order || 0) < (current?.sort_order || 0)

  const submit = async () => {
    setSaving(true)
    try {
      await subscriptionApi.adminSetPlan(row.company_id, {
        plan, months: months ? parseInt(months, 10) : undefined, amount_paid: amount ? Number(amount) : 0,
      })
      onDone(`${row.company_name} is now on the ${plan} plan.`)
    } catch (err) {
      onError(err?.response?.data?.message || 'Could not change the plan.')
    } finally { setSaving(false) }
  }
  return (
    <Shell title={`Change plan — ${row.company_name}`} onClose={onClose}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={saving} onClick={submit}>{saving ? 'Saving…' : 'Apply plan'}</button>
      </>}>
      <div className="form-group"><label className="form-label">Plan</label>
        <select className="form-control" value={plan} onChange={e => setPlan(e.target.value)}>
          {plans.map(p => <option key={p.key} value={p.key}>{p.name} — {inr(p.price)}</option>)}
        </select></div>
      <div className="form-row">
        <div className="form-group"><label className="form-label">Duration (months)</label>
          <input className="form-control" type="number" min="0" placeholder={`default: ${target?.duration_days || 0} days`} value={months} onChange={e => setMonths(e.target.value)} /></div>
        <div className="form-group"><label className="form-label">Amount received (₹, optional)</label>
          <input className="form-control" type="number" min="0" value={amount} onChange={e => setAmount(e.target.value)} /></div>
      </div>
      {down && <div className="alert alert-info"><AlertCircle /><span>Downgrade: modules outside the {plan} plan will be locked. The company's data is kept.</span></div>}
    </Shell>
  )
}

function ExtendModal({ row, onClose, onDone, onError }) {
  const [months, setMonths] = useState('1')
  const [date, setDate] = useState('')
  const [saving, setSaving] = useState(false)
  const submit = async () => {
    setSaving(true)
    try {
      await subscriptionApi.adminExtend(row.company_id, date ? { expires_at: date } : { months: parseInt(months, 10) || 0 })
      onDone(`${row.company_name}: expiry extended.`)
    } catch (err) {
      onError(err?.response?.data?.message || 'Could not extend the subscription.')
    } finally { setSaving(false) }
  }
  return (
    <Shell title={`Extend expiry — ${row.company_name}`} onClose={onClose}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={saving} onClick={submit}>{saving ? 'Saving…' : 'Extend'}</button>
      </>}>
      <div style={{ fontSize: 13, marginBottom: 10 }}>Current expiry: <b>{row.expires_at ? fmtDate(row.expires_at) : 'No expiry'}</b></div>
      <div className="form-row">
        <div className="form-group"><label className="form-label">Add months</label>
          <input className="form-control" type="number" min="1" value={months} disabled={Boolean(date)} onChange={e => setMonths(e.target.value)} /></div>
        <div className="form-group"><label className="form-label">…or set exact date</label>
          <input className="form-control" type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
      </div>
    </Shell>
  )
}
