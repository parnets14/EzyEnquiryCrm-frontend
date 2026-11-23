/**
 * Exit Management (/hr/exit)
 * Resignation / termination → asset return → live Full & Final statement → settle.
 */
import { useState, useEffect, useMemo, useCallback } from 'react'
import { LogOut, Search, Plus, Trash2, CheckCircle } from 'lucide-react'
import { hrApi } from '../api/hrApi'
import {
  PageHeader, Modal, Field, StatusBadge, Spinner, Empty, useToast,
  fmtDate, inr, isoDay, todayISO, unwrap, errMsg,
} from '../components/HrUi'

const STAGES = ['', 'Notice', 'Cleared', 'Settled']

const Row = ({ label, value, sub, minus }) => (
  <tr>
    <td style={{ padding: '6px 8px' }}>{label}{sub && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{sub}</div>}</td>
    <td style={{ padding: '6px 8px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: minus ? '#DC2626' : undefined }}>{minus ? '− ' : ''}{inr(value)}</td>
  </tr>
)

export default function ExitManagement({ employees = [] }) {
  const { toast, Toast } = useToast()
  const [exits, setExits] = useState([])
  const [loading, setLoading] = useState(true)
  const [stage, setStage] = useState('')
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try { setExits(unwrap(await hrApi.listExits({ stage: stage || undefined })).exits || []) } catch (e) { toast(errMsg(e), 'error') }
    setLoading(false)
  }, [stage, toast])
  useEffect(() => { load() }, [load])

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return exits.filter(x => !s || (x.employee_id?.name || '').toLowerCase().includes(s) || (x.employee_id?.emp_code || '').toLowerCase().includes(s))
  }, [exits, q])

  // ── initiate ─────────────────────────────────────────────
  const EMPTY = { employee_id: '', type: 'Resignation', resignation_date: todayISO(), notice_days: '', last_working_day: '', reason: '' }
  const [showNew, setShowNew] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const setF = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const exitingIds = useMemo(() => new Set(exits.filter(x => x.stage !== 'Settled').map(x => String(x.employee_id?._id))), [exits])
  const candidates = employees.filter(e => e.is_active !== false && !exitingIds.has(String(e._id)))

  const initiate = async () => {
    if (!form.employee_id || !form.resignation_date) return toast('Choose an employee and a date', 'error')
    setBusy(true)
    try {
      const payload = { ...form }
      if (payload.notice_days === '') delete payload.notice_days
      if (!payload.last_working_day) delete payload.last_working_day
      const made = unwrap(await hrApi.initiateExit(payload))
      toast('Exit initiated')
      setShowNew(false); setForm(EMPTY); await load(); openCase(made._id)
    } catch (e) { toast(errMsg(e), 'error') }
    setBusy(false)
  }

  // ── detail ───────────────────────────────────────────────
  const [cur, setCur] = useState(null)       // exit with fnf_preview
  const [edit, setEdit] = useState({})
  const [payRef, setPayRef] = useState('')
  const [detailLoading, setDetailLoading] = useState(false)

  const hydrate = (x) => {
    setCur(x)
    setEdit({
      reason: x.reason || '', exit_interview_notes: x.exit_interview_notes || '',
      notice_days: x.notice_days ?? 0, last_working_day: isoDay(x.last_working_day),
      asset_return: (x.asset_return || []).map(a => ({ ...a })),
      other_earnings: x.fnf?.other_earnings || 0, other_recoveries: x.fnf?.other_recoveries || 0,
      leave_encashment_days: x.fnf?.leave_encashment_days || '',
    })
  }
  const openCase = async (id) => {
    setDetailLoading(true); setPayRef('')
    try { hydrate(unwrap(await hrApi.getExit(id))) } catch (e) { toast(errMsg(e), 'error') }
    setDetailLoading(false)
  }
  const save = async () => {
    setBusy(true)
    try {
      const body = { ...edit }
      if (body.leave_encashment_days === '') delete body.leave_encashment_days
      await hrApi.updateExit(cur._id, body)
      toast('Saved')
      await openCase(cur._id); load()
    } catch (e) { toast(errMsg(e), 'error') }
    setBusy(false)
  }
  const settle = async () => {
    const outstanding = edit.asset_return.filter(a => !a.returned).length
    const force = outstanding > 0
    const msg = `Settle full & final for ${cur.employee_id?.name}?\n\nThis marks the employee as Exited, makes them inactive, and cannot be undone.` +
      (force ? `\n\n${outstanding} company item(s) are not marked returned — settling anyway.` : '')
    if (!window.confirm(msg)) return
    setBusy(true)
    try {
      await hrApi.updateExit(cur._id, { ...edit, leave_encashment_days: edit.leave_encashment_days === '' ? undefined : edit.leave_encashment_days })
      await hrApi.settleExit(cur._id, { payment_reference: payRef, force })
      toast('Full & final settled')
      await openCase(cur._id); load()
    } catch (e) { toast(errMsg(e), 'error') }
    setBusy(false)
  }
  const withdraw = async () => {
    if (!window.confirm(`Withdraw ${cur.employee_id?.name}'s exit? They go back to active status.`)) return
    try { await hrApi.withdrawExit(cur._id); toast('Exit withdrawn'); setCur(null); load() } catch (e) { toast(errMsg(e), 'error') }
  }

  const settled = cur?.stage === 'Settled'
  const f = settled ? cur.fnf : cur?.fnf_preview

  return (
    <>
      <Toast />
      <PageHeader
        title="Exit Management" desc="Resignations, terminations and full & final settlement"
        actions={<button className="btn btn-primary" onClick={() => setShowNew(true)}><Plus size={14} /> Initiate Exit</button>}
      />

      <div className="card">
        <div className="card-header">
          <span className="card-title">Exit cases ({shown.length})</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <div className="search-bar" style={{ maxWidth: 240 }}><Search size={15} /><input placeholder="Search employee…" value={q} onChange={e => setQ(e.target.value)} /></div>
            <select className="form-control" style={{ width: 150 }} value={stage} onChange={e => setStage(e.target.value)}>
              {STAGES.map(s => <option key={s} value={s}>{s || 'All stages'}</option>)}
            </select>
          </div>
        </div>
        {loading ? <Spinner /> : shown.length === 0 ? (
          <Empty icon={LogOut} title="No exit cases" hint="Initiate an exit when an employee resigns or is terminated." />
        ) : (
          <div className="table-wrap" style={{ border: 'none' }}>
            <table>
              <thead><tr><th>Employee</th><th>Type</th><th>Notice given</th><th>Last working day</th><th>Stage</th><th style={{ textAlign: 'right' }}>F&amp;F payable</th><th /></tr></thead>
              <tbody>
                {shown.map(x => (
                  <tr key={x._id}>
                    <td><b>{x.employee_id?.name || '—'}</b><div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{x.employee_id?.emp_code || '—'} · {x.employee_id?.designation || x.employee_id?.department || '—'}</div></td>
                    <td>{x.type}</td>
                    <td>{fmtDate(x.resignation_date)}</td>
                    <td>{fmtDate(x.last_working_day)}</td>
                    <td><StatusBadge status={x.stage} /></td>
                    <td style={{ textAlign: 'right' }}>{x.stage === 'Settled' ? <b>{inr(x.fnf?.total_payable)}</b> : '—'}</td>
                    <td style={{ textAlign: 'right' }}><button className="btn btn-outline btn-xs" onClick={() => openCase(x._id)}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showNew && (
        <Modal title="Initiate Exit" onClose={() => setShowNew(false)} width={520}
          footer={<><button className="btn btn-outline" onClick={() => setShowNew(false)}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={initiate}>Initiate</button></>}>
          <Field label="Employee" required>
            <select className="form-control" value={form.employee_id} onChange={e => setF('employee_id', e.target.value)}>
              <option value="">Select employee…</option>
              {candidates.map(e => <option key={e._id} value={e._id}>{e.name} {e.emp_code ? `(${e.emp_code})` : ''}</option>)}
            </select>
          </Field>
          <div className="form-row">
            <Field label="Type">
              <select className="form-control" value={form.type} onChange={e => setF('type', e.target.value)}>
                <option>Resignation</option><option>Termination</option>
              </select>
            </Field>
            <Field label="Notice / resignation date" required>
              <input type="date" className="form-control" value={form.resignation_date} onChange={e => setF('resignation_date', e.target.value)} />
            </Field>
          </div>
          <div className="form-row">
            <Field label="Notice days" hint="Blank = employee's own notice period or company default">
              <input type="number" min="0" className="form-control" value={form.notice_days} onChange={e => setF('notice_days', e.target.value)} />
            </Field>
            <Field label="Last working day" hint="Blank = end of notice period">
              <input type="date" className="form-control" value={form.last_working_day} onChange={e => setF('last_working_day', e.target.value)} />
            </Field>
          </div>
          <Field label="Reason">
            <textarea className="form-control" rows={2} value={form.reason} onChange={e => setF('reason', e.target.value)} />
          </Field>
        </Modal>
      )}

      {(cur || detailLoading) && (
        <Modal title={cur ? `Exit — ${cur.employee_id?.name || ''}` : 'Loading…'} width={820} onClose={() => setCur(null)}
          footer={cur && (settled
            ? <button className="btn btn-primary" onClick={() => setCur(null)}>Close</button>
            : <>
                <button className="btn btn-outline" style={{ color: '#DC2626', marginRight: 'auto' }} onClick={withdraw}><Trash2 size={13} /> Withdraw exit</button>
                <button className="btn btn-outline" disabled={busy} onClick={save}>Save changes</button>
                <button className="btn btn-primary" disabled={busy} onClick={settle}><CheckCircle size={14} /> Settle F&amp;F</button>
              </>)}>
          {detailLoading || !cur ? <Spinner /> : (
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 20 }}>
              <div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
                  <StatusBadge status={cur.stage} /><span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{cur.type} · joined {fmtDate(cur.employee_id?.join_date)}</span>
                </div>
                <div className="form-row">
                  <Field label="Notice days"><input type="number" min="0" className="form-control" disabled={settled} value={edit.notice_days} onChange={e => setEdit(s => ({ ...s, notice_days: e.target.value }))} /></Field>
                  <Field label="Last working day"><input type="date" className="form-control" disabled={settled} value={edit.last_working_day} onChange={e => setEdit(s => ({ ...s, last_working_day: e.target.value }))} /></Field>
                </div>
                <Field label="Reason"><textarea className="form-control" rows={2} disabled={settled} value={edit.reason} onChange={e => setEdit(s => ({ ...s, reason: e.target.value }))} /></Field>

                <div className="form-label" style={{ marginBottom: 6 }}>Company items to return</div>
                {edit.asset_return.map((a, i) => (
                  <label key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '5px 0', fontSize: 13 }}>
                    <input type="checkbox" disabled={settled} checked={a.returned}
                      onChange={e => setEdit(s => ({ ...s, asset_return: s.asset_return.map((x, j) => (j === i ? { ...x, returned: e.target.checked } : x)) }))} />
                    <span style={{ textDecoration: a.returned ? 'line-through' : 'none', color: a.returned ? 'var(--text-muted)' : undefined }}>{a.item}</span>
                  </label>
                ))}

                <Field label="Exit interview notes"><textarea className="form-control" rows={3} disabled={settled} value={edit.exit_interview_notes} onChange={e => setEdit(s => ({ ...s, exit_interview_notes: e.target.value }))} /></Field>
              </div>

              <div>
                <div className="form-label" style={{ marginBottom: 6 }}>{settled ? 'Settlement (final)' : 'Full & final preview'}</div>
                {f ? (
                  <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
                    <tbody>
                      <Row label="Final month salary" value={f.final_month_net} sub={f.final_month_already_paid ? 'Already paid in the normal run' : undefined} />
                      <Row label="Leave encashment" value={f.leave_encashment} sub={`${f.leave_encashment_days} day(s) of earned leave`} />
                      <Row label="Gratuity" value={f.gratuity_amount} sub={f.gratuity_eligible ? `${f.gratuity_years} year(s) counted` : 'Not eligible (under 5 years)'} />
                      <Row label="Other earnings" value={f.other_earnings} />
                      <tr><td colSpan={2}><hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '4px 0' }} /></td></tr>
                      <Row label="Notice recovery" value={f.notice_recovery} sub={f.notice_shortfall_days ? `${f.notice_shortfall_days} day(s) short` : undefined} minus />
                      <Row label="Other recoveries" value={f.other_recoveries} minus />
                      <tr style={{ background: '#F8FAFC', fontWeight: 800 }}>
                        <td style={{ padding: '8px' }}>Net payable</td>
                        <td style={{ padding: '8px', textAlign: 'right', color: f.total_payable < 0 ? '#DC2626' : '#059669' }}>{inr(f.total_payable)}</td>
                      </tr>
                    </tbody>
                  </table>
                ) : <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Set a last working day to see the statement.</div>}

                {!settled && (
                  <>
                    <div className="form-row" style={{ marginTop: 12 }}>
                      <Field label="Other earnings (₹)"><input type="number" min="0" className="form-control" value={edit.other_earnings} onChange={e => setEdit(s => ({ ...s, other_earnings: e.target.value }))} /></Field>
                      <Field label="Other recoveries (₹)"><input type="number" min="0" className="form-control" value={edit.other_recoveries} onChange={e => setEdit(s => ({ ...s, other_recoveries: e.target.value }))} /></Field>
                    </div>
                    <Field label="Leave days to encash" hint="Blank = remaining earned leave">
                      <input type="number" min="0" step="0.5" className="form-control" value={edit.leave_encashment_days} onChange={e => setEdit(s => ({ ...s, leave_encashment_days: e.target.value }))} />
                    </Field>
                    <Field label="Payment reference"><input className="form-control" value={payRef} onChange={e => setPayRef(e.target.value)} placeholder="UTR / cheque no." /></Field>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Save changes to refresh the preview. Gratuity is shown as per the Payment of Gratuity Act; confirm figures with your CA before paying.</div>
                  </>
                )}
                {settled && <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>Settled {fmtDate(cur.fnf?.settled_at)} by {cur.fnf?.settled_by || '—'}{cur.fnf?.payment_reference ? ` · Ref ${cur.fnf.payment_reference}` : ''}</div>}
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  )
}
