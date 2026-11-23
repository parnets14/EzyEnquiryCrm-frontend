/**
 * HR Settings.
 *   section="payroll"     → /hr/settings     weekly off, salary structure, PF / ESI / PT, gratuity, defaults
 *   section="leave-types" → /hr/leave-types  leave categories and yearly entitlements
 */
import { useState, useEffect, useCallback } from 'react'
import { Save, Plus, Edit2, Trash2, Info, CalendarClock } from 'lucide-react'
import { hrApi } from '../api/hrApi'
import { PageHeader, Modal, Field, Spinner, Empty, useToast, inr, unwrap, errMsg } from '../components/HrUi'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const num = (v) => (v === '' ? '' : Number(v))

// Mirrors backend utils/payrollCalc.js buildSalaryStructure — only for the live preview.
function previewStructure(gross, st) {
  const basic = Math.round(gross * (st.basic_pct / 100) * 100) / 100
  const hra = Math.round(basic * (st.hra_pct / 100) * 100) / 100
  const conveyance = Math.min(st.conveyance, Math.max(0, gross - basic - hra))
  return { basic, hra, conveyance, special: Math.max(0, Math.round((gross - basic - hra - conveyance) * 100) / 100) }
}

function Section({ title, hint, children }) {
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="card-header"><span className="card-title">{title}</span></div>
      <div style={{ padding: '16px 18px' }}>
        {hint && <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>{hint}</div>}
        {children}
      </div>
    </div>
  )
}

