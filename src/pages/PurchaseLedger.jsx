/**
 * PurchaseLedger.jsx — Supplier-wise ledger for Stone Calculator purchases.
 *
 * - Every saved Purchase Sheet (Tools → Stone Calculator) shows up here
 *   automatically, grouped by supplier.
 * - Payments made to a supplier are recorded here, and the ledger shows
 *   total purchase, total paid and outstanding balance with full history.
 *
 * Purchases (the saved Purchase Sheets) and payments are stored on the server and shared with the
 * mobile app, so a payment recorded on either shows on the other.
 */
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BookOpen, Search, ArrowLeft, Plus, Trash2, Download, Phone, MapPin,
  Wallet, ReceiptText, AlertCircle, X, Users, Calculator, ShoppingCart,
} from 'lucide-react'
import * as XLSX from 'xlsx'
import { stoneApi } from '../api/stoneApi'
import { purchaseLedgerApi } from '../api/purchaseLedgerApi'
import StoneImportBanner from '../components/StoneImportBanner'
import PurchaseDetails from '../components/PurchaseDetails'
import { calcPurchase } from '../config/purchaseCalc'
import { fmtArea, AREA_SYMBOL } from '../config/stoneUnits'

// ── Palette / styles (match Stone Calculator) ────────────────────────────────
const ORANGE = '#F26522'
const NAVY   = '#1E2D4A'
const GREEN  = '#059669'
const RED    = '#DC2626'

const inputStyle = {
  width: '100%', padding: '11px 13px', border: '1.5px solid #E2E8F0',
  borderRadius: 9, fontSize: 14, color: NAVY, outline: 'none',
  background: '#F8FAFC', boxSizing: 'border-box',
}
const lbl = { fontSize: 12, fontWeight: 700, color: '#64748B', marginBottom: 6, display: 'block' }
const th  = { padding: '11px 12px', textAlign: 'left', fontWeight: 700, fontSize: 12, color: '#fff', background: NAVY, whiteSpace: 'nowrap' }
const td  = { padding: '11px 12px', color: NAVY, borderBottom: '1px solid #F1F5F9', fontSize: 13 }
const btnBase    = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 14px', borderRadius: 9, fontSize: 13, fontWeight: 700, cursor: 'pointer', border: 'none' }
const btnPrimary = { ...btnBase, background: ORANGE, color: '#fff' }
const btnNavy    = { ...btnBase, background: NAVY, color: '#fff' }
const btnGhost   = { ...btnBase, background: '#fff', color: NAVY, border: '1px solid #E2E8F0' }

const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fmtDate = (iso) => {
  if (!iso) return '—'
  const d = new Date(iso)
  return isNaN(d) ? iso : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}
const todayISO = () => new Date().toISOString().slice(0, 10)
const keyOf = (name) => (name || '').trim().toLowerCase()

const PAYMENT_MODES = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Card', 'Other']

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

// Saved supplier contact details (written by Stone Calculator)
function readSupplierBook() {
  try {
    const v = JSON.parse(localStorage.getItem('stone_calc_suppliers') || '[]')
    return Array.isArray(v) ? v.filter(s => s && typeof s === 'object') : []
  } catch { return [] }
}

// ── Purchase-sheet amount (rows + GST + loading + unloading + transport + insurance)
const sheetAmount = (s) => calcPurchase(s).finalTotal
const materialName = (s) => (s.product === 'custom' && s.custom_type) ? s.custom_type
  : (s.product ? s.product.charAt(0).toUpperCase() + s.product.slice(1) : 'Stone')

