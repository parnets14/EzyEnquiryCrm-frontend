/**
 * Leave Management (admin / HR).
 *   section="requests" → /hr/leave           approve · reject · cancel · apply on behalf
 *   section="balances" → /hr/leave-balances  everyone's remaining days per leave type
 */
import { useState, useEffect, useMemo, useCallback } from 'react'
import { CalendarClock, CheckCircle, XCircle, Clock, Plus, Search, CalendarX } from 'lucide-react'
import { hrApi } from '../api/hrApi'
import {
  PageHeader, StatCard, Modal, Field, StatusBadge, Spinner, Empty, useToast,
  fmtDate, todayISO, unwrap, errMsg,
} from '../components/HrUi'

const STATUSES = ['', 'Pending', 'Approved', 'Rejected', 'Cancelled']
const range = (l) => (l.half_day ? `${fmtDate(l.from_date)} (half day)` :
  new Date(l.from_date).getTime() === new Date(l.to_date).getTime() ? fmtDate(l.from_date) : `${fmtDate(l.from_date)} → ${fmtDate(l.to_date)}`)

export default function LeaveManagement({ section = 'requests', employees = [] }) {
  const { toast, Toast } = useToast()
  const year = new Date().getFullYear()

  // ── shared ───────────────────────────────────────────────
  const [types, setTypes] = useState([])
  const loadTypes = useCallback(async () => {
    try { setTypes(unwrap(await hrApi.listLeaveTypes()).leaveTypes || []) } catch (e) { toast(errMsg(e), 'error') }
  }, [toast])
  useEffect(() => { loadTypes() }, [loadTypes])

  // ── requests ─────────────────────────────────────────────
  const [leaves, setLeaves] = useState([])
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState('Pending')
  const [q, setQ] = useState('')
  const [decide, setDecide] = useState(null)       // { leave, decision }
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const loadLeaves = useCallback(async () => {
    setLoading(true)
    try {
      const data = unwrap(await hrApi.listLeaves({ year, status: status || undefined, limit: 500 }))
      setLeaves(data.leaves || [])
    } catch (e) { toast(errMsg(e), 'error') }
    setLoading(false)
  }, [status, year, toast])
  useEffect(() => { if (section === 'requests') loadLeaves() }, [section, loadLeaves])

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return leaves.filter(l => !s || (l.employee_id?.name || '').toLowerCase().includes(s) || (l.employee_id?.emp_code || '').toLowerCase().includes(s))
  }, [leaves, q])

  const submitDecision = async () => {
    setBusy(true)
    try {
      await hrApi.decideLeave(decide.leave._id, { decision: decide.decision, note })
      toast(`Leave ${decide.decision.toLowerCase()}`)
      setDecide(null); setNote(''); loadLeaves()
    } catch (e) { toast(errMsg(e), 'error') }
    setBusy(false)
  }
  const cancel = async (l) => {
    if (!window.confirm(`Cancel ${l.employee_id?.name}'s ${l.leave_type_id?.name} (${range(l)})?${l.status === 'Approved' ? '\nThe days will be returned to their balance.' : ''}`)) return
    try { await hrApi.cancelLeave(l._id); toast('Leave cancelled'); loadLeaves() } catch (e) { toast(errMsg(e), 'error') }
  }

  // ── apply on behalf ──────────────────────────────────────
  const EMPTY = { employee_id: '', leave_type_id: '', from_date: todayISO(), to_date: todayISO(), half_day: false, reason: '' }
  const [showApply, setShowApply] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [balances, setBalances] = useState([])
  useEffect(() => {
    if (!showApply || !form.employee_id) { setBalances([]); return }
    hrApi.listLeaveBalances({ employee_id: form.employee_id, year }).then(r => setBalances(unwrap(r).balances || [])).catch(() => setBalances([]))
  }, [showApply, form.employee_id, year])
  const chosen = balances.find(b => String(b.leave_type_id) === String(form.leave_type_id))
  const set = (k, v) => setForm(f => ({ ...f, [k]: v, ...(k === 'half_day' && v ? { to_date: f.from_date } : {}), ...(k === 'from_date' && f.half_day ? { to_date: v } : {}) }))

  const submitApply = async () => {
    if (!form.employee_id || !form.leave_type_id) return toast('Choose an employee and a leave type', 'error')
    setBusy(true)
    try {
      await hrApi.applyLeave(form)
      toast('Leave request submitted')
      setShowApply(false); setForm(EMPTY); loadLeaves()
    } catch (e) { toast(errMsg(e), 'error') }
    setBusy(false)
  }

  // ── balances ─────────────────────────────────────────────
  const [bal, setBal] = useState(null)
  const [balLoading, setBalLoading] = useState(false)
  useEffect(() => {
    if (section !== 'balances') return
    setBalLoading(true)
    hrApi.listLeaveBalances({ year }).then(r => setBal(unwrap(r))).catch(e => toast(errMsg(e), 'error')).finally(() => setBalLoading(false))
  }, [section, year, toast])

  const pendingCount = leaves.filter(l => l.status === 'Pending').length
  const activeEmployees = employees.filter(e => e.is_active !== false)

  // ═════════════ Balances page ═════════════
  if (section === 'balances') {
    const rows = (bal?.employees || []).filter(r => {
      const s = q.trim().toLowerCase()
      return !s || r.employee.name.toLowerCase().includes(s) || (r.employee.emp_code || '').toLowerCase().includes(s)
    })
    const cols = bal?.leaveTypes || []
    return (
      <>
        <Toast />
        <PageHeader title="Leave Balances" desc={`Remaining leave for ${year}. Pending requests are already deducted from "available".`} />
        <div className="card">
          <div className="card-header">
            <span className="card-title">Employees ({rows.length})</span>
            <div className="search-bar" style={{ maxWidth: 280 }}><Search size={15} /><input placeholder="Search name or ID…" value={q} onChange={e => setQ(e.target.value)} /></div>
          </div>
          {balLoading ? <Spinner /> : rows.length === 0 ? <Empty icon={CalendarX} title="No employees found" /> : (
            <div className="table-wrap" style={{ border: 'none' }}>
              <table>
                <thead><tr><th>Employee</th>{cols.map(t => <th key={t._id} style={{ textAlign: 'center' }}>{t.name}</th>)}</tr></thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.employee._id}>
                      <td><b>{r.employee.name}</b><div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{r.employee.emp_code || '—'} · {r.employee.department || '—'}</div></td>
                      {r.balances.map(b => (
                        <td key={b.leave_type_id} style={{ textAlign: 'center' }}>
                          {b.unlimited ? <span className="badge badge-gray">Unlimited</span> : (
                            <>
                              <b style={{ fontSize: 15, color: b.remaining <= 0 ? '#DC2626' : '#059669' }}>{b.remaining}</b>
                              <span style={{ color: 'var(--text-muted)' }}> / {b.allocated + b.carried_forward}</span>
                              <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>used {b.used}{b.pending ? ` · ${b.pending} pending` : ''}{b.carried_forward ? ` · +${b.carried_forward} c/f` : ''}</div>
                            </>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </>
    )
  }

  // ═════════════ Requests page ═════════════
  return (
    <>
      <Toast />
      <PageHeader
        title="Leave Requests" desc="Review, approve or reject leave and apply on behalf of employees"
        actions={<button className="btn btn-primary" onClick={() => setShowApply(true)}><Plus size={14} /> Apply for Employee</button>}
      />

      <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(3,1fr)', marginBottom: 16 }}>
        <StatCard icon={Clock} color="orange" label="Awaiting approval" value={status === 'Pending' || status === '' ? pendingCount : '—'} />
        <StatCard icon={CheckCircle} color="green" label="Approved (showing)" value={leaves.filter(l => l.status === 'Approved').length} />
        <StatCard icon={CalendarClock} color="blue" label="Leave types" value={types.filter(t => t.is_active).length} />
      </div>

      <div className="card">
        <div className="card-header">
          <span className="card-title">Requests ({shown.length})</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <div className="search-bar" style={{ maxWidth: 240 }}><Search size={15} /><input placeholder="Search employee…" value={q} onChange={e => setQ(e.target.value)} /></div>
            <select className="form-control" style={{ width: 150 }} value={status} onChange={e => setStatus(e.target.value)}>
              {STATUSES.map(s => <option key={s} value={s}>{s || 'All statuses'}</option>)}
            </select>
          </div>
        </div>
        {loading ? <Spinner /> : shown.length === 0 ? <Empty icon={CalendarX} title="No leave requests" hint={status ? `Nothing is ${status.toLowerCase()} this year.` : undefined} /> : (
          <div className="table-wrap" style={{ border: 'none' }}>
            <table>
              <thead><tr><th>Employee</th><th>Leave type</th><th>Dates</th><th style={{ textAlign: 'center' }}>Days</th><th>Reason</th><th>Status</th><th className="col-right">Actions</th></tr></thead>
              <tbody>
                {shown.map(l => (
                  <tr key={l._id}>
                    <td><b>{l.employee_id?.name || '—'}</b><div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{l.employee_id?.emp_code || ''} {l.employee_id?.department ? `· ${l.employee_id.department}` : ''}</div></td>
                    <td>{l.leave_type_id?.name || '—'}{l.leave_type_id && !l.leave_type_id.is_paid && <span className="badge badge-red" style={{ marginLeft: 6 }}>Unpaid</span>}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{range(l)}</td>
                    <td style={{ textAlign: 'center', fontWeight: 700 }}>{l.days}</td>
                    <td style={{ maxWidth: 220, whiteSpace: 'normal', fontSize: 12.5 }}>{l.reason || <span style={{ color: 'var(--text-light)' }}>—</span>}{l.decision_note && <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Note: {l.decision_note}</div>}</td>
                    <td><StatusBadge status={l.status} />{l.decided_by && <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>by {l.decided_by}</div>}</td>
                    <td className="col-right">
                      <div className="table-actions" style={{ justifyContent: 'flex-end' }}>
                        {l.status === 'Pending' && <>
                          <button className="btn btn-xs btn-primary" onClick={() => { setDecide({ leave: l, decision: 'Approved' }); setNote('') }}><CheckCircle size={12} /> Approve</button>
                          <button className="btn btn-xs btn-secondary" style={{ color: '#DC2626' }} onClick={() => { setDecide({ leave: l, decision: 'Rejected' }); setNote('') }}><XCircle size={12} /> Reject</button>
                        </>}
                        {['Pending', 'Approved'].includes(l.status) && <button className="btn btn-xs btn-ghost" onClick={() => cancel(l)}>Cancel</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {decide && (
        <Modal title={`${decide.decision === 'Approved' ? 'Approve' : 'Reject'} leave — ${decide.leave.employee_id?.name}`} onClose={() => setDecide(null)} width={480}
          footer={<>
            <button className="btn btn-secondary" onClick={() => setDecide(null)}>Back</button>
            <button className={`btn ${decide.decision === 'Approved' ? 'btn-primary' : 'btn-danger'}`} disabled={busy} onClick={submitDecision}>
              {busy ? 'Saving…' : decide.decision === 'Approved' ? 'Approve' : 'Reject'}
            </button></>}>
          <p style={{ margin: '0 0 12px', fontSize: 13 }}>
            <b>{decide.leave.leave_type_id?.name}</b> · {range(decide.leave)} · <b>{decide.leave.days} day(s)</b>
            {decide.leave.reason && <><br /><span style={{ color: 'var(--text-muted)' }}>“{decide.leave.reason}”</span></>}
          </p>
          {decide.decision === 'Approved' && <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--text-muted)' }}>Approving deducts the days from the balance and marks those days “On Leave” in attendance.</p>}
          <Field label={decide.decision === 'Rejected' ? 'Reason for rejection' : 'Note (optional)'}>
            <input className="form-control" value={note} onChange={e => setNote(e.target.value)} placeholder="Shown to the employee" autoFocus />
          </Field>
        </Modal>
      )}

      {showApply && (
        <Modal title="Apply for leave on behalf of an employee" onClose={() => setShowApply(false)} width={560}
          footer={<><button className="btn btn-secondary" onClick={() => setShowApply(false)}>Cancel</button>
            <button className="btn btn-primary" disabled={busy} onClick={submitApply}>{busy ? 'Submitting…' : 'Submit request'}</button></>}>
          <div className="form-row">
            <Field label="Employee" required>
              <select className="form-control" value={form.employee_id} onChange={e => set('employee_id', e.target.value)}>
                <option value="">— Select —</option>
                {activeEmployees.map(e => <option key={e._id || e.id} value={e._id || e.id}>{e.name}{e.emp_code ? ` · ${e.emp_code}` : ''}</option>)}
              </select>
            </Field>
            <Field label="Leave type" required>
              <select className="form-control" value={form.leave_type_id} onChange={e => set('leave_type_id', e.target.value)}>
                <option value="">— Select —</option>
                {types.filter(t => t.is_active).map(t => <option key={t._id} value={t._id}>{t.name}</option>)}
              </select>
            </Field>
          </div>
          {chosen && (
            <div className="alert alert-info" style={{ marginBottom: 12 }}>
              {chosen.unlimited ? 'No balance limit for this leave type.' : <>Available: <b>{chosen.remaining}</b> of {chosen.allocated + chosen.carried_forward} day(s)</>}
            </div>
          )}
          <div className="form-row">
            <Field label="From" required><input type="date" className="form-control" value={form.from_date} onChange={e => set('from_date', e.target.value)} /></Field>
            <Field label="To" required><input type="date" className="form-control" value={form.to_date} min={form.from_date} disabled={form.half_day} onChange={e => set('to_date', e.target.value)} /></Field>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 12, cursor: 'pointer' }}>
            <input type="checkbox" checked={form.half_day} onChange={e => set('half_day', e.target.checked)} /> Half day (single day only)
          </label>
          <Field label="Reason"><input className="form-control" value={form.reason} onChange={e => set('reason', e.target.value)} placeholder="Optional" /></Field>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Weekly offs inside the range are not counted as leave.</div>
        </Modal>
      )}
    </>
  )
}
