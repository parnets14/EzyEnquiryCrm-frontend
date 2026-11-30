import { useEffect, useMemo, useRef, useState } from 'react'
import {
  FlaskConical, Plus, PackageOpen, Search, RefreshCw, X, Eye, Undo2, AlertTriangle,
  CheckCircle, XCircle, BadgeIndianRupee, ChevronLeft, ChevronRight, Trash2, Building2,
  Receipt, Printer, Download,
} from 'lucide-react'
import { createPortal } from 'react-dom'
import { TaxInvoicePaper, printTaxInvoice, downloadTaxInvoicePdf } from '../components/TaxInvoice'
import { sampleApi } from '../api/purchaseInventoryApi'
import { inventoryApi } from '../api/inventoryApi'
import { companyApi } from '../api/companyApi'
import { customerApi } from '../api/crmApi'
import usePermissions from '../hooks/usePermissions'
import { useAuth } from '../context/AuthContext'
import { MODULES, ACTIONS } from '../config/permissions'
import {
  ISSUED_TO_TYPES, STATUS_META, STATUSES, ACCOUNTING, productId, brandNameOf, categoryNameOf,
  pickerOptions, filterProducts, stockByProduct, totalStock, newIssueLine, lineAvailable,
  validateIssueForm, issuePayload, outstandingOf, productSummary, isOverdue, filterSamples,
  INVENTORY_QUERY, recipientOptions, filterRecipients, recipientFields, newTypedLine, lineStockQty, qtyByUnit,
  piecesOf, lineAmount, lineExact,
} from '../utils/sampleLogic'

/**
 * Inventory › Sample Management
 *   Issue Sample            — many products at once, picked by category / brand;
 *                             stock leaves the chosen warehouse.
 *   Return / Damaged        — per product, partial allowed; returns put stock back.
 *   Record Supplier Sample  — samples received from a supplier with a cost;
 *                             Owner / Manager / Accountant approve, then mark recovered.
 */

const PAGE_SIZE = 10
const APPROVER_ROLES = ['Super Admin', 'Company Owner', 'Manager', 'Accountant']
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—')
const fmtN = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 })
const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const errMsg = (e, fallback) => e?.response?.data?.message || e?.message || fallback
const unwrap = (r) => r?.data ?? r
const today = () => new Date().toISOString().slice(0, 10)
const td = { padding: '10px 12px', verticalAlign: 'top' }

function Pill({ text, meta }) {
  const s = meta || { bg: '#F1F5F9', color: '#475569', border: '#E2E8F0' }
  return <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 20, background: s.bg, color: s.color, border: `1px solid ${s.border}`, whiteSpace: 'nowrap' }}>{text}</span>
}

function Modal({ title, onClose, width = 760, children, footer }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: width, width: '96vw', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header"><span className="modal-title">{title}</span><button className="modal-close" onClick={onClose} aria-label="Close"><X size={16} /></button></div>
        <div className="modal-body" style={{ overflowY: 'auto' }}>{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  )
}

const Field = ({ label, required, children, style }) => (
  <div style={style}>
    <label className="form-label">{required && <span style={{ color: '#DC2626' }}>* </span>}{label}</label>
    {children}
  </div>
)

// ── Product picker: category → brand → tick many products ─────────────────
function ProductPicker({ products, categories, brands, stockMap, selected, onToggle, onAddMany, showStock = true }) {
  const [category, setCategory] = useState('')
  const [brand, setBrand] = useState('')
  const [search, setSearch] = useState('')
  const { categoryOpts, brandOpts } = useMemo(() => pickerOptions(products, { categories, brands, category }), [products, categories, brands, category])
  const shown = useMemo(() => filterProducts(products, { category, brand, search, brands, categories }), [products, category, brand, search, brands, categories])
  const brandNames = useMemo(() => new Map(brands.map((b) => [String(b._id || b.id), b.name])), [brands])
  const catNames = useMemo(() => new Map(categories.map((c) => [String(c._id || c.id), c.name])), [categories])
  const addable = shown.filter((p) => !selected.has(productId(p)) && (!showStock || totalStock(stockMap, productId(p)) > 0))

  return (
    <div style={{ border: '1px solid #E2E8F0', borderRadius: 10, padding: 12, marginBottom: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.4fr', gap: 10, marginBottom: 10 }}>
        <select className="form-control" value={category} onChange={(e) => { setCategory(e.target.value); setBrand('') }} aria-label="Category">
          <option value="">All categories</option>
          {categoryOpts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select className="form-control" value={brand} onChange={(e) => setBrand(e.target.value)} aria-label="Brand">
          <option value="">All brands</option>
          {brandOpts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <div style={{ position: 'relative' }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
          <input className="form-control" style={{ paddingLeft: 30 }} placeholder="Search product, code, size…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, fontSize: 12, color: '#64748B' }}>
        <span>{shown.length} product{shown.length === 1 ? '' : 's'}{selected.size ? ` · ${selected.size} selected` : ''}</span>
        <button type="button" className="btn btn-secondary btn-xs" disabled={!addable.length} onClick={() => onAddMany(addable)}>
          <Plus size={12} /> Select all shown{addable.length ? ` (${addable.length})` : ''}
        </button>
      </div>
      <div style={{ maxHeight: 220, overflowY: 'auto', border: '1px solid #F1F5F9', borderRadius: 8 }}>
        {shown.length === 0 ? (
          <div style={{ padding: 20, textAlign: 'center', fontSize: 12, color: '#94A3B8' }}>No products match. Change the category, brand or search.</div>
        ) : shown.map((p) => {
          const id = productId(p)
          const stock = totalStock(stockMap, id)
          const disabled = showStock && stock <= 0
          const checked = selected.has(id)
          return (
            <label key={id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderBottom: '1px solid #F8FAFC', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1, background: checked ? '#FFF7F2' : '#fff' }}>
              <input type="checkbox" checked={checked} disabled={disabled && !checked} onChange={() => onToggle(p)} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: '#1E2D4A' }}>{p.name}</span>
                <span style={{ display: 'block', fontSize: 11, color: '#64748B' }}>
                  {[p.code, brandNameOf(p, brandNames), categoryNameOf(p, catNames), p.size].filter(Boolean).join(' · ')}
                </span>
              </span>
              {showStock && (
                <span style={{ fontSize: 11, fontWeight: 700, color: stock > 0 ? '#047857' : '#B91C1C', whiteSpace: 'nowrap' }}>
                  {stock > 0 ? `${fmtN(stock)} ${p.unit || ''} in stock` : 'Out of stock'}
                </span>
              )}
            </label>
          )
        })}
      </div>
    </div>
  )
}

// ── Step 1: the company the sample goes to ─────────────────────────────────
function RecipientPicker({ options, value, onPick }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const shown = useMemo(() => filterRecipients(options || [], q), [options, q])
  const typed = q.trim()
  const exact = shown.some((o) => o.name.toLowerCase() === typed.toLowerCase())
  const pick = (o) => { onPick(o); setQ(''); setOpen(false) }

  if (value) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', border: '1px solid #FED7AA', background: '#FFF7F2', borderRadius: 8 }}>
        <Building2 size={16} color="#F26522" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 800, color: '#1E2D4A' }}>{value.name}</div>
          <div style={{ fontSize: 11, color: '#64748B' }}>{value.kind === 'Other' ? 'Not in the list (typed)' : value.kind}{value.sub ? ` · ${value.sub}` : ''}</div>
        </div>
        <button type="button" className="btn btn-secondary btn-xs" onClick={() => onPick(null)}>Change</button>
      </div>
    )
  }
  return (
    <div style={{ position: 'relative' }}>
      <Search size={14} style={{ position: 'absolute', left: 10, top: 12, color: '#94A3B8' }} />
      <input className="form-control" style={{ paddingLeft: 30 }} autoFocus
        placeholder={options === null ? 'Loading companies…' : 'Search company or customer, or type a new name'}
        value={q} onChange={(e) => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          if (shown[0] && (exact || !typed)) pick(shown.find((o) => o.name.toLowerCase() === typed.toLowerCase()) || shown[0])
          else if (typed) pick({ kind: 'Other', id: '', name: typed, sub: '', contact: '' })
        }} />
      {open && (
        <div style={{ position: 'absolute', zIndex: 20, left: 0, right: 0, top: '100%', marginTop: 4, background: '#fff', border: '1px solid #E2E8F0', borderRadius: 8, boxShadow: '0 8px 24px rgba(15,23,42,.12)', maxHeight: 260, overflowY: 'auto' }}>
          {shown.map((o) => (
            <button key={o.key} type="button" onMouseDown={(e) => { e.preventDefault(); pick(o) }}
              style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 12px', border: 'none', borderBottom: '1px solid #F8FAFC', background: '#fff', cursor: 'pointer' }}>
              <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: '#1E2D4A' }}>{o.name}</span>
              <span style={{ display: 'block', fontSize: 11, color: '#64748B' }}>{[o.kind === 'Company' ? 'Company' : '', o.sub, o.contact].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
          {typed && !exact && (
            <button type="button" onMouseDown={(e) => { e.preventDefault(); pick({ kind: 'Other', id: '', name: typed, sub: '', contact: '' }) }}
              style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 12px', border: 'none', background: '#F8FAFC', cursor: 'pointer', fontSize: 13, color: '#F26522', fontWeight: 700 }}>
              <Plus size={12} /> Use “{typed}” (not in the list)
            </button>
          )}
          {!shown.length && !typed && <div style={{ padding: 14, fontSize: 12, color: '#94A3B8' }}>{options === null ? 'Loading…' : 'No companies yet. Type a name.'}</div>}
        </div>
      )}
    </div>
  )
}

