/**
 * BDMTILES HRMS — Employee Document Vault (EDV)
 * Tools › Employee Document Vault
 *
 * Pick an employee → all 16 master documents are auto-filled from the employee
 * record. Each document is generated separately with three actions:
 *   PDF download · Print · Employee Portal view
 * Layout comes from one shared template, so it is identical for every employee.
 */
import { useState, useMemo, useEffect, useRef } from 'react'
import {
  FileText, Download, Printer, ExternalLink, Search, ChevronDown, ChevronUp,
  RotateCcw, Info, UserCircle, FolderOpen,
} from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { hrApi } from '../api/hrApi'
import {
  DOCUMENTS, EXTRA_GROUPS, defaultExtras, buildDocData, docFileName,
} from '../config/employeeDocuments'
import { buildDocHtml, buildDocMarkup, DOC_CSS } from '../utils/employeeDocRender'

const ORANGE = '#F26522'
const NAVY   = '#1E2D4A'

const STORE_KEY = 'edv_extras_v1'
const EMPTY = {}
const loadStore = () => {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {} } catch { return {} }
}
const saveStore = (v) => { try { localStorage.setItem(STORE_KEY, JSON.stringify(v)) } catch { /* ignore */ } }
const empKey = (e) => String(e?._id || e?.id || '')

// Preview geometry: the A4 page is 794 px wide; the preview iframe adds 16 px padding each side.
const PREVIEW_W = 826
const PREVIEW_H = 1160

const btn = {
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 11px', borderRadius: 8,
  fontSize: 12, fontWeight: 700, cursor: 'pointer', border: '1px solid #D5DEE8', background: '#fff', color: NAVY,
}

