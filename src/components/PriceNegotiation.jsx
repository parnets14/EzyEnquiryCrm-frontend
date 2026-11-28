/**
 * PriceNegotiation — company-to-company price on one product enquiry.
 *   Company price   : the seller's price when the enquiry was raised (never changed)
 *   Requested price : the buyer's suggested / counter price
 *   Approved price  : what the seller approved (used for the PO)
 * Buyer: can send or re-send a requested price until a PO exists.
 * Seller: Company Owner / Manager approve or reject; everyone else in the seller company
 * (e.g. the Sales Executive) sees all three prices.
 */
import { useState } from 'react'
import { Check, X, Tag } from 'lucide-react'
import { enquiryApi } from '../api/enquiryApi'

const inr = n => (Number(n) > 0 ? `₹${Number(n).toLocaleString('en-IN')}` : '—')
const APPROVERS = ['Company Owner', 'Manager', 'Super Admin']
const STATUS = {
  pending:  { label: 'Waiting for approval', color: '#C2410C', bg: '#FFF7ED' },
  approved: { label: 'Approved',             color: '#047857', bg: '#ECFDF5' },
  rejected: { label: 'Not approved',         color: '#B91C1C', bg: '#FEF2F2' },
}

export const isProductEnquiry = e => !!e?.buyer_company_id

export default function PriceNegotiation({ enquiry: e, user, compact = false, onChanged }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (!isProductEnquiry(e)) return null

  const me = String(user?.company_id || '')
  const isBuyer = String(e.buyer_company_id) === me && String(e.company_id?._id || e.company_id) !== me
  const isSeller = String(e.company_id?._id || e.company_id) === me
  const canDecide = isSeller && APPROVERS.includes(user?.role) && e.price_status === 'pending'
  const canSuggest = isBuyer && !e.order_id && e.price_status !== 'pending'
  const st = STATUS[e.price_status]

  const run = async (fn) => {
    setBusy(true); setErr('')
    try { await fn(); await onChanged?.() } catch (x) { setErr(x?.response?.data?.message || 'Action failed.') } finally { setBusy(false) }
  }
  const suggest = () => {
    const v = window.prompt(`Your price per ${e.unit || 'unit'} for ${e.product_name}\n(company price ${inr(e.list_price)})`, e.suggested_price || '')
    if (v === null) return
    if (!(Number(v) > 0)) { setErr('Enter a valid price.'); return }
    run(() => enquiryApi.suggestPrice(e._id || e.id, Number(v)))
  }
  const decide = (decision) => {
    const note = decision === 'reject' ? window.prompt('Reason (optional)', '') : ''
    if (note === null) return
    run(() => enquiryApi.decidePrice(e._id || e.id, decision, note))
  }

  const buttons = (
    <>
      {canDecide && (
        <>
          <button className="btn btn-primary btn-xs" disabled={busy} onClick={() => decide('approve')} title="Approve the requested price"><Check size={12} /> Approve</button>
          <button className="btn btn-secondary btn-xs" disabled={busy} onClick={() => decide('reject')} title="Reject the requested price"><X size={12} /> Reject</button>
        </>
      )}
      {canSuggest && (
        <button className="btn btn-secondary btn-xs" disabled={busy} onClick={suggest} title="Send your price to the seller for approval">
          <Tag size={12} /> {e.suggested_price ? 'New price' : 'Suggest price'}
        </button>
      )}
    </>
  )

  if (compact) {
    return (
      <div style={{ fontSize: 11, lineHeight: 1.45 }}>
        <div>Company: <b>{inr(e.list_price)}</b></div>
        {e.suggested_price > 0 && <div>Requested: <b>{inr(e.suggested_price)}</b></div>}
        {e.approved_price > 0 && <div style={{ color: '#047857' }}>Approved: <b>{inr(e.approved_price)}</b></div>}
        {st && <div style={{ color: st.color, fontWeight: 700 }}>{st.label}</div>}
        {(canDecide || canSuggest) && <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>{buttons}</div>}
        {err && <div style={{ color: 'var(--danger)' }}>{err}</div>}
      </div>
    )
  }

  return (
    <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid #e2e8f0' }}>
      <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 }}>Price negotiation</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
        <div><div style={{ fontSize: 10, color: '#94a3b8' }}>Company price</div><div style={{ fontWeight: 700 }}>{inr(e.list_price)}</div></div>
        <div><div style={{ fontSize: 10, color: '#94a3b8' }}>Requested price</div><div style={{ fontWeight: 700 }}>{inr(e.suggested_price)}</div></div>
        <div><div style={{ fontSize: 10, color: '#94a3b8' }}>Approved price</div><div style={{ fontWeight: 700, color: e.approved_price > 0 ? '#047857' : undefined }}>{inr(e.approved_price)}</div></div>
      </div>
      {st && (
        <div style={{ marginTop: 8, display: 'inline-block', padding: '3px 10px', borderRadius: 12, fontSize: 11, fontWeight: 700, color: st.color, background: st.bg }}>
          {st.label}{e.price_decided_by && e.price_status !== 'pending' ? ` by ${e.price_decided_by}` : ''}{e.price_note ? ` · ${e.price_note}` : ''}
        </div>
      )}
      {(canDecide || canSuggest) && <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>{buttons}</div>}
      {err && <div style={{ color: 'var(--danger)', fontSize: 12, marginTop: 6 }}>{err}</div>}
    </div>
  )
}
