/**
 * NewProductEnquiryModal — Enquiry Management → New Enquiry.
 *   Step 1: companies that gave this company access to products
 *   Step 2: only that company's authorised products, with live hold status
 *   Select one or more products → the backend holds each one for this user for 60 minutes
 *     (other users see "Held")
 *   Submit → one enquiry per product is sent to the company that owns it
 * The hold lives in the database, so every logged-in user sees the same status. The list
 * refreshes every 15 seconds; closing the window keeps the hold until it expires.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { X, ArrowLeft, Building2, Lock, Clock, CheckCircle, RefreshCw, Send } from 'lucide-react'
import { enquiryApi } from '../api/enquiryApi'

const unwrap = res => res?.data ?? res
const errText = (err, fallback) => err?.response?.data?.message || fallback
const money = n => (Number(n) > 0 ? `₹${Number(n).toLocaleString('en-IN')}` : '—')

function useCountdown(expiresAt) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!expiresAt) return undefined
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [expiresAt])
  if (!expiresAt) return null
  const left = Math.max(0, new Date(expiresAt).getTime() - now)
  const m = Math.floor(left / 60000)
  const s = Math.floor((left % 60000) / 1000)
  return { left, text: `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` }
}

function Countdown({ expiresAt }) {
  const c = useCountdown(expiresAt)
  return <>{c?.text || '60:00'}</>
}

export default function NewProductEnquiryModal({ onClose, onSubmitted }) {
  const [companies, setCompanies] = useState(null)
  const [seller, setSeller] = useState(null)
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [lines, setLines] = useState({})      // productId → { qty, unit }
  const [remarks, setRemarks] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    enquiryApi.sellers()
      .then(res => setCompanies(unwrap(res)?.companies || []))
      .catch(err => { setCompanies([]); setError(errText(err, 'Could not load companies.')) })
  }, [])

  const loadProducts = useCallback(async (companyId, quiet = false) => {
    if (!quiet) setLoading(true)
    try {
      const res = await enquiryApi.sellerProducts(companyId)
      setProducts(unwrap(res)?.products || [])
    } catch (err) {
      if (!quiet) setError(errText(err, 'Could not load products.'))
    } finally {
      if (!quiet) setLoading(false)
    }
  }, [])

  // Keep hold status in step with other users.
  useEffect(() => {
    if (!seller) return undefined
    const t = setInterval(() => loadProducts(seller.company_id, true), 15000)
    return () => clearInterval(t)
  }, [seller, loadProducts])

  const held = products.filter(p => p.hold?.status === 'mine')
  const lineOf = (p) => lines[p._id] || { qty: '', unit: p.unit || 'Sq Ft' }
  const setLine = (p, patch) => setLines(l => ({ ...l, [p._id]: { ...lineOf(p), ...patch } }))

  const openSeller = (c) => { setSeller(c); setError(''); setSearch(''); setProducts([]); loadProducts(c.company_id) }

  const select = async (p) => {
    setBusyId(p._id); setError('')
    try {
      await enquiryApi.holdProduct(p._id)
    } catch (err) {
      setError(errText(err, 'Could not select this product.'))
    } finally {
      setBusyId(null)
      loadProducts(seller.company_id, true)
    }
  }

  const release = async (p) => {
    setBusyId(p._id)
    try { await enquiryApi.releaseHold(p.hold.hold_id) } catch { /* already closed */ }
    setBusyId(null)
    loadProducts(seller.company_id, true)
  }

  const submit = async () => {
    if (!held.length) return
    const missing = held.find(p => !(Number(lineOf(p).qty) > 0))
    if (missing) { setError(`Enter the quantity for ${missing.name}.`); return }
    setSubmitting(true); setError('')
    try {
      const res = await enquiryApi.submitProductEnquiry({
        items: held.map(p => ({
          hold_id: p.hold.hold_id,
          qty: Number(lineOf(p).qty),
          unit: lineOf(p).unit,
          ...(Number(lineOf(p).suggested_price) > 0 ? { suggested_price: Number(lineOf(p).suggested_price) } : {}),
        })),
        remarks,
      })
      const data = unwrap(res)
      if (data?.failed?.length) setError(data.failed.map(f => f.message).join(' '))
      onSubmitted?.(data)
    } catch (err) {
      setError(errText(err, 'Could not send the enquiry.'))
      loadProducts(seller.company_id, true)
    } finally {
      setSubmitting(false)
    }
  }

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? products.filter(p => [p.name, p.code, p.size, p.finish, p.brand_name].some(v => String(v || '').toLowerCase().includes(q))) : products
  }, [products, search])

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 860, width: '96vw' }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <span className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {seller && <button className="btn-ghost" onClick={() => { setSeller(null); setError('') }} aria-label="Back"><ArrowLeft size={16} /></button>}
            {seller ? `New Enquiry · ${seller.name}` : 'New Enquiry · Choose a company'}
          </span>
          <button className="btn-ghost" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>

        <div className="modal-body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
          {error && <div className="alert alert-danger" style={{ marginBottom: 12 }}>{error}</div>}

          {/* Step 1 — companies */}
          {!seller && (
            companies === null
              ? <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-muted)' }}>Loading…</div>
              : companies.length === 0
                ? <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-muted)' }}>No company has given your company access to its products yet.</div>
                : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
                    {companies.map(c => (
                      <button key={c.company_id} type="button" onClick={() => openSeller(c)}
                        style={{ textAlign: 'left', padding: 14, borderRadius: 10, border: '1px solid var(--border)', background: '#fff', cursor: 'pointer', display: 'flex', gap: 10, alignItems: 'center' }}>
                        <Building2 size={20} style={{ color: 'var(--primary)', flexShrink: 0 }} />
                        <span>
                          <b style={{ display: 'block' }}>{c.name}</b>
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {c.product_count} product{c.product_count === 1 ? '' : 's'}{c.city ? ` · ${c.city}` : ''}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
          )}

          {/* Step 2 — authorised products */}
          {seller && (
            <>
              {held.length > 0 && (
                <div style={{ border: '1px solid #FDBA74', background: '#FFF7ED', borderRadius: 10, padding: 12, marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <Lock size={15} style={{ color: '#C2410C' }} />
                    <b>Selected products ({held.length})</b>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>each is held for you for 60 minutes</span>
                  </div>
                  {held.map(p => (
                    <div key={p._id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 90px 80px 120px 80px auto', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                      <div style={{ minWidth: 0 }}>
                        <b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</b>
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{p.code} · Company price <b>{money(p.retail_price || p.mrp)}</b></span>
                      </div>
                      <input className="form-control" type="number" min="0" step="any" placeholder="Qty *" value={lineOf(p).qty} onChange={e => setLine(p, { qty: e.target.value })} />
                      <input className="form-control" placeholder="Unit" value={lineOf(p).unit} onChange={e => setLine(p, { unit: e.target.value })} />
                      <input className="form-control" type="number" min="0" step="any" placeholder="Your price ₹ (optional)" title="Suggest your own price; the seller approves or rejects it" value={lineOf(p).suggested_price || ''} onChange={e => setLine(p, { suggested_price: e.target.value })} />
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700, color: '#C2410C', fontSize: 12 }}>
                        <Clock size={13} /> <Countdown expiresAt={p.hold.expires_at} />
                      </span>
                      <button className="btn btn-secondary btn-xs" disabled={busyId === p._id || submitting} onClick={() => release(p)}>Release</button>
                    </div>
                  ))}
                  <input className="form-control" style={{ marginTop: 4 }} placeholder="Remarks for the seller (optional)" value={remarks} onChange={e => setRemarks(e.target.value)} />
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                    <button className="btn btn-primary btn-sm" disabled={submitting} onClick={submit}>
                      <Send size={13} /> {submitting ? 'Sending…' : `Submit Enquiry (${held.length})`}
                    </button>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                <input className="form-control" placeholder="Search name, code, size…" value={search} onChange={e => setSearch(e.target.value)} />
                <button className="btn btn-secondary btn-sm" onClick={() => loadProducts(seller.company_id)} disabled={loading} title="Refresh">
                  <RefreshCw size={13} />
                </button>
              </div>

              {loading
                ? <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-muted)' }}>Loading products…</div>
                : shown.length === 0
                  ? <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-muted)' }}>No products.</div>
                  : <div className="table-wrap">
                      <table>
                        <thead><tr><th>Product</th><th>Size / Finish</th><th>Unit</th><th>Price</th><th>Status</th><th /></tr></thead>
                        <tbody>
                          {shown.map(p => {
                            const st = p.hold?.status
                            return (
                              <tr key={p._id} style={{ opacity: st === 'held' ? 0.55 : 1 }}>
                                <td><b>{p.name}</b><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{p.code}</div></td>
                                <td style={{ fontSize: 12 }}>{[p.size, p.finish].filter(Boolean).join(' · ') || '—'}</td>
                                <td style={{ fontSize: 12 }}>{p.unit || '—'}</td>
                                <td style={{ fontSize: 12 }}>{money(p.retail_price || p.mrp)}</td>
                                <td>
                                  {st === 'mine' && <span className="badge badge-orange"><CheckCircle size={11} /> Held by you</span>}
                                  {st === 'held' && <span className="badge badge-gray" title={`Free again at ${new Date(p.hold.expires_at).toLocaleTimeString()}`}><Lock size={11} /> Held</span>}
                                  {st === 'available' && <span className="badge badge-green">Available</span>}
                                </td>
                                <td style={{ textAlign: 'right' }}>
                                  {st === 'available' && (
                                    <button className="btn btn-primary btn-xs" disabled={busyId === p._id} onClick={() => select(p)}>
                                      {busyId === p._id ? 'Selecting…' : 'Select'}
                                    </button>
                                  )}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
