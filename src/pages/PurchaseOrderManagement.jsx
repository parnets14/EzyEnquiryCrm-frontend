/**
 * Purchase › Marketplace POs
 *   My Purchase Orders        POs this company raised to sellers (from Enquiry Management)
 *   Incoming Purchase Orders  POs other companies sent to this company
 *
 * Internal supplier POs stay on Purchase › Purchase Orders (PurchaseOrders.jsx).
 * Every action is checked again by the server (services/purchase/poService.js).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ShoppingBag, Inbox, RefreshCw, Search, Eye, Pencil, Printer, Download, Send, X, CheckCircle, XCircle, Ban,
  ChevronLeft, ChevronRight, History,
} from 'lucide-react'
import { marketplacePOApi } from '../api/purchaseInventoryApi'
import { useAuth } from '../context/AuthContext'
import CreatePOModal from '../components/CreatePOModal'
import PurchaseOrderPaper from '../components/PurchaseOrderPaper'
import { printTaxInvoice, downloadTaxInvoicePdf } from '../components/TaxInvoice'
import { PO_STATUSES, STATUS_META, poActions, totalQty, isApprover } from '../utils/poLogic'

const PAGE_SIZE = 15
const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const fmtN = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 })
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—')
const fmtTime = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '')
const errMsg = (e, f) => e?.response?.data?.message || e?.message || f
const unwrap = (r) => r?.data ?? r
const td = { padding: '10px 12px', verticalAlign: 'top' }

function Pill({ status }) {
  const s = STATUS_META[status] || STATUS_META.Draft
  return <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 20, background: s.bg, color: s.color, border: `1px solid ${s.border}`, whiteSpace: 'nowrap' }}>{status}</span>
}

function Overlay({ title, onClose, width = 900, children, footer }) {
  return createPortal(
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 2300 }}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: width, width: '96vw', maxHeight: '94vh', display: 'flex', flexDirection: 'column' }}>
        <div className="modal-header"><span className="modal-title">{title}</span><button className="modal-close" onClick={onClose} aria-label="Close"><X size={16} /></button></div>
        <div className="modal-body" style={{ overflowY: 'auto' }}>{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

/** Small "reason" dialog for reject / cancel. */
function ReasonModal({ title, label, required, confirmText, danger, onClose, onConfirm }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const go = async () => {
    if (required && !text.trim()) { setError(`${label} is required.`); return }
    setBusy(true); setError('')
    try { await onConfirm(text.trim()) } catch (e) { setError(errMsg(e, 'Could not save.')) } finally { setBusy(false) }
  }
  return (
    <Overlay title={title} onClose={onClose} width={520} footer={<>
      <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Back</button>
      <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={go} disabled={busy}>{busy ? 'Saving…' : confirmText}</button>
    </>}>
      {error && <div className="alert alert-danger" style={{ marginBottom: 10 }}>{error}</div>}
      <label className="form-label">{required && <span style={{ color: '#DC2626' }}>* </span>}{label}</label>
      <textarea className="form-control" rows={3} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
    </Overlay>
  )
}