export default function EmployeeDocumentVault({ employees = [] }) {
  // Employees: use what the app already loaded, otherwise fetch them.
  const [fetched, setFetched] = useState([])
  useEffect(() => {
    if (employees.length) return
    let alive = true
    hrApi.listEmployees({ limit: 500 })
      .then(res => {
        const arr = res?.data?.employees || res?.employees || (Array.isArray(res?.data) ? res.data : [])
        if (alive) setFetched(Array.isArray(arr) ? arr : [])
      })
      .catch(() => {})
    return () => { alive = false }
  }, [employees.length])
  const list = employees.length ? employees : fetched

  const [q, setQ]         = useState('')
  const [params] = useSearchParams()
  // Deep link from Onboarding: ?emp=<employeeId>&doc=<DOC_CODE>
  const [empId, setEmpId] = useState(params.get('emp') || '')
  const [docNo, setDocNo] = useState(() => DOCUMENTS.find(d => d.code === params.get('doc'))?.no || '01')
  const [extrasOpen, setExtrasOpen] = useState(false)
  const [busy, setBusy]   = useState('')

  const matches = useMemo(() => {
    const s = q.trim().toLowerCase()
    return list
      .filter(e => !s
        || (e.name || '').toLowerCase().includes(s)
        || (e.emp_code || '').toLowerCase().includes(s)
        || (e.designation || '').toLowerCase().includes(s))
      .slice(0, 300)
  }, [list, q])

  const emp = useMemo(() => list.find(e => empKey(e) === empId) || null, [list, empId])

  // Per-employee overrides for fields that are not on the employee record.
  const [store, setStore] = useState(loadStore)
  const overrides = useMemo(() => (emp ? store[empKey(emp)] || EMPTY : EMPTY), [store, emp])
  const defaults  = useMemo(() => (emp ? defaultExtras(emp) : EMPTY), [emp])
  const setOverride = (key, value) => setStore(prev => {
    const k = empKey(emp)
    const next = { ...prev, [k]: { ...(prev[k] || {}), [key]: value } }
    saveStore(next)
    return next
  })
  const resetOverrides = () => setStore(prev => {
    const next = { ...prev }
    delete next[empKey(emp)]
    saveStore(next)
    return next
  })

  const data   = useMemo(() => (emp ? buildDocData(emp, overrides) : null), [emp, overrides])
  const active = DOCUMENTS.find(d => d.no === docNo) || DOCUMENTS[0]
  const fileOf = (doc) => docFileName(doc, data)

  const previewHtml = useMemo(
    () => (data ? buildDocHtml(active, data, { title: docFileName(active, data).replace(/\.pdf$/i, '') }) : ''),
    [active, data],
  )

  // Scale the A4 preview down to the pane width.
  const paneRef = useRef(null)
  const [paneW, setPaneW] = useState(PREVIEW_W)
  const hasEmp = !!emp
  useEffect(() => {
    const el = paneRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([en]) => setPaneW(en.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [hasEmp])
  const scale = Math.min(1, Math.max(0.3, (paneW - 2) / PREVIEW_W))

  // ── Actions ────────────────────────────────────────────────────────────────
  const printDoc = (doc) => {
    if (!data) return
    const base = fileOf(doc).replace(/\.pdf$/i, '')
    const iframe = document.createElement('iframe')
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
    document.body.appendChild(iframe)
    const prevTitle = document.title
    iframe.onload = () => {
      setTimeout(() => {
        try {
          document.title = base          // browsers use the title as the default "Save as PDF" file name
          iframe.contentWindow.focus()
          iframe.contentWindow.print()
        } finally {
          document.title = prevTitle
          setTimeout(() => iframe.remove(), 1500)
        }
      }, 150)
    }
    iframe.srcdoc = buildDocHtml(doc, data, { title: base })
  }

  const openPortal = (doc) => {
    if (!data) return
    const html = buildDocHtml(doc, data, { title: fileOf(doc).replace(/\.pdf$/i, ''), portal: true })
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
    const w = window.open(url, '_blank')
    if (!w) alert('Please allow pop-ups to open the portal view.')
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }

  const downloadPdf = async (doc) => {
    if (!data) return
    setBusy(doc.code)
    let host
    try {
      const [{ default: jsPDF }, { default: html2canvas }] = await Promise.all([import('jspdf'), import('html2canvas')])
      // Render the same A4 markup off-screen, rasterize it at 2x, then place it on A4 page(s).
      host = document.createElement('div')
      host.style.cssText = 'position:fixed;left:0;top:0;width:794px;z-index:-1;pointer-events:none;background:#fff'
      host.innerHTML = `<style>${DOC_CSS}</style><div class="edv-page">${buildDocMarkup(doc, data)}</div>`
      document.body.appendChild(host)
      const canvas = await html2canvas(host.querySelector('.edv-page'), {
        scale: 2, useCORS: true, backgroundColor: '#ffffff', windowWidth: 794,
      })
      const pdf   = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
      const pageW = 210, pageH = 297
      const pxPerPage = Math.floor(canvas.width * pageH / pageW)     // canvas rows that fill one A4 page
      let y = 0
      do {
        const h = Math.min(pxPerPage, canvas.height - y)
        const slice = document.createElement('canvas')
        slice.width = canvas.width; slice.height = h
        slice.getContext('2d').drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h)
        if (y > 0) pdf.addPage()
        pdf.addImage(slice.toDataURL('image/png'), 'PNG', 0, 0, pageW, h * pageW / canvas.width, undefined, 'FAST')
        y += h
      } while (y < canvas.height)
      pdf.save(fileOf(doc))
    } catch (err) {
      console.error('[EDV] PDF generation failed', err)
      alert('Could not generate the PDF. Use Print and choose "Save as PDF" instead.')
    } finally {
      if (host) host.remove()
      setBusy('')
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  const summary = data && [
    ['Employee ID', data.EMPLOYEE_ID],
    ['Designation', data.DESIGNATION],
    ['Department / Branch', [data.DEPARTMENT, data.BRANCH].filter(Boolean).join(' / ')],
    ['Joining date', data.JOINING_DATE],
    ['Monthly salary', data.MONTHLY_SALARY && `INR ${data.MONTHLY_SALARY}`],
    ['Mobile / Email', [data.PHONE, data.EMAIL].filter(Boolean).join(' / ')],
  ]

  return (
    <>
      <div className="breadcrumb">
        <span>Tools</span><span className="breadcrumb-sep">›</span>
        <span className="breadcrumb-active">Employee Document Vault</span>
      </div>

      <div className="page-header">
        <div className="page-header-left">
          <div className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FolderOpen size={22} color={ORANGE} /> Employee Document Vault
            <span style={{ fontSize: 11, fontWeight: 800, padding: '3px 9px', borderRadius: 6, background: '#FFF3EC', color: '#C2410C' }}>EDV</span>
          </div>
          <div className="page-desc">BDMTILES HRMS · 16 employee documents auto-filled from the employee record, generated separately</div>
        </div>
      </div>

      {/* Employee picker */}
      <div className="card" style={{ padding: 16, marginBottom: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px,1fr) minmax(260px,1.4fr)', gap: 12, alignItems: 'end' }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#64748B', marginBottom: 6 }}>Search employee</label>
            <div className="search-bar" style={{ maxWidth: 'none' }}>
              <Search size={15} />
              <input placeholder="Name, employee ID or designation…" value={q} onChange={e => setQ(e.target.value)} />
            </div>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#64748B', marginBottom: 6 }}>
              Employee ({matches.length}{list.length > matches.length ? ` of ${list.length}` : ''})
            </label>
            <select
              value={empId}
              onChange={e => setEmpId(e.target.value)}
              style={{ width: '100%', padding: '10px 12px', border: '1.5px solid #E2E8F0', borderRadius: 9, fontSize: 13.5, background: '#fff', color: NAVY }}
            >
              <option value="">— Select an employee —</option>
              {matches.map(e => (
                <option key={empKey(e)} value={empKey(e)}>
                  {e.name}{e.emp_code ? ` · ${e.emp_code}` : ''}{e.designation ? ` · ${e.designation}` : ''}{e.is_active === false ? ' (inactive)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {summary && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 10, marginTop: 14 }}>
              {summary.map(([k, v]) => (
                <div key={k} style={{ padding: '9px 12px', background: '#F8FAFC', borderRadius: 9, border: '1px solid #EEF2F7' }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '.4px' }}>{k}</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: v ? NAVY : '#CBD5E1', wordBreak: 'break-word' }}>{v || 'Not on record'}</div>
                </div>
              ))}
            </div>

            <button type="button" onClick={() => setExtrasOpen(o => !o)} style={{ ...btn, marginTop: 14 }}>
              {extrasOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />} Additional document fields
              <span style={{ fontWeight: 500, color: '#64748B' }}>(terms, verification, assets, dates)</span>
            </button>

            {extrasOpen && (
              <div style={{ marginTop: 12 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '9px 12px', borderRadius: 9, background: '#EFF6FF', color: '#1E40AF', fontSize: 12, marginBottom: 12 }}>
                  <Info size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>These details are not stored on the employee record, so they start with standard defaults (review before issuing).
                    Anything left empty prints as a blank line to fill by hand. Changes are saved in this browser for this employee.</span>
                </div>
                {EXTRA_GROUPS.map(g => (
                  <div key={g.title} style={{ marginBottom: 12 }}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: NAVY, marginBottom: 6 }}>{g.title}</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(210px,1fr))', gap: 8 }}>
                      {g.fields.map(([key, label]) => (
                        <label key={key} style={{ display: 'block' }}>
                          <span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#64748B', marginBottom: 3 }}>{label}</span>
                          <input
                            value={overrides[key] ?? defaults[key] ?? ''}
                            onChange={e => setOverride(key, e.target.value)}
                            style={{ width: '100%', padding: '7px 10px', border: '1px solid #E2E8F0', borderRadius: 7, fontSize: 12.5, background: '#F8FAFC', color: NAVY, boxSizing: 'border-box' }}
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
                <button type="button" onClick={resetOverrides} style={btn}><RotateCcw size={13} /> Reset to defaults</button>
              </div>
            )}
          </>
        )}
      </div>

      {!emp ? (
        <div className="card" style={{ padding: '48px 20px', textAlign: 'center', color: '#94A3B8' }}>
          <UserCircle size={42} style={{ opacity: .35, marginBottom: 10 }} />
          <div style={{ fontSize: 14, fontWeight: 600, color: '#64748B' }}>Select an employee to generate their documents</div>
          <div style={{ fontSize: 12.5, marginTop: 4 }}>
            {list.length === 0 ? 'No employees found. Add employees under Employees › Attendance & Payroll.' : 'All 16 documents will be auto-filled from the employee record.'}
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px,380px) minmax(0,1fr)', gap: 14, alignItems: 'start' }}>
          {/* Document list */}
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid #EEF2F7', fontSize: 13, fontWeight: 800, color: NAVY }}>
              Documents <span style={{ fontWeight: 500, color: '#94A3B8' }}>({DOCUMENTS.length})</span>
            </div>
            {DOCUMENTS.map(doc => {
              const sel = doc.no === docNo
              return (
                <div
                  key={doc.code}
                  onClick={() => setDocNo(doc.no)}
                  style={{
                    padding: '10px 14px', borderBottom: '1px solid #F1F5F9', cursor: 'pointer',
                    background: sel ? '#FFF8F3' : '#fff', boxShadow: sel ? `inset 3px 0 0 ${ORANGE}` : 'none',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ minWidth: 28, height: 24, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: 6, background: sel ? ORANGE : '#EEF1F6', color: sel ? '#fff' : NAVY, fontSize: 11.5, fontWeight: 800 }}>{doc.no}</span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: NAVY, lineHeight: 1.25 }}>{doc.title}</div>
                      <div style={{ fontSize: 10.5, color: '#94A3B8', fontFamily: 'monospace' }}>{doc.code}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 8, marginLeft: 38, flexWrap: 'wrap' }} onClick={e => e.stopPropagation()}>
                    <button type="button" style={{ ...btn, background: busy === doc.code ? '#F1F5F9' : '#FFF3EC', borderColor: '#FBD9BF', color: '#C2410C' }}
                      disabled={!!busy} onClick={() => downloadPdf(doc)} title={fileOf(doc)}>
                      <Download size={13} /> {busy === doc.code ? 'Creating…' : 'PDF'}
                    </button>
                    <button type="button" style={btn} onClick={() => printDoc(doc)}><Printer size={13} /> Print</button>
                    <button type="button" style={btn} onClick={() => openPortal(doc)}><ExternalLink size={13} /> Portal</button>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Live preview */}
          <div className="card" style={{ padding: 0, overflow: 'hidden', minWidth: 0 }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid #EEF2F7', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <FileText size={15} color={ORANGE} />
              <span style={{ fontSize: 13, fontWeight: 800, color: NAVY }}>{active.no} {active.title}</span>
              <span style={{ marginLeft: 'auto', fontSize: 11, color: '#94A3B8', fontFamily: 'monospace', wordBreak: 'break-all' }}>{fileOf(active)}</span>
            </div>
            <div ref={paneRef} style={{ background: '#E5E9F0', padding: 0 }}>
              <div style={{ height: PREVIEW_H * scale, overflow: 'hidden' }}>
                <iframe
                  key={active.code + empKey(emp)}
                  title={`${active.no} ${active.title}`}
                  srcDoc={previewHtml}
                  scrolling="no"
                  style={{ width: PREVIEW_W, height: PREVIEW_H, border: 0, transform: `scale(${scale})`, transformOrigin: '0 0', background: '#E5E9F0' }}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