// ── Issue Sample ───────────────────────────────────────────────────────────
const EMPTY_ISSUE = {
  issued_to: '', issued_to_type: '', recipient_kind: '', recipient_company_id: '', customer_id: '',
  contact_number: '', expected_return_date: '', deposit_amount: '', deposit_collected: false, remarks: '',
}
const StepTitle = ({ n, children, muted }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 800, color: muted ? '#94A3B8' : '#1E2D4A', margin: '4px 0 8px' }}>
    <span style={{ width: 20, height: 20, borderRadius: 10, background: muted ? '#E2E8F0' : '#F26522', color: '#fff', fontSize: 11, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{n}</span>
    {children}
  </div>
)

function IssueModal({ products, categories, brands, warehouses, onClose, onDone }) {
  const { user } = useAuth()
  const [form, setForm] = useState(EMPTY_ISSUE)
  const [recipient, setRecipient] = useState(null)
  const [recipients, setRecipients] = useState(null)
  const [lines, setLines] = useState([])
  const [typedName, setTypedName] = useState('')
  const [inventory, setInventory] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  // One id per opened form: a double click or retry cannot issue the sample twice.
  const [clientRef] = useState(() => `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`)

  useEffect(() => {
    inventoryApi.list(INVENTORY_QUERY)
      .then((res) => { const d = unwrap(res); setInventory(Array.isArray(d) ? d : (d?.inventory || [])) })
      .catch(() => { setInventory([]); setError('Could not load stock. Refresh and try again.') })
  }, [])
  // Registered companies (Super Admin sees all) + this company's customers.
  const ownCompanyId = String(user?.company_id?._id || user?.company_id || '')
  const isSuperAdmin = user?.role === 'Super Admin'
  useEffect(() => {
    let alive = true
    Promise.all([
      isSuperAdmin ? companyApi.list({ limit: 1000 }).then((r) => unwrap(r)?.companies || []).catch(() => []) : Promise.resolve([]),
      customerApi.list({ limit: 1000 }).then((r) => unwrap(r)?.customers || []).catch(() => []),
    ]).then(([companies, customers]) => { if (alive) setRecipients(recipientOptions(companies, customers, ownCompanyId)) })
    return () => { alive = false }
  }, [isSuperAdmin, ownCompanyId])

  const stockMap = useMemo(() => stockByProduct(inventory || []), [inventory])
  const selected = useMemo(() => new Set(lines.map((l) => l.product_id).filter(Boolean)), [lines])
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }))
  const pickRecipient = (o) => { setRecipient(o); setForm((f) => ({ ...f, ...recipientFields(o) })); setError('') }
  const patch = (key, changes) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...changes } : l)))
  const toggle = (p) => setLines((ls) => (ls.some((l) => l.product_id === productId(p)) ? ls.filter((l) => l.product_id !== productId(p)) : [...ls, newIssueLine(p, stockMap)]))
  const addMany = (list) => setLines((ls) => [...ls, ...list.map((p) => newIssueLine(p, stockMap))])
  const addTyped = () => {
    if (!typedName.trim()) return
    setLines((ls) => [...ls, newTypedLine(typedName)])
    setTypedName('')
  }
  const splitLine = (l) => setLines((ls) => {
    const i = ls.findIndex((x) => x.key === l.key)
    const copy = { ...l, key: `${l.product_id || 'typed'}-${Math.random().toString(36).slice(2, 8)}`, qty: 1, shade: '', batch_no: '', oc_number: '' }
    return [...ls.slice(0, i + 1), copy, ...ls.slice(i + 1)]
  })
  const whName = (id) => warehouses.find((w) => String(w._id) === String(id))?.name
  // Product details shown under each selected item.
  const productById = useMemo(() => new Map(products.map((p) => [productId(p), p])), [products])
  const brandNames = useMemo(() => new Map(brands.map((b) => [String(b._id || b.id), b.name])), [brands])
  const catNames = useMemo(() => new Map(categories.map((c) => [String(c._id || c.id), c.name])), [categories])
  const itemDetails = (p) => {
    if (!p) return ''
    return [brandNameOf(p, brandNames), categoryNameOf(p, catNames), p.size, p.finish].filter(Boolean).join(' · ')
  }
  const hasCompany = !!form.issued_to

  const submit = async () => {
    const problem = validateIssueForm(form, lines, stockMap)
    if (problem) { setError(problem); return }
    setSaving(true); setError('')
    try {
      const res = await sampleApi.issue(issuePayload(form, lines, clientRef))
      // Open the bill straight after issuing.
      onDone(res?.message || 'Sample issued.', unwrap(res)?._id)
    } catch (e) { setError(errMsg(e, 'Could not issue the sample.')) }
    finally { setSaving(false) }
  }

  return (
    <Modal title={<><FlaskConical size={16} style={{ marginRight: 8 }} />Issue Sample</>} onClose={onClose} width={1040}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
        <button className="btn btn-primary" onClick={submit} disabled={saving || inventory === null || !hasCompany}>{saving ? 'Issuing…' : `Issue${lines.length ? ` (${lines.length})` : ''}`}</button>
      </>}>
      {error && <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>{error}</div>}

      <StepTitle n={1}><span style={{ color: '#DC2626' }}>*</span> Select Company the sample is sent to</StepTitle>
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 12, marginBottom: 16 }}>
        <RecipientPicker options={recipients} value={recipient} onPick={pickRecipient} />
        <select className="form-control" value={form.issued_to_type} onChange={set('issued_to_type')} disabled={!hasCompany} aria-label="Type">
          <option value="">Type</option>
          {ISSUED_TO_TYPES.map((t) => <option key={t}>{t}</option>)}
        </select>
        <input className="form-control" inputMode="tel" placeholder="Contact number" value={form.contact_number} onChange={set('contact_number')} disabled={!hasCompany} />
      </div>

      <StepTitle n={2} muted={!hasCompany}><span style={{ color: '#DC2626' }}>*</span> Item Details, OC and Quantity</StepTitle>
      {!hasCompany && <div style={{ padding: '10px 12px', marginBottom: 10, borderRadius: 8, background: '#F8FAFC', color: '#64748B', fontSize: 12.5 }}>Select the company first, then add the items.</div>}
      <div style={hasCompany ? undefined : { opacity: 0.45, pointerEvents: 'none' }} aria-disabled={!hasCompany}>
        {inventory === null
          ? <div style={{ padding: 24, textAlign: 'center', color: '#94A3B8' }}>Loading stock…</div>
          : <ProductPicker products={products} categories={categories} brands={brands} stockMap={stockMap} selected={selected} onToggle={toggle} onAddMany={addMany} />}
        <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          <input className="form-control" placeholder="Item not in the product list? Type its name" value={typedName}
            onChange={(e) => setTypedName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTyped() } }} />
          <button type="button" className="btn btn-secondary" disabled={!typedName.trim()} onClick={addTyped}><Plus size={14} /> Add item</button>
        </div>

        {lines.length > 0 && (
          <div style={{ overflowX: 'auto', marginBottom: 16 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, minWidth: 940 }}>
              <thead><tr style={{ background: '#F8FAFC', color: '#475569' }}>
                {['Item', 'Warehouse', 'Batch', 'Quantity', 'Price / PC (₹)', 'Amount', ''].map((h) => <th key={h} style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 700 }}>{h}</th>)}
              </tr></thead>
              <tbody>
                {lines.map((l) => {
                  const typed = !l.product_id
                  const avail = typed ? 0 : lineAvailable(l, stockMap)
                  const need = lineStockQty(l)
                  const options = typed ? [] : (stockMap.get(l.product_id) || [])
                  const details = typed ? '' : itemDetails(productById.get(l.product_id))
                  const pieces = piecesOf(l.qty, l.qty_unit, l.pcs_per_box)
                  return (
                    <tr key={l.key} style={{ borderTop: '1px solid #F1F5F9', verticalAlign: 'top' }}>
                      <td style={{ padding: '6px 10px', minWidth: 210 }}>
                        {typed
                          ? <input className="form-control" value={l.product_name} onChange={(e) => patch(l.key, { product_name: e.target.value })} aria-label="Item name" />
                          : <b>{l.product_name}</b>}
                        <div style={{ fontSize: 11, color: '#64748B', marginTop: 2, lineHeight: 1.4 }}>
                          {typed ? 'Not in catalogue · stock not changed' : [l.product_code, details].filter(Boolean).join(' · ')}
                        </div>
                      </td>
                      <td style={{ padding: '6px 10px', minWidth: 160 }}>
                        {typed ? <span style={{ color: '#94A3B8' }}>—</span> : (
                          <select className="form-control" value={l.warehouse_id} onChange={(e) => patch(l.key, { warehouse_id: e.target.value })}>
                            <option value="">Select warehouse</option>
                            {options.map((w) => <option key={w.warehouse_id || 'none'} value={w.warehouse_id}>{whName(w.warehouse_id) || w.warehouse_name} ({fmtN(w.available)})</option>)}
                          </select>
                        )}
                      </td>
                      <td style={{ padding: '6px 10px', width: 100 }}><input className="form-control" placeholder="Batch" value={l.batch_no} onChange={(e) => patch(l.key, { batch_no: e.target.value })} /></td>
                      <td style={{ padding: '6px 10px', width: 210 }}>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input type="number" min="0" step="any" className="form-control" style={{ width: 76 }} value={l.qty} onChange={(e) => patch(l.key, { qty: e.target.value })} aria-label="Quantity" />
                          <select className="form-control" value={l.qty_unit} onChange={(e) => patch(l.key, { qty_unit: e.target.value })} aria-label="Send in Boxes or Pieces">
                            {(l.units || []).map((u) => <option key={u.label} value={u.label}>{u.label === 'Pieces' ? 'Pieces (PC)' : u.label}</option>)}
                          </select>
                        </div>
                        {!typed && (
                          <div style={{ fontSize: 10.5, color: need > avail ? '#B91C1C' : '#64748B', marginTop: 2 }}>
                            {need !== Number(l.qty) ? `= ${fmtN(need)} ${l.unit || 'units'} · ` : ''}{fmtN(avail)} {l.unit} in stock
                          </div>
                        )}
                        {!lineExact(l) && (
                          <div style={{ fontSize: 10.5, color: '#B45309', marginTop: 2 }}>Pcs/Box not set on this product: stock goes down by {fmtN(need)}.</div>
                        )}
                      </td>
                      <td style={{ padding: '6px 10px', width: 120 }}>
                        <input type="number" min="0" step="any" className="form-control" placeholder="0" value={l.price_per_piece}
                          onChange={(e) => patch(l.key, { price_per_piece: e.target.value })} aria-label="Price per piece" />
                      </td>
                      <td style={{ padding: '6px 10px', width: 110, whiteSpace: 'nowrap' }}>
                        <b>{money(lineAmount(l))}</b>
                        <div style={{ fontSize: 10.5, color: '#64748B' }}>{fmtN(pieces)} PC</div>
                      </td>
                      <td style={{ padding: '6px 10px', whiteSpace: 'nowrap' }}>
                        <button type="button" className="btn btn-ghost btn-xs" title="Add another batch of this item" onClick={() => splitLine(l)}><Plus size={13} /></button>
                        <button type="button" className="btn btn-ghost btn-xs" title="Remove" style={{ color: '#DC2626' }} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><Trash2 size={13} /></button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <div style={{ textAlign: 'right', fontSize: 13, marginTop: 8 }}>
              Total: <b>{money(lines.reduce((t, l) => t + lineAmount(l), 0))}</b> <span style={{ color: '#64748B', fontSize: 11 }}>(before GST)</span>
            </div>
          </div>
        )}
      </div>

      <StepTitle n={3} muted={!hasCompany}>Other details</StepTitle>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <Field label="Expected Return Date"><input type="date" className="form-control" min={today()} value={form.expected_return_date} onChange={set('expected_return_date')} /></Field>
        <Field label="Deposit Amount (₹)"><input type="number" min="0" className="form-control" value={form.deposit_amount} onChange={set('deposit_amount')} /></Field>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
          <input type="checkbox" checked={form.deposit_collected} onChange={set('deposit_collected')} /> Deposit Collected
        </label>
        <Field label="Remarks" style={{ gridColumn: '1 / -1' }}><textarea className="form-control" rows={2} value={form.remarks} onChange={set('remarks')} /></Field>
      </div>
    </Modal>
  )
}
// ── Sample Bill: same paper, print and PDF as the Tax Invoice ──────────────
function SampleBillModal({ id, onClose }) {
  const paperRef = useRef(null)
  const [state, setState] = useState({ loading: true, error: '', doc: null })
  const [pdfBusy, setPdfBusy] = useState(false)
  useEffect(() => {
    let alive = true
    sampleApi.bill(id)
      .then((r) => { if (alive) setState({ loading: false, error: '', doc: unwrap(r)?.document || null }) })
      .catch((e) => { if (alive) setState({ loading: false, error: errMsg(e, 'Could not load the bill.'), doc: null }) })
    return () => { alive = false }
  }, [id])
  const billNo = state.doc?.header?.invoice_no || 'sample'
  const pdf = async () => {
    if (!paperRef.current) return
    setPdfBusy(true)
    try { await downloadTaxInvoicePdf(paperRef.current, `Sample-Bill-${billNo}.pdf`) } finally { setPdfBusy(false) }
  }
  return createPortal(
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 2500, alignItems: 'flex-start', overflowY: 'auto' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: '#E5E7EB', borderRadius: 12, margin: '24px auto', width: 'min(900px, 96vw)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 16px', background: '#fff', borderRadius: '12px 12px 0 0', borderBottom: '1px solid #E2E8F0', flexWrap: 'wrap' }}>
          <b style={{ fontSize: 15 }}>Sample Bill {state.doc ? `· ${billNo}` : ''}</b>
          <span style={{ flex: 1 }} />
          <button className="btn btn-secondary btn-sm" disabled={!state.doc || pdfBusy} onClick={pdf}><Download size={13} /> {pdfBusy ? 'Preparing…' : 'Download PDF'}</button>
          <button className="btn btn-primary btn-sm" disabled={!state.doc} onClick={() => printTaxInvoice(paperRef.current, `Sample Bill ${billNo}`)}><Printer size={13} /> Print</button>
          <button className="btn-ghost" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        {state.error && <div className="alert alert-danger" style={{ margin: 12 }}>{state.error}</div>}
        {state.loading && <div style={{ padding: 40, textAlign: 'center' }}><RefreshCw size={22} style={{ animation: 'spin 1s linear infinite' }} /></div>}
        {state.doc && (
          <div style={{ overflowX: 'auto', padding: 16 }}>
            <div style={{ width: '612pt', margin: '0 auto', boxShadow: '0 2px 14px rgba(0,0,0,.25)' }}>
              <TaxInvoicePaper ref={paperRef} document={state.doc} />
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

// ── Record Supplier Sample ─────────────────────────────────────────────────
function SupplierModal({ products, categories, brands, suppliers, onClose, onDone }) {
  const [form, setForm] = useState({ supplier_id: '', supplier_name: '', contact_number: '', received_date: today(), remarks: '' })
  const [lines, setLines] = useState([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const selected = useMemo(() => new Set(lines.filter((l) => l.product_id).map((l) => l.product_id)), [lines])
  const mk = (p) => ({ key: Math.random().toString(36).slice(2), product_id: p ? productId(p) : '', product_name: p?.name || '', unit: p?.unit || 'Piece', qty: 1, cost: '' })
  const toggle = (p) => setLines((ls) => (ls.some((l) => l.product_id === productId(p)) ? ls.filter((l) => l.product_id !== productId(p)) : [...ls, mk(p)]))
  const patch = (key, c) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...c } : l)))
  const total = lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.cost) || 0), 0)

  const pickSupplier = (id) => {
    const s = suppliers.find((x) => String(x._id) === id)
    setForm((f) => ({ ...f, supplier_id: id, supplier_name: s?.name || s?.supplier_name || '', contact_number: s?.phone || s?.mobile || f.contact_number }))
  }
  const submit = async () => {
    if (!form.supplier_name.trim()) { setError('Select or type the supplier name.'); return }
    if (!lines.length) { setError('Add at least one product.'); return }
    const bad = lines.find((l) => !(Number(l.qty) > 0) || (!l.product_id && !l.product_name.trim()) || Number(l.cost) < 0)
    if (bad) { setError(`${bad.product_name || 'A line'}: enter a name, a quantity above 0 and a cost of 0 or more.`); return }
    setSaving(true); setError('')
    try {
      const res = await sampleApi.recordSupplier({
        ...form, supplier_name: form.supplier_name.trim(),
        items: lines.map((l) => ({ product_id: l.product_id || '', product_name: l.product_name.trim(), qty: Number(l.qty), cost: Number(l.cost) || 0, unit: l.unit })),
      })
      onDone(res?.message || 'Supplier sample recorded.')
    } catch (e) { setError(errMsg(e, 'Could not record the supplier sample.')) }
    finally { setSaving(false) }
  }

  return (
    <Modal title={<><PackageOpen size={16} style={{ marginRight: 8 }} />Record Supplier Sample</>} onClose={onClose} width={900}
      footer={<>
        <span style={{ marginRight: 'auto', fontSize: 13, color: '#475569' }}>Total cost <b>{money(total)}</b> · goes for approval</span>
        <button className="btn btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
        <button className="btn btn-primary" onClick={submit} disabled={saving}>{saving ? 'Saving…' : 'Record Sample'}</button>
      </>}>
      {error && <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, marginBottom: 14 }}>
        <Field label="Supplier" required>
          {suppliers.length > 0 && (
            <select className="form-control" style={{ marginBottom: 6 }} value={form.supplier_id} onChange={(e) => pickSupplier(e.target.value)}>
              <option value="">Select supplier (or type below)</option>
              {suppliers.map((s) => <option key={s._id} value={s._id}>{s.name || s.supplier_name}</option>)}
            </select>
          )}
          <input className="form-control" placeholder="Supplier name" value={form.supplier_name} onChange={(e) => setForm((f) => ({ ...f, supplier_name: e.target.value, supplier_id: '' }))} />
        </Field>
        <Field label="Contact Number"><input className="form-control" value={form.contact_number} onChange={(e) => setForm((f) => ({ ...f, contact_number: e.target.value }))} /></Field>
        <Field label="Received Date"><input type="date" className="form-control" value={form.received_date} onChange={(e) => setForm((f) => ({ ...f, received_date: e.target.value }))} /></Field>
      </div>
      <div style={{ fontSize: 12, fontWeight: 800, color: '#1E2D4A', marginBottom: 6 }}>Products — from your catalogue, or add one that is not in it</div>
      <ProductPicker products={products} categories={categories} brands={brands} stockMap={new Map()} showStock={false}
        selected={selected} onToggle={toggle} onAddMany={(list) => setLines((ls) => [...ls, ...list.map(mk)])} />
      <button type="button" className="btn btn-secondary btn-sm" style={{ marginBottom: 10 }} onClick={() => setLines((ls) => [...ls, mk(null)])}><Plus size={13} /> Add item not in catalogue</button>
      {lines.length > 0 && (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead><tr style={{ background: '#F8FAFC', color: '#475569' }}>{['Product', 'Unit', 'Qty', 'Cost / unit (₹)', 'Amount', ''].map((h) => <th key={h} style={{ padding: '8px 10px', textAlign: 'left' }}>{h}</th>)}</tr></thead>
          <tbody>{lines.map((l) => (
            <tr key={l.key} style={{ borderTop: '1px solid #F1F5F9' }}>
              <td style={{ padding: '6px 10px' }}>{l.product_id ? <b>{l.product_name}</b> : <input className="form-control" placeholder="Item name" value={l.product_name} onChange={(e) => patch(l.key, { product_name: e.target.value })} />}</td>
              <td style={{ padding: '6px 10px', width: 100 }}><input className="form-control" value={l.unit} onChange={(e) => patch(l.key, { unit: e.target.value })} /></td>
              <td style={{ padding: '6px 10px', width: 100 }}><input type="number" min="0" step="any" className="form-control" value={l.qty} onChange={(e) => patch(l.key, { qty: e.target.value })} /></td>
              <td style={{ padding: '6px 10px', width: 130 }}><input type="number" min="0" step="any" className="form-control" value={l.cost} onChange={(e) => patch(l.key, { cost: e.target.value })} /></td>
              <td style={{ padding: '6px 10px', whiteSpace: 'nowrap' }}>{money((Number(l.qty) || 0) * (Number(l.cost) || 0))}</td>
              <td style={{ padding: '6px 10px' }}><button type="button" className="btn btn-ghost btn-xs" style={{ color: '#DC2626' }} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><Trash2 size={13} /></button></td>
            </tr>
          ))}</tbody>
        </table>
      )}
      <Field label="Remarks" style={{ marginTop: 14 }}><textarea className="form-control" rows={2} value={form.remarks} onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))} /></Field>
    </Modal>
  )
}