/** Print / Download PDF of the PO document. */
function PrintModal({ po, autoPdf, onClose }) {
  const ref = useRef(null)
  const [busy, setBusy] = useState(false)
  const pdf = useCallback(async () => {
    if (!ref.current) return
    setBusy(true)
    try { await downloadTaxInvoicePdf(ref.current, `PO-${po.po_number}.pdf`) } finally { setBusy(false) }
  }, [po.po_number])
  useEffect(() => { if (autoPdf) { const t = setTimeout(pdf, 300); return () => clearTimeout(t) } return undefined }, [autoPdf, pdf])
  return createPortal(
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 2500, alignItems: 'flex-start', overflowY: 'auto' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: '#E5E7EB', borderRadius: 12, margin: '24px auto', width: 'min(900px, 96vw)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 16px', background: '#fff', borderRadius: '12px 12px 0 0', borderBottom: '1px solid #E2E8F0' }}>
          <b style={{ fontSize: 15 }}>Purchase Order · {po.po_number}</b>
          <span style={{ flex: 1 }} />
          <button className="btn btn-secondary btn-sm" onClick={pdf} disabled={busy}><Download size={13} /> {busy ? 'Preparing…' : 'Download PDF'}</button>
          <button className="btn btn-primary btn-sm" onClick={() => printTaxInvoice(ref.current, `Purchase Order ${po.po_number}`)}><Printer size={13} /> Print</button>
          <button className="btn-ghost" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div style={{ overflowX: 'auto', padding: 16 }}>
          <div style={{ width: '612pt', margin: '0 auto', boxShadow: '0 2px 14px rgba(0,0,0,.25)' }}>
            <PurchaseOrderPaper ref={ref} po={po} />
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** Seller: accept / reject the whole PO or line by line. */
function DecisionModal({ po, onClose, onDone }) {
  const [lines, setLines] = useState(() => Object.fromEntries((po.items || []).map((i) => [i.line_id, { accept: true, remarks: '' }])))
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const accepted = Object.values(lines).filter((l) => l.accept).length
  const submit = async (decision) => {
    if (decision === 'reject' && !reason.trim()) { setError('Enter a reason for rejecting the PO.'); return }
    if (decision === 'accept' && !accepted) { setError('Accept at least one line, or reject the whole PO.'); return }
    setBusy(true); setError('')
    try {
      const body = decision === 'reject'
        ? { decision, reason: reason.trim() }
        : { decision, reason: reason.trim(), lines: Object.entries(lines).map(([line_id, l]) => ({ line_id, accept: l.accept, remarks: l.remarks })) }
      const res = await marketplacePOApi.decide(po._id, body)
      onDone(res?.message || 'Saved.')
    } catch (e) { setError(errMsg(e, 'Could not save the decision.')) } finally { setBusy(false) }
  }
  return (
    <Overlay title={`Accept / Reject — ${po.po_number}`} onClose={onClose} width={860} footer={<>
      <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Back</button>
      <button className="btn btn-danger" onClick={() => submit('reject')} disabled={busy}><XCircle size={14} /> Reject whole PO</button>
      <button className="btn btn-primary" onClick={() => submit('accept')} disabled={busy || !accepted}>
        <CheckCircle size={14} /> {busy ? 'Saving…' : accepted === po.items.length ? 'Accept PO' : `Accept ${accepted} of ${po.items.length} lines`}
      </button>
    </>}>
      {error && <div className="alert alert-danger" style={{ marginBottom: 10 }}>{error}</div>}
      <div style={{ fontSize: 12.5, color: '#475569', marginBottom: 10 }}>
        Untick a line to reject only that product. Each accepted line becomes an order in <b>Order Management</b>, where packing, dispatch and invoicing work as usual.
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
        <thead><tr style={{ background: '#F8FAFC', color: '#475569' }}>{['Accept', 'Product', 'Qty', 'Rate', 'Amount', 'Remarks (if rejected)'].map((h) => <th key={h} style={{ padding: '8px 10px', textAlign: 'left' }}>{h}</th>)}</tr></thead>
        <tbody>{po.items.map((i) => (
          <tr key={i.line_id} style={{ borderTop: '1px solid #F1F5F9' }}>
            <td style={{ padding: '6px 10px' }}><input type="checkbox" checked={lines[i.line_id]?.accept} onChange={(e) => setLines((ls) => ({ ...ls, [i.line_id]: { ...ls[i.line_id], accept: e.target.checked } }))} aria-label={`Accept ${i.product_name}`} /></td>
            <td style={{ padding: '6px 10px' }}><b>{i.product_name}</b><div style={{ fontSize: 11, color: '#64748B' }}>{[i.product_code, i.size, i.surface].filter(Boolean).join(' · ')}</div></td>
            <td style={{ padding: '6px 10px', whiteSpace: 'nowrap' }}>{fmtN(i.quantity)} {i.unit}</td>
            <td style={{ padding: '6px 10px', whiteSpace: 'nowrap' }}>{money(i.rate)}{i.discount ? <div style={{ fontSize: 11, color: '#64748B' }}>-{i.discount}%</div> : null}</td>
            <td style={{ padding: '6px 10px', whiteSpace: 'nowrap' }}>{money(i.amount)}</td>
            <td style={{ padding: '6px 10px' }}><input className="form-control" disabled={lines[i.line_id]?.accept} value={lines[i.line_id]?.remarks || ''} onChange={(e) => setLines((ls) => ({ ...ls, [i.line_id]: { ...ls[i.line_id], remarks: e.target.value } }))} placeholder="e.g. Out of stock" /></td>
          </tr>
        ))}</tbody>
      </table>
      <label className="form-label" style={{ marginTop: 12 }}>Remarks / reason (required to reject the whole PO)</label>
      <textarea className="form-control" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
    </Overlay>
  )
}