// ═════════════ Payroll & Policy ═════════════
function PayrollSettings() {
  const { toast, Toast } = useToast()
  const [s, setS] = useState(null)
  const [saving, setSaving] = useState(false)
  const [sample, setSample] = useState(30000)

  useEffect(() => { hrApi.getHrSettings().then(r => setS(unwrap(r))).catch(e => toast(errMsg(e), 'error')) }, [toast])
  if (!s) return <><PageHeader title="HR Settings" /><Spinner /></>

  const up = (path, value) => setS(prev => {
    const next = structuredClone(prev)
    const keys = path.split('.')
    let o = next
    keys.slice(0, -1).forEach(k => { o = o[k] })
    o[keys.at(-1)] = value
    return next
  })
  const toggleDay = (i) => up('weekly_off', s.weekly_off.includes(i) ? s.weekly_off.filter(d => d !== i) : [...s.weekly_off, i].sort())

  const save = async () => {
    setSaving(true)
    try {
      const { weekly_off, working_days_mode, salary_structure, pf, esi, pt, gratuity_enabled, default_notice_days, default_probation_months } = s
      setS(unwrap(await hrApi.updateHrSettings({ weekly_off, working_days_mode, salary_structure, pf, esi, pt, gratuity_enabled, default_notice_days, default_probation_months })))
      toast('HR settings saved')
    } catch (e) { toast(errMsg(e), 'error') }
    setSaving(false)
  }

  const pv = previewStructure(Number(sample) || 0, s.salary_structure)

  return (
    <>
      <Toast />
      <PageHeader title="HR Settings" desc="Payroll rules, statutory deductions and HR defaults for your company"
        actions={<button className="btn btn-primary" disabled={saving} onClick={save}><Save size={14} /> {saving ? 'Saving…' : 'Save settings'}</button>} />

      <div className="alert alert-warning" style={{ marginBottom: 14 }}>
        <Info /> <span>Statutory rates and limits (PF, ESI, professional tax) change by government notification. These defaults follow the 2025–26 rules; please confirm them with your CA or payroll consultant before running a real payroll.</span>
      </div>

      <Section title="Working days" hint="Decides how many days a month's salary is spread over, and which days are never counted as absent.">
        <Field label="Weekly off">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {DAYS.map((d, i) => (
              <label key={d} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600,
                border: `1.5px solid ${s.weekly_off.includes(i) ? '#F26522' : '#E2E8F0'}`, background: s.weekly_off.includes(i) ? '#FFF3EC' : '#fff' }}>
                <input type="checkbox" checked={s.weekly_off.includes(i)} onChange={() => toggleDay(i)} /> {d}
              </label>
            ))}
          </div>
        </Field>
        <Field label="Working days per month" hint="“Calendar” = days in the month minus weekly offs. “Fixed 26” always divides salary by 26.">
          <select className="form-control" style={{ maxWidth: 260 }} value={s.working_days_mode} onChange={e => up('working_days_mode', e.target.value)}>
            <option value="calendar">Calendar (days − weekly offs)</option>
            <option value="fixed26">Fixed 26 days</option>
          </select>
        </Field>
      </Section>

      <Section title="Salary structure" hint="How an employee's monthly gross is split into components on the payslip.">
        <div className="form-row">
          <Field label="Basic (% of gross)"><input type="number" min="0" max="100" className="form-control" value={s.salary_structure.basic_pct} onChange={e => up('salary_structure.basic_pct', num(e.target.value))} /></Field>
          <Field label="HRA (% of basic)"><input type="number" min="0" max="100" className="form-control" value={s.salary_structure.hra_pct} onChange={e => up('salary_structure.hra_pct', num(e.target.value))} /></Field>
          <Field label="Conveyance (₹ / month)"><input type="number" min="0" className="form-control" value={s.salary_structure.conveyance} onChange={e => up('salary_structure.conveyance', num(e.target.value))} /></Field>
        </div>
        <div style={{ background: '#F8FAFC', border: '1px solid #EEF2F7', borderRadius: 10, padding: '12px 14px', marginTop: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8, fontSize: 12.5 }}>
            Preview for a gross of ₹<input type="number" className="form-control" style={{ width: 120, padding: '5px 8px' }} value={sample} onChange={e => setSample(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8, fontSize: 12.5 }}>
            {[['Basic', pv.basic], ['HRA', pv.hra], ['Conveyance', pv.conveyance], ['Special allowance', pv.special]].map(([k, v]) => (
              <div key={k}><div style={{ color: 'var(--text-muted)', fontSize: 11 }}>{k}</div><b>{inr(v)}</b></div>
            ))}
          </div>
        </div>
      </Section>

      <Section title="Statutory deductions">
        <div className="form-row">
          <Field label="Provident Fund (PF)" hint="12 % of basic from employee and employer.">
            <select className="form-control" value={s.pf.enabled ? s.pf.mode : 'off'} onChange={e => e.target.value === 'off' ? up('pf.enabled', false) : (up('pf.enabled', true), up('pf.mode', e.target.value))}>
              <option value="capped">On — capped at ₹15,000 basic (max ₹1,800)</option>
              <option value="actual">On — on full basic (no cap)</option>
              <option value="off">Off</option>
            </select>
          </Field>
          <Field label="ESI" hint="0.75 % employee + 3.25 % employer, only when monthly gross is ₹21,000 or less.">
            <select className="form-control" value={s.esi.enabled ? 'on' : 'off'} onChange={e => up('esi.enabled', e.target.value === 'on')}>
              <option value="on">On (auto-applies below ₹21,000)</option><option value="off">Off</option>
            </select>
          </Field>
          <Field label="Professional tax" hint="State-specific. Capped at ₹2,500 per year by law.">
            <select className="form-control" value={s.pt.mode} onChange={e => up('pt.mode', e.target.value)}>
              <option value="karnataka">Karnataka — ₹200/month from ₹25,000 (₹300 in Feb)</option>
              <option value="maharashtra">Maharashtra — ₹200/month (₹300 in Feb)</option>
              <option value="custom">Custom flat amount</option>
              <option value="none">None</option>
            </select>
          </Field>
        </div>
        {s.pt.mode === 'custom' && (
          <div className="form-row">
            <Field label="Applies from gross (₹)"><input type="number" min="0" className="form-control" value={s.pt.custom_threshold} onChange={e => up('pt.custom_threshold', num(e.target.value))} /></Field>
            <Field label="Amount per month (₹)"><input type="number" min="0" className="form-control" value={s.pt.custom_amount} onChange={e => up('pt.custom_amount', num(e.target.value))} /></Field>
            <Field label="February amount (₹)" hint="Leave 0 to use the same amount."><input type="number" min="0" className="form-control" value={s.pt.custom_feb_amount} onChange={e => up('pt.custom_feb_amount', num(e.target.value))} /></Field>
          </div>
        )}
        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>TDS (income tax) depends on each employee's tax declarations, so it is entered per payslip rather than calculated here.</div>
      </Section>

      <Section title="Defaults">
        <div className="form-row">
          <Field label="Notice period (days)"><input type="number" min="0" className="form-control" value={s.default_notice_days} onChange={e => up('default_notice_days', num(e.target.value))} /></Field>
          <Field label="Probation (months)"><input type="number" min="0" className="form-control" value={s.default_probation_months} onChange={e => up('default_probation_months', num(e.target.value))} /></Field>
          <Field label="Gratuity on exit" hint="Payable after 5 years of service.">
            <select className="form-control" value={s.gratuity_enabled ? 'on' : 'off'} onChange={e => up('gratuity_enabled', e.target.value === 'on')}>
              <option value="on">Calculate</option><option value="off">Do not calculate</option>
            </select>
          </Field>
        </div>
      </Section>
    </>
  )
}

// ═════════════ Leave types ═════════════
const BLANK = { name: '', code: '', days_per_year: 0, carry_forward: false, max_carry_forward: 0, is_paid: true, unlimited: false, is_active: true }