// ── Return / Damaged ───────────────────────────────────────────────────────
function SettleModal({ sample, mode, onClose, onDone }) {
  const isReturn = mode === 'return'
  const open = sample.items.filter((i) => outstandingOf(i) > 0)
  const [qty, setQty] = useState(() => Object.fromEntries(open.map((i) => [i._id, String(outstandingOf(i))])))
  const [deposit, setDeposit] = useState(false)
  const [remarks, setRemarks] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const submit = async () => {
    const items = open.map((i) => ({ item_id: i._id, qty: Number(qty[i._id]) || 0 })).filter((x) => x.qty > 0)
    if (!items.length) { setError('Enter a quantity for at least one product.'); return }
    const over = open.find((i) => (Number(qty[i._id]) || 0) > outstandingOf(i))
    if (over) { setError(`${over.product_name}: only ${outstandingOf(over)} still out.`); return }
    setSaving(true); setError('')
    try {
      const body = { items, remarks, ...(isReturn ? { refund_deposit: deposit } : { forfeit_deposit: deposit }) }
      const res = isReturn ? await sampleApi.returnItems(sample._id, body) : await sampleApi.damage(sample._id, body)
      onDone(res?.message || 'Saved.')
    } catch (e) { setError(errMsg(e, 'Could not save.')) }
    finally { setSaving(false) }
  }
  return (
    <Modal title={`${isReturn ? 'Return' : 'Mark Damaged / Lost'} — ${sample.sample_no}`} onClose={onClose} width={680}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
        <button className="btn" style={{ background: isReturn ? '#059669' : '#DC2626', color: '#fff' }} onClick={submit} disabled={saving}>{saving ? 'Saving…' : isReturn ? 'Record Return' : 'Mark Damaged'}</button>
      </>}>
      {error && <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div style={{ fontSize: 12.5, color: '#475569', marginBottom: 10 }}>
        {isReturn ? 'Returned items go back into the same warehouse stock (items typed in by name only get recorded).' : 'Damaged or lost pieces are written off. Their stock already left when the sample was issued, so stock does not change again.'}
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
        <thead><tr style={{ background: '#F8FAFC', color: '#475569' }}>{['Product', 'Warehouse', 'Still out', isReturn ? 'Return now' : 'Damaged now'].map((h) => <th key={h} style={{ padding: '8px 10px', textAlign: 'left' }}>{h}</th>)}</tr></thead>
        <tbody>{open.map((i) => (
          <tr key={i._id} style={{ borderTop: '1px solid #F1F5F9' }}>
            <td style={{ padding: '6px 10px' }}><b>{i.product_name}</b>{i.batch_no && <div style={{ fontSize: 11, color: '#64748B' }}>Batch {i.batch_no}</div>}</td>
            <td style={{ padding: '6px 10px' }}>{i.warehouse_name || '—'}</td>
            <td style={{ padding: '6px 10px' }}>{fmtN(outstandingOf(i))} {i.qty_unit || i.unit}</td>
            <td style={{ padding: '6px 10px', width: 130 }}><input type="number" min="0" step="any" max={outstandingOf(i)} className="form-control" value={qty[i._id]} onChange={(e) => setQty((q) => ({ ...q, [i._id]: e.target.value }))} /></td>
          </tr>
        ))}</tbody>
      </table>
      {sample.accounting === 'Deposit Held' && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, fontSize: 13, cursor: 'pointer' }}>
          <input type="checkbox" checked={deposit} onChange={(e) => setDeposit(e.target.checked)} />
          {isReturn ? `Deposit of ${money(sample.deposit_amount)} refunded` : `Keep the deposit of ${money(sample.deposit_amount)} (forfeit)`}
        </label>
      )}
      <Field label="Remarks" style={{ marginTop: 12 }}><textarea className="form-control" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} /></Field>
    </Modal>
  )
}

