/**
 * My Space — employee self-service (no HR module permission needed).
 *   section="profile"    → /me/profile     my details + employment status
 *   section="leave"      → /me/leave       balances, apply, cancel pending requests
 *   section="attendance" → /me/attendance  month calendar of my own records
 *   section="payslips"   → /me/payslips    my processed / paid payslips
 */
import { useState, useEffect, useCallback, useMemo } from 'react'
import { Plus, CalendarClock, UserX } from 'lucide-react'
import { myApi } from '../api/hrApi'

import {
  PageHeader, Modal, Field, StatusBadge, Spinner, Empty, useToast,
  fmtDate, inr, isoDay, todayISO, unwrap, errMsg,
} from '../components/HrUi'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const ATT_COLOR = { Present: '#059669', Absent: '#DC2626', 'Half Day': '#D97706', 'On Leave': '#2563EB', Holiday: '#7C3AED', Late: '#D97706' }

const NoRecord = ({ msg }) => (
  <div className="card"><Empty icon={UserX} title="No employee record linked to your login" hint={msg || 'Ask HR to link your login to your employee record (same email or mobile number).'} /></div>
)

export default function MySpace({ section = 'profile' }) {
  const { toast, Toast } = useToast()
  const now = new Date()
  const [loading, setLoading] = useState(true)
  const [missing, setMissing] = useState(false)
  const [busy, setBusy] = useState(false)

  const [profile, setProfile] = useState(null)
  const [leave, setLeave] = useState({ balances: [], leaves: [] })
  const [att, setAtt] = useState([])
  const [pay, setPay] = useState([])
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [year, setYear] = useState(now.getFullYear())
  const [slip, setSlip] = useState(null)

  const load = useCallback(async () => {
    setLoading(true); setMissing(false)
    try {
      if (section === 'profile') setProfile(unwrap(await myApi.profile()))
      if (section === 'leave') setLeave(unwrap(await myApi.leave({ year })))
      if (section === 'attendance') setAtt(unwrap(await myApi.attendance({ month, year })).attendance || [])
      if (section === 'payslips') setPay(unwrap(await myApi.salary({ limit: 24 })).salary_records || [])
    } catch (e) {
      if (e?.response?.status === 404) setMissing(true)
      else toast(errMsg(e), 'error')
    }
    setLoading(false)
  }, [section, month, year, toast])
  useEffect(() => { load() }, [load])

  // ── leave apply ──────────────────────────────────────────
  const EMPTY = { leave_type_id: '', from_date: todayISO(), to_date: todayISO(), half_day: false, reason: '' }
  const [showApply, setShowApply] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v, ...(k === 'half_day' && v ? { to_date: f.from_date } : {}), ...(k === 'from_date' && (f.half_day || f.to_date < v) ? { to_date: v } : {}) }))
  const chosen = leave.balances.find(b => String(b.leave_type_id) === String(form.leave_type_id))

  const submit = async () => {
    if (!form.leave_type_id) return toast('Choose a leave type', 'error')
    setBusy(true)
    try {
      await myApi.applyLeave(form)
      toast('Leave request sent to HR')
      setShowApply(false); setForm(EMPTY); load()
    } catch (e) { toast(errMsg(e), 'error') }
    setBusy(false)
  }
  const cancel = async (l) => {
    if (!window.confirm('Cancel this leave request?')) return
    try { await myApi.cancelLeave(l._id); toast('Request cancelled'); load() } catch (e) { toast(errMsg(e), 'error') }
  }

  // ── attendance rollup ────────────────────────────────────
  const attSummary = useMemo(() => {
    const c = {}
    att.forEach(a => { c[a.status] = (c[a.status] || 0) + 1 })
    return c
  }, [att])

  const Picker = (
    <div style={{ display: 'flex', gap: 8 }}>
      <select className="form-control" style={{ width: 100 }} value={month} onChange={e => setMonth(+e.target.value)}>
        {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
      </select>
      <select className="form-control" style={{ width: 90 }} value={year} onChange={e => setYear(+e.target.value)}>
        {[0, 1, 2].map(i => <option key={i} value={now.getFullYear() - i}>{now.getFullYear() - i}</option>)}
      </select>
    </div>
  )

  const titles = {
    profile: ['My Profile', 'Your employment details'],
    leave: ['My Leave', 'Balances and leave requests'],
    attendance: ['My Attendance', 'Your attendance for the month'],
    payslips: ['My Payslips', 'Payslips published by HR'],
  }
  const [title, desc] = titles[section] || titles.profile

  return (
    <>
      <Toast />
      <PageHeader
        title={title} desc={desc} crumbs={['My Space']}
        actions={section === 'leave' && !missing ? <button className="btn btn-primary" onClick={() => setShowApply(true)}><Plus size={14} /> Apply for Leave</button> : section === 'attendance' ? Picker : null}
      />

      {loading ? <Spinner /> : missing ? <NoRecord /> : (
        <>
          {/* ───────── Profile ───────── */}
          {section === 'profile' && profile && (
            <div className="card" style={{ padding: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 18 }}>
                <div style={{ width: 54, height: 54, borderRadius: '50%', background: '#FFF3EC', color: '#F26522', display: 'grid', placeItems: 'center', fontSize: 22, fontWeight: 800 }}>{(profile.name || '?')[0]}</div>
                <div>
                  <div style={{ fontSize: 18, fontWeight: 800 }}>{profile.name}</div>
                  <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>{profile.designation || '—'} · {profile.department || '—'}</div>
                </div>
                <div style={{ marginLeft: 'auto' }}><StatusBadge status={profile.employment_status} /></div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))', gap: 14 }}>
                {[
                  ['Employee ID', profile.emp_code || '—'],
                  ['Joined', fmtDate(profile.join_date)],
                  ['Branch', profile.branch || '—'],
                  ['Mobile', profile.mobile || '—'],
                  ['Email', profile.email || '—'],
                  ['Probation', profile.probation_months != null ? `${profile.probation_months} months` : '—'],
                  ['Confirmed on', fmtDate(profile.confirmation_date)],
                  ['Notice period', profile.notice_days != null ? `${profile.notice_days} days` : '—'],
                ].map(([k, v]) => (
                  <div key={k}><div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: .5, fontWeight: 700 }}>{k}</div><div style={{ fontWeight: 600, marginTop: 2 }}>{v}</div></div>
                ))}
              </div>
            </div>
          )}

          {/* ───────── Leave ───────── */}
          {section === 'leave' && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(190px,1fr))', gap: 12, marginBottom: 16 }}>
                {leave.balances.map(b => (
                  <div key={b.leave_type_id} className="card" style={{ padding: 14 }}>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700 }}>{b.name}</div>
                    {b.unlimited ? <div style={{ fontSize: 15, fontWeight: 800, marginTop: 6 }}>Unlimited</div> : (
                      <>
                        <div style={{ marginTop: 4 }}><b style={{ fontSize: 24, color: b.remaining <= 0 ? '#DC2626' : '#059669' }}>{b.remaining}</b><span style={{ color: 'var(--text-muted)' }}> / {b.allocated + b.carried_forward} days</span></div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>used {b.used}{b.pending ? ` · ${b.pending} pending` : ''}</div>
                      </>
                    )}
                  </div>
                ))}
              </div>
              <div className="card">
                <div className="card-header"><span className="card-title">My requests ({leave.leaves.length})</span></div>
                {leave.leaves.length === 0 ? <Empty icon={CalendarClock} title="No leave requests this year" /> : (
                  <div className="table-wrap" style={{ border: 'none' }}>
                    <table>
                      <thead><tr><th>Type</th><th>Dates</th><th>Days</th><th>Reason</th><th>Status</th><th /></tr></thead>
                      <tbody>
                        {leave.leaves.map(l => (
                          <tr key={l._id}>
                            <td>{l.leave_type_id?.name || '—'}</td>
                            <td>{fmtDate(l.from_date)}{isoDay(l.from_date) !== isoDay(l.to_date) && ` → ${fmtDate(l.to_date)}`}{l.half_day && ' (half day)'}</td>
                            <td>{l.days}</td>
                            <td style={{ maxWidth: 220 }}>{l.reason || '—'}{l.decision_note && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>HR: {l.decision_note}</div>}</td>
                            <td><StatusBadge status={l.status} /></td>
                            <td style={{ textAlign: 'right' }}>{l.status === 'Pending' && <button className="btn btn-outline btn-xs" onClick={() => cancel(l)}>Cancel</button>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {/* ───────── Attendance ───────── */}
          {section === 'attendance' && (
            <>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                {Object.entries(attSummary).map(([k, v]) => (
                  <span key={k} className="badge" style={{ background: '#fff', border: `1px solid ${ATT_COLOR[k] || '#94A3B8'}`, color: ATT_COLOR[k] || '#475569', padding: '5px 10px' }}>{k}: <b>{v}</b></span>
                ))}
                {att.length === 0 && <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>No records for {MONTHS[month - 1]} {year}.</span>}
              </div>
              {att.length > 0 && (
                <div className="card">
                  <div className="table-wrap" style={{ border: 'none' }}>
                    <table>
                      <thead><tr><th>Date</th><th>Status</th><th>Check in</th><th>Check out</th><th>Note</th></tr></thead>
                      <tbody>
                        {att.map(a => (
                          <tr key={a._id}>
                            <td>{fmtDate(a.date)}</td>
                            <td><b style={{ color: ATT_COLOR[a.status] }}>{a.status}</b>{a.leave_type && <span style={{ color: 'var(--text-muted)' }}> · {a.leave_type}</span>}</td>
                            <td>{a.check_in || '—'}</td><td>{a.check_out || '—'}</td><td>{a.notes || ''}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {/* ───────── Payslips ───────── */}
          {section === 'payslips' && (
            <div className="card">
              {pay.filter(p => p.status !== 'Pending').length === 0 ? <Empty title="No payslips yet" hint="Payslips appear here once HR processes your salary." /> : (
                <div className="table-wrap" style={{ border: 'none' }}>
                  <table>
                    <thead><tr><th>Month</th><th style={{ textAlign: 'right' }}>Gross</th><th style={{ textAlign: 'right' }}>Deductions</th><th style={{ textAlign: 'right' }}>Net pay</th><th>Status</th><th /></tr></thead>
                    <tbody>
                      {pay.filter(p => p.status !== 'Pending').map(p => (
                        <tr key={p._id}>
                          <td><b>{MONTHS[p.month - 1]} {p.year}</b></td>
                          <td style={{ textAlign: 'right' }}>{inr(p.gross_salary)}</td>
                          <td style={{ textAlign: 'right' }}>{inr(p.total_deductions)}</td>
                          <td style={{ textAlign: 'right' }}><b>{inr(p.net_salary)}</b></td>
                          <td><StatusBadge status={p.status} /></td>
                          <td style={{ textAlign: 'right' }}><button className="btn btn-outline btn-xs" onClick={() => setSlip(p)}>View</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {showApply && (
        <Modal title="Apply for Leave" onClose={() => setShowApply(false)} width={480}
          footer={<><button className="btn btn-outline" onClick={() => setShowApply(false)}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={submit}>Submit request</button></>}>
          <Field label="Leave type" required>
            <select className="form-control" value={form.leave_type_id} onChange={e => set('leave_type_id', e.target.value)}>
              <option value="">Select…</option>
              {leave.balances.map(b => <option key={b.leave_type_id} value={b.leave_type_id}>{b.name}{b.unlimited ? '' : ` (${b.remaining} left)`}</option>)}
            </select>
            {chosen && !chosen.unlimited && <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>{chosen.remaining} day(s) available</div>}
          </Field>
          <div className="form-row">
            <Field label="From"><input type="date" className="form-control" value={form.from_date} onChange={e => set('from_date', e.target.value)} /></Field>
            <Field label="To"><input type="date" className="form-control" min={form.from_date} disabled={form.half_day} value={form.to_date} onChange={e => set('to_date', e.target.value)} /></Field>
          </div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, marginBottom: 10 }}>
            <input type="checkbox" checked={form.half_day} onChange={e => set('half_day', e.target.checked)} /> Half day
          </label>
          <Field label="Reason"><textarea className="form-control" rows={2} value={form.reason} onChange={e => set('reason', e.target.value)} /></Field>
        </Modal>
      )}

      {slip && (
        <Modal title={`Payslip — ${MONTHS[slip.month - 1]} ${slip.year}`} onClose={() => setSlip(null)} width={460}
          footer={<button className="btn btn-primary" onClick={() => setSlip(null)}>Close</button>}>
          <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
            <tbody>
              {[
                ['Basic', slip.basic_salary], ['HRA', slip.hra], ['Conveyance', slip.travel_allow], ['Special allowance', slip.special_allow], ['Bonus', slip.bonus],
              ].filter(r => r[1]).map(([k, v]) => <tr key={k}><td style={{ padding: '5px 0' }}>{k}</td><td style={{ textAlign: 'right' }}>{inr(v)}</td></tr>)}
              <tr style={{ fontWeight: 700, borderTop: '1px solid var(--border)' }}><td style={{ padding: '6px 0' }}>Gross</td><td style={{ textAlign: 'right' }}>{inr(slip.gross_salary)}</td></tr>
              {[
                ['Loss of pay', slip.absent_deduction], ['Provident Fund', slip.pf_deduction], ['ESI', slip.esi_deduction],
                ['Professional Tax', slip.pt_deduction], ['TDS', slip.tds_deduction], ['Other', slip.other_deductions],
              ].filter(r => r[1]).map(([k, v]) => <tr key={k}><td style={{ padding: '5px 0', color: '#DC2626' }}>− {k}</td><td style={{ textAlign: 'right', color: '#DC2626' }}>{inr(v)}</td></tr>)}
              <tr style={{ fontWeight: 800, fontSize: 15, borderTop: '2px solid var(--border)' }}><td style={{ padding: '8px 0' }}>Net pay</td><td style={{ textAlign: 'right', color: '#059669' }}>{inr(slip.net_salary)}</td></tr>
            </tbody>
          </table>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 10 }}>Paid days {slip.paid_days ?? '—'} · LOP days {slip.lop_days ?? 0} · Working days {slip.working_days}</div>
        </Modal>
      )}
    </>
  )
}

// keep `api` import used for future self-service endpoints without lint noise
