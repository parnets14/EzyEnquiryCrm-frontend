/**
 * Pure helpers for Marketplace Purchase Orders (no React, unit-testable).
 * The server (services/purchase/poService.js) is the authority for prices,
 * taxes, totals and status; these only decide what the screens show.
 */

export const APPROVER_ROLES = ['Company Owner', 'Manager']
export const isApprover = (user) => APPROVER_ROLES.includes(user?.role)

export const PO_STATUSES = ['Draft', 'Pending Approval', 'Sent to Seller', 'Accepted', 'Rejected', 'Processing',
  'Partially Dispatched', 'Dispatched', 'Completed', 'Cancelled']
export const RECEIVABLE = ['Accepted', 'Processing', 'Partially Dispatched', 'Dispatched']
export const EDITABLE = ['Draft', 'Pending Approval']
export const CANCELLABLE = ['Draft', 'Pending Approval', 'Sent to Seller']

export const STATUS_META = {
  'Draft':                { bg: '#F1F5F9', color: '#475569', border: '#CBD5E1' },
  'Pending Approval':     { bg: '#FFFBEB', color: '#B45309', border: '#FDE68A' },
  'Sent to Seller':       { bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' },
  'Accepted':             { bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' },
  'Rejected':             { bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
  'Processing':           { bg: '#F5F3FF', color: '#6D28D9', border: '#DDD6FE' },
  'Partially Dispatched': { bg: '#FFF7ED', color: '#C2410C', border: '#FED7AA' },
  'Dispatched':           { bg: '#ECFEFF', color: '#0E7490', border: '#A5F3FC' },
  'Completed':            { bg: '#F0FDF4', color: '#15803D', border: '#BBF7D0' },
  'Cancelled':            { bg: '#F8FAFC', color: '#64748B', border: '#E2E8F0' },
}

const sid = (v) => String(v?._id || v || '')
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const r3 = (n) => Math.round((Number(n) + Number.EPSILON) * 1000) / 1000

export const sellerIdOf = (e) => sid(e?.seller_company_id || e?.company_id)
export const enquiryPoId = (e) => sid(e?.po_id)
export const enquiryPoNumber = (e) => e?.po_id?.po_number || e?.po_number || ''

/**
 * Can the buyer put this enquiry on a new PO? Same rule as the server:
 * its own sent enquiry, no order / PO yet, no price waiting for approval,
 * and the seller has replied or decided the price.
 */
export function canRaisePO(e, user) {
  if (!e || !user?.company_id) return false
  if (sid(e.buyer_company_id) !== sid(user.company_id)) return false
  if (e.order_id || e.po_id) return false
  if (e.status === 'Cancelled' || e.price_status === 'pending') return false
  return ['Replied', 'Negotiation', 'Confirmed'].includes(e.status) || ['approved', 'rejected'].includes(e.price_status)
}

/** Other enquiries that can go on the same PO (same seller). */
export function poCandidates(enquiries = [], first, user) {
  const seller = sellerIdOf(first)
  return enquiries.filter((e) => canRaisePO(e, user) && sellerIdOf(e) === seller)
}

/** Request body for preview / create. */
export function poPayload(selectedIds, lineEdits = {}, extra = {}) {
  return {
    enquiry_ids: selectedIds,
    lines: selectedIds.map((id) => ({
      enquiry_id: id,
      ...(lineEdits[id]?.qty !== undefined && lineEdits[id]?.qty !== '' ? { qty: Number(lineEdits[id].qty) } : {}),
      ...(lineEdits[id]?.discount !== undefined && lineEdits[id]?.discount !== '' ? { discount: Number(lineEdits[id].discount) } : {}),
    })),
    freight_charges: Number(extra.freight_charges) || 0,
    other_charges: Number(extra.other_charges) || 0,
    expected_delivery_date: extra.expected_delivery_date || '',
    payment_terms: String(extra.payment_terms || '').trim(),
    delivery_address: String(extra.delivery_address || '').trim(),
    notes: String(extra.notes || '').trim(),
    ...(extra.send_now ? { send_now: true } : {}),
  }
}

/** Quick check before asking the server (the server checks again). */
export function validateLineEdits(selectedIds, lineEdits = {}) {
  if (!selectedIds.length) return 'Select at least one product.'
  for (const id of selectedIds) {
    const e = lineEdits[id] || {}
    if (e.qty !== undefined && e.qty !== '' && !(Number(e.qty) > 0)) return 'Quantity must be greater than 0.'
    if (e.discount !== undefined && e.discount !== '' && !(Number(e.discount) >= 0 && Number(e.discount) <= 100)) return 'Discount must be between 0 and 100 %.'
  }
  return ''
}

/** Which actions the viewer has on a PO. side = 'buyer' | 'seller'. */
export function poActions(po, user, side) {
  if (!po) return {}
  const approver = isApprover(user)
  if (side === 'seller') {
    return { decide: approver && po.status === 'Sent to Seller' }
  }
  const own = sid(po.created_by) === sid(user?._id)
  return {
    edit: EDITABLE.includes(po.status) && (approver || own),
    send: approver && EDITABLE.includes(po.status),
    reject: approver && po.status === 'Pending Approval',
    cancel: CANCELLABLE.includes(po.status) && (approver || (own && po.status !== 'Sent to Seller')),
    receive: RECEIVABLE.includes(po.status),
  }
}

export const totalQty = (po) => r3((po?.items || []).reduce((s, i) => s + num(i.quantity), 0))

/** GRN lines for a marketplace PO: accepted lines with something still to receive. */
export function grnLinesFor(po) {
  return (po?.items || [])
    .filter((i) => i.line_status === 'Accepted' && r3(num(i.quantity) - num(i.received_qty)) > 0)
    .map((i) => ({
      po_line_id: i.line_id,
      product_name: i.product_name,
      product_code: i.product_code || '',
      seller_product_id: sid(i.product_id),
      buyer_product_id: sid(i.buyer_product_id),
      ordered_qty: num(i.quantity),
      already_received: num(i.received_qty),
      remaining: r3(num(i.quantity) - num(i.received_qty)),
      unit: i.unit || 'Box',
      received_qty: '', short_qty: '', damaged_qty: '',
      batch_no: '', lot_no: '', shade: '', caliber: '', grade: '', remarks: '',
    }))
}

/** The buyer's own product to receive into: saved choice, else one with the same code. */
export function defaultReceiveProduct(line, myProducts = []) {
  if (line.buyer_product_id && myProducts.some((p) => sid(p._id || p.id) === line.buyer_product_id)) return line.buyer_product_id
  const code = String(line.product_code || '').trim().toLowerCase()
  if (!code) return ''
  const hits = myProducts.filter((p) => String(p.code || '').trim().toLowerCase() === code)
  return hits.length === 1 ? sid(hits[0]._id || hits[0].id) : ''
}

export const CREATE_PRODUCT = '__create__'

/** GRN request lines for a marketplace PO. */
export function grnPayloadItems(lines = []) {
  return lines.filter((l) => Number(l.received_qty) > 0).map((l) => ({
    po_line_id: l.po_line_id,
    received_qty: Number(l.received_qty),
    short_qty: l.short_qty === '' ? undefined : Number(l.short_qty),
    damaged_qty: l.damaged_qty === '' ? undefined : Number(l.damaged_qty),
    batch_no: l.batch_no, lot_no: l.lot_no, shade: l.shade, caliber: l.caliber, grade: l.grade, remarks: l.remarks,
    ...(l.receive_as === CREATE_PRODUCT ? { create_product: true } : l.receive_as ? { receive_product_id: l.receive_as } : {}),
  }))
}

/** Check GRN lines before sending. */
export function validateGrnLines(lines = []) {
  const used = lines.filter((l) => Number(l.received_qty) > 0)
  if (!used.length) return 'Enter a received quantity for at least one product.'
  for (const l of used) {
    if (Number(l.received_qty) > l.remaining) return `${l.product_name}: only ${l.remaining} ${l.unit} still to receive.`
    if (!l.receive_as) return `${l.product_name}: choose which of your products it is received as.`
  }
  return ''
}

// Amount in words (Indian system), as on the Tax Invoice.
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
function below1000(n) {
  let s = ''
  if (n >= 100) { s += `${ONES[Math.floor(n / 100)]} Hundred`; n %= 100; if (n) s += ' ' }
  if (n >= 20) { s += TENS[Math.floor(n / 10)]; n %= 10; if (n) s += ` ${ONES[n]}` } else if (n > 0) s += ONES[n]
  return s
}
function wordsInt(n) {
  if (n === 0) return 'Zero'
  const parts = []
  const crore = Math.floor(n / 10000000); n %= 10000000
  const lakh = Math.floor(n / 100000); n %= 100000
  const thousand = Math.floor(n / 1000); n %= 1000
  if (crore) parts.push(`${below1000(crore)} Crore`)
  if (lakh) parts.push(`${below1000(lakh)} Lakh`)
  if (thousand) parts.push(`${below1000(thousand)} Thousand`)
  if (n) parts.push(below1000(n))
  return parts.join(' ')
}
export function amountInWords(amount) {
  const v = Math.abs(Math.round((Number(amount) || 0) * 100) / 100)
  const rupees = Math.floor(v)
  const paise = Math.round((v - rupees) * 100)
  return `INR ${wordsInt(rupees)}${paise ? ` and ${wordsInt(paise)} paise` : ''} Only`
}