function LeaveTypes() {
  const { toast, Toast } = useToast()
  const [types, setTypes] = useState([])
  const [loading, setLoading] = useState(true)
  const [edit, setEdit] = useState(null)       // null | { id?, ...form }
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try { setTypes(unwrap(await hrApi.listLeaveTypes()).leaveTypes || []) } catch (e) { toast(errMsg(e), 'error') }
    setLoading(false)
  }, [toast])
  useEffect(() => { load() }, [load])

  const save = async () => {
    if (!edit.name.trim()) return toast('Name is required', 'error')
    setSaving(true)
    try {
      const { id, ...body } = edit
      if (id) await hrApi.updateLeaveType(id, body); else await hrApi.createLeaveType(body)
      toast(id ? 'Leave type updated' : 'Leave type added')
      setEdit(null); load()
    } catch (e) { toast(errMsg(e), 'error') }
    setSaving(false)
  }
  const remove = async (t) => {
    if (!window.confirm(`Delete leave type "${t.name}"? This also removes its balances.`)) return
    try { await hrApi.deleteLeaveType(t._id); toast('Deleted'); load() } catch (e) { toast(errMsg(e), 'error') }
  }
  const f = (k, v) => setEdit(p => ({ ...p, [k]: v }))

  return (
    <>
      <Toast />
      <PageHeader title="Leave Types" desc="Leave categories and how many days each employee gets per year"
        actions={<button className="btn btn-primary" onClick={() => setEdit({ ...BLANK })}><Plus size={14} /> Add leave type</button>} />
      <div className="card">
        {loading ? <Spinner /> : types.length === 0 ? <Empty icon={CalendarClock} title="No leave types" /> : (
          <div className="table-wrap" style={{ border: 'none' }}>
            <table>
              <thead><tr><th>Name</th><th>Code</th><th style={{ textAlign: 'center' }}>Days / year</th><th>Carry forward</th><th>Pay</th><th>Status</th><th className="col-right">Actions</th></tr></thead>
              <tbody>
                {types.map(t => (
                  <tr key={t._id}>
                    <td><b>{t.name}</b></td>
                    <td>{t.code || '—'}</td>
                    <td style={{ textAlign: 'center' }}>{t.unlimited ? 'Unlimited' : t.days_per_year}</td>
                    <td>{t.carry_forward ? `Yes${t.max_carry_forward ? ` (max ${t.max_carry_forward})` : ''}` : 'No'}</td>
                    <td><span className={`badge ${t.is_paid ? 'badge-green' : 'badge-red'}`}>{t.is_paid ? 'Paid' : 'Unpaid'}</span></td>
                    <td><span className={`badge ${t.is_active ? 'badge-green' : 'badge-gray'}`}>{t.is_active ? 'Active' : 'Inactive'}</span></td>
                    <td className="col-right"><div className="table-actions" style={{ justifyContent: 'flex-end' }}>
                      <button className="btn btn-ghost btn-xs" title="Edit" onClick={() => setEdit({ id: t._id, ...BLANK, ...t })}><Edit2 size={13} /></button>
                      <button className="btn btn-ghost btn-xs" title="Delete" style={{ color: '#DC2626' }} onClick={() => remove(t)}><Trash2 size={13} /></button>
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 10 }}>
        New joiners get a pro-rated entitlement for their first year. Unpaid leave types are deducted as loss of pay in payroll.
      </div>

      {edit && (
        <Modal title={edit.id ? `Edit — ${edit.name}` : 'Add leave type'} onClose={() => setEdit(null)} width={520}
          footer={<><button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button>
            <button className="btn btn-primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button></>}>
          <div className="form-row">
            <Field label="Name" required><input className="form-control" value={edit.name} onChange={e => f('name', e.target.value)} placeholder="e.g. Casual Leave" autoFocus /></Field>
            <Field label="Short code"><input className="form-control" value={edit.code} onChange={e => f('code', e.target.value)} placeholder="CL" maxLength={6} /></Field>
          </div>
          <div className="form-row">
            <Field label="Days per year"><input type="number" min="0" className="form-control" value={edit.days_per_year} disabled={edit.unlimited} onChange={e => f('days_per_year', num(e.target.value))} /></Field>
            <Field label="Max carry-forward days" hint="0 = carry all unused days"><input type="number" min="0" className="form-control" value={edit.max_carry_forward} disabled={!edit.carry_forward} onChange={e => f('max_carry_forward', num(e.target.value))} /></Field>
          </div>
          {[['carry_forward', 'Unused days carry forward to next year'], ['is_paid', 'Paid leave (unpaid leave is deducted as loss of pay)'],
            ['unlimited', 'No limit (no balance check) — e.g. Leave Without Pay'], ['is_active', 'Active']].map(([k, label]) => (
            <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 8, cursor: 'pointer' }}>
              <input type="checkbox" checked={!!edit[k]} onChange={e => f(k, e.target.checked)} /> {label}
            </label>
          ))}
        </Modal>
      )}
    </>
  )
}

export default function HrSettings({ section = 'payroll' }) {
  return section === 'leave-types' ? <LeaveTypes /> : <PayrollSettings />
}

