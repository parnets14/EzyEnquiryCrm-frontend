/**
 * CreatePOModal — create (from Enquiry Management) or edit a Marketplace PO.
 *
 * The buyer ticks one or more enquiries of ONE seller, can change quantity and
 * discount per line, and adds charges, delivery date, payment terms and notes.
 * Every change is sent to POST /purchase-orders/marketplace/preview, so the
 * rates, their source, GST and totals shown are the server's numbers.
 *
 *   mode 'create': candidates = enquiries that can go on a PO (same seller)
 *   mode 'edit':   po = an existing Draft / Pending Approval PO
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, FileText, Send, Save, AlertTriangle, RefreshCw } from 'lucide-react'
import { marketplacePOApi } from '../api/purchaseInventoryApi'
import { isApprover, poPayload, validateLineEdits } from '../utils/poLogic'

const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const errMsg = (e, f) => e?.response?.data?.message || e?.message || f
const unwrap = (r) => r?.data ?? r
const sid = (v) => String(v?._id || v || '')
const toDateInput = (v) => (v ? new Date(v).toISOString().slice(0, 10) : '')

export default function CreatePOModal({ mode = 'create', candidates = [], initialIds = [], po = null, user, onClose, onDone }) {
  const editing = mode === 'edit' && po
  const rows = useMemo(() => (editing
    ? (po.items || []).map((i) => ({ _id: sid(i.enquiry_id), enq_code: i.enquiry_code, product_name: i.product_name, qty: i.quantity, unit: i.unit }))
    : candidates.map((e) => ({ _id: sid(e._id || e.id), enq_code: e.enq_code, product_name: e.product_name, qty: e.qty, unit: e.unit }))), [editing, po, candidates])

  const [selected, setSelected] = useState(() => (editing ? rows.map((r) => r._id) : initialIds.map(String)))
  const [edits, setEdits] = useState(() => (editing
    ? Object.fromEntries((po.items || []).map((i) => [sid(i.enquiry_id), { qty: String(i.quantity), discount: i.discount ? String(i.discount) : '' }]))
    : {}))
  const [extra, setExtra] = useState(() => ({
    freight_charges: editing ? String(po.freight_charges || '') : '',
    other_charges: editing ? String(po.other_charges || '') : '',
    expected_delivery_date: editing ? toDateInput(po.expected_delivery_date) : '',
    payment_terms: editing ? po.payment_terms || '' : 'Net 30',
    delivery_address: editing ? po.delivery_address || '' : '',
    notes: editing ? po.notes || '' : '',
  }))
  const [serverPreview, setPreview] = useState(null)
  const [serverError, setPreviewError] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const approver = isApprover(user)
  const reqNo = useRef(0)

  const payload = useMemo(() => poPayload(selected, edits, extra), [selected, edits, extra])
  const localProblem = validateLineEdits(selected, edits)
  // An input problem hides the last server answer until the inputs are fixed.
  const preview = localProblem ? null : serverPreview
  const previewError = localProblem || serverError

  // Ask the server for prices and totals whenever the inputs change (debounced).
  useEffect(() => {
    if (localProblem) return undefined
    const n = ++reqNo.current
    const t = setTimeout(async () => {
      setLoading(true)
      try {
        const res = await marketplacePOApi.preview({ ...payload, ...(editing ? { po_id: po._id } : {}) })
        if (n !== reqNo.current) return
        const d = unwrap(res)
        setPreview(d)
        setPreviewError('')
        // Fill the delivery address from the buyer's profile the first time.
        setExtra((x) => (x.delivery_address || !d.delivery_address ? x : { ...x, delivery_address: d.delivery_address }))
      } catch (e) {
        if (n === reqNo.current) { setPreview(null); setPreviewError(errMsg(e, 'Could not work out the PO.')) }
      } finally { if (n === reqNo.current) setLoading(false) }
    }, 350)
    return () => clearTimeout(t)
  }, [payload, localProblem, editing, po])

  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  const setEdit = (id, k, v) => setEdits((e) => ({ ...e, [id]: { ...(e[id] || {}), [k]: v } }))
  const setX = (k) => (ev) => setExtra((x) => ({ ...x, [k]: ev.target.value }))

  const submit = async (sendNow) => {
    if (localProblem) { setError(localProblem); return }
    if (!preview) { setError(previewError || 'Wait for the prices to load.'); return }
    setSaving(true); setError('')
    try {
      let res
      if (editing) {
        res = await marketplacePOApi.update(po._id, payload)
        if (sendNow) res = await marketplacePOApi.sendToSeller(po._id)
      } else {
        res = await marketplacePOApi.create({ ...payload, ...(sendNow ? { send_now: true } : {}) })
      }
      onDone?.(unwrap(res), res?.message || 'Purchase order saved.')
    } catch (e) { setError(errMsg(e, 'Could not save the purchase order.')) }
    finally { setSaving(false) }
  }

  const lineOf = (id) => (preview?.lines || []).find((l) => sid(l.enquiry_id) === id)
  const sourceColor = (s) => (s === 'approved' ? '#047857' : s === 'seller_price_after_rejection' ? '#B45309' : '#1D4ED8')

  return createPortal(
    <div className="modal-overlay" onClick={() => !saving && onClose?.()} style={{ zIndex: 2400 }}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 1080, width: '96vw', maxHeight: '94vh', display: 'flex', flexDirection: 'column' }}>
        <div className="modal-header">
          <span className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileText size={16} /> {editing ? `Edit Purchase Order ${po.po_number}` : 'Create Purchase Order'}
          </span>
          <button className="modal-close" onClick={onClose} aria-label="Close" disabled={saving}><X size={16} /></button>
        </div>
        <div className="modal-body" style={{ overflowY: 'auto' }}>
          {error && <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
          {!approver && (
            <div className="alert" style={{ background: '#FFFBEB', border: '1px solid #FDE68A', color: '#92400E', marginBottom: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
              <AlertTriangle size={15} /> This PO will go to your Company Owner / Manager for approval before it is sent to the seller.
            </div>
          )}

          {preview && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
              {[['Buyer', preview.buyer], ['Seller', preview.seller]].map(([t, p]) => (
                <div key={t} style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 8, padding: '10px 12px', fontSize: 12.5 }}>
                  <div style={{ fontSize: 11, color: '#64748B', fontWeight: 700 }}>{t}</div>
                  <div style={{ fontWeight: 800, color: '#1E2D4A' }}>{p?.name}{p?.company_code ? ` (${p.company_code})` : ''}</div>
                  <div style={{ color: '#475569' }}>{[p?.address, p?.city, p?.state, p?.pin_code].filter(Boolean).join(', ') || '—'}</div>
                  {p?.gst_number && <div style={{ color: '#475569' }}>GSTIN {p.gst_number}</div>}
                </div>
              ))}
            </div>
          )}

          <div style={{ overflowX: 'auto', marginBottom: 12 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, minWidth: 940 }}>
              <thead><tr style={{ background: '#F8FAFC', color: '#475569' }}>
                {['', 'Product', 'Qty', 'Rate', 'Price source', 'Disc %', 'GST', 'Line total'].map((h) => <th key={h} style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 700 }}>{h}</th>)}
              </tr></thead>
              <tbody>
                {rows.map((r) => {
                  const on = selected.includes(r._id)
                  const l = on ? lineOf(r._id) : null
                  return (
                    <tr key={r._id} style={{ borderTop: '1px solid #F1F5F9', opacity: on ? 1 : 0.55 }}>
                      <td style={{ padding: '6px 10px', width: 30 }}><input type="checkbox" checked={on} onChange={() => toggle(r._id)} aria-label={`Include ${r.product_name}`} /></td>
                      <td style={{ padding: '6px 10px', minWidth: 200 }}>
                        <b>{r.product_name}</b>
                        <div style={{ fontSize: 11, color: '#64748B' }}>
                          {[r.enq_code, l?.product_code, l?.brand, l?.size, l?.surface].filter(Boolean).join(' · ')}
                        </div>
                      </td>
                      <td style={{ padding: '6px 10px', width: 150 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <input type="number" min="0" step="any" className="form-control" style={{ width: 90 }} disabled={!on}
                            value={edits[r._id]?.qty ?? String(r.qty ?? '')} onChange={(e) => setEdit(r._id, 'qty', e.target.value)} aria-label="Quantity" />
                          <span style={{ fontSize: 12, color: '#64748B' }}>{r.unit}</span>
                        </div>
                        {l && Number(l.quantity) !== Number(l.enquiry_qty) && <div style={{ fontSize: 10.5, color: '#64748B' }}>Enquiry: {l.enquiry_qty}</div>}
                      </td>
                      <td style={{ padding: '6px 10px', whiteSpace: 'nowrap', fontWeight: 700 }}>{l ? money(l.rate) : '—'}</td>
                      <td style={{ padding: '6px 10px', fontSize: 11.5, color: l ? sourceColor(l.price_source) : '#94A3B8', minWidth: 160 }}>
                        {l ? l.price_source_label : ''}
                        {l?.price_source === 'seller_price_after_rejection' && l.suggested_price ? <div style={{ color: '#64748B' }}>You asked {money(l.suggested_price)}</div> : null}
                      </td>
                      <td style={{ padding: '6px 10px', width: 90 }}>
                        <input type="number" min="0" max="100" step="any" className="form-control" disabled={!on} placeholder="0"
                          value={edits[r._id]?.discount ?? ''} onChange={(e) => setEdit(r._id, 'discount', e.target.value)} aria-label="Discount percent" />
                      </td>
                      <td style={{ padding: '6px 10px', whiteSpace: 'nowrap' }}>{l ? `${l.gst_percent}% · ${money(l.gst_amount)}` : '—'}</td>
                      <td style={{ padding: '6px 10px', whiteSpace: 'nowrap', fontWeight: 700 }}>{l ? money(l.amount) : '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {previewError && !loading && <div className="alert alert-danger" style={{ marginBottom: 12 }}>{previewError}</div>}

          <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 16 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label className="form-label" style={{ margin: 0 }}>Expected delivery
                <input type="date" className="form-control" value={extra.expected_delivery_date} onChange={setX('expected_delivery_date')} />
              </label>
              <label className="form-label" style={{ margin: 0 }}>Payment terms
                <input className="form-control" value={extra.payment_terms} onChange={setX('payment_terms')} placeholder="e.g. Net 30, 50% advance" />
              </label>
              <label className="form-label" style={{ margin: 0 }}>Freight (₹)
                <input type="number" min="0" className="form-control" value={extra.freight_charges} onChange={setX('freight_charges')} />
              </label>
              <label className="form-label" style={{ margin: 0 }}>Other charges (₹)
                <input type="number" min="0" className="form-control" value={extra.other_charges} onChange={setX('other_charges')} />
              </label>
              <label className="form-label" style={{ margin: 0, gridColumn: '1 / -1' }}>Delivery address
                <textarea className="form-control" rows={2} value={extra.delivery_address} onChange={setX('delivery_address')} />
              </label>
              <label className="form-label" style={{ margin: 0, gridColumn: '1 / -1' }}>Notes for the seller
                <textarea className="form-control" rows={2} value={extra.notes} onChange={setX('notes')} />
              </label>
            </div>
            <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 10, padding: 14, fontSize: 13, alignSelf: 'start' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <b>Totals</b>
                {loading && <RefreshCw size={13} style={{ animation: 'spin 1s linear infinite', color: '#64748B' }} />}
              </div>
              {[
                ['Products', preview ? `${preview.lines.length} · ${preview.total_qty} qty` : '—'],
                ['Subtotal (after discount)', preview ? money(preview.subtotal) : '—'],
                ['Discount', preview ? money(preview.discount_total) : '—'],
                ['GST', preview ? money(preview.gst_total) : '—'],
                ['Freight + other', preview ? money(Number(preview.freight_charges) + Number(preview.other_charges)) : '—'],
              ].map(([k, v]) => <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}><span style={{ color: '#64748B' }}>{k}</span><span>{v}</span></div>)}
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #E2E8F0', marginTop: 6, paddingTop: 8, fontSize: 15, fontWeight: 800 }}>
                <span>Grand total</span><span>{preview ? money(preview.grand_total) : '—'}</span>
              </div>
              <div style={{ fontSize: 11, color: '#64748B', marginTop: 8 }}>Prices and totals are calculated by the server from the approved enquiry prices.</div>
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
          {approver ? <>
            <button className="btn btn-secondary" onClick={() => submit(false)} disabled={saving || !preview}><Save size={14} /> {editing ? 'Save changes' : 'Save as Draft'}</button>
            <button className="btn btn-primary" onClick={() => submit(true)} disabled={saving || !preview}><Send size={14} /> {saving ? 'Saving…' : editing ? 'Save & send to seller' : 'Create & send to seller'}</button>
          </> : (
            <button className="btn btn-primary" onClick={() => submit(false)} disabled={saving || !preview}><Send size={14} /> {saving ? 'Saving…' : editing ? 'Save changes' : 'Submit for approval'}</button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