// ── Approve / Reject / Recover ─────────────────────────────────────────────
function DecisionModal({ sample, action, onClose, onDone }) {
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const cfg = {
    approve: { title: 'Approve supplier sample', btn: 'Approve', color: '#059669', label: 'Remarks', run: () => sampleApi.approve(sample._id, text) },
    reject:  { title: 'Reject supplier sample', btn: 'Reject', color: '#DC2626', label: 'Reason', run: () => sampleApi.reject(sample._id, text) },
    recover: { title: 'Mark cost recovered', btn: 'Mark Recovered', color: '#2563EB', label: 'How it was recovered (e.g. adjusted in bill INV-55)', run: () => sampleApi.recover(sample._id, text) },
  }[action]
  const submit = async () => {
    setSaving(true); setError('')
    try { const res = await cfg.run(); onDone(res?.message || 'Saved.') } catch (e) { setError(errMsg(e, 'Could not save.')) } finally { setSaving(false) }
  }
  return (
    <Modal title={`${cfg.title} — ${sample.sample_no}`} onClose={onClose} width={480}
      footer={<><button className="btn btn-secondary" onClick={onClose} disabled={saving}>Cancel</button><button className="btn" style={{ background: cfg.color, color: '#fff' }} onClick={submit} disabled={saving}>{saving ? 'Saving…' : cfg.btn}</button></>}>
      {error && <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div style={{ fontSize: 13, color: '#475569', marginBottom: 10 }}>{sample.supplier_name} · {sample.items.length} item(s) · total cost <b>{money(sample.total_cost)}</b></div>
      <Field label={cfg.label}><textarea className="form-control" rows={2} value={text} onChange={(e) => setText(e.target.value)} /></Field>
    </Modal>
  )
}

// ── View ───────────────────────────────────────────────────────────────────
function ViewModal({ id, onClose, actionsFor }) {
  const [s, setS] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { sampleApi.get(id).then((r) => setS(unwrap(r))).catch((e) => setError(errMsg(e, 'Could not load the sample.'))) }, [id])
  const out = s?.direction === 'Outward'
  return (
    <Modal title={s ? `${s.sample_no} · ${out ? 'Issued sample' : 'Supplier sample'}` : 'Sample'} onClose={onClose} width={860}
      footer={<>{s && actionsFor(s, true)}<button className="btn btn-secondary" onClick={onClose}>Close</button></>}>
      {error && <div className="alert alert-danger">{error}</div>}
      {!s && !error && <div style={{ padding: 30, textAlign: 'center', color: '#94A3B8' }}>Loading…</div>}
      {s && <>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 14 }}>
          {(out ? [
            ['Company', `${s.issued_to} (${s.recipient_kind === 'Other' || !s.recipient_kind ? s.issued_to_type : s.recipient_kind})`], ['Contact', s.contact_number || '—'], ['Issued On', fmtDate(s.issued_date)],
            ['Expected Return', fmtDate(s.expected_return_date)], ['Deposit', s.deposit_amount ? money(s.deposit_amount) : '—'], ['Accounting', s.accounting],
          ] : [
            ['Supplier', s.supplier_name], ['Contact', s.contact_number || '—'], ['Received On', fmtDate(s.received_date)],
            ['Total Cost', money(s.total_cost)], ['Accounting', s.accounting], ['Recovery', s.recovery_note || '—'],
          ]).map(([k, v]) => (
            <div key={k} style={{ background: '#F8FAFC', borderRadius: 8, padding: '9px 12px' }}>
              <div style={{ fontSize: 11, color: '#64748B', fontWeight: 700 }}>{k}</div>
              <div style={{ fontWeight: 700, color: '#1E2D4A', marginTop: 2 }}>{v}</div>
            </div>
          ))}
        </div>
        <div style={{ marginBottom: 10 }}><Pill text={s.status} meta={STATUS_META[s.status]} /> {isOverdue(s) && <Pill text="Overdue" meta={STATUS_META.Damaged} />}</div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, marginBottom: 14 }}>
          <thead><tr style={{ background: '#F8FAFC', color: '#475569' }}>
            {(out ? ['Item', 'Brand / Category', 'Warehouse', 'Batch', 'Issued', 'Price / PC', 'Returned', 'Damaged', 'Still out'] : ['Product', 'Brand / Category', 'Unit', 'Qty', 'Cost / unit', 'Amount'])
              .map((h) => <th key={h} style={{ padding: '8px 10px', textAlign: 'left' }}>{h}</th>)}
          </tr></thead>
          <tbody>{s.items.map((i) => (
            <tr key={i._id} style={{ borderTop: '1px solid #F1F5F9' }}>
              <td style={{ padding: '6px 10px' }}><b>{i.product_name}</b><div style={{ fontSize: 11, color: '#64748B' }}>{i.product_code}</div></td>
              <td style={{ padding: '6px 10px' }}>{[i.brand_name, i.category_name].filter(Boolean).join(' / ') || '—'}</td>
              {out ? <>
                <td style={{ padding: '6px 10px' }}>{i.warehouse_name || '—'}</td>
                <td style={{ padding: '6px 10px' }}>{i.batch_no || '—'}</td>
                <td style={{ padding: '6px 10px' }}>{fmtN(i.qty)} {i.qty_unit || i.unit}{i.product_id && i.qty_unit && i.unit && i.stock_factor !== 1 ? <div style={{ fontSize: 11, color: '#64748B' }}>= {fmtN(i.qty * i.stock_factor)} {i.unit}</div> : null}</td>
                <td style={{ padding: '6px 10px' }}>{i.price_per_piece !== null && i.price_per_piece !== undefined ? money(i.price_per_piece) : '—'}</td>
                <td style={{ padding: '6px 10px', color: '#047857' }}>{fmtN(i.returned_qty)}</td>
                <td style={{ padding: '6px 10px', color: '#B91C1C' }}>{fmtN(i.damaged_qty)}</td>
                <td style={{ padding: '6px 10px', fontWeight: 700 }}>{fmtN(outstandingOf(i))}</td>
              </> : <>
                <td style={{ padding: '6px 10px' }}>{i.unit || '—'}</td>
                <td style={{ padding: '6px 10px' }}>{fmtN(i.qty)}</td>
                <td style={{ padding: '6px 10px' }}>{money(i.cost)}</td>
                <td style={{ padding: '6px 10px' }}>{money(i.qty * i.cost)}</td>
              </>}
            </tr>
          ))}</tbody>
        </table>
        {s.remarks && <div style={{ fontSize: 13, marginBottom: 12 }}><b>Remarks:</b> {s.remarks}</div>}
        <div style={{ fontSize: 12, fontWeight: 800, color: '#1E2D4A', marginBottom: 6 }}>History</div>
        {(s.history || []).map((h, i) => (
          <div key={i} style={{ fontSize: 12.5, padding: '6px 0', borderTop: i ? '1px solid #F1F5F9' : 'none' }}>
            <b>{h.action}</b> · {fmtDate(h.at)} {h.by_name ? `· ${h.by_name}` : ''}
            {h.items?.length > 0 && <span style={{ color: '#475569' }}> — {h.items.map((x) => `${x.product_name} × ${fmtN(x.qty)}`).join(', ')}</span>}
            {h.remarks && <div style={{ color: '#64748B' }}>{h.remarks}</div>}
          </div>
        ))}
      </>}
    </Modal>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