// ════════════════════════════════════════════════════════════════════════════
export default function PurchaseLedger() {
  const navigate = useNavigate()
  const [payments, setPayments] = useState([])
  const [allSheets, setAllSheets] = useState(() => stoneApi.list())
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const sheets = useMemo(() => allSheets.filter(s => s.sheetType === 'purchase'), [allSheets])
  const reload = () => Promise.all([stoneApi.load(true), purchaseLedgerApi.list()])
    .then(([, pay]) => { setAllSheets(stoneApi.list()); setPayments(pay); setLoadError('') })
    .catch(e => setLoadError(e.message))
  useEffect(() => { reload() }, [])
  const [selected, setSelected] = useState(null)   // supplier key
  const [search, setSearch] = useState('')
  const [payFor, setPayFor] = useState(null)       // supplier object for modal

  // Build supplier-wise ledger
  const suppliers = useMemo(() => {
    const book = readSupplierBook()
    const map = new Map()
    const ensure = (name) => {
      const k = keyOf(name) || 'unknown'
      if (!map.has(k)) {
        const info = book.find(b => keyOf(b.name) === k) || {}
        map.set(k, { key: k, name: (name || '').trim() || 'Unknown Supplier', phone: info.phone || '', address: info.address || '', city: info.city || '', purchases: [], payments: [] })
      }
      return map.get(k)
    }
    sheets.forEach(s => {
      const sup = ensure(s.party)
      // sheet-level details take priority (latest sheet wins)
      if (s.partyPhone)   sup.phone   = sup.phone   || s.partyPhone
      if (s.partyAddress) sup.address = sup.address || s.partyAddress
      if (s.partyCity)    sup.city    = sup.city    || s.partyCity
      sup.purchases.push({ ...s, amount: sheetAmount(s) })
    })
    payments.forEach(p => ensure(p.supplier).payments.push(p))
    return [...map.values()].map(s => {
      const totalPurchase = s.purchases.reduce((a, x) => a + x.amount, 0)
      const totalPaid     = s.payments.reduce((a, x) => a + (Number(x.amount) || 0), 0)
      const dates = [...s.purchases.map(x => x.date), ...s.payments.map(x => x.date)].filter(Boolean).sort()
      return { ...s, totalPurchase, totalPaid, outstanding: +(totalPurchase - totalPaid).toFixed(2), lastDate: dates[dates.length - 1] || '' }
    }).sort((a, b) => (b.lastDate || '').localeCompare(a.lastDate || ''))
  }, [sheets, payments])

  const totals = useMemo(() => suppliers.reduce((a, s) => ({
    purchase: a.purchase + s.totalPurchase, paid: a.paid + s.totalPaid, outstanding: a.outstanding + Math.max(0, s.outstanding),
  }), { purchase: 0, paid: 0, outstanding: 0 }), [suppliers])

  const filtered = suppliers.filter(s => {
    const q = search.trim().toLowerCase()
    return !q || s.name.toLowerCase().includes(q) || s.phone.includes(q) || s.city.toLowerCase().includes(q)
  })

  const addPayment = async (p) => {
    if (saving) return
    setSaving(true)
    try { await purchaseLedgerApi.create(p); setPayFor(null); await reload() }
    catch (e) { window.alert(e.message) }
    finally { setSaving(false) }
  }
  const deletePayment = async (id) => {
    if (!window.confirm('Delete this payment entry?')) return
    try { await purchaseLedgerApi.remove(id); await reload() } catch (e) { window.alert(e.message) }
  }

  const current = selected ? suppliers.find(s => s.key === selected) : null

  return (
    <div style={{ padding: 20, maxWidth: 1300, margin: '0 auto' }}>
      {current
        ? <SupplierLedger sup={current} onBack={() => setSelected(null)} onAddPayment={() => setPayFor(current)} onDeletePayment={deletePayment} />
        : (
          <>
            <StoneImportBanner onImported={reload} />
            {loadError && <div className="alert alert-danger" style={{ marginBottom: 12 }}>{loadError} <button className="btn btn-secondary btn-xs" onClick={reload}>Retry</button></div>}
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ width: 44, height: 44, borderRadius: 12, background: '#FFF3EC', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <BookOpen size={22} color={ORANGE} />
                </div>
                <div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: NAVY }}>Purchase Ledger</div>
                  <div style={{ fontSize: 13, color: '#64748B' }}>Supplier-wise purchases, payments and outstanding</div>
                </div>
              </div>
              <button style={btnGhost} onClick={() => navigate('/tools/stone-calculation')}><Calculator size={15} /> Stone Calculator</button>
            </div>

            {/* Summary cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14, marginBottom: 18 }}>
              <StatCard icon={<Users size={18} color={NAVY} />}        bg="#EEF1F6" label="Suppliers"       value={suppliers.length} />
              <StatCard icon={<ShoppingCart size={18} color={ORANGE} />} bg="#FFF3EC" label="Total Purchase" value={inr(totals.purchase)} />
              <StatCard icon={<Wallet size={18} color={GREEN} />}      bg="#ECFDF5" label="Total Paid"      value={inr(totals.paid)} color={GREEN} />
              <StatCard icon={<AlertCircle size={18} color={RED} />}   bg="#FEF2F2" label="Outstanding"     value={inr(totals.outstanding)} color={RED} />
            </div>

            {/* Search */}
            <div style={{ position: 'relative', marginBottom: 14, maxWidth: 360 }}>
              <Search size={15} color="#94A3B8" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
              <input style={{ ...inputStyle, paddingLeft: 34, background: '#fff' }} value={search} onChange={e => setSearch(e.target.value)} placeholder="Search supplier, mobile or city" aria-label="Search suppliers" />
            </div>

            {/* Supplier table */}
            <div className="card" style={{ padding: 0, overflowX: 'auto', background: '#fff', borderRadius: 12, border: '1px solid #E2E8F0' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 820 }}>
                <thead>
                  <tr style={{ background: NAVY }}>
                    <th style={th}>Supplier</th>
                    <th style={th}>Mobile</th>
                    <th style={{ ...th, textAlign: 'center' }}>Purchases</th>
                    <th style={{ ...th, textAlign: 'right' }}>Total Purchase</th>
                    <th style={{ ...th, textAlign: 'right' }}>Paid</th>
                    <th style={{ ...th, textAlign: 'right' }}>Outstanding</th>
                    <th style={th}>Last Activity</th>
                    <th style={{ ...th, textAlign: 'center' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0 && (
                    <tr><td colSpan={8} style={{ ...td, textAlign: 'center', padding: 40, color: '#94A3B8' }}>
                      {suppliers.length === 0
                        ? 'No purchase sheets yet. Save a Purchase Sheet in Stone Calculator and it will appear here.'
                        : 'No suppliers match your search.'}
                    </td></tr>
                  )}
                  {filtered.map(s => (
                    <tr key={s.key} style={{ cursor: 'pointer' }} onClick={() => setSelected(s.key)}
                      onMouseEnter={e => e.currentTarget.style.background = '#FFF8F3'}
                      onMouseLeave={e => e.currentTarget.style.background = ''}>
                      <td style={td}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <Avatar name={s.name} />
                          <div>
                            <div style={{ fontWeight: 700 }}>{s.name}</div>
                            {s.city && <div style={{ fontSize: 12, color: '#64748B' }}>{s.city}</div>}
                          </div>
                        </div>
                      </td>
                      <td style={td}>{s.phone || '—'}</td>
                      <td style={{ ...td, textAlign: 'center' }}>{s.purchases.length}</td>
                      <td style={{ ...td, textAlign: 'right', fontWeight: 700 }}>{inr(s.totalPurchase)}</td>
                      <td style={{ ...td, textAlign: 'right', color: GREEN, fontWeight: 700 }}>{inr(s.totalPaid)}</td>
                      <td style={{ ...td, textAlign: 'right' }}><OutstandingBadge value={s.outstanding} /></td>
                      <td style={td}>{fmtDate(s.lastDate)}</td>
                      <td style={{ ...td, textAlign: 'center' }} onClick={e => e.stopPropagation()}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button style={{ ...btnGhost, padding: '6px 10px', fontSize: 12 }} onClick={() => setSelected(s.key)}>View</button>
                          <button style={{ ...btnPrimary, padding: '6px 10px', fontSize: 12 }} onClick={() => setPayFor(s)}><Plus size={13} /> Pay</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

      {payFor && <PaymentModal sup={payFor} onCancel={() => setPayFor(null)} onSave={addPayment} />}
    </div>
  )
}

// ════════════════════════════════════════════════════════════════════════════
// Supplier ledger detail — purchases (debit) + payments (credit) with running balance
// ════════════════════════════════════════════════════════════════════════════
function SupplierLedger({ sup, onBack, onAddPayment, onDeletePayment }) {
  const [openSheet, setOpenSheet] = useState(null)   // purchase sheet shown in detail modal

  const entries = useMemo(() => {
    const list = [
      ...sup.purchases.map(p => ({
        kind: 'purchase', id: p.id, date: p.date, sortAt: p.createdAt || p.date,
        particulars: `${materialName(p)} — ${p.name || ''}`.trim(),
        detail: [p.blockNo && `Block ${p.blockNo}`, p.truckNumber && `Truck ${p.truckNumber}`].filter(Boolean).join(' · '),
        debit: p.amount, credit: 0,
      })),
      ...sup.payments.map(p => ({
        kind: 'payment', id: p.id, date: p.date, sortAt: p.createdAt || p.date,
        particulars: `Payment — ${p.mode}`,
        detail: [p.reference && `Ref ${p.reference}`, p.note].filter(Boolean).join(' · '),
        debit: 0, credit: Number(p.amount) || 0,
      })),
    ].sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.sortAt || '').localeCompare(b.sortAt || ''))
    const out = []
    for (const e of list) {
      const prev = out.length ? out[out.length - 1].balance : 0
      out.push({ ...e, balance: +(prev + e.debit - e.credit).toFixed(2) })
    }
    return out
  }, [sup])

  const exportExcel = () => {
    const aoa = [
      ['Purchase Ledger'], ['Supplier', sup.name], ['Mobile', sup.phone], ['Address', [sup.address, sup.city].filter(Boolean).join(', ')], [],
      ['Date', 'Particulars', 'Details', 'Purchase (Dr) ₹', 'Paid (Cr) ₹', 'Balance ₹'],
      ...entries.map(e => [fmtDate(e.date), e.particulars, e.detail, e.debit || '', e.credit || '', e.balance]),
      [],
      ['', '', 'Total', sup.totalPurchase, sup.totalPaid, sup.outstanding],
    ]
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    ws['!cols'] = [14, 32, 30, 16, 16, 16].map(w => ({ wch: w }))
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Ledger')
    XLSX.writeFile(wb, `ledger_${sup.name.replace(/[^\w-]+/g, '_')}.xlsx`)
  }

  // Per-bill breakdown + amount paid against each bill
  const bills = useMemo(() => [...sup.purchases]
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .map(p => {
      const c = calcPurchase(p)
      const paidAgainst = sup.payments.filter(x => x.sheetId === p.id).reduce((a, x) => a + (Number(x.amount) || 0), 0)
      return { sheet: p, c, paidAgainst, balance: +(c.finalTotal - paidAgainst).toFixed(2) }
    }), [sup])

  // Totals of each charge across all bills
  const charges = useMemo(() => bills.reduce((a, b) => ({
    material: a.material + b.c.subTotal, gst: a.gst + b.c.gst, loading: a.loading + b.c.loading,
    unloading: a.unloading + b.c.unloading, transport: a.transport + b.c.transport,
    insurance: a.insurance + b.c.insurance,
  }), { material: 0, gst: 0, loading: 0, unloading: 0, transport: 0, insurance: 0 }), [bills])

  // Payment history, oldest first, with running paid total and balance after each payment
  const payHistory = useMemo(() => {
    const sorted = [...sup.payments].sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || '').localeCompare(b.createdAt || ''))
    const out = []
    for (const p of sorted) {
      const paidSoFar = +((out.length ? out[out.length - 1].paidSoFar : 0) + (Number(p.amount) || 0)).toFixed(2)
      // purchases billed up to this payment date
      const billedTillDate = bills.filter(b => (b.sheet.date || '') <= (p.date || '')).reduce((a, b) => a + b.c.finalTotal, 0)
      out.push({ ...p, paidSoFar, balanceAfter: +(billedTillDate - paidSoFar).toFixed(2) })
    }
    return out
  }, [sup, bills])

  const section = (icon, title, right) => (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, margin: '22px 0 10px' }}>
      <div style={{ fontSize: 15, fontWeight: 800, color: NAVY, display: 'flex', alignItems: 'center', gap: 8 }}>{icon} {title}</div>
      {right}
    </div>
  )

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button style={btnGhost} onClick={onBack}><ArrowLeft size={15} /> Back</button>
          <Avatar name={sup.name} size={44} />
          <div>
            <div style={{ fontSize: 18, fontWeight: 800, color: NAVY }}>{sup.name}</div>
            <div style={{ fontSize: 12, color: '#64748B', display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 2 }}>
              {sup.phone && <span><Phone size={12} style={{ verticalAlign: 'middle' }} /> {sup.phone}</span>}
              {(sup.address || sup.city) && <span><MapPin size={12} style={{ verticalAlign: 'middle' }} /> {[sup.address, sup.city].filter(Boolean).join(', ')}</span>}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button style={btnGhost} onClick={exportExcel}><Download size={15} /> Export</button>
          <button style={btnPrimary} onClick={onAddPayment}><Plus size={15} /> Add Payment</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14, marginBottom: 16 }}>
        <StatCard icon={<ShoppingCart size={18} color={ORANGE} />} bg="#FFF3EC" label={`Total Purchase (${sup.purchases.length})`} value={inr(sup.totalPurchase)} />
        <StatCard icon={<Wallet size={18} color={GREEN} />} bg="#ECFDF5" label={`Total Paid (${sup.payments.length})`} value={inr(sup.totalPaid)} color={GREEN} />
        <StatCard icon={<AlertCircle size={18} color={RED} />} bg="#FEF2F2" label={sup.outstanding < 0 ? 'Advance Paid' : 'Outstanding'} value={inr(Math.abs(sup.outstanding))} color={sup.outstanding > 0 ? RED : GREEN} />
      </div>

      {/* ── 1. Bill breakdown across all purchases ─────────────────────── */}
      {section(<ReceiptText size={17} color={ORANGE} />, 'Bill Breakdown (All Purchases)')}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12 }}>
        {[
          ['Block / Material Price', charges.material],
          ['GST Amount',             charges.gst],
          ['Loading Charge',         charges.loading],
          ['Unloading Charge',       charges.unloading],
          ['Transportation',         charges.transport],
          ['Insurance',              charges.insurance],
        ].map(([k, v]) => (
          <div key={k} style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 12, padding: '12px 14px' }}>
            <div style={{ fontSize: 12, color: '#64748B', fontWeight: 600 }}>{k}</div>
            <div style={{ fontSize: 16, fontWeight: 800, color: NAVY, marginTop: 2 }}>{inr(v)}</div>
          </div>
        ))}
        <div style={{ background: '#FFF3EC', border: `1px solid ${ORANGE}55`, borderRadius: 12, padding: '12px 14px' }}>
          <div style={{ fontSize: 12, color: ORANGE, fontWeight: 700 }}>Total Bill Amount</div>
          <div style={{ fontSize: 16, fontWeight: 900, color: ORANGE, marginTop: 2 }}>{inr(sup.totalPurchase)}</div>
        </div>
      </div>

      {/* ── 2. Each purchase bill, separated ───────────────────────────── */}
      {section(<ShoppingCart size={17} color={ORANGE} />, `Purchase Bills (${bills.length})`)}
      {bills.length === 0 && (
        <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 12, padding: 30, textAlign: 'center', color: '#94A3B8', fontSize: 13 }}>No purchases.</div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(340px,1fr))', gap: 14 }}>
        {bills.map(({ sheet: p, c, paidAgainst, balance }) => (
          <div key={p.id} style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 12, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '12px 14px', borderBottom: '1px solid #F1F5F9', display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: NAVY }}>{materialName(p)} — {p.name || 'Purchase'}</div>
                <div style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>
                  {fmtDate(p.date)}
                  {c.blockNo && <> · Block {c.blockNo}</>}
                  {c.thickness && <> · {c.thickness} thick</>}
                  {p.truckNumber && <> · Truck {p.truckNumber}</>}
                </div>
              </div>
              <button style={{ ...btnGhost, padding: '6px 10px', fontSize: 12, flexShrink: 0 }} onClick={() => setOpenSheet(p)}>View Details</button>
            </div>
            <div style={{ padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 7, fontSize: 13, flex: 1 }}>
              <BillLine label={`Block / Material Price (${fmtArea(c.totalArea)} ${AREA_SYMBOL[c.outU] || 'ft²'})`} value={c.subTotal} />
              <BillLine label="GST Amount" value={c.gst} />
              <BillLine label="Loading Charge" value={c.loading} />
              <BillLine label="Unloading Charge" value={c.unloading} />
              <BillLine label="Transportation" value={c.transport} />
              <BillLine label="Insurance" value={c.insurance} />
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: `2px solid ${ORANGE}`, paddingTop: 8, marginTop: 2 }}>
                <b style={{ color: NAVY }}>Total Bill</b>
                <b style={{ color: ORANGE, fontSize: 15 }}>{inr(c.finalTotal)}</b>
              </div>
              {paidAgainst > 0 && (
                <>
                  <BillLine label="Paid against this bill" value={paidAgainst} color={GREEN} />
                  <BillLine label="Bill balance" value={balance} color={balance > 0 ? RED : GREEN} bold />
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* ── 3. Payment history ─────────────────────────────────────────── */}
      {section(<Wallet size={17} color={GREEN} />, `Payment History (${payHistory.length})`,
        <button style={{ ...btnPrimary, padding: '7px 12px', fontSize: 12 }} onClick={onAddPayment}><Plus size={14} /> Add Payment</button>)}
      <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #E2E8F0', overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 900 }}>
          <thead><tr>
            <th style={{ ...th, width: 44 }}>#</th>
            <th style={th}>Date</th>
            <th style={{ ...th, textAlign: 'right' }}>Amount Paid</th>
            <th style={th}>Mode</th>
            <th style={th}>Reference</th>
            <th style={th}>Against Bill</th>
            <th style={th}>Note</th>
            <th style={{ ...th, textAlign: 'right' }}>Total Paid Till Date</th>
            <th style={{ ...th, textAlign: 'right' }}>Balance After</th>
            <th style={{ ...th, width: 44 }}></th>
          </tr></thead>
          <tbody>
            {payHistory.length === 0 && <tr><td colSpan={10} style={{ ...td, textAlign: 'center', padding: 30, color: '#94A3B8' }}>No payments recorded yet. Click "Add Payment" to record one.</td></tr>}
            {payHistory.map((p, i) => {
              const sheet = sup.purchases.find(x => x.id === p.sheetId)
              return (
                <tr key={p.id}>
                  <td style={{ ...td, color: '#64748B', fontWeight: 700 }}>{i + 1}</td>
                  <td style={{ ...td, fontWeight: 600 }}>{fmtDate(p.date)}</td>
                  <td style={{ ...td, textAlign: 'right', fontWeight: 800, color: GREEN }}>{inr(p.amount)}</td>
                  <td style={td}><span style={{ padding: '3px 9px', borderRadius: 20, background: '#ECFDF5', color: GREEN, fontSize: 12, fontWeight: 700 }}>{p.mode}</span></td>
                  <td style={td}>{p.reference || '—'}</td>
                  <td style={td}>{sheet ? `${materialName(sheet)} — ${sheet.name} (${fmtDate(sheet.date)})` : 'General'}</td>
                  <td style={{ ...td, color: '#64748B' }}>{p.note || '—'}</td>
                  <td style={{ ...td, textAlign: 'right', fontWeight: 700 }}>{inr(p.paidSoFar)}</td>
                  <td style={{ ...td, textAlign: 'right', fontWeight: 800, color: p.balanceAfter > 0 ? RED : GREEN }}>{inr(Math.abs(p.balanceAfter))}{p.balanceAfter < 0 ? ' Adv' : ''}</td>
                  <td style={td}>
                    <button title="Delete payment" aria-label="Delete payment" onClick={() => onDeletePayment(p.id)} style={{ border: 'none', background: 'none', color: '#CBD5E1', cursor: 'pointer', padding: 4 }}>
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
          {payHistory.length > 0 && (
            <tfoot><tr style={{ background: '#F8FAFC' }}>
              <td style={{ ...td, fontWeight: 800 }} colSpan={2}>Total Paid</td>
              <td style={{ ...td, textAlign: 'right', fontWeight: 900, color: GREEN }}>{inr(sup.totalPaid)}</td>
              <td style={td} colSpan={5}></td>
              <td style={{ ...td, textAlign: 'right', fontWeight: 900, color: sup.outstanding > 0 ? RED : GREEN }}>{inr(Math.abs(sup.outstanding))}{sup.outstanding < 0 ? ' Adv' : ''}</td>
              <td style={td}></td>
            </tr></tfoot>
          )}
        </table>
      </div>

      {/* ── 4. Full ledger statement ───────────────────────────────────── */}
      {section(<BookOpen size={17} color={NAVY} />, 'Ledger Statement')}
      <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #E2E8F0', overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          {(
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 760 }}>
              <thead><tr style={{ background: NAVY }}>
                <th style={th}>Date</th><th style={th}>Particulars</th>
                <th style={{ ...th, textAlign: 'right' }}>Purchase (Dr)</th>
                <th style={{ ...th, textAlign: 'right' }}>Paid (Cr)</th>
                <th style={{ ...th, textAlign: 'right' }}>Balance</th>
              </tr></thead>
              <tbody>
                {entries.length === 0 && <tr><td colSpan={5} style={{ ...td, textAlign: 'center', padding: 30, color: '#94A3B8' }}>No entries yet.</td></tr>}
                {entries.map(e => (
                  <tr key={`${e.kind}-${e.id}`}
                    style={{ cursor: e.kind === 'purchase' ? 'pointer' : 'default' }}
                    title={e.kind === 'purchase' ? 'Click to view full purchase details' : undefined}
                    onClick={() => { if (e.kind === 'purchase') setOpenSheet(sup.purchases.find(p => p.id === e.id) || null) }}>
                    <td style={td}>{fmtDate(e.date)}</td>
                    <td style={td}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {e.kind === 'purchase' ? <ReceiptText size={14} color={ORANGE} /> : <Wallet size={14} color={GREEN} />}
                        <div>
                          <div style={{ fontWeight: 600 }}>{e.particulars}</div>
                          {e.detail && <div style={{ fontSize: 12, color: '#64748B' }}>{e.detail}</div>}
                        </div>
                      </div>
                    </td>
                    <td style={{ ...td, textAlign: 'right', fontWeight: 600 }}>{e.debit ? inr(e.debit) : '—'}</td>
                    <td style={{ ...td, textAlign: 'right', fontWeight: 600, color: GREEN }}>{e.credit ? inr(e.credit) : '—'}</td>
                    <td style={{ ...td, textAlign: 'right', fontWeight: 800, color: e.balance > 0 ? RED : GREEN }}>{inr(Math.abs(e.balance))}{e.balance < 0 ? ' Adv' : ''}</td>
                  </tr>
                ))}
              </tbody>
              {entries.length > 0 && (
                <tfoot><tr style={{ background: '#F8FAFC' }}>
                  <td style={{ ...td, fontWeight: 800 }} colSpan={2}>Total</td>
                  <td style={{ ...td, textAlign: 'right', fontWeight: 800 }}>{inr(sup.totalPurchase)}</td>
                  <td style={{ ...td, textAlign: 'right', fontWeight: 800, color: GREEN }}>{inr(sup.totalPaid)}</td>
                  <td style={{ ...td, textAlign: 'right', fontWeight: 900, color: sup.outstanding > 0 ? RED : GREEN }}>{inr(Math.abs(sup.outstanding))}</td>
                </tr></tfoot>
              )}
            </table>
          )}

        </div>
      </div>

      {openSheet && (
        <div role="dialog" aria-modal="true" aria-label="Purchase details" onClick={() => setOpenSheet(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#F8FAFC', borderRadius: 16, width: '100%', maxWidth: 1100, maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 20px 50px rgba(0,0,0,.25)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 20px', background: '#fff', borderBottom: '1px solid #E2E8F0', position: 'sticky', top: 0, zIndex: 1 }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: NAVY, display: 'flex', alignItems: 'center', gap: 8 }}>
                <ReceiptText size={18} color={ORANGE} /> {materialName(openSheet)} — {openSheet.name || 'Purchase'}
              </div>
              <button onClick={() => setOpenSheet(null)} aria-label="Close" style={{ ...btnGhost, padding: 8 }}><X size={16} /></button>
            </div>
            <div style={{ padding: 18 }}>
              <PurchaseDetails sheet={openSheet} materialLabel={materialName(openSheet)} />
            </div>
          </div>
        </div>
      )}
    </>
  )
}

// ════════════════════════════════════════════════════════════════════════════
function PaymentModal({ sup, onCancel, onSave }) {
  const [date, setDate]           = useState(todayISO())
  const [amount, setAmount]       = useState('')
  const [mode, setMode]           = useState('Cash')
  const [reference, setReference] = useState('')
  const [sheetId, setSheetId]     = useState('')
  const [note, setNote]           = useState('')
  const [err, setErr]             = useState('')

  // made once per form: a double click or a retry cannot record the payment twice
  const [clientId] = useState(() => uid())
  const save = () => {
    const amt = parseFloat(amount)
    if (!amt || amt <= 0) return setErr('Please enter a valid amount')
    if (!date) return setErr('Please choose a date')
    onSave({ supplier: sup.name, date, amount: +amt.toFixed(2), mode, reference: reference.trim(), sheetId, note: note.trim(), clientId })
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Add payment" onClick={onCancel}
      style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 480, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 50px rgba(0,0,0,.2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '18px 22px', borderBottom: '1px solid #F1F5F9' }}>
          <div style={{ width: 40, height: 40, borderRadius: 10, background: '#ECFDF5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Wallet size={20} color={GREEN} /></div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: NAVY }}>Add Payment</div>
            <div style={{ fontSize: 12, color: '#64748B' }}>{sup.name} · Outstanding {inr(Math.max(0, sup.outstanding))}</div>
          </div>
          <button onClick={onCancel} aria-label="Close" style={{ ...btnGhost, padding: 8 }}><X size={16} /></button>
        </div>
        <div style={{ padding: '16px 22px', display: 'flex', flexDirection: 'column', gap: 13 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={lbl}>Amount (₹) <span style={{ color: RED }}>*</span></label>
              <input type="number" min="0" style={inputStyle} value={amount} onChange={e => { setAmount(e.target.value); setErr('') }} placeholder="0" autoFocus />
            </div>
            <div>
              <label style={lbl}>Date <span style={{ color: RED }}>*</span></label>
              <input type="date" style={inputStyle} value={date} onChange={e => setDate(e.target.value)} />
            </div>
          </div>
          {sup.outstanding > 0 && (
            <button type="button" onClick={() => setAmount(String(sup.outstanding))} style={{ ...btnGhost, alignSelf: 'flex-start', padding: '5px 10px', fontSize: 12 }}>
              Pay full outstanding ({inr(sup.outstanding)})
            </button>
          )}
          <div>
            <label style={lbl}>Payment Mode</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {PAYMENT_MODES.map(m => (
                <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} style={{
                  padding: '7px 12px', borderRadius: 20, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                  border: `1.5px solid ${mode === m ? ORANGE : '#E2E8F0'}`, background: mode === m ? '#FFF3EC' : '#fff', color: mode === m ? ORANGE : NAVY,
                }}>{m}</button>
              ))}
            </div>
          </div>
          <div>
            <label style={lbl}>Reference / Txn No. <span style={{ fontWeight: 400, color: '#94A3B8' }}>(Optional)</span></label>
            <input style={inputStyle} value={reference} onChange={e => setReference(e.target.value)} placeholder="UPI ref, cheque no, etc." />
          </div>
          <div>
            <label style={lbl}>Against Purchase <span style={{ fontWeight: 400, color: '#94A3B8' }}>(Optional)</span></label>
            <select style={{ ...inputStyle, cursor: 'pointer' }} value={sheetId} onChange={e => setSheetId(e.target.value)}>
              <option value="">General (on account)</option>
              {sup.purchases.map(p => <option key={p.id} value={p.id}>{materialName(p)} — {p.name} · {fmtDate(p.date)} · {inr(p.amount)}</option>)}
            </select>
          </div>
          <div>
            <label style={lbl}>Note <span style={{ fontWeight: 400, color: '#94A3B8' }}>(Optional)</span></label>
            <textarea style={{ ...inputStyle, resize: 'vertical', minHeight: 56 }} value={note} onChange={e => setNote(e.target.value)} placeholder="Any remarks" />
          </div>
          {err && <div style={{ fontSize: 13, color: RED, fontWeight: 600, padding: '6px 10px', background: '#FEF2F2', borderRadius: 7 }}>{err}</div>}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '14px 22px', borderTop: '1px solid #F1F5F9' }}>
          <button style={btnGhost} onClick={onCancel}>Cancel</button>
          <button style={btnNavy} onClick={save}><Wallet size={15} /> Save Payment</button>
        </div>
      </div>
    </div>
  )
}

// ── Small UI bits ────────────────────────────────────────────────────────────
function StatCard({ icon, bg, label, value, color = NAVY }) {
  return (
    <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 12, padding: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ width: 40, height: 40, borderRadius: 10, background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{icon}</div>
      <div>
        <div style={{ fontSize: 12, color: '#64748B', fontWeight: 600 }}>{label}</div>
        <div style={{ fontSize: 18, fontWeight: 800, color }}>{value}</div>
      </div>
    </div>
  )
}
function Avatar({ name, size = 34 }) {
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', background: '#FFF3EC', color: ORANGE, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: size * 0.4, flexShrink: 0 }}>
      {(name || '?').charAt(0).toUpperCase()}
    </div>
  )
}
function BillLine({ label, value, color = NAVY, bold = false }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
      <span style={{ color: '#64748B' }}>{label}</span>
      <span style={{ color, fontWeight: bold ? 800 : 700, fontFamily: 'monospace' }}>{inr(value)}</span>
    </div>
  )
}
function OutstandingBadge({ value }) {
  if (value > 0) return <span style={{ padding: '4px 10px', borderRadius: 20, background: '#FEF2F2', color: RED, fontWeight: 800, fontSize: 12 }}>{inr(value)}</span>
  if (value < 0) return <span style={{ padding: '4px 10px', borderRadius: 20, background: '#ECFDF5', color: GREEN, fontWeight: 800, fontSize: 12 }}>{inr(-value)} Adv</span>
  return <span style={{ padding: '4px 10px', borderRadius: 20, background: '#ECFDF5', color: GREEN, fontWeight: 800, fontSize: 12 }}>Settled</span>
}