/** Full PO details with the actions allowed for this viewer. */
function ViewModal({ id, side, user, onClose, onChanged, onPrint }) {
  const [po, setPo] = useState(null)
  const [error, setError] = useState('')
  const [modal, setModal] = useState(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    const req = side === 'seller' ? marketplacePOApi.incomingGet(id) : marketplacePOApi.get(id)
    req.then((r) => { if (alive) setPo(unwrap(r)) })
      .catch((e) => { if (alive) setError(errMsg(e, 'Could not load the purchase order.')) })
    return () => { alive = false }
  }, [id, side, tick])
  const can = poActions(po, user, side)
  const done = async (msg) => { setModal(null); setError(''); setTick((t) => t + 1); onChanged?.(msg) }
  const run = async (fn, msg) => { try { const r = await fn(); await done(r?.message || msg) } catch (e) { setError(errMsg(e, 'Could not save.')) } }

  const footer = po && <>
    <button className="btn btn-secondary btn-sm" onClick={() => onPrint(po, false)}><Printer size={13} /> Print</button>
    <button className="btn btn-secondary btn-sm" onClick={() => onPrint(po, true)}><Download size={13} /> PDF</button>
    {side === 'buyer' && can.edit && <button className="btn btn-secondary btn-sm" onClick={() => setModal('edit')}><Pencil size={13} /> Edit</button>}
    {side === 'buyer' && can.cancel && <button className="btn btn-secondary btn-sm" style={{ color: '#B91C1C' }} onClick={() => setModal('cancel')}><Ban size={13} /> Cancel PO</button>}
    {side === 'buyer' && can.reject && <button className="btn btn-danger btn-sm" onClick={() => setModal('reject')}><XCircle size={13} /> Reject</button>}
    {side === 'buyer' && can.send && <button className="btn btn-primary btn-sm" onClick={() => run(() => marketplacePOApi.sendToSeller(po._id), 'Sent to seller.')}><Send size={13} /> {po.status === 'Pending Approval' ? 'Approve & send to seller' : 'Send to seller'}</button>}
    {side === 'seller' && can.decide && <button className="btn btn-primary btn-sm" onClick={() => setModal('decide')}><CheckCircle size={13} /> Accept / Reject</button>}
    <button className="btn btn-secondary btn-sm" onClick={onClose}>Close</button>
  </>

  return (
    <Overlay title={po ? `${po.po_number} · ${side === 'seller' ? 'Incoming PO' : 'My PO'}` : 'Purchase Order'} onClose={onClose} width={1040} footer={footer}>
      {error && <div className="alert alert-danger" style={{ marginBottom: 10 }}>{error}</div>}
      {!po && !error && <div style={{ padding: 30, textAlign: 'center', color: '#94A3B8' }}>Loading…</div>}
      {po && <>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
          <Pill status={po.status} />
          {po.receipt_status && side === 'buyer' && <span style={{ fontSize: 12, color: '#475569' }}>Goods: <b>{po.receipt_status}</b></span>}
          {po.rejection_reason && <span style={{ fontSize: 12, color: '#B91C1C' }}>Reason: {po.rejection_reason}</span>}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
          {[['Buyer', po.buyer], ['Seller', po.seller]].map(([t, p]) => (
            <div key={t} style={{ background: '#F8FAFC', borderRadius: 8, padding: '10px 12px', fontSize: 12.5 }}>
              <div style={{ fontSize: 11, color: '#64748B', fontWeight: 700 }}>{t}</div>
              <div style={{ fontWeight: 800 }}>{p?.name}</div>
              <div style={{ color: '#475569' }}>{[p?.address, p?.city, p?.state, p?.pin_code].filter(Boolean).join(', ') || '—'}</div>
              {p?.gst_number && <div style={{ color: '#475569' }}>GSTIN {p.gst_number}</div>}
            </div>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
          {[['PO Date', fmtDate(po.date || po.created_at)], ['Expected Delivery', fmtDate(po.expected_delivery_date)], ['Payment Terms', po.payment_terms || '—'], ['Grand Total', money(po.grand_total)]].map(([k, v]) => (
            <div key={k} style={{ background: '#F8FAFC', borderRadius: 8, padding: '8px 12px' }}><div style={{ fontSize: 11, color: '#64748B', fontWeight: 700 }}>{k}</div><div style={{ fontWeight: 700 }}>{v}</div></div>
          ))}
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, minWidth: 900 }}>
            <thead><tr style={{ background: '#F8FAFC', color: '#475569' }}>
              {['Product', 'Qty', 'Rate', 'Disc %', 'GST', 'Amount', 'Line', 'Seller order', ...(side === 'buyer' ? ['Received'] : [])].map((h) => <th key={h} style={{ padding: '8px 10px', textAlign: 'left' }}>{h}</th>)}
            </tr></thead>
            <tbody>{po.items.map((i) => (
              <tr key={i.line_id} style={{ borderTop: '1px solid #F1F5F9' }}>
                <td style={{ padding: '6px 10px' }}><b>{i.product_name}</b><div style={{ fontSize: 11, color: '#64748B' }}>{[i.product_code, i.brand, i.size, i.surface, i.enquiry_code].filter(Boolean).join(' · ')}</div></td>
                <td style={{ padding: '6px 10px', whiteSpace: 'nowrap' }}>{fmtN(i.quantity)} {i.unit}</td>
                <td style={{ padding: '6px 10px', whiteSpace: 'nowrap' }}>{money(i.rate)}</td>
                <td style={{ padding: '6px 10px' }}>{i.discount ? `${i.discount}%` : '—'}</td>
                <td style={{ padding: '6px 10px', whiteSpace: 'nowrap' }}>{i.gst_percent}% · {money(i.gst_amount)}</td>
                <td style={{ padding: '6px 10px', whiteSpace: 'nowrap', fontWeight: 700 }}>{money(i.amount)}</td>
                <td style={{ padding: '6px 10px' }}>{i.line_status || '—'}{i.line_remarks ? <div style={{ fontSize: 11, color: '#B91C1C' }}>{i.line_remarks}</div> : null}</td>
                <td style={{ padding: '6px 10px', whiteSpace: 'nowrap' }}>{i.order_code ? <>{i.order_code}<div style={{ fontSize: 11, color: '#64748B' }}>{i.order_status}</div></> : '—'}</td>
                {side === 'buyer' && <td style={{ padding: '6px 10px', whiteSpace: 'nowrap' }}>{fmtN(i.received_qty)} / {fmtN(i.quantity)}</td>}
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 18, fontSize: 13, margin: '10px 0' }}>
          <span>Subtotal {money(po.subtotal)}</span><span>GST {money(po.gst_total)}</span>
          {Number(po.freight_charges) + Number(po.other_charges) > 0 && <span>Charges {money(Number(po.freight_charges) + Number(po.other_charges))}</span>}
          <b>Total {money(po.grand_total)}</b>
        </div>
        {(po.notes || po.delivery_address) && (
          <div style={{ fontSize: 12.5, marginBottom: 12 }}>
            {po.delivery_address && <div><b>Delivery:</b> {po.delivery_address}</div>}
            {po.notes && <div><b>Notes:</b> {po.notes}</div>}
          </div>
        )}
        <div style={{ fontSize: 12, fontWeight: 800, color: '#1E2D4A', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}><History size={13} /> History</div>
        {(po.history || []).slice().reverse().map((h, n) => (
          <div key={n} style={{ fontSize: 12.5, padding: '5px 0', borderTop: n ? '1px solid #F1F5F9' : 'none' }}>
            <b>{h.action}</b> · {fmtTime(h.at)}{h.by_name ? ` · ${h.by_name}` : ''}{h.side ? ` (${h.side})` : ''}
            {h.remarks && <div style={{ color: '#64748B' }}>{h.remarks}</div>}
          </div>
        ))}
      </>}
      {modal === 'edit' && <CreatePOModal mode="edit" po={po} user={user} onClose={() => setModal(null)} onDone={(_, msg) => done(msg)} />}
      {modal === 'decide' && <DecisionModal po={po} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'reject' && <ReasonModal title={`Reject ${po.po_number}`} label="Reason" required danger confirmText="Reject PO" onClose={() => setModal(null)}
        onConfirm={async (r) => { const res = await marketplacePOApi.reject(po._id, r); await done(res?.message || 'Rejected.') }} />}
      {modal === 'cancel' && <ReasonModal title={`Cancel ${po.po_number}`} label="Reason" danger confirmText="Cancel PO" onClose={() => setModal(null)}
        onConfirm={async (r) => { const res = await marketplacePOApi.cancel(po._id, r); await done(res?.message || 'Cancelled.') }} />}
    </Overlay>
  )
}

const EMPTY_FILTERS = { search: '', status: '', company: '', from: '', to: '' }

export default function PurchaseOrderManagement() {
  const { user } = useAuth()
  const [tab, setTab] = useState('mine')               // mine | incoming
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [page, setPage] = useState(1)
  const [toast, setToast] = useState({ msg: '', type: 'success' })
  const [view, setView] = useState(null)               // { id, side }
  const [print, setPrint] = useState(null)             // { po, pdf }
  const [edit, setEdit] = useState(null)               // po
  const [reloadTick, setReloadTick] = useState(0)
  const fire = (msg, type = 'success') => { setToast({ msg, type }); setTimeout(() => setToast({ msg: '', type: 'success' }), 3500) }
  const side = tab === 'incoming' ? 'seller' : 'buyer'

  useEffect(() => {
    let alive = true
    const params = { limit: 500, ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) }
    const req = tab === 'incoming' ? marketplacePOApi.incoming(params) : marketplacePOApi.list(params)
    req.then((r) => { if (alive) setRows(unwrap(r)?.purchase_orders || []) })
      .catch((e) => { if (alive) { setRows([]); fire(errMsg(e, 'Could not load purchase orders.'), 'error') } })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [tab, filters, reloadTick])
  const refresh = () => { setLoading(true); setReloadTick((t) => t + 1) }
  const changed = (msg) => { if (msg) fire(msg); refresh() }
  const setFilter = (k) => (e) => { setLoading(true); setFilters((f) => ({ ...f, [k]: e.target.value })); setPage(1) }

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paged = useMemo(() => rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [rows, safePage])

  // Open the full PO (with history) before printing, so the paper has every field.
  const openPrint = async (po, pdf) => {
    try {
      const full = po.history ? po : unwrap(side === 'seller' ? await marketplacePOApi.incomingGet(po._id) : await marketplacePOApi.get(po._id))
      setPrint({ po: full, pdf })
    } catch (e) { fire(errMsg(e, 'Could not open the PO.'), 'error') }
  }
  const sendNow = async (po) => {
    try { const r = await marketplacePOApi.sendToSeller(po._id); changed(r?.message || 'Sent to seller.') }
    catch (e) { fire(errMsg(e, 'Could not send the PO.'), 'error') }
  }

  return (
    <div>
      {toast.msg && (
        <div role="status" style={{ position: 'fixed', top: 20, right: 24, zIndex: 9999, background: toast.type === 'error' ? '#FEF2F2' : '#ECFDF5', border: `1px solid ${toast.type === 'error' ? '#FECACA' : '#A7F3D0'}`, color: toast.type === 'error' ? '#DC2626' : '#059669', padding: '10px 18px', borderRadius: 10, fontWeight: 600, fontSize: 13 }}>{toast.msg}</div>
      )}
      <div className="breadcrumb"><span>Purchase</span><span className="breadcrumb-sep">›</span><span className="breadcrumb-active">Marketplace Purchase Orders</span></div>
      <div style={{ marginBottom: 14 }}>
        <div className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><ShoppingBag size={22} color="#F26522" /> Marketplace Purchase Orders</div>
        <div className="page-desc">POs raised from enquiries to other companies, and POs other companies sent to you. Create a PO from Enquiry Management → Sent enquiries.</div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        {[['mine', 'My Purchase Orders', ShoppingBag], ['incoming', 'Incoming Purchase Orders', Inbox]].map(([k, label, Icon]) => (
          <button key={k} className={`btn ${tab === k ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { setLoading(true); setTab(k); setPage(1) }}><Icon size={14} /> {label}</button>
        ))}
      </div>

      <div className="card" style={{ padding: '12px 16px', marginBottom: 14 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 200px' }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
            <input className="form-control" style={{ paddingLeft: 32 }} placeholder="PO number, product…" value={filters.search} onChange={setFilter('search')} />
          </div>
          <input className="form-control" style={{ width: 180 }} placeholder={tab === 'incoming' ? 'Buyer company' : 'Seller company'} value={filters.company} onChange={setFilter('company')} />
          <select className="form-control" style={{ width: 180 }} value={filters.status} onChange={setFilter('status')} aria-label="Status">
            <option value="">All statuses</option>
            {PO_STATUSES.filter((s) => tab === 'mine' || !['Draft', 'Pending Approval'].includes(s)).map((s) => <option key={s}>{s}</option>)}
          </select>
          <input type="date" className="form-control" style={{ width: 150 }} value={filters.from} onChange={setFilter('from')} aria-label="From date" />
          <input type="date" className="form-control" style={{ width: 150 }} value={filters.to} onChange={setFilter('to')} aria-label="To date" />
          <button className="btn btn-secondary" onClick={() => { setLoading(true); setFilters(EMPTY_FILTERS); setPage(1) }}>Reset</button>
          <button className="btn btn-secondary" onClick={refresh} disabled={loading}><RefreshCw size={14} /> Refresh</button>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 1100 }}>
          <thead><tr style={{ background: '#F8FAFC', color: '#1E2D4A' }}>
            {['PO No.', 'PO Date', 'Buyer', 'Seller', 'Items', 'Total Qty', 'Total Amount', 'Status', 'Expected Delivery', 'Actions'].map((h) => (
              <th key={h} style={{ padding: '11px 12px', textAlign: h === 'Actions' ? 'right' : 'left', fontWeight: 700, whiteSpace: 'nowrap' }}>{h}</th>
            ))}
          </tr></thead>
          <tbody>
            {loading && rows.length === 0 ? <tr><td colSpan={10} style={{ padding: 40, textAlign: 'center', color: '#94A3B8' }}>Loading…</td></tr>
              : rows.length === 0 ? <tr><td colSpan={10} style={{ padding: 48, textAlign: 'center', color: '#94A3B8' }}>{tab === 'incoming' ? 'No purchase orders received yet.' : 'No purchase orders yet. Create one from Enquiry Management.'}</td></tr>
                : paged.map((po) => {
                  const can = poActions(po, user, side)
                  return (
                    <tr key={po._id} style={{ borderTop: '1px solid #F1F5F9' }}>
                      <td style={{ ...td, fontWeight: 800, color: '#F26522', whiteSpace: 'nowrap' }}>{po.po_number}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmtDate(po.date || po.created_at)}</td>
                      <td style={td}>{po.buyer?.name || '—'}</td>
                      <td style={td}>{po.seller?.name || '—'}</td>
                      <td style={td}>{(po.items || []).length}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmtN(po.total_qty || totalQty(po))}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap', fontWeight: 700 }}>{money(po.grand_total)}</td>
                      <td style={td}><Pill status={po.status} />{side === 'buyer' && po.receipt_status && po.receipt_status !== 'Not Received' && <div style={{ fontSize: 11, color: '#64748B', marginTop: 3 }}>{po.receipt_status}</div>}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmtDate(po.expected_delivery_date)}</td>
                      <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button className="btn btn-ghost btn-xs" title="View details" style={{ color: '#2563EB' }} onClick={() => setView({ id: po._id, side })}><Eye size={13} /></button>
                        {side === 'buyer' && can.edit && <button className="btn btn-ghost btn-xs" title="Edit" onClick={() => setEdit(po)}><Pencil size={13} /></button>}
                        <button className="btn btn-ghost btn-xs" title="Print PO" onClick={() => openPrint(po, false)}><Printer size={13} /></button>
                        <button className="btn btn-ghost btn-xs" title="Download PDF" onClick={() => openPrint(po, true)}><Download size={13} /></button>
                        {side === 'buyer' && can.send && <button className="btn btn-ghost btn-xs" title={po.status === 'Pending Approval' ? 'Approve & send to seller' : 'Send PO to seller'} style={{ color: '#059669' }} onClick={() => sendNow(po)}><Send size={13} /></button>}
                        {side === 'seller' && can.decide && <button className="btn btn-ghost btn-xs" title="Accept / Reject" style={{ color: '#059669' }} onClick={() => setView({ id: po._id, side })}><CheckCircle size={13} /></button>}
                      </td>
                    </tr>
                  )
                })}
          </tbody>
        </table>
        {totalPages > 1 && (
          <div className="pagination">
            <span className="pagination-info">{(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, rows.length)} of {rows.length}</span>
            <button className="pagination-btn" disabled={safePage === 1} onClick={() => setPage((p) => Math.max(1, p - 1))}><ChevronLeft size={13} /></button>
            <span style={{ fontSize: 12, padding: '0 8px' }}>{safePage} / {totalPages}</span>
            <button className="pagination-btn" disabled={safePage === totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}><ChevronRight size={13} /></button>
          </div>
        )}
      </div>
      {tab === 'incoming' && !isApprover(user) && rows.length > 0 && (
        <div style={{ fontSize: 12, color: '#64748B', marginTop: 8 }}>Only the Company Owner or a Manager can accept or reject incoming purchase orders.</div>
      )}

      {view && <ViewModal id={view.id} side={view.side} user={user} onClose={() => setView(null)} onChanged={changed} onPrint={openPrint} />}
      {print && <PrintModal po={print.po} autoPdf={print.pdf} onClose={() => setPrint(null)} />}
      {edit && <CreatePOModal mode="edit" po={edit} user={user} onClose={() => setEdit(null)} onDone={(_, msg) => { setEdit(null); changed(msg) }} />}
    </div>
  )
}