export default function SampleManagement({ products = [], categories = [], brands = [], warehouses = [], suppliers = [] }) {
  const { canPerform } = usePermissions()
  const { user } = useAuth()
  const mayIssue = canPerform(MODULES.INVENTORY, ACTIONS.STOCK_OUT)
  const mayReceive = canPerform(MODULES.INVENTORY, ACTIONS.STOCK_IN)
  const mayApprove = APPROVER_ROLES.includes(user?.role)

  const [samples, setSamples] = useState([])
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [filters, setFilters] = useState({ search: '', status: '', direction: '', accounting: '' })
  const [page, setPage] = useState(1)
  const [modal, setModal] = useState(null)   // { type, sample?, mode?, action?, id? }
  const [toast, setToast] = useState({ msg: '', type: 'success' })

  const fire = (msg, type = 'success') => { setToast({ msg, type }); setTimeout(() => setToast({ msg: '', type: 'success' }), 3500) }
  // Bumping `reloadTick` refetches the list and the tile numbers.
  const [reloadTick, setReloadTick] = useState(0)
  useEffect(() => {
    let alive = true
    Promise.all([sampleApi.list({ limit: 500 }), sampleApi.stats()])
      .then(([l, s]) => {
        if (!alive) return
        setSamples(unwrap(l)?.samples || [])
        setStats(unwrap(s) || null)
      })
      .catch((e) => { if (alive) fire(errMsg(e, 'Could not load samples.'), 'error') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [reloadTick])
  const refresh = () => { setLoading(true); setReloadTick((t) => t + 1) }

  const filtered = useMemo(() => filterSamples(samples, filters), [samples, filters])
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  const setFilter = (k) => (e) => { setFilters((f) => ({ ...f, [k]: e.target.value })); setPage(1) }
  // After an issue, illId opens the printed bill of the new sample.
  const done = (msg, billId) => { setModal(billId ? { type: 'bill', id: billId } : null); fire(msg); refresh() }

  // Action buttons for one sample (used in the table and in the View dialog).
  const actionsFor = (s, labelled = false) => {
    const out = s.direction === 'Outward'
    const open = out && ['Issued', 'Partially Returned'].includes(s.status)
    const b = (key, title, Icon, color, onClick) => (
      <button key={key} className={labelled ? 'btn btn-secondary btn-sm' : 'btn btn-ghost btn-xs'} title={title} style={{ color }} onClick={onClick}>
        <Icon size={13} />{labelled && ` ${title}`}
      </button>
    )
    return [
      out && b('bill', 'Bill', Receipt, '#7C3AED', () => setModal({ type: 'bill', id: s._id })),
      out && open && mayReceive && b('ret', 'Return', Undo2, '#059669', () => setModal({ type: 'settle', mode: 'return', sample: s })),
      out && open && mayIssue && b('dmg', 'Damaged / Lost', AlertTriangle, '#DC2626', () => setModal({ type: 'settle', mode: 'damage', sample: s })),
      !out && s.status === 'Awaiting Approval' && mayApprove && b('ok', 'Approve', CheckCircle, '#059669', () => setModal({ type: 'decide', action: 'approve', sample: s })),
      !out && s.status === 'Awaiting Approval' && mayApprove && b('no', 'Reject', XCircle, '#DC2626', () => setModal({ type: 'decide', action: 'reject', sample: s })),
      !out && s.status === 'Approved' && s.accounting === 'Cost Pending' && mayApprove && b('rec', 'Mark Recovered', BadgeIndianRupee, '#2563EB', () => setModal({ type: 'decide', action: 'recover', sample: s })),
    ].filter(Boolean)
  }

  const tiles = [
    { label: 'Total', value: stats?.total, color: '#1E2D4A', icon: true, onClick: () => setFilters((f) => ({ ...f, status: '', direction: '' })) },
    { label: 'Issued / Pending', value: stats?.issued_pending, color: '#2563EB', onClick: () => setFilters((f) => ({ ...f, direction: 'Outward', status: 'Issued' })) },
    { label: 'Returned', value: stats?.returned, color: '#059669', onClick: () => setFilters((f) => ({ ...f, direction: 'Outward', status: 'Returned' })) },
    { label: 'Damaged', value: stats?.damaged, color: '#DC2626', onClick: () => setFilters((f) => ({ ...f, direction: 'Outward', status: 'Damaged' })) },
    { label: 'Supplier Samples', value: stats?.supplier, color: '#7C3AED', onClick: () => setFilters((f) => ({ ...f, direction: 'Inward', status: '' })) },
    { label: 'Awaiting Approval', value: stats?.awaiting_approval, color: '#D97706', onClick: () => setFilters((f) => ({ ...f, direction: 'Inward', status: 'Awaiting Approval' })) },
  ]

  return (
    <div>
      {toast.msg && (
        <div role="status" style={{ position: 'fixed', top: 20, right: 24, zIndex: 9999, background: toast.type === 'error' ? '#FEF2F2' : '#ECFDF5', border: `1px solid ${toast.type === 'error' ? '#FECACA' : '#A7F3D0'}`, color: toast.type === 'error' ? '#DC2626' : '#059669', padding: '10px 18px', borderRadius: 10, fontWeight: 600, fontSize: 13 }}>{toast.msg}</div>
      )}
      <div className="breadcrumb"><span>Inventory</span><span className="breadcrumb-sep">›</span><span className="breadcrumb-active">Sample Management</span></div>
      <div style={{ marginBottom: 16 }}>
        <div className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><FlaskConical size={22} color="#F26522" /> Sample Management</div>
        <div className="page-desc">Samples issued to dealers and architects, and supplier samples carrying a cost to approve and recover</div>
        <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
          {mayIssue && <button className="btn btn-secondary" onClick={() => setModal({ type: 'issue' })}><Plus size={15} /> Issue Sample</button>}
          {mayReceive && <button className="btn btn-primary" onClick={() => setModal({ type: 'supplier' })}><PackageOpen size={15} /> Record Supplier Sample</button>}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 16 }}>
        {tiles.map((t) => (
          <button key={t.label} type="button" className="card" onClick={() => { t.onClick(); setPage(1) }}
            style={{ padding: '16px 12px', textAlign: 'center', cursor: 'pointer', border: '1px solid #E2E8F0', background: '#fff' }}>
            <div style={{ fontSize: 12.5, color: '#64748B', marginBottom: 6 }}>{t.label}</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: t.color, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              {t.icon && <FlaskConical size={20} />}{stats ? fmtN(t.value) : '…'}
            </div>
          </button>
        ))}
      </div>

      <div className="card" style={{ padding: '12px 16px', marginBottom: 14 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 240px' }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
            <input className="form-control" style={{ paddingLeft: 32 }} placeholder="Search sample #, company, item, OC…" value={filters.search} onChange={setFilter('search')} />
          </div>
          <select className="form-control" style={{ width: 170 }} value={filters.status} onChange={setFilter('status')} aria-label="Status">
            <option value="">Status</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select className="form-control" style={{ width: 150 }} value={filters.direction} onChange={setFilter('direction')} aria-label="Direction">
            <option value="">Direction</option><option value="Outward">Issued (Outward)</option><option value="Inward">Supplier (Inward)</option>
          </select>
          <select className="form-control" style={{ width: 170 }} value={filters.accounting} onChange={setFilter('accounting')} aria-label="Accounting">
            <option value="">Accounting</option>{ACCOUNTING.map((a) => <option key={a}>{a}</option>)}
          </select>
          <button className="btn btn-secondary" onClick={() => { setFilters({ search: '', status: '', direction: '', accounting: '' }); setPage(1) }}>Reset</button>
          <button className="btn btn-secondary" onClick={refresh} disabled={loading}><RefreshCw size={14} /> Refresh</button>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 1000 }}>
          <thead><tr style={{ background: '#F8FAFC', color: '#1E2D4A' }}>
            {['Sample #', 'Direction', 'Item', 'Qty', 'Company / Supplier', 'Date', 'Return By', 'Status', 'Accounting', 'Actions'].map((h) => (
              <th key={h} style={{ padding: '11px 12px', textAlign: h === 'Actions' ? 'right' : 'left', fontWeight: 700, whiteSpace: 'nowrap' }}>{h}</th>
            ))}
          </tr></thead>
          <tbody>
            {loading && samples.length === 0 ? <tr><td colSpan={10} style={{ padding: 40, textAlign: 'center', color: '#94A3B8' }}>Loading…</td></tr>
              : filtered.length === 0 ? <tr><td colSpan={10} style={{ padding: 48, textAlign: 'center', color: '#94A3B8' }}><PackageOpen size={34} style={{ display: 'block', margin: '0 auto 8px' }} />No data</td></tr>
                : paged.map((s) => {
                  const out = s.direction === 'Outward'
                  const t = s.totals || {}
                  return (
                    <tr key={s._id} style={{ borderTop: '1px solid #F1F5F9' }}>
                      <td style={{ ...td, fontWeight: 800, color: '#F26522', whiteSpace: 'nowrap' }}>{s.sample_no}</td>
                      <td style={td}><Pill text={out ? 'Issued' : 'Supplier'} meta={out ? STATUS_META.Issued : { bg: '#F5F3FF', color: '#6D28D9', border: '#DDD6FE' }} /></td>
                      <td style={{ ...td, fontWeight: 600 }} title={(s.items || []).map((i) => i.product_name).join(', ')}>{productSummary(s.items)}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>{qtyByUnit(s.items)}{out && t.outstanding !== t.qty && <div style={{ fontSize: 11, color: '#64748B' }}>{qtyByUnit(s.items, outstandingOf)} still out</div>}</td>
                      <td style={td}>{out ? <>{s.issued_to}<div style={{ fontSize: 11, color: '#64748B' }}>{s.issued_to_type}{s.contact_number ? ` · ${s.contact_number}` : ''}</div></> : s.supplier_name}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmtDate(out ? s.issued_date : s.received_date)}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap', color: isOverdue(s) ? '#B91C1C' : undefined, fontWeight: isOverdue(s) ? 700 : 400 }}>{out ? fmtDate(s.expected_return_date) : '—'}{isOverdue(s) && <div style={{ fontSize: 11 }}>Overdue</div>}</td>
                      <td style={td}><Pill text={s.status} meta={STATUS_META[s.status]} /></td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>{s.accounting}{!out && s.total_cost > 0 && <div style={{ fontSize: 11, color: '#64748B' }}>{money(s.total_cost)}</div>}</td>
                      <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button className="btn btn-ghost btn-xs" title="View" style={{ color: '#2563EB' }} onClick={() => setModal({ type: 'view', id: s._id })}><Eye size={13} /></button>
                        {actionsFor(s)}
                      </td>
                    </tr>
                  )
                })}
          </tbody>
        </table>
        {totalPages > 1 && (
          <div className="pagination">
            <span className="pagination-info">{(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length}</span>
            <button className="pagination-btn" disabled={safePage === 1} onClick={() => setPage((p) => Math.max(1, p - 1))}><ChevronLeft size={13} /></button>
            <span style={{ fontSize: 12, padding: '0 8px' }}>{safePage} / {totalPages}</span>
            <button className="pagination-btn" disabled={safePage === totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}><ChevronRight size={13} /></button>
          </div>
        )}
      </div>

      {modal?.type === 'issue' && <IssueModal products={products} categories={categories} brands={brands} warehouses={warehouses} onClose={() => setModal(null)} onDone={done} />}
      {modal?.type === 'supplier' && <SupplierModal products={products} categories={categories} brands={brands} suppliers={suppliers} onClose={() => setModal(null)} onDone={done} />}
      {modal?.type === 'settle' && <SettleModal sample={modal.sample} mode={modal.mode} onClose={() => setModal(null)} onDone={done} />}
      {modal?.type === 'decide' && <DecisionModal sample={modal.sample} action={modal.action} onClose={() => setModal(null)} onDone={done} />}
      {modal?.type === 'view' && <ViewModal id={modal.id} onClose={() => setModal(null)} actionsFor={actionsFor} />}
      {modal?.type === 'bill' && <SampleBillModal id={modal.id} onClose={() => setModal(null)} />}
    </div>
  )
}
