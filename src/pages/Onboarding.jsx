/**
 * Onboarding pipeline (/hr/onboarding)
 * One case per new hire: a 14-item checklist mapped to the Employee Document Vault.
 */
import { useState, useEffect, useMemo, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { UserPlus, Search, FileText, ClipboardCheck, Trash2 } from 'lucide-react'
import { hrApi } from '../api/hrApi'
import {
  PageHeader, Modal, StatusBadge, Spinner, Empty, Bar, useToast,
  fmtDate, unwrap, errMsg,
} from '../components/HrUi'

const STAGES = ['Offer', 'Appointment', 'Joining', 'Documentation', 'Assets', 'Confirmed']
const ITEM_STATUSES = ['Pending', 'Issued', 'Signed', 'Waived']

export default function Onboarding({ employees = [] }) {
  const { toast, Toast } = useToast()
  const navigate = useNavigate()
  const [cases, setCases] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [stage, setStage] = useState('')
  const [showStart, setShowStart] = useState(false)
  const [pick, setPick] = useState('')
  const [open, setOpen] = useState(null)          // full case shown in the detail modal
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try { setCases(unwrap(await hrApi.listOnboarding()).cases || []) } catch (e) { toast(errMsg(e), 'error') }
    setLoading(false)
  }, [toast])
  useEffect(() => { load() }, [load])

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return cases.filter(c => {
      const e = c.employee_id
      if (!e) return false
      if (stage && c.stage !== stage) return false
      return !s || (e.name || '').toLowerCase().includes(s) || (e.emp_code || '').toLowerCase().includes(s)
    })
  }, [cases, q, stage])

  const withoutCase = useMemo(() => {
    const has = new Set(cases.map(c => String(c.employee_id?._id)))
    return employees.filter(e => e.is_active !== false && !has.has(String(e._id)))
  }, [cases, employees])

  const start = async () => {
    if (!pick) return toast('Choose an employee', 'error')
    setBusy(true)
    try {
      const made = unwrap(await hrApi.startOnboarding(pick))
      toast('Onboarding started')
      setShowStart(false); setPick(''); setOpen(made); load()
    } catch (e) { toast(errMsg(e), 'error') }
    setBusy(false)
  }

  const setItem = async (c, item, status) => {
    try {
      const updated = unwrap(await hrApi.updateOnboardingItem(c.employee_id._id, item.doc_code, { status }))
      setOpen(updated)
      setCases(list => list.map(x => (x._id === updated._id ? updated : x)))
    } catch (e) { toast(errMsg(e), 'error') }
  }

  const remove = async (c) => {
    if (!window.confirm(`Remove the onboarding case for ${c.employee_id?.name}? The checklist progress will be lost.`)) return
    try { await hrApi.deleteOnboarding(c.employee_id._id); toast('Onboarding case removed'); setOpen(null); load() } catch (e) { toast(errMsg(e), 'error') }
  }

  return (
    <>
      <Toast />
      <PageHeader
        title="Onboarding" desc="Track every new hire from offer letter to probation confirmation"
        actions={<button className="btn btn-primary" onClick={() => setShowStart(true)}><UserPlus size={14} /> Start Onboarding</button>}
      />

      <div className="card">
        <div className="card-header">
          <span className="card-title">New hires ({shown.length})</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <div className="search-bar" style={{ maxWidth: 240 }}><Search size={15} /><input placeholder="Search employee…" value={q} onChange={e => setQ(e.target.value)} /></div>
            <select className="form-control" style={{ width: 160 }} value={stage} onChange={e => setStage(e.target.value)}>
              <option value="">All stages</option>
              {STAGES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>
        {loading ? <Spinner /> : shown.length === 0 ? (
          <Empty icon={ClipboardCheck} title="No onboarding cases" hint="Start onboarding for a new employee to generate their checklist." />
        ) : (
          <div className="table-wrap" style={{ border: 'none' }}>
            <table>
              <thead><tr><th>Employee</th><th>Joined</th><th>Stage</th><th style={{ width: 220 }}>Progress</th><th /></tr></thead>
              <tbody>
                {shown.map(c => (
                  <tr key={c._id}>
                    <td><b>{c.employee_id.name}</b><div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{c.employee_id.emp_code || '—'} · {c.employee_id.designation || c.employee_id.department || '—'}</div></td>
                    <td>{fmtDate(c.employee_id.join_date)}</td>
                    <td><span className={`badge ${c.complete ? 'badge-green' : 'badge-orange'}`}>{c.complete ? 'Complete' : c.stage}</span></td>
                    <td>
                      <Bar percent={c.progress.percent} color={c.complete ? '#059669' : undefined} />
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>{c.progress.done} of {c.progress.total} done</div>
                    </td>
                    <td style={{ textAlign: 'right' }}><button className="btn btn-outline btn-xs" onClick={() => setOpen(c)}>Open checklist</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showStart && (
        <Modal title="Start Onboarding" onClose={() => setShowStart(false)} width={460}
          footer={<><button className="btn btn-outline" onClick={() => setShowStart(false)}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={start}>Start</button></>}>
          <div className="form-group">
            <label className="form-label">Employee</label>
            <select className="form-control" value={pick} onChange={e => setPick(e.target.value)}>
              <option value="">Select employee…</option>
              {withoutCase.map(e => <option key={e._id} value={e._id}>{e.name} {e.emp_code ? `(${e.emp_code})` : ''}</option>)}
            </select>
            {withoutCase.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>Every active employee already has an onboarding case.</div>}
          </div>
        </Modal>
      )}

      {open && (
        <Modal
          title={`Onboarding — ${open.employee_id?.name || ''}`} onClose={() => setOpen(null)} width={720}
          footer={<><button className="btn btn-outline" style={{ color: '#DC2626' }} onClick={() => remove(open)}><Trash2 size={13} /> Remove case</button><button className="btn btn-primary" onClick={() => setOpen(null)}>Done</button></>}
        >
          <div style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
              <span>{open.progress.done} of {open.progress.total} completed</span><b>{open.progress.percent}%</b>
            </div>
            <Bar percent={open.progress.percent} color={open.complete ? '#059669' : undefined} />
          </div>
          {STAGES.map(st => {
            const items = open.checklist.filter(i => i.stage === st)
            if (!items.length) return null
            return (
              <div key={st} style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: .5, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>{st}</div>
                {items.map(item => (
                  <div key={item.doc_code} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', border: '1px solid var(--border)', borderRadius: 8, marginBottom: 6 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{item.label}</div>
                      {item.issued_at && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{item.status} on {fmtDate(item.issued_at)}</div>}
                    </div>
                    <StatusBadge status={item.status} />
                    <button className="btn btn-outline btn-xs" title="Generate in Document Vault"
                      onClick={() => navigate(`/tools/employee-documents?emp=${open.employee_id._id}&doc=${item.doc_code}`)}>
                      <FileText size={12} /> Generate
                    </button>
                    <select className="form-control" style={{ width: 110, padding: '4px 6px', fontSize: 12 }} value={item.status} onChange={e => setItem(open, item, e.target.value)}>
                      {ITEM_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            )
          })}
        </Modal>
      )}
    </>
  )
}
