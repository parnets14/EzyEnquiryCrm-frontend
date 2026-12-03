/**
 * Stone Calculation — Purchase & Sales Workflow
 *
 * Flow:
 *   PURCHASE: Choose Purchase → Choose material (Granite/Marble/…) → Open Purchase Sheet
 *   SALES:    Choose Sales    → Choose material → Enter Customer Details → Open Sales Sheet
 *             Sales Sheet lets you set prices, mark items as Sold.
 *             Sold items are struck through and locked so they can't be re-sold.
 */
import { useState, useMemo, useEffect, useRef } from 'react'
import {
  Gem, Layers, Box, Grid3x3, Plus, Search, Copy, Save, ArrowLeft,
  Trash2, Eye, Pencil, Share2, Download, Printer, X, Calculator, Calendar,
  FileText, ReceiptText, Send, CheckCircle, Package, ShoppingCart, Tag, ImagePlus,
  Users, UserCircle, UserPlus, Phone, MapPin, ChevronRight, ChevronDown, Lock,
} from 'lucide-react'
import * as XLSX from 'xlsx'
import { stoneApi } from '../api/stoneApi'
import StoneImportBanner from '../components/StoneImportBanner'
import {
  AREA_SYMBOL, unitLabel, rowArea, sumArea, fmtArea, allUnits, addCustomUnit, convertLength,
} from '../config/stoneUnits'
import { companyApi } from '../api/companyApi'
import { staffManagementApi } from '../api/staffManagementApi'
import api from '../api'
import { useErp } from '../context/ErpContext'
import { productApi } from '../api/productApi'
import { StoneInvoiceModal } from './InvoiceManagement'
import PurchaseDetails from '../components/PurchaseDetails'
import { calcPurchase } from '../config/purchaseCalc'

// ── Brand palette ────────────────────────────────────────────────────────────
const ORANGE = '#F26522'
const NAVY   = '#1E2D4A'
const TEAL   = NAVY
const GREEN  = '#059669'
const RED    = '#DC2626'

// ── Material options ─────────────────────────────────────────────────────────
const MATERIALS = [
  { key: 'granite', label: 'Granite', icon: Gem,     color: ORANGE, bg: '#FFF3EC' },
  { key: 'marble',  label: 'Marble',  icon: Layers,  color: NAVY,   bg: '#EEF1F6' },
  { key: 'block',   label: 'Block',   icon: Box,     color: ORANGE, bg: '#FFF3EC' },
  { key: 'italian', label: 'Italian', icon: Grid3x3, color: NAVY,   bg: '#EEF1F6' },
]
const CUSTOM_META = { key: 'custom', label: 'Custom', icon: Calculator, color: ORANGE, bg: '#FFF3EC' }
const materialMeta = (key) => MATERIALS.find(p => p.key === key) || CUSTOM_META
// Keep old alias so stoneApi / existing sheets still resolve correctly
const productMeta = materialMeta
const sheetLabel = (sheet) =>
  (sheet?.product === 'custom' && sheet?.custom_type) ? sheet.custom_type : materialMeta(sheet?.product).label

// ── Shared tiny styles ───────────────────────────────────────────────────────
const inputStyle = {
  width: '100%', padding: '11px 13px', border: '1.5px solid #E2E8F0',
  borderRadius: 9, fontSize: 14, color: '#1E2D4A', outline: 'none',
  background: '#F8FAFC', boxSizing: 'border-box',
}
const lbl = { fontSize: 12, fontWeight: 700, color: '#64748B', marginBottom: 6, display: 'block' }
const th  = { padding: '11px 12px', textAlign: 'center', fontWeight: 700, borderRight: '1px solid rgba(255,255,255,.15)' }
const td  = { padding: '9px 12px',  textAlign: 'center', color: '#1E2D4A', borderBottom: '1px solid #F1F5F9', borderRight: '1px solid #F1F5F9' }

const todayISO = () => new Date().toISOString().slice(0, 10)
// Mobile number: digits only, max 10 (strips spaces, +91 typed as "+", etc.)
const onlyMobile = (v) => String(v || '').replace(/\D/g, '').slice(0, 10)
// For numbers saved earlier (e.g. "+91 98765 43210") keep the last 10 digits
const normalizeMobile = (v) => String(v || '').replace(/\D/g, '').slice(-10)

// Saved suppliers (remembered for the dropdown next time)
// Shape: { name, phone, address, city }  — old entries were plain strings.
const SUPPLIERS_KEY = 'stone_calc_suppliers'
const CUSTOMERS_KEY = 'stone_calc_customers'   // same shape, used on the Sales side
const loadSuppliers = (key = SUPPLIERS_KEY) => {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '[]')
    if (!Array.isArray(v)) return []
    return v
      .map(s => typeof s === 'string' ? { name: s, phone: '', address: '', city: '' } : s)
      .filter(s => s && s.name)
  } catch { return [] }
}
const saveSupplier = (input, key = SUPPLIERS_KEY) => {
  const s = typeof input === 'string' ? { name: input } : (input || {})
  const n = (s.name || '').trim()
  if (!n) return
  const list = loadSuppliers(key)
  const i = list.findIndex(x => x.name.toLowerCase() === n.toLowerCase())
  const prev = i >= 0 ? list[i] : {}
  // keep existing details unless new non-empty values are given
  const merged = {
    name: n,
    phone:   (s.phone   || '').trim() || prev.phone   || '',
    address: (s.address || '').trim() || prev.address || '',
    city:    (s.city    || '').trim() || prev.city    || '',
  }
  if (i >= 0) list[i] = merged; else list.push(merged)
  list.sort((a, b) => a.name.localeCompare(b.name))
  try { localStorage.setItem(key, JSON.stringify(list)) } catch { /* ignore */ }
}

// Searchable dropdown — pick a saved supplier/customer or type a new name
function SupplierCombo({ value, onChange, onPick, placeholder = 'Select or type supplier name', storageKey = SUPPLIERS_KEY, noun = 'supplier', autoFocus = false }) {
  const [open, setOpen]   = useState(false)
  const [hover, setHover] = useState(-1)
  const [list, setList]   = useState(() => loadSuppliers(storageKey))
  const boxRef = useRef(null)

  useEffect(() => {
    const close = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  const q = (value || '').trim().toLowerCase()
  const matches = list.filter(s => !q || s.name.toLowerCase().includes(q) || (s.phone || '').includes(q))
  const exact = list.some(s => s.name.toLowerCase() === q)

  const pick = (s) => { onChange(s.name); onPick?.(s); setOpen(false); setHover(-1) }
  const remove = (e, s) => {
    e.stopPropagation()
    const next = list.filter(x => x.name !== s.name)
    try { localStorage.setItem(storageKey, JSON.stringify(next)) } catch { /* ignore */ }
    setList(next)
  }

  const onKey = (e) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) { setOpen(true); return }
    if (e.key === 'ArrowDown') { e.preventDefault(); setHover(h => Math.min(matches.length - 1, h + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHover(h => Math.max(0, h - 1)) }
    else if (e.key === 'Enter' && hover >= 0 && matches[hover]) { e.preventDefault(); pick(matches[hover]) }
    else if (e.key === 'Escape') setOpen(false)
  }

  return (
    <div ref={boxRef} style={{ position: 'relative' }}>
      <Search size={15} color="#94A3B8" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
      <input
        style={{ ...inputStyle, paddingLeft: 34, paddingRight: 34, borderColor: open ? ORANGE : '#E2E8F0', background: open ? '#fff' : inputStyle.background }}
        value={value}
        onChange={e => { onChange(e.target.value); setOpen(true); setHover(-1) }}
        onFocus={() => { setList(loadSuppliers(storageKey)); setOpen(true) }}
        onKeyDown={onKey}
        placeholder={placeholder}
        autoFocus={autoFocus}
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
      />
      <button type="button" tabIndex={-1} aria-label="Toggle supplier list"
        onMouseDown={e => { e.preventDefault(); setOpen(o => !o) }}
        style={{ position: 'absolute', right: 8, top: '50%', transform: `translateY(-50%) rotate(${open ? 180 : 0}deg)`, transition: 'transform .15s', border: 'none', background: 'none', cursor: 'pointer', color: '#94A3B8', display: 'flex', padding: 4 }}>
        <ChevronDown size={16} />
      </button>

      {open && (
        <div role="listbox" style={{
          position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0, zIndex: 50,
          background: '#fff', border: '1px solid #E2E8F0', borderRadius: 12,
          boxShadow: '0 12px 32px rgba(30,45,74,.16)', maxHeight: 240, overflowY: 'auto', padding: 6,
        }}>
          {matches.length === 0 && !q && (
            <div style={{ padding: '14px 12px', fontSize: 13, color: '#94A3B8', textAlign: 'center' }}>
              No saved {noun}s yet. Type a name to add one.
            </div>
          )}
          {matches.map((s, i) => (
            <div key={s.name} role="option" aria-selected={hover === i}
              onMouseDown={e => { e.preventDefault(); pick(s) }}
              onMouseEnter={() => setHover(i)}
              style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', borderRadius: 8, cursor: 'pointer',
                background: hover === i ? '#FFF3EC' : 'transparent',
              }}>
              <div style={{ width: 32, height: 32, borderRadius: '50%', background: hover === i ? ORANGE : '#F1F5F9', color: hover === i ? '#fff' : NAVY, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 13, flexShrink: 0 }}>
                {s.name.charAt(0).toUpperCase()}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: NAVY, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.name}</div>
                {(s.phone || s.city) && (
                  <div style={{ fontSize: 12, color: '#64748B', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {[s.phone, s.city].filter(Boolean).join(' · ')}
                  </div>
                )}
              </div>
              <button type="button" title="Remove from list" aria-label={`Remove ${s.name}`}
                onMouseDown={e => { e.preventDefault(); remove(e, s) }}
                style={{ border: 'none', background: 'none', color: '#CBD5E1', cursor: 'pointer', padding: 4, display: 'flex' }}>
                <X size={14} />
              </button>
            </div>
          ))}
          {q && !exact && (
            <div onMouseDown={e => { e.preventDefault(); setOpen(false) }}
              style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 10px', borderRadius: 8, cursor: 'pointer', color: ORANGE, fontSize: 13, fontWeight: 700, borderTop: matches.length ? '1px solid #F1F5F9' : 'none', marginTop: matches.length ? 4 : 0 }}>
              <Plus size={14} /> Add new {noun} "{value.trim()}"
            </div>
          )}
        </div>
      )}
    </div>
  )
}
const fmtDate  = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  return isNaN(d) ? iso : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}
const inrFmt = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })

// ── Shared button styles ─────────────────────────────────────────────────────
const btnBase    = { display: 'inline-flex', alignItems: 'center', gap: 7, padding: '10px 18px', borderRadius: 9, fontSize: 13, fontWeight: 700, cursor: 'pointer', border: 'none' }
const btnPrimary = { ...btnBase, background: 'linear-gradient(135deg,#F26522,#FF8A4C)', color: '#fff', boxShadow: '0 4px 14px rgba(242,101,34,0.3)' }
const btnTeal    = { ...btnBase, background: NAVY, color: '#fff' }
const btnGhost   = { ...btnBase, background: '#F1F5F9', color: '#64748B', border: '1.5px solid #E2E8F0' }
const closeBtn   = { width: 34, height: 34, borderRadius: 8, border: '1px solid #E2E8F0', background: '#fff', color: '#64748B', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }

// Slabs already sold from a purchased block are kept on the server (so the web and the mobile app agree
// and a slab can never be sold twice). stoneApi.load() brings them in with the sheets.
function getSoldSet(sheetId) { return stoneApi.soldSet(sheetId) }

// ════════════════════════════════════════════════════════════════════════════
// ROOT COMPONENT
// ════════════════════════════════════════════════════════════════════════════
export default function StoneCalculation() {
  // Top-level routing state
  // view: 'home' | 'purchase-sheet' | 'sales-customer' | 'sales-sheet' | 'view'
  const [view,         setView]         = useState('home')
  const [sheets,       setSheets]       = useState(() => stoneApi.list())
  const [loadError,    setLoadError]    = useState('')
  const [active,       setActive]       = useState(null)    // sheet being worked on
  const [salesCustomer, setSalesCustomer] = useState(null)  // { name, phone, address, city }
  const [search,       setSearch]       = useState('')

  // Modals
  const [docFor, setDocFor] = useState(null)  // { kind, sheet }

  const refresh = () => setSheets(stoneApi.list())
  // Sheets live on the server (shared with the mobile app): load them when the page opens.
  const reload = () => stoneApi.load(true).then(() => { setLoadError(''); refresh() }).catch(e => setLoadError(e.message))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { reload() }, [])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return sheets
    return sheets.filter(s =>
      (s.party || '').toLowerCase().includes(q) ||
      (s.name  || '').toLowerCase().includes(q) ||
      (s.product || '').toLowerCase().includes(q) ||
      (s.sheetType || '').toLowerCase().includes(q),
    )
  }, [sheets, search])

  // ── navigation helpers ────────────────────────────────────────────────────
  const goHome = () => { setView('home'); setActive(null); setSalesCustomer(null); refresh(); reload() }

  // Called from HomeView when user picks Purchase → material
  const openPurchaseSheet = (sheet) => { setActive(sheet); setView('purchase-sheet') }

  // Called from HomeView when user picks Sales → material → customer form confirmed
  const openSalesSheet = (sheet, customer) => {
    setActive(sheet)
    setSalesCustomer(customer)
    setView('sales-sheet')
  }

  const openView = (sheet) => { setActive(sheet); setView('view') }
  const openEdit = (sheet) => { setActive(sheet); setView('purchase-sheet') }

  const handleDelete = async (sheet) => {
    if (!window.confirm(`Delete sheet "${sheet.name || sheet.party}" (${sheetLabel(sheet)})?`)) return
    try { await stoneApi.remove(sheet.id) } catch (e) { window.alert(e.message) }
    refresh()
  }

  const handleShare = async (sheet) => {
    const meta = materialMeta(sheet.product)
    const lines = [
      `${sheet.party} — ${meta.label}${sheet.name ? ` (${sheet.name})` : ''}`,
      `Date: ${fmtDate(sheet.date)}`, '',
      ...sheet.rows.map((r, i) =>
        `${i + 1}. ${r.length} × ${r.width} = ${fmtArea(rowArea(r.length, r.width, sheet.inputUnit, sheet.outputUnit))} ${AREA_SYMBOL[sheet.outputUnit]}`),
      '', `Total: ${fmtArea(sheet.total)} ${AREA_SYMBOL[sheet.outputUnit]}`,
    ]
    const text = lines.join('\n')
    try {
      if (navigator.share) await navigator.share({ title: 'Stone Sheet', text })
      else { await navigator.clipboard.writeText(text); alert('Sheet copied to clipboard') }
    } catch { /* cancelled */ }
  }

  return (
    <>
      <div className="breadcrumb">
        <span>Tools</span>
        <span className="breadcrumb-sep">›</span>
        <span className="breadcrumb-active">Stone Calculation</span>
      </div>

      {loadError && (
        <div className="alert alert-danger" style={{ marginBottom: 12 }}>{loadError} <button className="btn btn-secondary btn-xs" onClick={reload}>Retry</button></div>
      )}
      {view === 'home' && <StoneImportBanner onImported={refresh} />}
      {view === 'home' && (
        <HomeView
          sheets={filtered} search={search} setSearch={setSearch}
          onOpenPurchase={openPurchaseSheet}
          onOpenSales={openSalesSheet}
          onView={openView} onEdit={openEdit}
          onDelete={handleDelete} onShare={handleShare}
          onDoc={(kind, sheet) => setDocFor({ kind, sheet })}
          allSheets={sheets}
        />
      )}

      {view === 'purchase-sheet' && active && (
        <PurchaseSheet
          sheet={active}
          onBack={goHome}
          onSaved={goHome}
        />
      )}

      {view === 'sales-sheet' && active && salesCustomer && (
        <SalesSheet
          sheet={active}
          customer={salesCustomer}
          onBack={goHome}
          onSaved={goHome}
        />
      )}

      {view === 'view' && active && (
        <SheetView sheet={active} onBack={goHome} />
      )}

      {docFor && (
        <SendDocumentModal
          kind={docFor.kind}
          sheet={docFor.sheet}
          allSheets={sheets}
          onClose={() => setDocFor(null)}
        />
      )}
    </>
  )
}

// ════════════════════════════════════════════════════════════════════════════
// HOME VIEW  — Step 1: Purchase or Sales  →  Step 2: Material  →  navigate
// ════════════════════════════════════════════════════════════════════════════
function HomeView({ sheets, search, setSearch, onOpenPurchase, onOpenSales, onView, onEdit, onDelete, onShare, onDoc, allSheets }) {
  // step 1: null | 'purchase' | 'sales'
  const [mode, setMode] = useState(null)
  // step 2: null | material key
  const [material, setMaterial] = useState(null)
  // sales only: show customer form
  const [showCustomerForm, setShowCustomerForm] = useState(false)
  // purchase only: show new-sheet config modal
  const [showPurchaseConfig, setShowPurchaseConfig] = useState(false)

  // Sales mode shows only sales sheets; Purchase mode shows only purchase sheets
  const visibleSheets = mode
    ? sheets.filter(s => (s.sheetType === 'sales' ? 'sales' : 'purchase') === mode)
    : sheets

  const handleMaterialPick = (matKey) => {
    setMaterial(matKey)
    if (mode === 'purchase') setShowPurchaseConfig(true)
    else                     setShowCustomerForm(true)
  }

  const handlePurchaseConfigDone = (sheet) => {
    setShowPurchaseConfig(false)
    onOpenPurchase(sheet)
  }

  const handleCustomerDone = (customer, selected = []) => {
    setShowCustomerForm(false)
    const meta = materialMeta(material)
    // Units come from the first picked block; other blocks are converted to match
    const inputUnit  = selected[0]?.inputUnit  || 'inch'
    const outputUnit = selected[0]?.outputUnit || 'feet'
    const conv = (v, from) => {
      if (v === '' || v == null || from === inputUnit) return v
      return String(+convertLength(v, from, inputUnit).toFixed(3))
    }
    const rows = selected.map(s => ({
      length: conv(s.length, s.inputUnit), width: conv(s.width, s.inputUnit),
      pieces: s.pieces, blockNo: s.blockNo, thickness: s.thickness,
      salesRate: s.salesRate || '', remarks: '',
      slabNo: s.srcRow != null ? String(s.srcRow + 1) : '',
      srcSheetId: s.srcSheetId, srcRow: s.srcRow,
    }))
    const sheet = {
      id: null,
      product: material,
      custom_type: '',
      name: `${meta.label} Sales`,
      party: customer.name,
      date: todayISO(),
      sheetType: 'sales',
      inputUnit,
      outputUnit,
      rows,
      gstAmount: '',
      total: 0,
    }
    onOpenSales(sheet, customer)
  }

  return (
    <>
      {/* Page header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 22, flexWrap: 'wrap' }}>
        <div>
          <div className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Calculator size={22} color={ORANGE} /> Stone Calculation
          </div>
          <div className="page-desc">Select Purchase or Sales, then choose your material to begin</div>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={() => onDoc('quotation', null)} style={btnPrimary}><FileText size={15} /> Quotation</button>
          <button onClick={() => onDoc('invoice',   null)} style={btnTeal}><ReceiptText size={15} /> Invoice</button>
        </div>
      </div>

      {/* Step 1: Purchase / Sales toggle */}
      <div style={{ marginBottom: 6 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 10 }}>
          Step 1 — Select workflow
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          {[
            { key: 'purchase', label: 'Purchase',  icon: ShoppingCart, color: NAVY,   bg: '#EEF1F6', desc: 'Record purchase measurements' },
            { key: 'sales',    label: 'Sales',      icon: Tag,          color: ORANGE, bg: '#FFF3EC', desc: 'Sell to a customer with pricing' },
          ].map(item => {
            const sel = mode === item.key
            return (
              <button key={item.key} type="button" onClick={() => { setMode(item.key); setMaterial(null) }} style={{
                display: 'flex', alignItems: 'center', gap: 16, padding: '18px 20px', borderRadius: 14,
                border: `2px solid ${sel ? item.color : '#E8EDF3'}`,
                background: sel ? item.bg : '#fff', color: item.color, cursor: 'pointer',
                boxShadow: sel ? '0 4px 16px rgba(30,45,74,.12)' : '0 1px 2px rgba(1,21,45,.04)',
                transition: 'all .15s', textAlign: 'left',
              }}>
                <div style={{ width: 48, height: 48, borderRadius: 12, background: sel ? '#fff' : item.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <item.icon size={24} color={item.color} />
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 800 }}>{item.label}</div>
                  <div style={{ fontSize: 12, color: '#64748B', marginTop: 3 }}>{item.desc}</div>
                </div>
                {sel && <ChevronRight size={20} style={{ marginLeft: 'auto', flexShrink: 0 }} />}
              </button>
            )
          })}
        </div>
      </div>

      {/* Step 2: material select — only visible after choosing mode */}
      {mode && (
        <div style={{ marginTop: 22, marginBottom: 6 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 10 }}>
            Step 2 — Select material ({mode === 'purchase' ? 'Purchase' : 'Sales'})
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(180px,1fr))', gap: 12 }}>
            {MATERIALS.map(p => {
              const sel = material === p.key
              return (
                <button key={p.key} onClick={() => handleMaterialPick(p.key)} style={{
                  display: 'flex', alignItems: 'center', gap: 14, padding: '16px 18px',
                  cursor: 'pointer', border: `2px solid ${sel ? p.color : '#E8EDF3'}`, borderRadius: 14,
                  background: sel ? p.bg : '#fff', textAlign: 'left', transition: 'all .15s',
                  boxShadow: sel ? '0 4px 14px rgba(30,45,74,.10)' : '0 1px 2px rgba(1,21,45,.04)',
                }}
                  onMouseEnter={e => { if (!sel) { e.currentTarget.style.borderColor = p.color; e.currentTarget.style.transform = 'translateY(-2px)' } }}
                  onMouseLeave={e => { if (!sel) { e.currentTarget.style.borderColor = '#E8EDF3'; e.currentTarget.style.transform = 'none' } }}
                >
                  <div style={{ width: 44, height: 44, borderRadius: 12, background: p.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <p.icon size={22} color={p.color} />
                  </div>
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 800, color: '#1E2D4A' }}>{p.label}</div>
                    <div style={{ fontSize: 11, color: '#94A3B8', marginTop: 2 }}>
                      {mode === 'purchase' ? '+ Purchase sheet' : '+ Sales sheet'}
                    </div>
                  </div>
                </button>
              )
            })}
            {/* Custom */}
            <button onClick={() => handleMaterialPick('custom')} style={{
              display: 'flex', alignItems: 'center', gap: 14, padding: '16px 18px',
              cursor: 'pointer', border: '1px dashed #FFD9C2', borderRadius: 14,
              background: '#fff', textAlign: 'left', transition: 'all .15s',
            }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = ORANGE; e.currentTarget.style.transform = 'translateY(-2px)' }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = '#FFD9C2'; e.currentTarget.style.transform = 'none' }}
            >
              <div style={{ width: 44, height: 44, borderRadius: 12, background: '#FFF3EC', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Plus size={22} color={ORANGE} />
              </div>
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#1E2D4A' }}>Custom</div>
                <div style={{ fontSize: 11, color: '#94A3B8', marginTop: 2 }}>Other material</div>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* My Sheets list */}
      <div className="card" style={{ padding: '18px 20px', marginTop: 26 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#1E2D4A' }}>
            {mode === 'sales' ? 'My Sales Sheets' : mode === 'purchase' ? 'My Purchase Sheets' : 'My Sheets'}
          </div>
          <div style={{ position: 'relative', flex: 1, maxWidth: 320 }}>
            <Search size={15} color="#94A3B8" style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)' }} />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search customer or material…" style={{ ...inputStyle, paddingLeft: 34 }} />
          </div>
        </div>
        {visibleSheets.length === 0 ? (
          <div style={{ padding: '40px 0', textAlign: 'center', color: '#CBD5E1' }}>
            <Calculator size={42} style={{ opacity: .3, marginBottom: 10 }} />
            <div style={{ fontSize: 14 }}>
              {mode === 'sales' ? 'No sales sheets yet — choose a material above to start a sale'
                : mode === 'purchase' ? 'No purchase sheets yet — choose a material above to start a purchase'
                : 'No sheets yet — choose Purchase or Sales above to start'}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {visibleSheets.map((s, i) => {
              const meta = materialMeta(s.product)
              const isSales = s.sheetType === 'sales'
              const soldSet = s.id ? getSoldSet(s.id) : new Set()
              return (
                <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 14px', border: '1px solid #EEF2F7', borderRadius: 11, background: '#FBFCFE' }}>
                  <div style={{ width: 30, textAlign: 'center', fontWeight: 800, color: '#94A3B8', flexShrink: 0 }}>{i + 1}</div>
                  <div style={{ width: 38, height: 38, borderRadius: 9, background: meta.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <meta.icon size={18} color={meta.color} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 800, color: '#1E2D4A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {s.party || '—'}
                    </div>
                    <div style={{ fontSize: 12, color: '#64748B', display: 'flex', alignItems: 'center', gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
                      {s.name && <span>{s.name} ·</span>}
                      <span>{sheetLabel(s)}</span>
                      <span style={{ padding: '1px 7px', borderRadius: 5, fontSize: 10, fontWeight: 700, background: isSales ? '#FFF3EC' : '#EEF1F6', color: isSales ? ORANGE : NAVY }}>
                        {isSales ? 'SALES' : 'PURCHASE'}
                      </span>
                      {soldSet.size > 0 && <span style={{ fontSize: 10, color: GREEN, fontWeight: 700 }}>{soldSet.size} sold</span>}
                      {s.assignedStaff?.name && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, padding: '1px 7px', borderRadius: 5, fontSize: 10, fontWeight: 700, background: '#ECFDF5', color: '#047857' }}>
                          <UserCircle size={10} /> {s.assignedStaff.name}
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: 11, color: '#94A3B8' }}>{fmtDate(s.date)}</div>
                    <div style={{ fontSize: 15, fontWeight: 800, color: TEAL, fontFamily: 'monospace' }}>
                      {fmtArea(s.total)} {AREA_SYMBOL[s.outputUnit]}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                    <IconBtn title="Download Excel" color={ORANGE} onClick={() => downloadSheetExcel(s)}><Download size={15} /></IconBtn>
                    <IconBtn title="View"      color="#2563EB" onClick={() => onView(s)}><Eye    size={15} /></IconBtn>
                    <IconBtn title="Edit"      color="#16A34A" onClick={() => onEdit(s)}><Pencil size={15} /></IconBtn>
                    <IconBtn title="Share"     color={TEAL}   onClick={() => onShare(s)}><Share2 size={15} /></IconBtn>
                    <IconBtn title="Delete"    color="#DC2626" onClick={() => onDelete(s)}><Trash2 size={15} /></IconBtn>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* MODALS */}
      {showPurchaseConfig && (
        <PurchaseConfigModal
          material={material}
          onCancel={() => { setShowPurchaseConfig(false); setMaterial(null) }}
          onCreate={handlePurchaseConfigDone}
        />
      )}
      {showCustomerForm && (
        <CustomerDetailsModal
          material={material}
          onCancel={() => { setShowCustomerForm(false); setMaterial(null) }}
          onConfirm={handleCustomerDone}
        />
      )}
    </>
  )
}

// Download any saved sheet (purchase or sales) as an Excel file
function downloadSheetExcel(s) {
  const label = sheetLabel(s)
  const inU = s.inputUnit || 'inch'
  const outU = s.outputUnit || 'feet'
  const sym = AREA_SYMBOL[outU]
  const fileSafe = (t) => (t || 'sheet').replace(/[^\w-]+/g, '_')
  let aoa, cols, sheetName, file

  if (s.sheetType === 'sales') {
    const cust = s.customerDetails || { name: s.party }
    const aLbl = areaLabel(outU)
    const rows = s.rows || []
    const calc = rows.map(r => {
      const area = Number(fmtArea(rowArea(r.length, r.width, inU, outU)))
      const rate = parseFloat(r.salesRate) || 0
      return { area, rate, amount: +(area * rate).toFixed(2) }
    })
    // Block-wise rows with a total under each block
    const body = []
    groupByBlock(rows).forEach(g => {
      body.push([g.blockNo ? `Block ${g.blockNo}` : 'Other slabs'])
      g.idxs.forEach((i, n) => {
        const r = rows[i], c = calc[i]
        body.push([n + 1, slabNoOf(r) ? `Slab ${slabNoOf(r)}` : '', r.length || '', r.width || '', c.area, c.rate || '', c.amount])
      })
      body.push(['', '', '', 'Block Total',
        +g.idxs.reduce((a, i) => a + calc[i].area, 0).toFixed(2), '',
        +g.idxs.reduce((a, i) => a + calc[i].amount, 0).toFixed(2)], [])
    })
    const sub = +calc.reduce((a, c) => a + c.amount, 0).toFixed(2)
    const totArea = +calc.reduce((a, c) => a + c.area, 0).toFixed(2)
    const legacyPct = rows.find(r => r.gstPct != null)?.gstPct
    const gst = (s.gstAmount != null && s.gstAmount !== '') ? (parseFloat(s.gstAmount) || 0)
      : +(sub * (Number(s.gstPct ?? legacyPct) || 0) / 100).toFixed(2)
    const ld = parseFloat(s.loadingCharge) || 0, ul = parseFloat(s.unloadingCharge) || 0, tr = parseFloat(s.transportCharge) || 0
    const ins = parseFloat(s.insuranceCharge) || 0
    const pad = Array(5).fill('')
    aoa = [
      [`${label} — Sales Sheet`],
      ['Customer', cust.name || ''], ['Phone', cust.phone || ''],
      ['Address', [cust.address, cust.city].filter(Boolean).join(', ')], ['Date', fmtDate(s.date)], [],
      ['No.', 'Slab No', `Length (${unitLabel(inU)})`, `Width (${unitLabel(inU)})`, `Area (${aLbl})`, 'Rate (₹)', 'Amount (₹)'],
      ...body,
      [...pad, `Total ${aLbl}`, totArea],
      [...pad, 'Sub Total', sub],
      [...pad, 'GST Amount', gst],
      [...pad, 'Loading Charge', ld],
      [...pad, 'Unloading Charge', ul],
      [...pad, 'Transportation', tr],
      [...pad, 'Insurance', ins],
      [...pad, 'Final Total', +(sub + gst + ld + ul + tr + ins).toFixed(2)],
    ]
    cols = [8, 12, 14, 14, 14, 16, 16]
    sheetName = 'Sales'
    file = `sales_${fileSafe(cust.name)}_${s.date || ''}.xlsx`
  } else {
    const c = calcPurchase(s)
    const pad = Array(c.qtyOn ? 4 : 3).fill('')
    aoa = [
      [`${label} — Purchase Sheet`],
      ['Supplier', s.party || ''], ['Mobile', s.partyPhone || ''],
      ['Address', [s.partyAddress, s.partyCity].filter(Boolean).join(', ')],
      ['Name', s.name || ''], ['Date', fmtDate(s.date)],
      ['Block No', c.blockNo], ['Thickness', c.thickness], ['Truck No', s.truckNumber || ''], [],
      ['No.', `Length (${unitLabel(inU)})`, `Width (${unitLabel(inU)})`, ...(c.qtyOn ? ['Pieces'] : []), `Area (${sym})`, 'Rate (₹)', 'Amount (₹)', 'Remarks'],
      ...c.rows.map(r => [r.no, r.length || '', r.width || '', ...(c.qtyOn ? [r.pieces] : []), r.totalArea, r.rate || '', r.amount, r.remarks]),
      [],
      [...pad, 'Sub Total', '', c.subTotal],
      [...pad, 'GST Amount', '', c.gst],
      [...pad, 'Loading Charge', '', c.loading],
      [...pad, 'Unloading Charge', '', c.unloading],
      [...pad, 'Transportation', '', c.transport],
      [...pad, 'Insurance', '', c.insurance],
      [...pad, 'Final Total', '', c.finalTotal],
    ]
    cols = c.qtyOn ? [6, 14, 14, 10, 14, 16, 16, 22] : [6, 14, 14, 14, 16, 16, 22]
    sheetName = 'Purchase'
    file = `purchase_${fileSafe(s.party)}_${fileSafe(s.name)}.xlsx`
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa)
  ws['!cols'] = cols.map(w => ({ wch: w }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, sheetName)
  XLSX.writeFile(wb, file)
}

function IconBtn({ title, color, onClick, children }) {
  return (
    <button title={title} onClick={onClick} style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid #E2E8F0', background: '#fff', color, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {children}
    </button>
  )
}

// ════════════════════════════════════════════════════════════════════════════
// PURCHASE CONFIG MODAL  — name/party/date before opening Purchase Sheet
// ════════════════════════════════════════════════════════════════════════════
function PurchaseConfigModal({ material, onCancel, onCreate }) {
  const meta      = materialMeta(material)
  const isCustom  = material === 'custom'
  const [customType, setCustomType] = useState('')
  const [name,  setName]  = useState('')
  const [party, setParty] = useState('')
  const [partyPhone,   setPartyPhone]   = useState('')
  const [partyAddress, setPartyAddress] = useState('')
  const [partyCity,    setPartyCity]    = useState('')
  const [date,  setDate]  = useState(todayISO())
  const [truck, setTruck] = useState('')
  const [rows,  setRows]  = useState('1')
  const [blockNo,   setBlockNo]   = useState('')
  const [thickness, setThickness] = useState('')
  const [quantityOption, setQuantityOption] = useState(false)
  const [pricePerUnit, setPricePerUnit] = useState('')
  const [imageDataUrl, setImageDataUrl] = useState('')
  const [err,   setErr]   = useState('')

  const typeLabel = isCustom ? (customType.trim() || 'Custom') : meta.label

  const create = () => {
    if (isCustom && !customType.trim()) return setErr('Sheet name is required')
    if (!isCustom && !name.trim())      return setErr(`${typeLabel} name is required`)
    if (!date)                          return setErr('Please choose a date')
    if (!party.trim())                  return setErr('Supplier name is required')
    if (!partyPhone)                    return setErr('Supplier mobile number is required')
    if (partyPhone.length !== 10)       return setErr('Mobile number must be exactly 10 digits')
    if (!partyAddress.trim())           return setErr('Supplier address is required')
    const n = Math.max(1, Math.min(200, parseInt(rows, 10) || 1))
    saveSupplier({ name: party, phone: partyPhone, address: partyAddress, city: partyCity })
    onCreate({
      id: null,
      product: material,
      custom_type: isCustom ? customType.trim() : '',
      name: isCustom ? customType.trim() : name.trim(),
      party: party.trim(),
      partyPhone: partyPhone.trim(),
      partyAddress: partyAddress.trim(),
      partyCity: partyCity.trim(),
      date,
      truckNumber: truck.trim(),
      blockNo: blockNo.trim(),
      thickness: thickness.trim(),
      gstAmount: '', loadingCharge: '', unloadingCharge: '', transportCharge: '', insuranceCharge: '',
      quantityOption,
      imageDataUrl,
      sheetType: 'purchase',
      inputUnit: 'inch',
      outputUnit: 'feet',
      rows: Array.from({ length: n }, () => ({ length: '', width: '', pieces: '1', purchaseRate: pricePerUnit, remarks: '' })),
      total: 0,
    })
  }

  return (
    <Overlay onClose={onCancel}>
      <ModalHeader icon={<ShoppingCart size={20} color={ORANGE} />} bg="#FFF3EC" title={`New Purchase — ${typeLabel}`} sub="Fill details to open Purchase Sheet" onClose={onCancel} />
      <div style={{ padding: '16px 24px 20px', display: 'flex', flexDirection: 'column', gap: 13 }}>
        {isCustom ? (
          <div>
            <label style={lbl}>Sheet / Material Name <Req /></label>
            <input style={inputStyle} value={customType} onChange={e => { setCustomType(e.target.value); setErr('') }} placeholder="e.g. Sandstone" autoFocus />
          </div>
        ) : (
          <div>
            <label style={lbl}>{typeLabel} Name <Req /></label>
            <input style={inputStyle} value={name} onChange={e => { setName(e.target.value); setErr('') }} placeholder={`e.g. Moon White`} autoFocus />
          </div>
        )}
        {/* Supplier details */}
        <div style={{ border: '1px solid #E2E8F0', borderRadius: 12, padding: 14, background: '#FCFDFE', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: NAVY, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Users size={15} color={ORANGE} /> Supplier Details
          </div>
          <div>
            <label style={lbl}>Supplier / Party Name <Req /></label>
            <SupplierCombo
              value={party}
              onChange={v => { setParty(v); setErr('') }}
              onPick={s => { setPartyPhone(normalizeMobile(s.phone)); setPartyAddress(s.address || ''); setPartyCity(s.city || ''); setErr('') }}
            />
          </div>
          <div>
            <label style={lbl}><Phone size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />Mobile Number <Req /></label>
            <input type="tel" inputMode="numeric" style={inputStyle} value={partyPhone} onChange={e => { setPartyPhone(onlyMobile(e.target.value)); setErr('') }} placeholder="10-digit mobile number" maxLength={10} />
          </div>
          <div>
            <label style={lbl}><MapPin size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />Address <Req /></label>
            <textarea style={{ ...inputStyle, resize: 'vertical', minHeight: 60 }} value={partyAddress} onChange={e => { setPartyAddress(e.target.value); setErr('') }} placeholder="Enter supplier address" />
          </div>
          <div>
            <label style={lbl}>City <span style={{ fontWeight: 400, color: '#94A3B8' }}>(Optional)</span></label>
            <input style={inputStyle} value={partyCity} onChange={e => setPartyCity(e.target.value)} placeholder="e.g. Bengaluru" />
          </div>
        </div>
        <div>
          <label style={lbl}>Purchase Date <Req /></label>
          <div style={{ position: 'relative' }}>
            <Calendar size={15} color="#94A3B8" style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
            <input type="date" style={{ ...inputStyle, paddingLeft: 34 }} value={date} onChange={e => { setDate(e.target.value); setErr('') }} />
          </div>
        </div>
        <div>
          <label style={lbl}>{typeLabel} Image <span style={{ fontWeight: 400, color: '#94A3B8' }}>(Optional)</span></label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '9px 13px', borderRadius: 8, background: NAVY, color: '#fff', cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>
            <ImagePlus size={15} /> {imageDataUrl ? 'Change Image' : 'Choose Image'}
            <input type="file" accept="image/*" hidden onChange={e => {
              const file = e.target.files?.[0]
              if (!file) return
              if (file.size > 1024 * 1024) { setErr('Please choose an image smaller than 1 MB'); e.target.value = ''; return }
              const reader = new FileReader()
              reader.onload = () => { setImageDataUrl(String(reader.result || '')); setErr('') }
              reader.readAsDataURL(file)
            }} />
          </label>
          {imageDataUrl && <img src={imageDataUrl} alt="Granite preview" style={{ display: 'block', marginTop: 8, width: 64, height: 48, objectFit: 'cover', borderRadius: 6, border: '1px solid #CBD5E1' }} />}
        </div>
        <div>
          <label style={lbl}>Number of Rows (slabs / pieces)</label>
          <input type="number" min="1" max="200" style={inputStyle} value={rows} onChange={e => setRows(e.target.value)} placeholder="e.g. 10" />
        </div>
        <div>
          <label style={lbl}>Truck / Vehicle Number <span style={{ fontWeight: 400, color: '#94A3B8' }}>(Optional)</span></label>
          <input style={inputStyle} value={truck} onChange={e => setTruck(e.target.value)} placeholder="Enter vehicle number" />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <label style={lbl}>Block Number</label>
            <input style={inputStyle} value={blockNo} onChange={e => setBlockNo(e.target.value)} placeholder="e.g. B-01" />
          </div>
          <div>
            <label style={lbl}>Thickness</label>
            <input style={inputStyle} value={thickness} onChange={e => setThickness(e.target.value)} placeholder="e.g. 18 mm" />
          </div>
        </div>
        <div>
          <label style={lbl}>Do you want quantity option?</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            {[['Yes', true], ['No', false]].map(([label, value]) => <label key={label} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: NAVY, fontSize: 13, cursor: 'pointer' }}><input type="radio" checked={quantityOption === value} onChange={() => setQuantityOption(value)} style={{ accentColor: ORANGE }} />{label}</label>)}
          </div>
        </div>
        <div>
          <label style={lbl}>Price Per Unit <span style={{ fontWeight: 400, color: '#94A3B8' }}>(Optional, e.g. per sq. ft.)</span></label>
          <input type="number" min="0" style={inputStyle} value={pricePerUnit} onChange={e => setPricePerUnit(e.target.value)} placeholder="Enter price" />
        </div>
        {err && <ErrMsg>{err}</ErrMsg>}
      </div>
      <ModalFooter onCancel={onCancel} onConfirm={create} confirmLabel="Open Purchase Sheet →" />
    </Overlay>
  )
}

// ════════════════════════════════════════════════════════════════════════════
// CUSTOMER DETAILS MODAL  — name, phone, address before Sales Sheet
// ════════════════════════════════════════════════════════════════════════════
function CustomerDetailsModal({ material, onCancel, onConfirm }) {
  const meta = materialMeta(material)
  // step 1: customer details · step 2: add blocks
  const [step,    setStep]    = useState(1)
  const [name,    setName]    = useState('')
  const [phone,   setPhone]   = useState('')
  const [address, setAddress] = useState('')
  const [city,    setCity]    = useState('')
  const [err,     setErr]     = useState('')

  // ── Blocks (from saved purchase sheets) ───────────────────────────────────
  const [showAllMaterials, setShowAllMaterials] = useState(false)
  const allBlocks = useMemo(() => stoneApi.list().filter(s => s.sheetType === 'purchase' && (s.rows || []).length > 0), [])
  const sameMaterial = allBlocks.filter(s => s.product === material)
  const blocks = (showAllMaterials || sameMaterial.length === 0) ? allBlocks : sameMaterial
  const [picks, setPicks]         = useState({})    // { [sheetId]: number[] }  selected slab indices
  const [openBlock, setOpenBlock] = useState(null)  // purchase sheet whose slabs are shown
  const [chooser, setChooser]     = useState(false) // "Add Block" list open
  const [pickDims, setPickDims]   = useState({})    // { [sheetId]: { [slabIndex]: { length, width } } }
  const [pickRates, setPickRates] = useState({})    // { [sheetId]: rate per ft² for all slabs of that block }

  const pickedCount  = Object.values(picks).reduce((a, arr) => a + arr.length, 0)
  const addedBlocks  = allBlocks.filter(s => (picks[s.id] || []).length > 0)
  const blockLabel   = (s) => {
    const b = s.blockNo || s.rows.find(r => r.blockNo)?.blockNo || ''
    return b ? `Block ${b}` : (s.name || 'Block')
  }
  const availableOf  = (s) => {
    const sold = getSoldSet(s.id)
    return s.rows.length - [...sold].filter(i => i < s.rows.length).length
  }
  // Block search — block number first, also stone name / supplier
  const [blockSearch, setBlockSearch] = useState('')
  const bq = blockSearch.trim().toLowerCase()
  const shownBlocks = blocks
    .filter(s => availableOf(s) > 0)
    .filter(s => {
      if (!bq) return true
      const b = (s.blockNo || s.rows.find(r => r.blockNo)?.blockNo || '').toLowerCase()
      return b.includes(bq) || (s.name || '').toLowerCase().includes(bq) || (s.party || '').toLowerCase().includes(bq)
    })

  // Step 1 → save the customer (so it shows in the dropdown next time) and go to blocks
  const addCustomer = () => {
    if (!name.trim()) return setErr('Customer name is required')
    if (phone && phone.length !== 10) return setErr('Mobile number must be exactly 10 digits')
    saveSupplier({ name, phone, address, city }, CUSTOMERS_KEY)
    setErr('')
    setStep(2)
    if (pickedCount === 0) setChooser(true)
  }

  const confirm = () => {
    // Flatten picked slabs into sales rows. Length & width are the values the
    // user typed in the slab picker (blank if not entered — editable in the Sales Sheet).
    const selected = []
    allBlocks.forEach(s => (picks[s.id] || []).slice().sort((a, b) => a - b).forEach(i => {
      const r = s.rows[i]
      const d = pickDims[s.id]?.[i] || {}
      selected.push({
        length: d.length ?? '', width: d.width ?? '',
        salesRate: pickRates[s.id] || '',
        purchaseLength: r.length, purchaseWidth: r.width,
        pieces: s.quantityOption !== false ? (r.pieces || '1') : '1',
        blockNo: s.blockNo || r.blockNo || '', thickness: s.thickness || r.thickness || '',
        inputUnit: s.inputUnit || 'inch', outputUnit: s.outputUnit || 'feet',
        srcSheetId: s.id, srcRow: i, srcName: s.name || '',
      })
    }))
    onConfirm({ name: name.trim(), phone: phone.trim(), address: address.trim(), city: city.trim() }, selected)
  }

  const optional = <span style={{ fontWeight: 400, color: '#94A3B8' }}>(Optional)</span>

  return (
    <Overlay onClose={onCancel} maxWidth={step === 1 ? 520 : 680}>
      <ModalHeader
        icon={step === 1 ? <UserCircle size={20} color={ORANGE} /> : <Box size={20} color={ORANGE} />}
        bg="#FFF3EC"
        title={step === 1 ? 'Customer Details' : 'Add Blocks'}
        sub={`Sales — ${meta.label} · Step ${step} of 2`}
        onClose={onCancel} />

      {/* Step indicator */}
      <div style={{ display: 'flex', gap: 8, padding: '12px 24px 0' }}>
        {['Customer', 'Blocks'].map((t, i) => (
          <div key={t} style={{ flex: 1 }}>
            <div style={{ height: 4, borderRadius: 4, background: step > i ? ORANGE : '#E2E8F0' }} />
            <div style={{ fontSize: 11, fontWeight: 700, marginTop: 4, color: step > i ? ORANGE : '#94A3B8' }}>{i + 1}. {t}</div>
          </div>
        ))}
      </div>

      {step === 1 && (
        <div style={{ padding: '14px 24px 20px', display: 'flex', flexDirection: 'column', gap: 13 }}>
          <div>
            <label style={lbl}><UserCircle size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />Customer Name <Req /></label>
            <SupplierCombo
              value={name}
              onChange={v => { setName(v); setErr('') }}
              onPick={c => { setPhone(normalizeMobile(c.phone)); setAddress(c.address || ''); setCity(c.city || ''); setErr('') }}
              placeholder="Select or type customer name"
              storageKey={CUSTOMERS_KEY}
              noun="customer"
              autoFocus
            />
          </div>
          <div>
            <label style={lbl}><Phone size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />Phone Number {optional}</label>
            <input type="tel" inputMode="numeric" style={inputStyle} value={phone} onChange={e => { setPhone(onlyMobile(e.target.value)); setErr('') }} placeholder="10-digit mobile number" maxLength={10} />
          </div>
          <div>
            <label style={lbl}><MapPin size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />City {optional}</label>
            <input style={inputStyle} value={city} onChange={e => setCity(e.target.value)} placeholder="e.g. Mumbai" />
          </div>
          <div>
            <label style={lbl}>Address {optional}</label>
            <textarea style={{ ...inputStyle, resize: 'vertical', minHeight: 64 }} value={address} onChange={e => setAddress(e.target.value)} placeholder="Enter address" />
          </div>
          {err && <ErrMsg>{err}</ErrMsg>}
        </div>
      )}

      {step === 2 && (
        <div style={{ padding: '14px 24px 20px', display: 'flex', flexDirection: 'column', gap: 13 }}>
          {/* Customer added */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 10, background: '#ECFDF5', border: '1px solid #A7F3D0' }}>
            <CheckCircle size={18} color={GREEN} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: NAVY }}>{name.trim()}</div>
              <div style={{ fontSize: 12, color: '#64748B', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {[phone, city, address].filter(Boolean).join(' · ') || 'Customer added'}
              </div>
            </div>
            <button type="button" onClick={() => setStep(1)} style={{ ...btnGhost, padding: '5px 10px', fontSize: 12 }}><Pencil size={12} /> Edit</button>
          </div>

          {/* Added blocks */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: NAVY }}>Added Blocks ({addedBlocks.length})</div>
              <button type="button" onClick={() => setChooser(c => !c)} style={{ ...btnPrimary, padding: '7px 12px', fontSize: 12 }}>
                {chooser ? <><X size={13} /> Close</> : <><Plus size={13} /> Add Block</>}
              </button>
            </div>
            {addedBlocks.length === 0 && !chooser && (
              <div style={{ padding: '16px 10px', textAlign: 'center', color: '#94A3B8', fontSize: 13, border: '1px dashed #CBD5E1', borderRadius: 10 }}>
                No blocks added yet. Click "Add Block" to choose slabs.
              </div>
            )}
            {addedBlocks.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {addedBlocks.map(s => {
                  const bMeta = materialMeta(s.product)
                  return (
                    <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', borderRadius: 10, border: `1.5px solid ${ORANGE}55`, background: '#FFF8F3' }}>
                      <bMeta.icon size={16} color={bMeta.color} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 800, color: NAVY }}>{blockLabel(s)} <span style={{ fontWeight: 500, color: '#64748B' }}>· {sheetLabel(s)}{s.name ? ` · ${s.name}` : ''}</span></div>
                        <div style={{ fontSize: 12, color: ORANGE, fontWeight: 700 }}>{picks[s.id].length} slab{picks[s.id].length !== 1 ? 's' : ''} selected</div>
                      </div>
                      <button type="button" onClick={() => setOpenBlock(s)} style={{ ...btnGhost, padding: '5px 10px', fontSize: 12 }}>Change</button>
                      <button type="button" aria-label={`Remove ${blockLabel(s)}`} title="Remove block"
                        onClick={() => setPicks(p => { const n = { ...p }; delete n[s.id]; return n })}
                        style={{ border: 'none', background: 'none', color: '#94A3B8', cursor: 'pointer', padding: 4, display: 'flex' }}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Block chooser */}
          {chooser && (
            <div style={{ border: '1px solid #E2E8F0', borderRadius: 12, padding: 14, background: '#FCFDFE' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: NAVY }}>
                  Choose a block <span style={{ fontWeight: 500, color: '#94A3B8', fontSize: 12 }}>(only available slabs are shown)</span>
                </div>
                {sameMaterial.length > 0 && sameMaterial.length < allBlocks.length && (
                  <label style={{ fontSize: 12, color: '#64748B', display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                    <input type="checkbox" checked={showAllMaterials} onChange={e => setShowAllMaterials(e.target.checked)} style={{ accentColor: ORANGE }} />
                    Show all materials
                  </label>
                )}
              </div>
              {/* Search by block number (also matches stone name / supplier) */}
              <div style={{ position: 'relative', marginBottom: 10 }}>
                <Search size={15} color="#94A3B8" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                <input
                  style={{ ...inputStyle, paddingLeft: 34, paddingRight: blockSearch ? 34 : 13, background: '#fff' }}
                  value={blockSearch}
                  onChange={e => setBlockSearch(e.target.value)}
                  placeholder="Search by block number…"
                  aria-label="Search blocks by block number"
                  autoFocus
                />
                {blockSearch && (
                  <button type="button" aria-label="Clear search" onClick={() => setBlockSearch('')}
                    style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', cursor: 'pointer', color: '#94A3B8', display: 'flex', padding: 4 }}>
                    <X size={14} />
                  </button>
                )}
              </div>
              {blocks.filter(s => availableOf(s) > 0).length === 0 ? (
                <div style={{ padding: '16px 10px', textAlign: 'center', color: '#94A3B8', fontSize: 13 }}>
                  No blocks with available slabs. Add a Purchase Sheet first.
                </div>
              ) : shownBlocks.length === 0 ? (
                <div style={{ padding: '16px 10px', textAlign: 'center', color: '#94A3B8', fontSize: 13 }}>
                  No block matches "{blockSearch.trim()}".
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(170px,1fr))', gap: 10 }}>
                  {shownBlocks.map(s => {
                    const avail = availableOf(s)
                    const sel   = (picks[s.id] || []).length
                    const bMeta = materialMeta(s.product)
                    return (
                      <button key={s.id} type="button" onClick={() => setOpenBlock(s)}
                        style={{
                          textAlign: 'left', padding: '11px 12px', borderRadius: 11, cursor: 'pointer', position: 'relative',
                          border: `2px solid ${sel ? ORANGE : '#E2E8F0'}`, background: sel ? '#FFF3EC' : '#fff', transition: 'all .15s',
                        }}>
                        {sel > 0 && (
                          <span style={{ position: 'absolute', top: 8, right: 8, background: ORANGE, color: '#fff', fontSize: 11, fontWeight: 800, borderRadius: 20, padding: '2px 8px' }}>{sel}</span>
                        )}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                          <bMeta.icon size={15} color={bMeta.color} />
                          <span style={{ fontSize: 14, fontWeight: 800, color: NAVY }}>{blockLabel(s)}</span>
                        </div>
                        <div style={{ fontSize: 12, color: '#64748B', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {sheetLabel(s)}{s.name ? ` · ${s.name}` : ''}
                        </div>
                        <div style={{ fontSize: 11, color: '#94A3B8', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {s.party || '—'} · {fmtDate(s.date)}
                        </div>
                        <div style={{ fontSize: 12, fontWeight: 700, marginTop: 6, color: GREEN }}>{avail} slab{avail !== 1 ? 's' : ''} available</div>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {pickedCount > 0 && (
            <div style={{ padding: '8px 12px', borderRadius: 9, background: '#ECFDF5', color: '#065F46', fontSize: 13, fontWeight: 700 }}>
              {pickedCount} slab{pickedCount !== 1 ? 's' : ''} from {addedBlocks.length} block{addedBlocks.length !== 1 ? 's' : ''} selected.
            </div>
          )}
          {err && <ErrMsg>{err}</ErrMsg>}
        </div>
      )}

      {step === 1
        ? <ModalFooter onCancel={onCancel} onConfirm={addCustomer} confirmLabel="Add Customer & Continue →" />
        : (
          <div style={{ padding: '14px 24px 20px', borderTop: '1px solid #E8EDF3', display: 'flex', justifyContent: 'space-between', gap: 10, position: 'sticky', bottom: 0, background: '#fff' }}>
            <button type="button" onClick={() => setStep(1)} style={btnGhost}><ArrowLeft size={15} /> Back</button>
            <button type="button" onClick={confirm} style={btnPrimary}>
              {pickedCount ? `Open Sales Sheet (${pickedCount}) →` : 'Open Sales Sheet →'}
            </button>
          </div>
        )}

      {openBlock && (
        <BlockSlabsModal
          sheet={openBlock}
          initial={picks[openBlock.id] || []}
          initialDims={pickDims[openBlock.id] || {}}
          initialRate={pickRates[openBlock.id] || ''}
          onCancel={() => setOpenBlock(null)}
          onDone={(indices, dims, rate) => {
            setPickDims(d => ({ ...d, [openBlock.id]: dims || {} }))
            setPickRates(r => ({ ...r, [openBlock.id]: rate || '' }))
            setPicks(p => {
              const n = { ...p }
              if (indices.length) n[openBlock.id] = indices; else delete n[openBlock.id]
              return n
            })
            setOpenBlock(null); setChooser(false); setErr('')
          }}
        />
      )}
    </Overlay>
  )
}

// ════════════════════════════════════════════════════════════════════════════
// BLOCK SLABS MODAL — shows every slab in a purchased block; pick which to sell
// ════════════════════════════════════════════════════════════════════════════
function BlockSlabsModal({ sheet, initial, initialDims, initialRate, onCancel, onDone }) {
  const [sel, setSel] = useState(() => new Set(initial))
  const sold   = getSoldSet(sheet.id)
  const blockNo   = sheet.blockNo   || sheet.rows.find(r => r.blockNo)?.blockNo     || ''
  const thickness = sheet.thickness || sheet.rows.find(r => r.thickness)?.thickness || ''

  // Only available (not yet sold) slabs are listed
  const slabs = sheet.rows
    .map((r, i) => ({ i, r }))
    .filter(s => !sold.has(s.i))
  const availIdx = slabs.map(s => s.i)
  const allOn = availIdx.length > 0 && availIdx.every(i => sel.has(i))
  const toggle = (i) => setSel(prev => { const n = new Set(prev); n.has(i) ? n.delete(i) : n.add(i); return n })
  // Length / width are blank — the user types the sold size. Typing selects the slab.
  const [dims, setDims] = useState(() => ({ ...(initialDims || {}) }))
  const setDim = (i, f, v) => {
    setDims(d => ({ ...d, [i]: { ...(d[i] || {}), [f]: v } }))
    if (v !== '') setSel(prev => prev.has(i) ? prev : new Set(prev).add(i))
  }
  // Area from the entered length × width (× pieces), same as the Purchase Sheet
  const sym = AREA_SYMBOL[sheet.outputUnit || 'feet']
  const areaOf = (s) => rowArea(dims[s.i]?.length, dims[s.i]?.width, sheet.inputUnit || 'inch', sheet.outputUnit || 'feet')
  const selArea = slabs.filter(s => sel.has(s.i)).reduce((a, s) => a + areaOf(s), 0)
  // One rate applied to every slab in this block
  const [rate, setRate] = useState(initialRate || '')
  const rateN = parseFloat(rate) || 0
  const amountOf = (s) => +(Number(fmtArea(areaOf(s))) * rateN).toFixed(2)
  const selAmount = +slabs.filter(s => sel.has(s.i)).reduce((a, s) => a + amountOf(s), 0).toFixed(2)

  return (
    <Overlay onClose={onCancel} maxWidth={860} zIndex={120}>
      <ModalHeader icon={<Box size={20} color={ORANGE} />} bg="#FFF3EC"
        title={blockNo ? `Block ${blockNo}` : (sheet.name || 'Block')}
        sub={[sheetLabel(sheet), sheet.name, thickness && `${thickness} thick`, sheet.party].filter(Boolean).join(' · ')}
        onClose={onCancel} />
      <div style={{ padding: '14px 20px' }}>
        {/* Rate for all slabs */}
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap', padding: '12px 14px', marginBottom: 12, borderRadius: 10, background: '#FFF8F3', border: `1px solid ${ORANGE}33` }}>
          <div style={{ minWidth: 200 }}>
            <label style={lbl}>Rate per {sym} (applies to all slabs)</label>
            <div style={{ position: 'relative' }}>
              <span style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: '#94A3B8', fontWeight: 700 }}>₹</span>
              <input type="text" inputMode="decimal" autoComplete="off" value={rate}
                onChange={e => setRate(e.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1'))}
                placeholder="0" aria-label={`Rate per ${sym} for all slabs`}
                style={{ ...inputStyle, paddingLeft: 26, fontWeight: 700, color: ORANGE, background: '#fff' }} />
            </div>
          </div>
          <span style={{ fontSize: 12, color: '#64748B', paddingBottom: 10 }}>
            Amount = Area × Rate. You can still change one slab's rate in the Sales Sheet.
          </span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: '#64748B' }}>
            <b style={{ color: NAVY }}>{sel.size}</b> of {availIdx.length} available slabs selected
            {selArea > 0
              ? <> · Total area <b style={{ color: ORANGE }}>{fmtArea(selArea)} {sym}</b></>
              : <span style={{ color: '#94A3B8' }}> · enter the length &amp; width for each slab</span>}
          </span>
          <button type="button" style={{ ...btnGhost, padding: '6px 12px', fontSize: 12 }}
            onClick={() => setSel(allOn ? new Set() : new Set(availIdx))}>
            {allOn ? 'Clear all' : 'Select all available'}
          </button>
        </div>
        <div style={{ border: '1px solid #E2E8F0', borderRadius: 10, overflow: 'hidden', overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr>
                <th style={{ ...th, background: NAVY, color: '#fff', width: 44 }}></th>
                <th style={{ ...th, background: NAVY, color: '#fff' }}>Slab No.</th>
                <th style={{ ...th, background: ORANGE, color: '#fff' }}>Length ({unitLabel(sheet.inputUnit || 'inch')})</th>
                <th style={{ ...th, background: ORANGE, color: '#fff' }}>Width ({unitLabel(sheet.inputUnit || 'inch')})</th>
                <th style={{ ...th, background: '#1F3A64', color: '#fff' }}>Area ({sym})</th>
                <th style={{ ...th, background: ORANGE, color: '#fff' }}>Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              {slabs.length === 0 && (
                <tr><td colSpan={6} style={{ ...td, padding: 24, color: '#94A3B8' }}>All slabs in this block are sold.</td></tr>
              )}
              {slabs.map(s => {
                const on = sel.has(s.i)
                return (
                  <tr key={s.i} onClick={() => toggle(s.i)}
                    style={{ cursor: 'pointer', background: on ? '#FFF8F3' : '#fff' }}>
                    <td style={td}>
                      <input type="checkbox" checked={on} onChange={() => toggle(s.i)} onClick={e => e.stopPropagation()} aria-label={`Select slab ${s.i + 1}`} style={{ accentColor: ORANGE, width: 16, height: 16, cursor: 'pointer' }} />
                    </td>
                    <td style={{ ...td, fontWeight: 700, color: on ? ORANGE : NAVY }}>Slab {s.i + 1}</td>
                    {['length', 'width'].map(f => (
                      <td key={f} style={{ ...td, padding: '6px 8px' }} onClick={e => e.stopPropagation()}>
                        {/* text + decimal keypad: no up/down spinner arrows */}
                        <input type="text" inputMode="decimal" autoComplete="off"
                          value={dims[s.i]?.[f] ?? ''}
                          onChange={e => {
                            // digits and a single decimal point only
                            const v = e.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1')
                            setDim(s.i, f, v)
                          }}
                          placeholder="0" aria-label={`Slab ${s.i + 1} ${f}`}
                          style={{ width: 80, padding: '6px 8px', border: `1.5px solid ${on ? ORANGE : '#E2E8F0'}`, borderRadius: 7, fontSize: 13, textAlign: 'center', outline: 'none', background: '#fff' }} />
                      </td>
                    ))}
                    <td style={{ ...td, fontFamily: 'monospace', fontWeight: 700, color: on ? ORANGE : NAVY, background: '#F0F4FF' }}>
                      {areaOf(s) > 0 ? fmtArea(areaOf(s)) : '—'}
                    </td>
                    <td style={{ ...td, fontFamily: 'monospace', fontWeight: 700, color: on ? ORANGE : NAVY, background: '#FFF8F3' }}>
                      {areaOf(s) > 0 && rateN > 0 ? inrFmt(amountOf(s)) : '—'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            {slabs.length > 0 && (
              <tfoot>
                <tr style={{ background: '#F8FAFC', borderTop: '2px solid #E2E8F0' }}>
                  <td style={{ ...td, fontWeight: 800, textAlign: 'left' }} colSpan={4}>
                    Total — {sel.size} slab{sel.size !== 1 ? 's' : ''} selected
                  </td>
                  <td style={{ ...td, fontWeight: 900, fontFamily: 'monospace', color: NAVY, background: '#F0F4FF' }}>
                    {fmtArea(selArea)} {sym}
                  </td>
                  <td style={{ ...td, fontWeight: 900, fontFamily: 'monospace', color: ORANGE, background: '#FFF8F3' }}>
                    {rateN > 0 ? inrFmt(selAmount) : '—'}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Total sq ft summary */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 22, flexWrap: 'wrap', marginTop: 12, padding: '10px 14px', borderRadius: 10, background: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: 13 }}>
          <span style={{ color: '#64748B' }}>Selected slabs: <b style={{ color: NAVY }}>{sel.size}</b></span>
          <span style={{ color: '#64748B' }}>Total Sq.Ft: <b style={{ color: NAVY, fontFamily: 'monospace', fontSize: 15 }}>{fmtArea(selArea)} {sym}</b></span>
          {rateN > 0 && <span style={{ color: '#64748B' }}>Total Amount: <b style={{ color: ORANGE, fontFamily: 'monospace', fontSize: 15 }}>{inrFmt(selAmount)}</b></span>}
        </div>
      </div>
      <ModalFooter onCancel={onCancel} onConfirm={() => onDone([...sel], dims, rate)} confirmLabel={`Select ${sel.size} slab${sel.size !== 1 ? 's' : ''}`} />
    </Overlay>
  )
}

// ════════════════════════════════════════════════════════════════════════════
// PURCHASE SHEET  — spreadsheet-like grid for recording purchase measurements
// Columns: No | Block No | Length | Width | Thickness | Pieces | Sqft/Area | Purchase Rate | Amount | Remarks
// ════════════════════════════════════════════════════════════════════════════
function PurchaseSheet({ sheet, onBack, onSaved }) {
  const meta = materialMeta(sheet.product)
  const [rows,       setRows]       = useState(() =>
    sheet.rows.length ? sheet.rows : [emptyPurchaseRow()])
  const [inputUnit,  setInputUnit]  = useState(sheet.inputUnit  || 'inch')
  const [outputUnit, setOutputUnit] = useState(sheet.outputUnit || 'feet')
  const [name,       setName]       = useState(sheet.name  || '')
  const [party,      setParty]      = useState(sheet.party || '')
  const [date,       setDate]       = useState(sheet.date  || todayISO())
  const [blockNo,    setBlockNo]    = useState(sheet.blockNo || sheet.rows?.find(r => r.blockNo)?.blockNo || '')
  const [thickness,  setThickness]  = useState(sheet.thickness || sheet.rows?.find(r => r.thickness)?.thickness || '')
  const [gstInput,   setGstInput]   = useState(sheet.gstAmount ?? '')
  const [partyPhone,   setPartyPhone]   = useState(normalizeMobile(sheet.partyPhone))
  const [partyAddress, setPartyAddress] = useState(sheet.partyAddress || '')
  const [partyCity,    setPartyCity]    = useState(sheet.partyCity    || '')
  const [loadingCharge,   setLoadingCharge]   = useState(sheet.loadingCharge ?? '')
  const [unloadingCharge, setUnloadingCharge] = useState(sheet.unloadingCharge ?? '')
  const [transportCharge, setTransportCharge] = useState(sheet.transportCharge ?? '')
  const [insuranceCharge, setInsuranceCharge] = useState(sheet.insuranceCharge ?? '')
  const [saving,     setSaving]     = useState(false)
  const [units,      setUnits]      = useState(() => allUnits())
  const [addUnitOpen, setAddUnitOpen] = useState(false)
  const sym = AREA_SYMBOL[outputUnit]

  function emptyPurchaseRow() {
    return { length: '', width: '', pieces: '', purchaseRate: '', remarks: '' }
  }

  const setCell = (i, field, val) =>
    setRows(rs => rs.map((r, idx) => idx === i ? { ...r, [field]: val } : r))

  // New row takes the rate of the last row that has one, so Amount fills in as soon as length & width are typed
  const addRow = () => setRows(rs => {
    const lastRate = [...rs].reverse().find(r => r.purchaseRate !== '' && r.purchaseRate != null)?.purchaseRate ?? ''
    return [...rs, { ...emptyPurchaseRow(), purchaseRate: lastRate }]
  })
  const removeRow = (i) => setRows(rs => rs.length > 1 ? rs.filter((_, idx) => idx !== i) : rs)
  const copyPrev  = () =>
    setRows(rs => rs.map((r, i) => {
      if (i === 0) return r
      const p = rs[i - 1]
      return { ...r,
        length: r.length === '' ? p.length : r.length,
        width:  r.width  === '' ? p.width  : r.width,
        pieces: r.pieces === '' ? p.pieces : r.pieces,
      }
    }))

  const total = useMemo(() => sumArea(rows, inputUnit, outputUnit), [rows, inputUnit, outputUnit])

  // per-row sqft and amount
  const rowCalc = useMemo(() => rows.map(r => {
    const area   = rowArea(r.length, r.width, inputUnit, outputUnit)
    const sqft   = fmtArea(area)
    const pieces = sheet.quantityOption !== false ? (parseFloat(r.pieces) || 1) : 1
    const rate   = parseFloat(r.purchaseRate) || 0
    const amount = +(Number(sqft) * pieces * rate).toFixed(2)
    return { area, sqft, amount }
  }), [rows, inputUnit, outputUnit])

  const grandTotal = rowCalc.reduce((a, r) => a + r.amount, 0)

  // Extra charges (entered manually)
  const gstAmount  = parseFloat(gstInput) || 0
  const loadingN   = parseFloat(loadingCharge)   || 0
  const unloadingN = parseFloat(unloadingCharge) || 0
  const transportN = parseFloat(transportCharge) || 0
  const insuranceN = parseFloat(insuranceCharge) || 0
  const finalTotal = +(grandTotal + gstAmount + loadingN + unloadingN + transportN + insuranceN).toFixed(2)

  const save = async () => {
    setSaving(true)
    const payload = {
      product: sheet.product, custom_type: sheet.custom_type || '',
      name: name.trim() || sheet.name || meta.label,
      party: party.trim() || sheet.party || '',
      date, sheetType: 'purchase',
      truckNumber: sheet.truckNumber || '',
      blockNo: blockNo.trim(), thickness: String(thickness).trim(),
      partyPhone: partyPhone.trim(), partyAddress: partyAddress.trim(), partyCity: partyCity.trim(),
      gstAmount: gstInput, loadingCharge, unloadingCharge, transportCharge, insuranceCharge, finalTotal,
      quantityOption: sheet.quantityOption !== false,
      imageDataUrl: sheet.imageDataUrl || '',
      inputUnit, outputUnit,
      // stamp block/thickness on each row so Sales sheets can still read them
      rows: rows.map(r => ({ ...r, blockNo: blockNo.trim(), thickness: String(thickness).trim() })),
      total,
    }
    saveSupplier({ name: party, phone: partyPhone, address: partyAddress, city: partyCity })
    try {
      if (sheet.id) await stoneApi.update(sheet.id, payload)
      else          await stoneApi.create(payload)
      onSaved()
    } catch (e) {
      window.alert(e.code === 'VERSION_CONFLICT' ? 'This sheet was changed on another device or browser. Go back, reopen it and apply your change again.' : e.message)
    } finally { setSaving(false) }
  }

  const downloadExcel = () => {
    const q = sheet.quantityOption !== false
    const header = ['No.', `Length (${unitLabel(inputUnit)})`, `Width (${unitLabel(inputUnit)})`, ...(q ? ['Pieces'] : []), `Area (${sym})`, 'Purchase Rate (₹)', 'Amount (₹)', 'Remarks']
    const body = rows.map((r, i) => [
      i + 1, r.length || '', r.width || '',
      ...(q ? [r.pieces || ''] : []), rowCalc[i].sqft,
      r.purchaseRate || '', rowCalc[i].amount, r.remarks || '',
    ])
    const pad = Array(q ? 4 : 3).fill('')
    const aoa = [
      [`${meta.label} — Purchase Sheet`], ['Supplier', party], ['Mobile', partyPhone], ['Address', [partyAddress, partyCity].filter(Boolean).join(', ')],
      ['Name', name], ['Date', fmtDate(date)],
      ['Block No', blockNo], ['Thickness', thickness], [],
      header, ...body, [],
      [...pad, 'Sub Total', '', grandTotal],
      [...pad, 'GST Amount', '', gstAmount],
      [...pad, 'Loading Charge', '', loadingN],
      [...pad, 'Unloading Charge', '', unloadingN],
      [...pad, 'Transportation', '', transportN],
      [...pad, 'Insurance', '', insuranceN],
      [...pad, 'Final Total', '', finalTotal],
    ]
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    ws['!cols'] = (q ? [6, 14, 14, 10, 14, 18, 16, 22] : [6, 14, 14, 14, 18, 16, 22]).map(w => ({ wch: w }))
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Purchase')
    XLSX.writeFile(wb, `purchase_${(name || 'sheet').replace(/[^\w-]+/g,'_')}.xlsx`)
  }

  return (
    <>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button onClick={onBack} style={btnGhost}><ArrowLeft size={15} /> Back</button>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#1E2D4A', display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShoppingCart size={18} color={ORANGE} />
              <meta.icon size={18} color={meta.color} />
              {sheet.imageDataUrl && <img src={sheet.imageDataUrl} alt={`${meta.label} image`} style={{ width: 34, height: 34, objectFit: 'cover', borderRadius: 7, border: '1px solid #E2E8F0' }} />}
              Purchase Sheet — {meta.label}
            </div>
            <div style={{ fontSize: 12, color: '#64748B' }}>{party || 'Supplier'} · {fmtDate(date)}</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button onClick={downloadExcel} style={btnGhost}><Download size={15} /> Download</button>
          <button onClick={save} disabled={saving} style={{ ...btnPrimary, opacity: saving ? .7 : 1 }}>
            <Save size={15} /> {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>

      {/* Sticky action bar — always reachable without scrolling to the bottom */}
      <div style={{ position: 'sticky', top: 0, zIndex: 20, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', padding: '10px 12px', marginBottom: 14, background: 'rgba(255,255,255,0.95)', backdropFilter: 'blur(6px)', border: '1px solid #EEF2F7', borderRadius: 10, boxShadow: '0 4px 14px rgba(30,45,74,.08)' }}>
        <button onClick={addRow}   style={btnTeal}><Plus size={15} /> Add Row</button>
        <button onClick={copyPrev} style={btnGhost}><Copy size={15} /> Copy Previous</button>
        <button onClick={downloadExcel} style={btnGhost}><Download size={15} /> Download Excel</button>
        <button onClick={save} disabled={saving} style={{ ...btnPrimary, marginLeft: 'auto', opacity: saving ? .7 : 1 }}>
          <Save size={15} /> {saving ? 'Saving…' : 'Save Sheet'}
        </button>
      </div>

      {/* Meta inputs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12, marginBottom: 14 }}>
        <div>
          <label style={lbl}>{meta.label} Name</label>
          <input style={inputStyle} value={name} onChange={e => setName(e.target.value)} placeholder={`e.g. Moon White`} />
        </div>
        <div>
          <label style={lbl}>Supplier / Party</label>
          <SupplierCombo
            value={party}
            onChange={setParty}
            onPick={s => { setPartyPhone(normalizeMobile(s.phone)); setPartyAddress(s.address || ''); setPartyCity(s.city || '') }}
            placeholder="Supplier name"
          />
        </div>
        <div>
          <label style={lbl}>Supplier Mobile</label>
          <input type="tel" inputMode="numeric" style={inputStyle} value={partyPhone} onChange={e => setPartyPhone(onlyMobile(e.target.value))} placeholder="10-digit mobile number" maxLength={10} />
        </div>
        <div>
          <label style={lbl}>Supplier Address</label>
          <input style={inputStyle} value={partyAddress} onChange={e => setPartyAddress(e.target.value)} placeholder="Address" />
        </div>
        <div>
          <label style={lbl}>City</label>
          <input style={inputStyle} value={partyCity} onChange={e => setPartyCity(e.target.value)} placeholder="City" />
        </div>
        <div>
          <label style={lbl}>Date</label>
          <input type="date" style={inputStyle} value={date} onChange={e => setDate(e.target.value)} />
        </div>
        <UnitSelect label="Input unit"  value={inputUnit}  onChange={setInputUnit}  accent={TEAL}   units={units} onAddUnit={() => setAddUnitOpen(true)} />
        <UnitSelect label="Output unit" value={outputUnit} onChange={setOutputUnit} accent={ORANGE} units={units} onAddUnit={() => setAddUnitOpen(true)} />
        <div>
          <label style={lbl}>Block Number</label>
          <input style={inputStyle} value={blockNo} onChange={e => setBlockNo(e.target.value)} placeholder="e.g. B-01" />
        </div>
        <div>
          <label style={lbl}>Thickness</label>
          <input style={inputStyle} value={thickness} onChange={e => setThickness(e.target.value)} placeholder="e.g. 18 mm" />
        </div>
      </div>

      {/* Spreadsheet grid */}
      <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 700 }}>
          <thead>
            <tr style={{ background: NAVY, color: '#fff' }}>
              <th style={{ ...th, width: 44 }}>No.</th>
              <th style={th}>Length<br /><small style={{ fontWeight: 400, opacity: .7 }}>({unitLabel(inputUnit)})</small></th>
              <th style={th}>Width<br /><small style={{ fontWeight: 400, opacity: .7 }}>({unitLabel(inputUnit)})</small></th>
              {sheet.quantityOption !== false && <th style={th}>Pieces</th>}
              <th style={{ ...th, background: '#1F3A64', color: '#fff' }}>Area<br /><small style={{ fontWeight: 400, opacity: .7 }}>({sym})</small></th>
              <th style={{ ...th, background: ORANGE, color: '#fff' }}>Rate (₹/{sym})</th>
              <th style={{ ...th, background: ORANGE, color: '#fff' }}>Amount (₹)</th>
              <th style={th}>Remarks</th>
              <th style={{ ...th, width: 36 }}></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const calc = rowCalc[i]
              return (
                <tr key={i} style={{ background: i % 2 === 0 ? '#fff' : '#FAFBFC', transition: 'background .1s' }}
                  onMouseEnter={e => e.currentTarget.style.background = '#FFF8F3'}
                  onMouseLeave={e => e.currentTarget.style.background = i % 2 === 0 ? '#fff' : '#FAFBFC'}
                >
                  <td style={{ ...td, fontWeight: 700, color: '#64748B', background: '#F8FAFC' }}>{i + 1}</td>
                  <td style={td}><input type="number" value={r.length || ''} onChange={e => setCell(i,'length',e.target.value)}  style={gridInput} placeholder="0" /></td>
                  <td style={td}><input type="number" value={r.width  || ''} onChange={e => setCell(i,'width', e.target.value)}  style={gridInput} placeholder="0" /></td>
                  {sheet.quantityOption !== false && <td style={td}><input type="number" value={r.pieces || ''} onChange={e => setCell(i,'pieces',e.target.value)}  style={gridInput} placeholder="1" min="1" /></td>}
                  <td style={{ ...td, fontFamily: 'monospace', fontWeight: 700, color: NAVY, background: '#F0F4FF' }}>
                    {calc.sqft || '—'}
                  </td>
                  <td style={{ ...td, background: '#FFF8F3' }}>
                    <input type="number" value={r.purchaseRate||''} onChange={e => setCell(i,'purchaseRate',e.target.value)} style={{ ...gridInput, color: ORANGE }} placeholder="0" />
                  </td>
                  <td style={{ ...td, fontFamily: 'monospace', fontWeight: 700, color: ORANGE, background: '#FFF8F3' }}>
                    {calc.amount > 0 ? inrFmt(calc.amount) : '—'}
                  </td>
                  <td style={td}><input value={r.remarks||''} onChange={e => setCell(i,'remarks',e.target.value)} style={gridInput} placeholder="Notes…" /></td>
                  <td style={{ ...td, padding: '6px 8px' }}>
                    <button onClick={() => removeRow(i)} title="Remove" style={{ border: 'none', background: 'none', color: '#CBD5E1', cursor: 'pointer', padding: 4 }}>
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr style={{ background: '#F8FAFC', borderTop: '2px solid #E2E8F0' }}>
              <td style={{ ...td, fontWeight: 800 }} colSpan={sheet.quantityOption !== false ? 4 : 3}>Total ({rows.length} rows)</td>
              <td style={{ ...td, fontWeight: 900, color: NAVY, fontFamily: 'monospace', background: '#F0F4FF' }}>{fmtArea(total)} {sym}</td>
              <td style={{ ...td, fontWeight: 800, background: '#FFF8F3' }}>Grand Total</td>
              <td style={{ ...td, fontWeight: 900, color: ORANGE, fontFamily: 'monospace', background: '#FFF8F3' }}>
                {grandTotal > 0 ? inrFmt(grandTotal) : '—'}
              </td>
              <td colSpan={2} style={td}></td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Extra charges — entered manually */}
      <div className="card" style={{ padding: 16, marginTop: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12 }}>
          <div>
            <label style={lbl}>GST Amount (₹)</label>
            <input type="number" min="0" style={inputStyle} value={gstInput} onChange={e => setGstInput(e.target.value)} placeholder="0" />
          </div>
          <div>
            <label style={lbl}>Loading Charge (₹)</label>
            <input type="number" min="0" style={inputStyle} value={loadingCharge} onChange={e => setLoadingCharge(e.target.value)} placeholder="0" />
          </div>
          <div>
            <label style={lbl}>Unloading Charge (₹)</label>
            <input type="number" min="0" style={inputStyle} value={unloadingCharge} onChange={e => setUnloadingCharge(e.target.value)} placeholder="0" />
          </div>
          <div>
            <label style={lbl}>Transportation (₹)</label>
            <input type="number" min="0" style={inputStyle} value={transportCharge} onChange={e => setTransportCharge(e.target.value)} placeholder="0" />
          </div>
          <div>
            <label style={lbl}>Insurance (₹)</label>
            <input type="number" min="0" style={inputStyle} value={insuranceCharge} onChange={e => setInsuranceCharge(e.target.value)} placeholder="0" />
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 24, flexWrap: 'wrap', marginTop: 14, fontSize: 13, color: '#64748B' }}>
          <span>Sub Total: <b style={{ color: NAVY }}>{inrFmt(grandTotal)}</b></span>
          <span>GST: <b style={{ color: NAVY }}>{inrFmt(gstAmount)}</b></span>
          <span>Final Total: <b style={{ color: ORANGE, fontSize: 15 }}>{inrFmt(finalTotal)}</b></span>
        </div>
      </div>

      {/* Action bar */}
      <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
        <button onClick={addRow}    style={btnTeal}><Plus size={15} /> Add Row</button>
        <button onClick={copyPrev}  style={btnGhost}><Copy size={15} /> Copy Previous</button>
        <button onClick={downloadExcel} style={btnGhost}><Download size={15} /> Download Excel</button>
        <button onClick={save} disabled={saving} style={{ ...btnPrimary, marginLeft: 'auto', opacity: saving ? .7 : 1 }}>
          <Save size={15} /> {saving ? 'Saving…' : 'Save Sheet'}
        </button>
      </div>

      {addUnitOpen && (
        <AddUnitModal onCancel={() => setAddUnitOpen(false)} onAdded={u => { setUnits(allUnits()); setAddUnitOpen(false); if (u?.key) setOutputUnit(u.key) }} />
      )}
    </>
  )
}

// ════════════════════════════════════════════════════════════════════════════
// SALES SHEET  — spreadsheet with pricing, sold-item marking
// Items can be loaded from existing purchase sheets OR entered manually.
// Sold items are struck through and locked.
// ════════════════════════════════════════════════════════════════════════════
function SalesSheet({ sheet, customer, onBack, onSaved }) {
  const meta = materialMeta(sheet.product)

  // Each row: { slabNo, length, width, salesRate, blockNo, thickness, remarks, srcSheetId?, srcRow? }
  // srcSheetId/srcRow link a row back to the purchased slab it was picked from.
  const [rows, setRows] = useState(() =>
    (sheet.rows || []).map(r => ({
      slabNo: slabNoOf(r),
      length: r.length || '', width: r.width || '', blockNo: r.blockNo || '',
      thickness: r.thickness || '', salesRate: r.salesRate || '', remarks: r.remarks || '',
      ...(r.srcSheetId ? { srcSheetId: r.srcSheetId, srcRow: r.srcRow } : {}),
    })))
  // GST is entered manually as an amount (same as Purchase side).
  // Very old sheets stored GST % per row — convert that to an amount once.
  const [gstAmount, setGstAmount] = useState(() => {
    if (sheet.gstAmount != null && sheet.gstAmount !== '') return String(sheet.gstAmount)
    const legacy = (sheet.rows || []).reduce((a, r) => {
      if (r.gstPct == null) return a
      const sqft = Number(fmtArea(rowArea(r.length, r.width, sheet.inputUnit || 'inch', sheet.outputUnit || 'feet')))
      return a + sqft * (parseFloat(r.salesRate) || 0) * (parseFloat(r.gstPct) || 0) / 100
    }, 0)
    return legacy ? String(+legacy.toFixed(2)) : ''
  })
  // Extra charges (manual amounts) — same as Purchase side
  const [loadingCharge,   setLoadingCharge]   = useState(sheet.loadingCharge   ?? '')
  const [unloadingCharge, setUnloadingCharge] = useState(sheet.unloadingCharge ?? '')
  const [transportCharge, setTransportCharge] = useState(sheet.transportCharge ?? '')
  const [insuranceCharge, setInsuranceCharge] = useState(sheet.insuranceCharge ?? '')
  const [inputUnit,  setInputUnit]  = useState(sheet.inputUnit  || 'inch')
  const [outputUnit, setOutputUnit] = useState(sheet.outputUnit || 'feet')
  const [saving,     setSaving]     = useState(false)
  const [units,      setUnits]      = useState(() => allUnits())
  const [addUnitOpen, setAddUnitOpen] = useState(false)
  const aLbl = areaLabel(outputUnit)

  // Stone name of each source block (shown in the block header)
  const blockInfo = useMemo(() => blockStoneNames(rows), [rows])

  const numOnly = (v) => v.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1')
  const setCell = (i, field, val) =>
    setRows(rs => rs.map((r, idx) => idx === i ? { ...r, [field]: val } : r))

  // Add a slab to a block (or to "Other slabs" when blockNo is '')
  const addRow = (blockNo = '') => setRows(rs => {
    const sample = rs.find(r => (r.blockNo || '') === blockNo) || {}
    return [...rs, { slabNo: '', length: '', width: '', salesRate: sample.salesRate || '', blockNo, thickness: sample.thickness || '', remarks: '' }]
  })
  const removeRow = (i) => setRows(rs => rs.filter((_, idx) => idx !== i))

  // Per-row calculations (area = length × width, no pieces)
  const rowCalc = useMemo(() => rows.map(r => {
    const sqft  = Number(fmtArea(rowArea(r.length, r.width, inputUnit, outputUnit)))
    const rate  = parseFloat(r.salesRate) || 0
    return { sqft, total: +(sqft * rate).toFixed(2) }
  }), [rows, inputUnit, outputUnit])

  const groups      = groupByBlock(rows)
  const sheetTotal  = +rowCalc.reduce((a, r) => a + r.sqft, 0).toFixed(2)
  const grandTotal  = +rowCalc.reduce((a, r) => a + r.total, 0).toFixed(2)   // sub total (before GST)
  const gstN        = parseFloat(gstAmount) || 0
  const loadingN    = parseFloat(loadingCharge)   || 0
  const unloadingN  = parseFloat(unloadingCharge) || 0
  const transportN  = parseFloat(transportCharge) || 0
  const insuranceN  = parseFloat(insuranceCharge) || 0
  const finalTotal  = +(grandTotal + gstN + loadingN + unloadingN + transportN + insuranceN).toFixed(2)

  const save = async () => {
    setSaving(true)
    const payload = {
      product: sheet.product, custom_type: sheet.custom_type || '',
      name: sheet.name || meta.label,
      party: customer.name,
      date: sheet.date || todayISO(),
      sheetType: 'sales',
      customerDetails: customer,
      gstPct: null, gstAmount: gstN, subTotal: grandTotal,
      loadingCharge, unloadingCharge, transportCharge, insuranceCharge, finalTotal,
      inputUnit, outputUnit, rows, total: sheetTotal,
    }
    try {
      // The server locks the purchased slabs this sale uses (a slab can be sold only once) and gives back removed ones.
      if (sheet.id) await stoneApi.update(sheet.id, payload)
      else          await stoneApi.create(payload)
    } catch (e) {
      setSaving(false)
      window.alert(e.code === 'VERSION_CONFLICT' ? 'This sheet was changed on another device or browser. Go back, reopen it and apply your change again.' : e.message)
      return
    }
    setSaving(false)
    onSaved()
  }

  const downloadExcel = () => {
    const header = ['No.', 'Slab No', `Length (${unitLabel(inputUnit)})`, `Width (${unitLabel(inputUnit)})`, `Area (${aLbl})`, 'Rate (₹)', 'Amount (₹)']
    const body = []
    groups.forEach(g => {
      body.push([g.blockNo ? `Block ${g.blockNo}` : 'Other slabs'])
      g.idxs.forEach((i, n) => {
        const r = rows[i], c = rowCalc[i]
        body.push([n + 1, r.slabNo ? `Slab ${r.slabNo}` : '', r.length || '', r.width || '', c.sqft, r.salesRate || '', c.total])
      })
      const gArea = +g.idxs.reduce((a, i) => a + rowCalc[i].sqft, 0).toFixed(2)
      const gAmt  = +g.idxs.reduce((a, i) => a + rowCalc[i].total, 0).toFixed(2)
      body.push(['', '', '', 'Block Total', gArea, '', gAmt], [])
    })
    const pad = Array(5).fill('')
    const aoa = [
      [`${meta.label} — Sales Sheet`],
      ['Customer', customer.name, '', 'Phone', customer.phone || ''],
      ['Address', [customer.address, customer.city].filter(Boolean).join(', ')],
      ['Date', fmtDate(sheet.date)], [],
      header, ...body,
      [...pad, `Total ${aLbl}`, sheetTotal],
      [...pad, 'Sub Total', grandTotal],
      [...pad, 'GST Amount', gstN],
      [...pad, 'Loading Charge', loadingN],
      [...pad, 'Unloading Charge', unloadingN],
      [...pad, 'Transportation', transportN],
      [...pad, 'Insurance', insuranceN],
      [...pad, 'Final Total', finalTotal],
    ]
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    ws['!cols'] = [8, 12, 14, 14, 14, 16, 16].map(w => ({ wch: w }))
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Sales')
    XLSX.writeFile(wb, `sales_${(customer.name || 'sheet').replace(/[^\w-]+/g,'_')}.xlsx`)
  }

  return (
    <>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button onClick={onBack} style={btnGhost}><ArrowLeft size={15} /> Back</button>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#1E2D4A', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Tag size={18} color={ORANGE} />
              <meta.icon size={18} color={meta.color} />
              Sales Sheet — {meta.label}
            </div>
            <div style={{ fontSize: 12, color: '#64748B', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <UserCircle size={13} /> {customer.name}
              {customer.phone && <><Phone size={11} /> {customer.phone}</>}
              {customer.city  && <><MapPin size={11} /> {customer.city}</>}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button onClick={downloadExcel} style={btnGhost}><Download size={15} /> Download</button>
          <button onClick={save} disabled={saving} style={{ ...btnPrimary, opacity: saving ? .7 : 1 }}>
            <Save size={15} /> {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>

      {/* Unit selectors */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
        <UnitSelect label="Input unit"  value={inputUnit}  onChange={setInputUnit}  accent={TEAL}   units={units} onAddUnit={() => setAddUnitOpen(true)} />
        <UnitSelect label="Output unit" value={outputUnit} onChange={setOutputUnit} accent={ORANGE} units={units} onAddUnit={() => setAddUnitOpen(true)} />
      </div>

      {rows.length === 0 && (
        <div className="card" style={{ padding: '30px 20px', textAlign: 'center', color: '#94A3B8', fontSize: 13 }}>
          No slabs yet. Click "Add Row" to add a slab.
        </div>
      )}

      {/* One card per block */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {groups.map(g => {
          return (
            <div key={g.blockNo || '__other'} className="card" style={{ padding: 0, overflow: 'hidden', borderRadius: 14, boxShadow: '0 6px 20px rgba(30,45,74,.08)' }}>
              <BlockHeader blockNo={g.blockNo} stone={blockInfo[g.blockNo]} count={g.idxs.length}>
                <button type="button" onClick={() => addRow(g.blockNo)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 9, border: `1.5px solid ${ORANGE}`, background: '#fff', color: ORANGE, fontSize: 12, fontWeight: 800, cursor: 'pointer' }}>
                  <Plus size={13} /> Add Slab
                </button>
              </BlockHeader>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, fontSize: 13, minWidth: 720 }}>
                  <thead>
                    <tr>
                      <ColHead label="No." width={56} />
                      <ColHead label="Slab No" width={120} />
                      <ColHead label="Length" sub={unitLabel(inputUnit)} theme={COL.length} />
                      <ColHead label="Width"  sub={unitLabel(inputUnit)} theme={COL.width} />
                      <ColHead label="Area"   sub={aLbl}                 theme={COL.area} />
                      <ColHead label="Rate"   sub={`₹ / ${aLbl}`}        theme={COL.rate} />
                      <ColHead label="Amount" sub="₹"                    theme={COL.amount} />
                      <ColHead label="" width={64} />
                    </tr>
                  </thead>
                  <tbody>
                    {g.idxs.map((i, n) => {
                      const r = rows[i], calc = rowCalc[i]
                      const cell = { padding: '13px 12px', textAlign: 'center', borderBottom: '1px solid #F1F5F9' }
                      return (
                        <tr key={i} style={{ transition: 'background .15s' }}
                          onMouseEnter={e => e.currentTarget.style.background = '#FFFAF6'}
                          onMouseLeave={e => e.currentTarget.style.background = ''}>
                          <td style={{ ...cell, fontWeight: 700, color: '#94A3B8' }}>{n + 1}</td>
                          <td style={cell}>
                            {r.srcSheetId
                              ? <span style={{ display: 'inline-block', padding: '7px 14px', borderRadius: 20, background: '#F1F5F9', color: '#1E293B', border: '1px solid #E2E8F0', fontWeight: 800, fontSize: 13 }}>Slab {r.slabNo || '—'}</span>
                              : <CellInput width={90} value={r.slabNo || ''} inputMode="numeric" placeholder="No."
                                  onChange={e => setCell(i, 'slabNo', e.target.value.replace(/\D/g, ''))} ariaLabel={`Slab number for row ${n + 1}`} />}
                          </td>
                          <td style={cell}>
                            <CellInput theme={COL.length} value={r.length || ''} suffix={unitShort(inputUnit)} onChange={e => setCell(i, 'length', numOnly(e.target.value))} ariaLabel={`Length for slab ${r.slabNo || n + 1}`} />
                          </td>
                          <td style={cell}>
                            <CellInput theme={COL.width} value={r.width || ''} suffix={unitShort(inputUnit)} onChange={e => setCell(i, 'width', numOnly(e.target.value))} ariaLabel={`Width for slab ${r.slabNo || n + 1}`} />
                          </td>
                          <td style={cell}>
                            <Chip theme={COL.area}>{calc.sqft > 0 ? fmtArea(calc.sqft) : '—'}</Chip>
                          </td>
                          <td style={cell}>
                            <CellInput theme={COL.rate} value={r.salesRate || ''} prefix="₹" onChange={e => setCell(i, 'salesRate', numOnly(e.target.value))} ariaLabel={`Rate for slab ${r.slabNo || n + 1}`} />
                          </td>
                          <td style={cell}>
                            <Chip theme={calc.total > 0 ? COL.amount : COL.length} strong>{calc.total > 0 ? inrFmt(calc.total) : '—'}</Chip>
                          </td>
                          <td style={cell}>
                            <button type="button" title="Delete slab" aria-label={`Delete slab ${r.slabNo || n + 1}`} onClick={() => removeRow(i)}
                              onMouseEnter={e => { e.currentTarget.style.background = '#FEE2E2' }}
                              onMouseLeave={e => { e.currentTarget.style.background = '#FEF2F2' }}
                              style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', background: '#FEF2F2', color: RED, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', transition: 'background .15s' }}>
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )
        })}
      </div>



      {/* GST + extra charges (manual) and bill summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(280px,360px)', gap: 14, marginTop: 14, alignItems: 'start' }}>
        <div className="card" style={{ padding: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12 }}>
          {[
            ['GST Amount (₹)', gstAmount, setGstAmount],
            ['Loading Charge (₹)', loadingCharge, setLoadingCharge],
            ['Unloading Charge (₹)', unloadingCharge, setUnloadingCharge],
            ['Transportation (₹)', transportCharge, setTransportCharge],
            ['Insurance (₹)', insuranceCharge, setInsuranceCharge],
          ].map(([label, val, set]) => (
            <div key={label}>
              <label style={lbl}>{label}</label>
              <input type="text" inputMode="decimal" style={inputStyle} value={val} onChange={e => set(numOnly(e.target.value))} placeholder="0" aria-label={label} />
            </div>
          ))}
        </div>
        <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: NAVY, marginBottom: 2 }}>Bill Summary</div>
          {[
            ['Customer', customer.name],
            ['Sub Total', inrFmt(grandTotal)],
            ['GST Amount', inrFmt(gstN)],
            ['Loading Charge', inrFmt(loadingN)],
            ['Unloading Charge', inrFmt(unloadingN)],
            ['Transportation', inrFmt(transportN)],
            ['Insurance', inrFmt(insuranceN)],
          ].map(([k, v]) => (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <span style={{ color: '#64748B' }}>{k}</span>
              <b style={{ color: NAVY, fontFamily: k === 'Customer' ? 'inherit' : 'monospace' }}>{v}</b>
            </div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: `2px solid ${ORANGE}`, paddingTop: 10, marginTop: 4 }}>
            <b style={{ color: NAVY, fontSize: 14 }}>Final Total</b>
            <b style={{ color: ORANGE, fontSize: 17, fontFamily: 'monospace' }}>{inrFmt(finalTotal)}</b>
          </div>
        </div>
      </div>

      {/* Bottom actions */}
      <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
        <button onClick={() => addRow('')} style={btnTeal}><Plus size={15} /> Add Row</button>
        <button onClick={downloadExcel} style={btnGhost}><Download size={15} /> Download Excel</button>
        <button onClick={save} disabled={saving} style={{ ...btnPrimary, marginLeft: 'auto', opacity: saving ? .7 : 1 }}>
          <Save size={15} /> {saving ? 'Saving…' : 'Save Sheet'}
        </button>
      </div>

      {addUnitOpen && (
        <AddUnitModal onCancel={() => setAddUnitOpen(false)} onAdded={u => { setUnits(allUnits()); setAddUnitOpen(false); if (u?.key) setOutputUnit(u.key) }} />
      )}
    </>
  )
}

// ════════════════════════════════════════════════════════════════════════════
// SALES BILL VIEW — read-only view of a saved sales sheet (grouped by block)
// ════════════════════════════════════════════════════════════════════════════
function SalesBillView({ sheet, onBack, onDoc }) {
  // Staff assigned to handle this sale (saved on the sheet)
  const [assigned, setAssigned]   = useState(() => stoneApi.get(sheet.id)?.assignedStaff || sheet.assignedStaff || null)
  const [staffOpen, setStaffOpen] = useState(false)
  const saveAssignment = async (staff) => {
    const value = staff ? { id: staff._id || staff.id, name: staff.name, mobile: staff.mobile || '', role: staff.role_access || staff.designation || staff.role || '', assignedAt: new Date().toISOString() } : null
    if (sheet.id) {
      try { await stoneApi.update(sheet.id, { assignedStaff: value }) }
      catch (e) { window.alert(e.message); return }
    }
    setAssigned(value)
    setStaffOpen(false)
  }
  const meta = materialMeta(sheet.product)
  const inU  = sheet.inputUnit  || 'inch'
  const outU = sheet.outputUnit || 'feet'
  const aLbl = areaLabel(outU)
  const cust = sheet.customerDetails || { name: sheet.party }
  const rows = sheet.rows || []

  const lines = rows.map(r => {
    const area = Number(fmtArea(rowArea(r.length, r.width, inU, outU)))
    const rate = parseFloat(r.salesRate) || 0
    return { r, area, rate, amount: +(area * rate).toFixed(2) }
  })
  const groups   = groupByBlock(rows)
  const subTotal = +lines.reduce((a, l) => a + l.amount, 0).toFixed(2)
  // GST is a saved amount; very old sheets had a % per row
  const legacyPct = rows.find(r => r.gstPct != null)?.gstPct
  const gstAmt   = (sheet.gstAmount != null && sheet.gstAmount !== '')
    ? (parseFloat(sheet.gstAmount) || 0)
    : +(subTotal * (Number(sheet.gstPct ?? legacyPct) || 0) / 100).toFixed(2)
  const loading   = parseFloat(sheet.loadingCharge)   || 0
  const unloading = parseFloat(sheet.unloadingCharge) || 0
  const transport = parseFloat(sheet.transportCharge) || 0
  const insurance = parseFloat(sheet.insuranceCharge) || 0
  const final     = +(subTotal + gstAmt + loading + unloading + transport + insurance).toFixed(2)
  const stoneNames = blockStoneNames(rows)

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button onClick={onBack} style={btnGhost}><ArrowLeft size={15} /> Go back</button>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#1E2D4A', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Tag size={18} color={ORANGE} /> <meta.icon size={18} color={meta.color} /> Sales Bill — {cust.name || sheet.party}
            </div>
            <div style={{ fontSize: 12, color: '#64748B' }}>{sheetLabel(sheet)} · {fmtDate(sheet.date)}</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          {assigned ? (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '5px 6px 5px 10px', borderRadius: 10, background: '#ECFDF5', border: '1px solid #A7F3D0' }}>
              <div style={{ width: 26, height: 26, borderRadius: '50%', background: GREEN, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800 }}>
                {(assigned.name || '?').charAt(0).toUpperCase()}
              </div>
              <div style={{ lineHeight: 1.15 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#047857', textTransform: 'uppercase', letterSpacing: '.05em' }}>Assigned to</div>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#064E3B' }}>{assigned.name}</div>
              </div>
              <button type="button" onClick={() => setStaffOpen(true)} style={{ ...btnGhost, padding: '5px 9px', fontSize: 11 }}>Change</button>
            </div>
          ) : (
            <button type="button" onClick={() => setStaffOpen(true)} style={{ ...btnGhost, background: '#fff', color: NAVY }}>
              <UserPlus size={15} /> Assign Staff
            </button>
          )}
          <button onClick={() => onDoc('quotation')} style={btnPrimary}><FileText size={15} /> Quotation</button>
          <button onClick={() => onDoc('invoice')}   style={btnTeal}><ReceiptText size={15} /> Invoice</button>
        </div>
      </div>

      {staffOpen && (
        <AssignStaffModal
          current={assigned}
          onCancel={() => setStaffOpen(false)}
          onAssign={saveAssignment}
        />
      )}

      {/* Customer */}
      <div className="card" style={{ padding: 16, marginBottom: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12 }}>
        {[
          [<UserCircle size={14} />, 'Customer', cust.name || '—'],
          [<Phone size={14} />,      'Phone',    cust.phone || '—'],
          [<MapPin size={14} />,     'Address',  [cust.address, cust.city].filter(Boolean).join(', ') || '—'],
          [<Calendar size={14} />,   'Date',     fmtDate(sheet.date)],
        ].map(([icon, k, v]) => (
          <div key={k} style={{ display: 'flex', gap: 10, padding: '10px 12px', background: '#F8FAFC', borderRadius: 9 }}>
            <span style={{ color: ORANGE, marginTop: 2 }}>{icon}</span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#64748B' }}>{k}</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: NAVY, wordBreak: 'break-word' }}>{v}</div>
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(260px,320px)', gap: 14, alignItems: 'start' }}>
        {/* Slabs sold — one card per block */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {groups.length === 0 && <div className="card" style={{ padding: 24, textAlign: 'center', color: '#94A3B8' }}>No items.</div>}
          {groups.map(g => {
            const cell = { padding: '13px 12px', textAlign: 'center', borderBottom: '1px solid #F1F5F9' }
            const us = unitShort(inU)
            return (
              <div key={g.blockNo || '__other'} className="card" style={{ padding: 0, overflow: 'hidden', borderRadius: 14, boxShadow: '0 6px 20px rgba(30,45,74,.08)' }}>
                <BlockHeader blockNo={g.blockNo} stone={stoneNames[g.blockNo]} count={g.idxs.length} />
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, fontSize: 13, minWidth: 600 }}>
                    <thead>
                      <tr>
                        <ColHead label="No." width={56} />
                        <ColHead label="Slab No" width={110} />
                        <ColHead label="Length" sub={unitLabel(inU)} theme={COL.length} />
                        <ColHead label="Width"  sub={unitLabel(inU)} theme={COL.width} />
                        <ColHead label="Area"   sub={aLbl}           theme={COL.area} />
                        <ColHead label="Rate"   sub={`₹ / ${aLbl}`}  theme={COL.rate} />
                        <ColHead label="Amount" sub="₹"              theme={COL.amount} />
                      </tr>
                    </thead>
                    <tbody>
                      {g.idxs.map((i, n) => {
                        const l = lines[i]
                        return (
                          <tr key={i} style={{ background: n % 2 ? '#FCFDFE' : '#fff' }}>
                            <td style={{ ...cell, fontWeight: 700, color: '#94A3B8' }}>{n + 1}</td>
                            <td style={cell}>
                              <span style={{ display: 'inline-block', padding: '7px 14px', borderRadius: 20, background: '#F1F5F9', color: '#1E293B', border: '1px solid #E2E8F0', fontWeight: 800, fontSize: 13 }}>
                                {slabNoOf(l.r) ? `Slab ${slabNoOf(l.r)}` : '—'}
                              </span>
                            </td>
                            <td style={cell}><Chip theme={COL.length}>{l.r.length ? `${l.r.length} ${us}` : '—'}</Chip></td>
                            <td style={cell}><Chip theme={COL.width}>{l.r.width ? `${l.r.width} ${us}` : '—'}</Chip></td>
                            <td style={cell}><Chip theme={COL.area}>{fmtArea(l.area)}</Chip></td>
                            <td style={cell}><Chip theme={COL.rate}>{l.rate ? inrFmt(l.rate) : '—'}</Chip></td>
                            <td style={cell}><Chip theme={COL.amount} strong>{l.amount ? inrFmt(l.amount) : '—'}</Chip></td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          })}
          {/* Block-wise summary: Block · Slabs · Sq.Ft × Rate = Amount */}
          <div style={{ marginTop: -14 }}>
            <BlockSummaryTable groups={groups} lines={lines} aLbl={aLbl} names={stoneNames} />
          </div>
        </div>

        {/* Bill summary */}
        <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: NAVY, marginBottom: 2 }}>Bill Summary</div>
          {[
            ['Sub Total', inrFmt(subTotal)],
            ['GST Amount', inrFmt(gstAmt)],
            ['Loading Charge', inrFmt(loading)],
            ['Unloading Charge', inrFmt(unloading)],
            ['Transportation', inrFmt(transport)],
            ['Insurance', inrFmt(insurance)],
          ].map(([k, v]) => (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <span style={{ color: '#64748B' }}>{k}</span>
              <b style={{ color: NAVY, fontFamily: 'monospace' }}>{v}</b>
            </div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: `2px solid ${ORANGE}`, paddingTop: 10, marginTop: 4 }}>
            <b style={{ color: NAVY, fontSize: 14 }}>Final Total</b>
            <b style={{ color: ORANGE, fontSize: 17, fontFamily: 'monospace' }}>{inrFmt(final)}</b>
          </div>
        </div>
      </div>
    </>
  )
}

// Group sales rows by block number, keeping the order blocks first appear in.
// Rows without a block (added manually) go to a final "Other slabs" group.
function groupByBlock(rows) {
  const map = new Map()
  rows.forEach((r, i) => {
    const key = (r.blockNo || '').trim()
    if (!map.has(key)) map.set(key, { blockNo: key, idxs: [] })
    map.get(key).idxs.push(i)
  })
  const groups = [...map.values()]
  return [...groups.filter(g => g.blockNo), ...groups.filter(g => !g.blockNo)]
}
// ════════════════════════════════════════════════════════════════════════════
// ASSIGN STAFF MODAL — pick one staff member (from Staff Management) for a sale
// ════════════════════════════════════════════════════════════════════════════
function AssignStaffModal({ current, onCancel, onAssign }) {
  const [staff, setStaff]     = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState('')
  const [search, setSearch]   = useState('')
  const [picked, setPicked]   = useState(current?.id || null)

  useEffect(() => {
    let alive = true
    staffManagementApi.list({ limit: 500 })
      .then(res => {
        const all = res?.data?.staff || res?.staff || []
        if (alive) setStaff(Array.isArray(all) ? all : [])
      })
      .catch(() => { if (alive) setError('Could not load staff. Please try again.') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [])

  const q = search.trim().toLowerCase()
  const list = staff
    .filter(s => s.is_active !== false)
    .filter(s => !q || [s.name, s.mobile, s.role_access, s.designation].some(v => (v || '').toLowerCase().includes(q)))
  const chosen = staff.find(s => (s._id || s.id) === picked)

  return (
    <Overlay onClose={onCancel} maxWidth={520}>
      <ModalHeader icon={<UserPlus size={20} color={ORANGE} />} bg="#FFF3EC" title="Assign Staff" sub="Select a staff member to handle this sale" onClose={onCancel} />
      <div style={{ padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ position: 'relative' }}>
          <Search size={15} color="#94A3B8" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
          <input style={{ ...inputStyle, paddingLeft: 34, background: '#fff' }} value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search by name, mobile or role…" aria-label="Search staff" autoFocus />
        </div>

        <div style={{ maxHeight: 320, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }} role="listbox" aria-label="Staff list">
          {loading && <div style={{ padding: 24, textAlign: 'center', color: '#94A3B8', fontSize: 13 }}>Loading staff…</div>}
          {!loading && error && <ErrMsg>{error}</ErrMsg>}
          {!loading && !error && list.length === 0 && (
            <div style={{ padding: 24, textAlign: 'center', color: '#94A3B8', fontSize: 13 }}>
              {staff.length === 0 ? 'No staff yet. Add staff in Staff Management first.' : 'No staff match your search.'}
            </div>
          )}
          {!loading && list.map(s => {
            const id = s._id || s.id
            const on = picked === id
            const role = s.role_access || s.designation || s.role || ''
            return (
              <button key={id} type="button" role="option" aria-selected={on} onClick={() => setPicked(id)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 11, cursor: 'pointer', textAlign: 'left',
                  border: `2px solid ${on ? ORANGE : '#EEF2F7'}`, background: on ? '#FFF3EC' : '#fff', transition: 'all .15s',
                }}>
                <div style={{ width: 38, height: 38, borderRadius: '50%', background: on ? ORANGE : '#F5F5F4', color: on ? '#fff' : GRAPHITE, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 15, flexShrink: 0 }}>
                  {(s.name || '?').charAt(0).toUpperCase()}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: NAVY }}>{s.name}</div>
                  <div style={{ fontSize: 12, color: '#64748B', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    {s.mobile && <span><Phone size={11} style={{ verticalAlign: 'middle' }} /> {s.mobile}</span>}
                    {role && <span style={{ padding: '0 8px', borderRadius: 20, background: '#F5F5F4', fontWeight: 700 }}>{role}</span>}
                  </div>
                </div>
                {on && <CheckCircle size={18} color={ORANGE} />}
              </button>
            )
          })}
        </div>
      </div>
      <div style={{ padding: '14px 20px 18px', borderTop: '1px solid #E8EDF3', display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div>
          {current && (
            <button type="button" onClick={() => onAssign(null)} style={{ ...btnGhost, color: RED }}>
              <X size={14} /> Remove assignment
            </button>
          )}
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" onClick={onCancel} style={btnGhost}>Cancel</button>
          <button type="button" onClick={() => chosen && onAssign(chosen)} disabled={!chosen} style={{ ...btnPrimary, opacity: chosen ? 1 : .6, cursor: chosen ? 'pointer' : 'not-allowed' }}>
            <CheckCircle size={15} /> Assign{chosen ? ` ${chosen.name}` : ''}
          </button>
        </div>
      </div>
    </Overlay>
  )
}

// Short unit text shown inside input boxes
const UNIT_SHORT = { inch: 'in', feet: 'ft', meter: 'm', metre: 'm', cm: 'cm', mm: 'mm', yard: 'yd' }
const unitShort = (u) => UNIT_SHORT[u] || unitLabel(u)

// Compact, rounded number box with an optional prefix (₹) / suffix (in) and an orange focus ring
// `theme` (from COL) tints the box to match its column colour.
function CellInput({ value, onChange, prefix, suffix, ariaLabel, theme, color, width = 132, placeholder = '0', inputMode = 'decimal' }) {
  const [focus, setFocus] = useState(false)
  const fg = color || theme?.fg || NAVY
  const ring = ORANGE
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', gap: 4, width, height: 40, padding: '0 12px', boxSizing: 'border-box',
      borderRadius: 10, border: `1.5px solid ${focus ? ring : (theme?.bd || '#E2E8F0')}`, background: focus ? '#fff' : (theme?.bg || '#F8FAFC'),
      boxShadow: focus ? `0 0 0 3px ${ring}26` : 'none', transition: 'all .15s',
    }}>
      {prefix && <span style={{ color: fg, opacity: .6, fontSize: 12, fontWeight: 800 }}>{prefix}</span>}
      <input type="text" inputMode={inputMode} autoComplete="off" value={value} placeholder={placeholder} aria-label={ariaLabel}
        onChange={onChange} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
        style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', textAlign: 'center', fontSize: 14, fontWeight: 800, color: fg }} />
      {suffix && <span style={{ color: fg, opacity: .6, fontSize: 11, fontWeight: 800 }}>{suffix}</span>}
    </div>
  )
}

// Colour theme per column so Length / Width / Area / Rate / Amount are easy to tell apart
// Stone look: graphite + orange, with emerald for area (no blue)
const GRAPHITE    = '#57534E'
const GRAPHITE_BG = '#FFFFFF'   // clean white header with an orange accent
const COL = {
  length: { fg: '#44403C', bg: '#F5F5F4', bd: '#E7E5E4', dot: '#78716C' },
  width:  { fg: '#44403C', bg: '#F5F5F4', bd: '#E7E5E4', dot: '#78716C' },
  area:   { fg: '#047857', bg: '#ECFDF5', bd: '#A7F3D0', dot: '#10B981' },
  rate:   { fg: '#C2410C', bg: '#FFF7ED', bd: '#FED7AA', dot: ORANGE },
  amount: { fg: '#fff',    bg: 'linear-gradient(135deg,#F26522,#FF8A4C)', bd: 'transparent', dot: ORANGE, solid: true },
}
// Small coloured value chip
function Chip({ theme, children, mono = true, strong = false }) {
  return (
    <span style={{
      display: 'inline-block', minWidth: 88, padding: '8px 16px', borderRadius: 22, boxSizing: 'border-box',
      background: theme.bg, color: theme.fg, border: `1px solid ${theme.bd}`,
      boxShadow: theme.solid ? '0 3px 10px rgba(242,101,34,.25)' : 'none',
      fontFamily: mono ? 'monospace' : 'inherit', fontWeight: strong ? 900 : 700, fontSize: strong ? 15 : 14,
    }}>{children}</span>
  )
}
// Column header with a coloured dot + unit underneath
function ColHead({ label, sub, theme, width }) {
  return (
    <th style={{ padding: '11px 12px', textAlign: 'center', background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', ...(width ? { width } : {}) }}>
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 800, letterSpacing: '.05em', textTransform: 'uppercase', color: theme ? (theme.solid ? ORANGE : theme.fg) : '#64748B' }}>
        {theme && <span style={{ width: 7, height: 7, borderRadius: '50%', background: theme.dot }} />}
        {label}
      </div>
      {sub && <div style={{ fontSize: 10, fontWeight: 600, color: '#94A3B8', marginTop: 2 }}>{sub}</div>}
    </th>
  )
}
// Header bar of a block card: Block no · stone name · slab count
// Everything on ONE line: [icon] Block B-05 | 💎 Granite · white tiles | 1 slab
function BlockHeader({ blockNo, stone, count, children }) {
  const sep = <span aria-hidden="true" style={{ width: 1, height: 20, background: '#E2E8F0', flexShrink: 0 }} />
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
      padding: '12px 18px', background: GRAPHITE_BG, borderBottom: '1px solid #EEF2F7',
      boxShadow: `inset 4px 0 0 ${ORANGE}`,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flexWrap: 'wrap' }}>
        <div style={{ width: 34, height: 34, borderRadius: 9, background: '#FFF3EC', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Box size={18} color={ORANGE} />
        </div>
        <span style={{ fontSize: 16, fontWeight: 900, color: NAVY, whiteSpace: 'nowrap' }}>{blockNo ? `Block ${blockNo}` : 'Other slabs'}</span>
        {stone && <>{sep}
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}>
            <Gem size={14} color={ORANGE} /> {stone}
          </span>
        </>}
        {sep}
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 11px', borderRadius: 20, background: '#F1F5F9', color: '#334155', fontSize: 12, fontWeight: 800, whiteSpace: 'nowrap' }}>
          <Layers size={12} /> {count} slab{count !== 1 ? 's' : ''}
        </span>
      </div>
      {children}
    </div>
  )
}
// Stone name ("Granite · Alaska White") for each block, from the purchase sheet the slabs came from
function blockStoneNames(rows) {
  const info = {}
  rows.forEach(r => {
    const k = (r.blockNo || '').trim()
    if (!k || info[k] || !r.srcSheetId) return
    const src = stoneApi.get(r.srcSheetId)
    if (src) info[k] = [sheetLabel(src), src.name].filter(Boolean).join(' · ')
  })
  return info
}

// Block-wise summary under the block cards: Block · Slabs · Sq.Ft × Rate = Amount
// `lines[i]` must have { area, amount, rate } for row i.
// `names` maps block no → tiles/stone name (e.g. "Granite · white tiles").
function BlockSummaryTable({ groups, lines, aLbl, names = {} }) {
  if (!groups.length) return null
  const data = groups.map(g => {
    const area   = +g.idxs.reduce((a, i) => a + lines[i].area, 0).toFixed(2)
    const amount = +g.idxs.reduce((a, i) => a + lines[i].amount, 0).toFixed(2)
    const rates  = [...new Set(g.idxs.map(i => lines[i].rate).filter(r => r > 0))]
    // One rate for the block → show it; mixed rates → show the average (amount ÷ area)
    const rate   = rates.length === 1 ? rates[0] : (area > 0 ? +(amount / area).toFixed(2) : 0)
    return { label: g.blockNo ? `Block ${g.blockNo}` : 'Other slabs', stone: names[g.blockNo] || '', slabs: g.idxs.length, area, rate, mixed: rates.length > 1, amount }
  })
  const tot = data.reduce((a, d) => ({ slabs: a.slabs + d.slabs, area: a.area + d.area, amount: a.amount + d.amount }), { slabs: 0, area: 0, amount: 0 })
  const cell = { padding: '13px 12px', textAlign: 'center', borderBottom: '1px solid #F1F5F9' }
  const foot = { ...cell, background: '#F8FAFC', borderTop: `2px solid ${ORANGE}`, borderBottom: 'none', fontWeight: 900 }

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden', marginTop: 14, borderRadius: 14, boxShadow: '0 6px 20px rgba(30,45,74,.08)' }}>
      <div style={{ padding: '12px 18px', display: 'flex', alignItems: 'center', gap: 10, background: GRAPHITE_BG, borderBottom: '1px solid #EEF2F7', boxShadow: `inset 4px 0 0 ${ORANGE}` }}>
        <div style={{ width: 34, height: 34, borderRadius: 9, background: '#FFF3EC', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Layers size={17} color={ORANGE} />
        </div>
        <div style={{ fontSize: 16, fontWeight: 900, color: NAVY }}>Block Summary</div>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, fontSize: 13, minWidth: 620 }}>
          <thead>
            <tr>
              <th style={{ padding: '11px 14px', textAlign: 'left', background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', fontSize: 11, fontWeight: 800, letterSpacing: '.05em', textTransform: 'uppercase', color: '#64748B' }}>Block / Tiles</th>
              <ColHead label="Total Slabs" />
              <ColHead label={aLbl} theme={COL.area} />
              <ColHead label="" width={30} />
              <ColHead label="Rate" sub={`₹ / ${aLbl}`} theme={COL.rate} />
              <ColHead label="Amount" sub="₹" theme={COL.amount} />
            </tr>
          </thead>
          <tbody>
            {data.map((d, n) => (
              <tr key={d.label} style={{ background: n % 2 ? '#FCFDFE' : '#fff' }}>
                <td style={{ ...cell, textAlign: 'left', paddingLeft: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 30, height: 30, borderRadius: 8, background: '#FFF3EC', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Box size={15} color={ORANGE} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 900, color: NAVY }}>{d.label}</div>
                      {d.stone && <div style={{ fontSize: 12, color: '#64748B', marginTop: 1 }}>{d.stone}</div>}
                    </div>
                  </div>
                </td>
                <td style={cell}>
                  <span style={{ display: 'inline-block', minWidth: 34, padding: '6px 12px', borderRadius: 20, background: '#F1F5F9', color: '#1E293B', border: '1px solid #E2E8F0', fontWeight: 800, fontSize: 13 }}>{d.slabs}</span>
                </td>
                <td style={cell}><Chip theme={COL.area}>{fmtArea(d.area)}</Chip></td>
                <td style={{ ...cell, color: '#94A3B8', fontWeight: 800 }}>×</td>
                <td style={cell}>
                  <Chip theme={COL.rate}>{d.rate > 0 ? inrFmt(d.rate) : '—'}</Chip>
                  {d.mixed && <div style={{ fontSize: 10, color: '#94A3B8', marginTop: 3 }}>avg. (mixed rates)</div>}
                </td>
                <td style={cell}><Chip theme={COL.amount} strong>{inrFmt(d.amount)}</Chip></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td style={{ ...foot, textAlign: 'left', paddingLeft: 14, color: NAVY }}>Total ({data.length} block{data.length !== 1 ? 's' : ''})</td>
              <td style={{ ...foot, color: NAVY }}>{tot.slabs}</td>
              <td style={{ ...foot, fontFamily: 'monospace', color: NAVY }}>{fmtArea(tot.area)} {aLbl}</td>
              <td style={foot}></td>
              <td style={foot}></td>
              <td style={{ ...foot, fontFamily: 'monospace', color: ORANGE, fontSize: 15 }}>{inrFmt(+tot.amount.toFixed(2))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}

// Slab label for a sales row: saved slab no, else the purchase slab position
const slabNoOf = (r) => r.slabNo || (r.srcRow != null ? String(r.srcRow + 1) : '')
// Area label: "Sq.Ft" for feet, otherwise the unit symbol
const areaLabel = (outU) => (outU || 'feet') === 'feet' ? 'Sq.Ft' : AREA_SYMBOL[outU]

// ════════════════════════════════════════════════════════════════════════════
// SHEET VIEW  — read-only excel-like view with selection + pricing panel
// ════════════════════════════════════════════════════════════════════════════
function SheetView({ sheet, onBack }) {
  const meta = materialMeta(sheet.product)
  const sym  = AREA_SYMBOL[sheet.outputUnit]
  const [docKind, setDocKind] = useState(null)
  const erp = useErp()

  const sheetId = sheet.id || ('view_' + (sheet.name || 'new'))
  const savedSel = erp.getStoneSelections(sheetId)
  const [selectedRowIndices, setSelectedRowIndices] = useState(() =>
    new Set(Array.isArray(savedSel?.selectedRowIndices) ? savedSel.selectedRowIndices : [])
  )
  const [rate,   setRate]   = useState(savedSel?.rate != null ? String(savedSel.rate || '') : '')
  const [gstPct, setGstPct] = useState(savedSel?.gstPct ?? 18)

  const soldSet = getSoldSet(sheetId)

  const rowData = sheet.rows.map((r, i) => ({
    no: i + 1,
    length: r.length, width: r.width,
    blockNo: r.blockNo || '',
    total: fmtArea(rowArea(r.length, r.width, sheet.inputUnit, sheet.outputUnit)),
    sold: soldSet.has(i),
  }))

  const calculated = useMemo(() => {
    const rateN = parseFloat(rate) || 0
    const rowDetails = sheet.rows.map((r, i) => {
      const area = rowArea(r.length, r.width, sheet.inputUnit, sheet.outputUnit)
      const selected = selectedRowIndices.has(i)
      const qty = Number(fmtArea(area))
      const lineAmount = +(qty * rateN).toFixed(2)
      const gstAmt = +(lineAmount * (Number(gstPct) || 0) / 100).toFixed(2)
      return { index: i, length: r.length, width: r.width, area, selected, qty, lineAmount, gstAmt, lineTotal: +(lineAmount + gstAmt).toFixed(2) }
    })
    const selRows = rowDetails.filter(r => r.selected)
    const selectedArea = selRows.reduce((a, r) => a + r.area, 0)
    const selectedAreaFmt = Number(fmtArea(selectedArea)) || 0
    const subtotal = +(selectedAreaFmt * rateN).toFixed(2)
    const gstAmt   = +(subtotal * (Number(gstPct) || 0) / 100).toFixed(2)
    const grandTotal = +(subtotal + gstAmt).toFixed(2)
    return { rowDetails, selectedArea, selectedAreaFmt, subtotal, gstAmt, grandTotal, selectedCount: selRows.length }
  }, [sheet.rows, sheet.inputUnit, sheet.outputUnit, selectedRowIndices, rate, gstPct])

  useEffect(() => {
    erp.setStoneSelectionsForSheet(sheetId, {
      selectedRowIndices: Array.from(selectedRowIndices),
      rate: Number(rate) || 0, gstPct: Number(gstPct) || 0,
      calculatedPrices: {
        subtotal: calculated.subtotal, gstAmt: calculated.gstAmt,
        grandTotal: calculated.grandTotal, selectedArea: calculated.selectedAreaFmt,
        selectedCount: calculated.selectedCount,
      },
    })
  }, [selectedRowIndices, rate, gstPct, calculated, sheetId, erp])

  const toggleRow   = (i) => setSelectedRowIndices(prev => { const n = new Set(prev); n.has(i) ? n.delete(i) : n.add(i); return n })
  const selectAll   = () => setSelectedRowIndices(new Set(sheet.rows.map((_, i) => i)))
  const deselectAll = () => setSelectedRowIndices(new Set())
  const allSelected  = sheet.rows.length > 0 && selectedRowIndices.size === sheet.rows.length
  const someSelected = selectedRowIndices.size > 0 && selectedRowIndices.size < sheet.rows.length

  const downloadExcel = () => {
    const header = ['No.', `Length (${unitLabel(sheet.inputUnit)})`, `Width (${unitLabel(sheet.inputUnit)})`, `Total (${sym})`, 'Status']
    const body   = rowData.map(r => [r.no, r.length, r.width, Number(r.total), r.sold ? 'SOLD' : 'Available'])
    const meta1  = [[`${meta.label} Sheet`], ['Party', sheet.party], ['Name', sheet.name], ['Date', fmtDate(sheet.date)], []]
    const footer = [[], ['', '', 'Sum Total', Number(fmtArea(sheet.total))]]
    const ws = XLSX.utils.aoa_to_sheet([...meta1, header, ...body, ...footer])
    ws['!cols'] = [{ wch: 8 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 12 }]
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Sheet')
    XLSX.writeFile(wb, `${(sheet.party || 'sheet').replace(/[^\w-]+/g,'_')}-${meta.label}.xlsx`)
  }

  const printSheet = () => {
    const rowsHtml = rowData.map(r => `<tr${r.sold ? ' class="sold"' : ''}><td>${r.no}</td><td>${r.length}</td><td>${r.width}</td><td>${r.total}</td><td>${r.sold ? '✗ SOLD' : 'Available'}</td></tr>`).join('')
    const html = `<html><head><title>${sheet.party} — ${meta.label}</title>
      <style>body{font-family:Arial,sans-serif;padding:24px;color:#1E2D4A}h2{margin:0 0 4px}.meta{color:#64748B;font-size:13px;margin-bottom:16px}table{width:100%;border-collapse:collapse;font-size:13px}th,td{border:1px solid #CBD5E1;padding:8px 10px;text-align:center}th{background:#1E2D4A;color:#fff}tfoot td{font-weight:800;background:#F8FAFC}tr.sold td{text-decoration:line-through;color:#94A3B8;background:#FEF2F2}</style>
      </head><body>
      <h2>${meta.label} Sheet — ${sheet.party}</h2>
      <div class="meta">${sheet.name} · ${fmtDate(sheet.date)}</div>
      <table><thead><tr><th>No.</th><th>Length</th><th>Width</th><th>Total (${sym})</th><th>Status</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
      <tfoot><tr><td colspan="3">Sum Total</td><td>${fmtArea(sheet.total)} ${sym}</td><td></td></tr></tfoot>
      </table></body></html>`
    const w = window.open('', '_blank')
    if (!w) return alert('Please allow pop-ups to print.')
    w.document.write(html); w.document.close(); w.focus(); w.print()
  }

  // Sales sheets: show the saved bill only (no selection / price calculator)
  if (sheet.sheetType === 'sales') {
    return (
      <>
        <SalesBillView sheet={sheet} onBack={onBack} onDoc={setDocKind} />
        {docKind && <SendDocumentModal kind={docKind} sheet={sheet} onClose={() => setDocKind(null)} />}
      </>
    )
  }

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button onClick={onBack} style={btnGhost}><ArrowLeft size={15} /> Go back</button>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#1E2D4A', display: 'flex', alignItems: 'center', gap: 8 }}>
              <meta.icon size={18} color={meta.color} /> {sheet.party}
            </div>
            <div style={{ fontSize: 12, color: '#64748B' }}>{sheet.name} ({sheetLabel(sheet)}) · {fmtDate(sheet.date)}</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button onClick={() => setDocKind('quotation')} style={btnPrimary}><FileText size={15} /> Quotation</button>
          <button onClick={() => setDocKind('invoice')}   style={btnTeal}><ReceiptText size={15} /> Invoice</button>
          <button onClick={downloadExcel} style={btnGhost}><Download size={15} /> Download</button>
          <button onClick={printSheet}    style={btnGhost}><Printer  size={15} /> Print</button>
        </div>
      </div>

      {sheet.sheetType === 'purchase' && (
        <div style={{ marginBottom: 18 }}>
          <PurchaseDetails sheet={sheet} materialLabel={sheetLabel(sheet)} />
        </div>
      )}

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px', background: '#F8FAFC', borderBottom: '1px solid #EEF2F7', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: someSelected || allSelected ? ORANGE : '#94A3B8' }}>
              {selectedRowIndices.size} of {sheet.rows.length} selected
            </span>
            {selectedRowIndices.size > 0 && <button onClick={deselectAll} style={{ ...btnGhost, padding: '4px 10px', fontSize: 11 }}>Clear</button>}
          </div>
          {soldSet.size > 0 && (
            <span style={{ fontSize: 11, fontWeight: 700, color: RED, background: '#FEF2F2', padding: '3px 10px', borderRadius: 6 }}>
              {soldSet.size} item{soldSet.size !== 1 ? 's' : ''} sold
            </span>
          )}
        </div>

        <div className="table-wrap" style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: TEAL, color: '#fff' }}>
                <th style={{ ...th, cursor: 'pointer' }} onClick={() => allSelected ? deselectAll() : selectAll()} title={allSelected ? 'Deselect all' : 'Select all'}>
                  <div style={{ width: 16, height: 16, borderRadius: 4, border: '2px solid #fff', background: allSelected ? '#fff' : 'transparent', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                    {allSelected  && <span style={{ color: TEAL, fontSize: 11, fontWeight: 900 }}>✓</span>}
                    {someSelected && <div style={{ position: 'absolute', width: 8, height: 2, background: '#fff' }} />}
                  </div>
                </th>
                <th style={th}>No.</th>
                {sheet.rows[0]?.blockNo !== undefined && <th style={th}>Block No</th>}
                <th style={th}>Length ({unitLabel(sheet.inputUnit)})</th>
                <th style={th}>Width ({unitLabel(sheet.inputUnit)})</th>
                <th style={{ ...th, background: ORANGE }}>Total ({sym})</th>
                <th style={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {rowData.map((r, i) => {
                const selected = selectedRowIndices.has(i)
                const strike   = r.sold ? { textDecoration: 'line-through', color: '#94A3B8' } : {}
                return (
                  <tr key={r.no} style={{ background: r.sold ? '#FEF2F2' : selected ? '#FFF8F3' : '#fff', boxShadow: selected && !r.sold ? `inset 3px 0 0 ${ORANGE}` : 'none', opacity: r.sold ? .7 : 1 }}>
                    <td style={{ ...td, textAlign: 'center' }}>
                      {!r.sold && (
                        <div onClick={() => toggleRow(i)} style={{ width: 18, height: 18, borderRadius: 5, cursor: 'pointer', border: `2px solid ${selected ? ORANGE : '#CBD5E1'}`, background: selected ? ORANGE : '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                          {selected && <span style={{ color: '#fff', fontSize: 11, fontWeight: 900 }}>✓</span>}
                        </div>
                      )}
                      {r.sold && <Lock size={13} style={{ color: RED }} />}
                    </td>
                    <td style={{ ...td, fontWeight: 700, color: r.sold ? '#94A3B8' : (selected ? ORANGE : '#1E2D4A') }}><span style={strike}>{r.no}</span></td>
                    {sheet.rows[0]?.blockNo !== undefined && <td style={td}><span style={strike}>{r.blockNo || '—'}</span></td>}
                    <td style={td}><span style={strike}>{r.length}</span></td>
                    <td style={td}><span style={strike}>{r.width}</span></td>
                    <td style={{ ...td, fontWeight: 700, fontFamily: 'monospace', color: r.sold ? '#94A3B8' : (selected ? ORANGE : '#1E2D4A') }}><span style={strike}>{r.total}</span></td>
                    <td style={td}>
                      {r.sold
                        ? <span style={{ padding: '2px 8px', borderRadius: 5, fontSize: 11, fontWeight: 700, background: '#FEE2E2', color: RED }}>✗ SOLD</span>
                        : <span style={{ padding: '2px 8px', borderRadius: 5, fontSize: 11, fontWeight: 700, background: '#D1FAE5', color: GREEN }}>Available</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr style={{ background: '#F8FAFC' }}>
                <td style={{ ...td, fontWeight: 800 }} colSpan={sheet.rows[0]?.blockNo !== undefined ? 4 : 3}>Sum Total</td>
                <td style={{ ...td, fontWeight: 900, color: ORANGE, fontFamily: 'monospace' }} colSpan={2}>{fmtArea(sheet.total)} {sym}</td>
                <td style={td}></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Price Details */}
      <div style={{ marginTop: 18 }}>
        <div style={{ fontSize: 15, fontWeight: 800, color: '#1E2D4A', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Calculator size={16} color={ORANGE} /> Selected Calculations &amp; Price Details
        </div>
        {calculated.selectedCount === 0 ? (
          <div className="card" style={{ padding: '28px 20px', textAlign: 'center', color: '#94A3B8', fontSize: 13 }}>
            <div style={{ opacity: .4, marginBottom: 8 }}><Calculator size={34} /></div>
            Select rows above using the checkboxes to view price &amp; calculation details.
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 340px', gap: 14 }}>
            <div className="card table-wrap" style={{ padding: 0, overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: TEAL, color: '#fff' }}>
                    <th style={th}>#</th>
                    <th style={th}>Length ({unitLabel(sheet.inputUnit)})</th>
                    <th style={th}>Width ({unitLabel(sheet.inputUnit)})</th>
                    <th style={th}>Area ({sym})</th>
                    <th style={{ ...th, background: '#1F3A64' }}>Qty</th>
                    <th style={{ ...th, background: '#1F3A64' }}>Rate</th>
                    <th style={{ ...th, background: '#1F3A64' }}>Amount</th>
                    <th style={{ ...th, background: ORANGE }}>Line Total (incl. {gstPct}%)</th>
                  </tr>
                </thead>
                <tbody>
                  {calculated.rowDetails.filter(r => r.selected).map(r => (
                    <tr key={r.index} style={{ background: '#FFF8F3' }}>
                      <td style={td}>{r.index + 1}</td>
                      <td style={td}>{r.length || 0}</td>
                      <td style={td}>{r.width  || 0}</td>
                      <td style={{ ...td, fontFamily: 'monospace', fontWeight: 700 }}>{fmtArea(r.area)}</td>
                      <td style={{ ...td, fontFamily: 'monospace' }}>{fmtArea(r.area)}</td>
                      <td style={{ ...td, fontFamily: 'monospace' }}>{parseFloat(rate) > 0 ? inrFmt(rate) + '/' + sym : '—'}</td>
                      <td style={{ ...td, fontFamily: 'monospace', fontWeight: 700 }}>{parseFloat(rate) > 0 ? inrFmt(r.lineAmount) : '—'}</td>
                      <td style={{ ...td, fontFamily: 'monospace', fontWeight: 800, color: ORANGE }}>{parseFloat(rate) > 0 ? inrFmt(r.lineTotal) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ background: '#F8FAFC' }}>
                    <td style={{ ...td, fontWeight: 800 }} colSpan={3}>Selected ({calculated.selectedCount})</td>
                    <td style={{ ...td, fontWeight: 900, color: ORANGE, fontFamily: 'monospace' }}>{fmtArea(calculated.selectedArea)} {sym}</td>
                    <td style={{ ...td, fontWeight: 800 }} colSpan={3}>Subtotal</td>
                    <td style={{ ...td, fontWeight: 800 }}>{parseFloat(rate) > 0 ? inrFmt(calculated.subtotal) : '—'}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={lbl}>Rate (per {sym}) <Req /></label>
                <div style={{ position: 'relative' }}>
                  <span style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }}>₹</span>
                  <input value={rate} onChange={e => setRate(e.target.value.replace(/[^0-9.]/g,''))} placeholder="0" style={{ ...inputStyle, paddingLeft: 26, fontWeight: 700, fontSize: 15, color: ORANGE }} />
                </div>
              </div>
              <div>
                <label style={lbl}>GST (%)</label>
                <select value={gstPct} onChange={e => setGstPct(Number(e.target.value))} style={{ ...inputStyle, cursor: 'pointer', fontWeight: 700 }}>
                  {['0','5','12','18','28'].map(v => <option key={v} value={v}>{v}%</option>)}
                </select>
              </div>
              <div style={{ borderTop: '1px solid #EEF2F7', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
                {[
                  ['Selected Rows', calculated.selectedCount],
                  ['Selected Area', `${fmtArea(calculated.selectedArea)} ${sym}`],
                  ['Rate / ' + sym, parseFloat(rate) > 0 ? inrFmt(rate) : '—'],
                  ['Subtotal',      parseFloat(rate) > 0 ? inrFmt(calculated.subtotal) : '—'],
                  [`GST (${gstPct}%)`, parseFloat(rate) > 0 ? inrFmt(calculated.gstAmt) : '—'],
                ].map(([k, v]) => (
                  <div key={k} style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748B' }}>{k}</span>
                    <b style={{ color: '#1E2D4A', fontFamily: 'monospace' }}>{v}</b>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: `2px solid ${ORANGE}`, paddingTop: 8, marginTop: 2 }}>
                  <b style={{ color: '#1E2D4A', fontSize: 14 }}>Grand Total</b>
                  <b style={{ color: ORANGE, fontSize: 16, fontFamily: 'monospace' }}>{parseFloat(rate) > 0 ? inrFmt(calculated.grandTotal) : '—'}</b>
                </div>
              </div>
              {parseFloat(rate) > 0 && (
                <div style={{ background: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: 10, padding: '10px 12px', fontSize: 12, color: '#065F46', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <CheckCircle size={15} color="#059669" />
                  Prices ready — use Quotation / Invoice buttons above to send.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {docKind && <SendDocumentModal kind={docKind} sheet={sheet} onClose={() => setDocKind(null)} />}
    </>
  )
}

// ════════════════════════════════════════════════════════════════════════════
// SEND DOCUMENT MODAL  (Quotation / Invoice) — unchanged from original
// ════════════════════════════════════════════════════════════════════════════
function SendDocumentModal({ kind, sheet: initialSheet, onClose, allSheets = [] }) {
  const title = kind === 'invoice' ? 'Invoice' : 'Quotation'

  const [selectedSheet, setSelectedSheet] = useState(initialSheet || null)
  const sheetRows = useMemo(
    () => (Array.isArray(selectedSheet?.rows) ? selectedSheet.rows : []),
    [selectedSheet]
  )
  const [selectedRows, setSelectedRows] = useState(() =>
    new Set((Array.isArray(initialSheet?.rows) ? initialSheet.rows : []).map((_, i) => i))
  )
  const prevSheetId = useMemo(() => selectedSheet?.id, [selectedSheet])
  useEffect(() => {
    setSelectedRows(new Set(sheetRows.map((_, i) => i)))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prevSheetId])

  const toggleRow   = (i) => setSelectedRows(prev => { const n = new Set(prev); n.has(i) ? n.delete(i) : n.add(i); return n })
  const selectAll   = () => setSelectedRows(new Set(sheetRows.map((_, i) => i)))
  const deselectAll = () => setSelectedRows(new Set())

  const [rate, setRate]                   = useState('')
  const [recipientType, setRecipientType] = useState(null)
  const [companies, setCompanies]         = useState([])
  const [loadingCos, setLC]               = useState(false)
  const [recipient, setRecipient]         = useState(null)
  const [sending, setSending]             = useState(false)

  useEffect(() => {
    if (!recipientType) return
    setLC(true); setRecipient(null)
    companyApi.list({ limit: 500 })
      .then(r => {
        const payload = r?.data || r
        const list = Array.isArray(payload?.companies) ? payload.companies : Array.isArray(payload) ? payload : []
        setCompanies(list.filter(c => String(c.biz_type || '').toLowerCase().includes(recipientType.toLowerCase())))
      })
      .catch(() => setCompanies([]))
      .finally(() => setLC(false))
  }, [recipientType])

  const sheet          = selectedSheet
  const sym            = sheet ? AREA_SYMBOL[sheet.outputUnit] : 'ft²'
  const sheetTypeLabel = sheet
    ? ((sheet.product === 'custom' && sheet.custom_type) ? sheet.custom_type : materialMeta(sheet.product).label)
    : ''

  const selectedArea = sheetRows.reduce((acc, r, i) => {
    if (!selectedRows.has(i)) return acc
    return acc + rowArea(r.length, r.width, sheet.inputUnit, sheet.outputUnit)
  }, 0)
  const totalArea = Number(fmtArea(selectedArea)) || 0
  const rateN     = parseFloat(rate) || 0
  const amount    = +(totalArea * rateN).toFixed(2)
  const gstPct    = 18
  const gstAmt    = +(amount * gstPct / 100).toFixed(2)
  const grand     = +(amount + gstAmt).toFixed(2)
  const canSend   = rateN > 0 && recipient

  if (kind === 'invoice' && sheet) {
    const invoiceItems = sheetRows.filter((_, i) => selectedRows.has(i)).map((r, i) => {
      const qty = Number(fmtArea(rowArea(r.length, r.width, sheet.inputUnit, sheet.outputUnit))) || 0
      // Sales rate lives per-row on the sheet (₹/area); fall back to any sheet-level rate.
      const itemRate = parseFloat(r.salesRate) || Number(sheet.pricePerUnit) || 0
      const taxable  = +(qty * itemRate).toFixed(2)
      const gstAmount = +(taxable * 18 / 100).toFixed(2)
      const slab = (r.slabNo || r.slab_no) ? `Slab ${r.slabNo || r.slab_no}` : `Box ${i + 1}`
      return { product_name: `${sheetTypeLabel}${sheet.name ? ` · ${sheet.name}` : ''} — ${slab}`, hsn_code: '', unit: 'SQF', qty, rate: itemRate, disc: 0, gst_percent: 18, taxable_amount: taxable, gst_amount: gstAmount, total: +(taxable + gstAmount).toFixed(2) }
    })
    const cd = sheet.customerDetails || {}
    const buyerAddress = [cd.address, cd.city].filter(Boolean).join(', ')
    return <StoneInvoiceModal key={sheet.id || sheet.name} onClose={onClose} prefillData={{
      customer_name: cd.name || sheet.party || '',
      customer_phone: cd.phone || '',
      customer_email: cd.email || '',
      gstin: cd.gstin || cd.gst_number || '',
      billing_address: buyerAddress,
      shipping_address: buyerAddress,
      invoice_date: sheet.date || todayISO(),
      items: invoiceItems,
      remarks: `Stone Calculation — ${sheetTypeLabel}${sheet.name ? ` · ${sheet.name}` : ''}`,
    }} />
  }
  if (kind === 'invoice') return <StoneInvoiceModal onClose={onClose} prefillData={null} />

  const openDocument = () => {
    if (!sheet) return
    const docNo   = `${kind === 'invoice' ? 'INV' : 'QT'}-${Date.now().toString().slice(-6)}`
    const rowsHtml = sheetRows.filter((_, i) => selectedRows.has(i)).map((r, i) => {
      const a = rowArea(r.length, r.width, sheet.inputUnit, sheet.outputUnit)
      return `<tr><td>${i + 1}</td><td>${r.length}</td><td>${r.width}</td><td>${fmtArea(a)} ${sym}</td></tr>`
    }).join('')
    const html = `<html><head><title>${title} — ${recipient?.name || ''}</title>
      <style>body{font-family:Arial,sans-serif;padding:28px;color:#1E2D4A}.h{display:flex;justify-content:space-between;border-bottom:2px solid #F26522;padding-bottom:12px;margin-bottom:16px}.t{font-size:24px;font-weight:800;color:#F26522}table{width:100%;border-collapse:collapse;font-size:13px;margin-bottom:14px}th,td{border:1px solid #CBD5E1;padding:8px 10px;text-align:center}th{background:#1E2D4A;color:#fff}.totals{width:280px;margin-left:auto}.totals td{border:none;padding:5px 8px;text-align:right}.totals .g{font-weight:800;font-size:16px;color:#F26522;border-top:2px solid #1E2D4A}</style></head><body>
      <div class="h"><div><div class="t">${title}</div><div style="font-size:12px;color:#64748B;margin-top:4px">${docNo} · ${fmtDate(sheet.date)}</div></div>
      <div style="text-align:right"><div style="font-weight:800">${sheetTypeLabel}${sheet.name ? ` · ${sheet.name}` : ''}</div><div style="font-size:12px;color:#64748B">To: ${recipient?.name || '—'} (${recipientType || ''})</div></div></div>
      <table><thead><tr><th>No.</th><th>Length (${unitLabel(sheet.inputUnit)})</th><th>Width (${unitLabel(sheet.inputUnit)})</th><th>Area (${sym})</th></tr></thead><tbody>${rowsHtml}</tbody></table>
      <table class="totals"><tr><td>Selected Area</td><td>${fmtArea(totalArea)} ${sym}</td></tr><tr><td>Rate (per ${sym})</td><td>${inrFmt(rateN)}</td></tr><tr><td>Amount</td><td>${inrFmt(amount)}</td></tr><tr><td>GST (${gstPct}%)</td><td>${inrFmt(gstAmt)}</td></tr><tr class="g"><td>Grand Total</td><td>${inrFmt(grand)}</td></tr></table>
      </body></html>`
    const w = window.open('', '_blank')
    if (!w) return
    w.document.write(html); w.document.close(); w.focus(); w.print()
  }

  const doSend = async () => {
    if (!canSend) return
    setSending(true)
    try {
      const items = sheetRows.filter((_, i) => selectedRows.has(i)).map((r, i) => {
        const a = rowArea(r.length, r.width, sheet.inputUnit, sheet.outputUnit)
        return { product_name: `${sheetTypeLabel} — Box ${i + 1}`, unit: sym, qty: Number(fmtArea(a)), rate: rateN, gst_percent: gstPct, total: +(Number(fmtArea(a)) * rateN).toFixed(2) }
      })
      const qtRes = await api.post('/quotations', {
        seller_company_id: recipient._id, customer_name: recipient.name || recipient.company_code || '',
        items, subtotal: amount, gst_amount: gstAmt, grand_total: grand,
        remarks: `Stone Calculation — ${sheetTypeLabel}${sheet.name ? ` · ${sheet.name}` : ''} — Total ${fmtArea(totalArea)} ${sym}`,
        source: 'Stone Calculation', created_by_type: 'Admin',
      })
      const qtId = qtRes?.data?.data?._id || qtRes?.data?._id
      await api.post('/notifications', {
        company_id: recipient._id, title: `New ${title} from Admin`,
        message: `${sheetTypeLabel}${sheet.name ? ` · ${sheet.name}` : ''} — Total area ${fmtArea(totalArea)} ${sym} · Grand total ₹${grand.toLocaleString('en-IN')}`,
        type: 'quotation', reference_id: qtId || undefined,
      })
      alert(`✓ ${title} sent to ${recipient.name || recipient.company_code} (${recipientType}).`)
      onClose()
    } catch (err) {
      alert(`Failed to send: ${err?.response?.data?.message || err?.message || 'Unknown error'}`)
    } finally { setSending(false) }
  }

  // Step 1: sheet picker
  if (!sheet) {
    return (
      <Overlay onClose={onClose}>
        <ModalHeader icon={kind === 'invoice' ? <ReceiptText size={20} color={ORANGE} /> : <FileText size={20} color={ORANGE} />} bg="#FFF3EC" title={title} sub={`Select a sheet to create ${title.toLowerCase()} from`} onClose={onClose} />
        <div style={{ padding: '16px 22px', maxHeight: '60vh', overflowY: 'auto' }}>
          {allSheets.length === 0
            ? <div style={{ padding: 30, textAlign: 'center', color: '#94A3B8', fontSize: 13 }}>No sheets yet.</div>
            : <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {allSheets.map(s => {
                  const meta = materialMeta(s.product)
                  const ssym = AREA_SYMBOL[s.outputUnit]
                  return (
                    <div key={s.id} onClick={() => { setSelectedRows(new Set((s.rows || []).map((_, i) => i))); setSelectedSheet(s) }} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', border: '1.5px solid #E8EDF3', borderRadius: 10, background: '#fff', cursor: 'pointer', transition: 'all .12s' }}
                      onMouseEnter={e => { e.currentTarget.style.borderColor = ORANGE; e.currentTarget.style.background = '#FFF8F3' }}
                      onMouseLeave={e => { e.currentTarget.style.borderColor = '#E8EDF3'; e.currentTarget.style.background = '#fff' }}
                    >
                      <div style={{ width: 36, height: 36, borderRadius: 9, background: meta.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><meta.icon size={18} color={meta.color} /></div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: '#1E2D4A' }}>{s.name || s.party || '—'}</div>
                        <div style={{ fontSize: 12, color: '#94A3B8' }}>{sheetLabel(s)} · {fmtDate(s.date)}</div>
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 800, color: ORANGE, fontFamily: 'monospace' }}>{fmtArea(s.total)} {ssym}</div>
                    </div>
                  )
                })}
              </div>}
        </div>
        <div style={{ padding: '12px 22px 16px', borderTop: '1px solid #E8EDF3', display: 'flex', justifyContent: 'flex-end' }}>
          <button onClick={onClose} style={btnGhost}>Cancel</button>
        </div>
      </Overlay>
    )
  }

  // Step 2: boxes + rate + recipient
  return (
    <Overlay onClose={onClose}>
      <div style={{ padding: '18px 22px', borderBottom: '1px solid #E8EDF3', display: 'flex', alignItems: 'center', gap: 12 }}>
        {!initialSheet && <button onClick={() => setSelectedSheet(null)} style={{ ...btnGhost, padding: '6px 10px', gap: 4, fontSize: 12 }}><ArrowLeft size={13} /> Back</button>}
        <div style={{ width: 40, height: 40, borderRadius: 10, background: '#FFF3EC', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          {kind === 'invoice' ? <ReceiptText size={20} color={ORANGE} /> : <FileText size={20} color={ORANGE} />}
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: '#1E2D4A' }}>{title}</div>
          <div style={{ fontSize: 12, color: '#94A3B8' }}>{sheetTypeLabel}{sheet.name ? ` · ${sheet.name}` : ''} · {fmtArea(sheet.total)} {sym}</div>
        </div>
        <button onClick={onClose} style={closeBtn}><X size={18} /></button>
      </div>

      <div style={{ padding: '16px 22px', display: 'flex', flexDirection: 'column', gap: 16, maxHeight: '62vh', overflowY: 'auto' }}>
        {sheetRows.length > 0 && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#1E2D4A' }}>Select Boxes</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={selectAll}   style={{ ...btnGhost, padding: '4px 10px', fontSize: 11 }}>All</button>
                <button onClick={deselectAll} style={{ ...btnGhost, padding: '4px 10px', fontSize: 11 }}>None</button>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
              {sheetRows.map((r, i) => {
                const a = rowArea(r.length, r.width, sheet.inputUnit, sheet.outputUnit)
                const sel = selectedRows.has(i)
                return (
                  <div key={i} onClick={() => toggleRow(i)} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', border: `1.5px solid ${sel ? ORANGE : '#E8EDF3'}`, borderRadius: 9, background: sel ? '#FFF8F3' : '#fff', cursor: 'pointer' }}>
                    <div style={{ width: 18, height: 18, borderRadius: 5, border: `2px solid ${sel ? ORANGE : '#CBD5E1'}`, background: sel ? ORANGE : '#fff', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {sel && <span style={{ color: '#fff', fontSize: 11, fontWeight: 900 }}>✓</span>}
                    </div>
                    <div style={{ flex: 1, fontSize: 13, color: '#1E2D4A' }}>Box {i + 1} — {r.length || 0} × {r.width || 0} {unitLabel(sheet.inputUnit)}</div>
                    <div style={{ fontFamily: 'monospace', fontSize: 13, fontWeight: 700, color: ORANGE }}>{fmtArea(a)} {sym}</div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <div style={{ background: '#F8FAFC', border: '1px solid #EEF2F7', borderRadius: 10, padding: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
            <span style={{ color: '#64748B' }}>Selected Area</span>
            <b style={{ fontFamily: 'monospace' }}>{fmtArea(totalArea)} {sym}</b>
          </div>
          <label style={lbl}>Rate (per {sym}) <Req /></label>
          <div style={{ position: 'relative' }}>
            <span style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }}>₹</span>
            <input value={rate} onChange={e => setRate(e.target.value.replace(/[^0-9.]/g,''))} placeholder="0" style={{ ...inputStyle, paddingLeft: 26 }} />
          </div>
          <div style={{ marginTop: 10, fontSize: 13, display: 'flex', flexDirection: 'column', gap: 4 }}>
            {[['Amount', inrFmt(amount)], [`GST (${gstPct}%)`, inrFmt(gstAmt)]].map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748B' }}>{k}</span><span>{v}</span></div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #E2E8F0', paddingTop: 6, marginTop: 2 }}>
              <b style={{ color: '#1E2D4A' }}>Grand Total</b><b style={{ color: ORANGE }}>{inrFmt(grand)}</b>
            </div>
          </div>
        </div>

        <div>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#1E2D4A', marginBottom: 8 }}>Send To</div>
          <div style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
            {['Wholesaler', 'Retailer'].map(t => (
              <button key={t} onClick={() => setRecipientType(t)} style={{ ...btnBase, flex: 1, justifyContent: 'center', background: recipientType === t ? NAVY : '#F1F5F9', color: recipientType === t ? '#fff' : '#64748B', border: recipientType === t ? 'none' : '1.5px solid #E2E8F0' }}>{t}</button>
            ))}
          </div>
          {recipientType && (
            loadingCos
              ? <div style={{ padding: 14, textAlign: 'center', color: '#94A3B8', fontSize: 13 }}>Loading…</div>
              : companies.length === 0
                ? <div style={{ padding: 14, textAlign: 'center', color: '#94A3B8', fontSize: 13 }}>No {recipientType.toLowerCase()}s found.</div>
                : <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
                    {companies.map(c => {
                      const sel = recipient && recipient._id === c._id
                      return (
                        <div key={c._id} onClick={() => setRecipient(c)} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', border: `1.5px solid ${sel ? ORANGE : '#E8EDF3'}`, borderRadius: 9, background: sel ? '#FFF8F3' : '#fff', cursor: 'pointer' }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 700 }}>{c.name || c.company_code || '—'}</div>
                            <div style={{ fontSize: 11, color: '#94A3B8' }}>{c.company_code || ''}{c.city ? ` · ${c.city}` : ''}</div>
                          </div>
                          {sel && <span style={{ color: ORANGE, fontWeight: 900 }}>✓</span>}
                        </div>
                      )
                    })}
                  </div>
          )}
        </div>
      </div>

      <div style={{ padding: '14px 22px 18px', borderTop: '1px solid #E8EDF3', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <button onClick={openDocument} style={btnGhost}><Printer size={14} /> Print Preview</button>
        <button onClick={onClose} style={btnGhost}>Cancel</button>
        <button onClick={doSend} disabled={!canSend || sending} style={{ ...btnPrimary, opacity: (!canSend || sending) ? .5 : 1 }}>
          <Send size={15} /> {sending ? 'Sending…' : `Send ${title}`}
        </button>
      </div>
    </Overlay>
  )
}

// ════════════════════════════════════════════════════════════════════════════
// ADD UNIT MODAL  (unchanged from original)
// ════════════════════════════════════════════════════════════════════════════
function AddUnitModal({ onCancel, onAdded }) {
  const [name,   setName]   = useState('')
  const [factor, setFactor] = useState('')
  const [symbol, setSymbol] = useState('')
  const [err,    setErr]    = useState('')

  const submit = () => {
    try {
      addCustomUnit({ label: name, toMetre: factor, symbol: symbol || name })
      const key = name.trim().toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'')
      onAdded({ key })
    } catch (e) { setErr(e.message || 'Could not add unit.') }
  }

  return (
    <Overlay onClose={onCancel}>
      <ModalHeader icon={<Plus size={20} color={ORANGE} />} bg="#FFF3EC" title="Add New Unit" sub="It will appear in both Input & Output lists" onClose={onCancel} />
      <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <label style={lbl}>Unit Name <Req /></label>
          <input style={inputStyle} value={name} onChange={e => { setName(e.target.value); setErr('') }} placeholder="e.g. Yard" autoFocus />
        </div>
        <div>
          <label style={lbl}>1 {name.trim() || 'unit'} = how many meters? <Req /></label>
          <input type="number" min="0" step="any" style={inputStyle} value={factor} onChange={e => { setFactor(e.target.value); setErr('') }} placeholder="e.g. 0.9144 for Yard" />
          <div style={{ fontSize: 11, color: '#94A3B8', marginTop: 5 }}>
            Examples — Inch: 0.0254 · Feet: 0.3048 · Yard: 0.9144 · Meter: 1
          </div>
        </div>
        <div>
          <label style={lbl}>Short Symbol (optional)</label>
          <input style={inputStyle} value={symbol} onChange={e => setSymbol(e.target.value)} placeholder="e.g. yd" />
        </div>
        {err && <ErrMsg>{err}</ErrMsg>}
      </div>
      <ModalFooter onCancel={onCancel} onConfirm={submit} confirmLabel="Add Unit" />
    </Overlay>
  )
}

// ════════════════════════════════════════════════════════════════════════════
// SHARED SMALL COMPONENTS
// ════════════════════════════════════════════════════════════════════════════
function Overlay({ children, onClose, maxWidth = 480, zIndex = 100 }) {
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex, background: 'rgba(15,22,38,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={e => e.stopPropagation()} className="card" style={{ width: '100%', maxWidth, maxHeight: '90vh', overflowY: 'auto', padding: 0 }}>
        {children}
      </div>
    </div>
  )
}

function ModalHeader({ icon, bg, title, sub, onClose }) {
  return (
    <div style={{ padding: '20px 24px', borderBottom: '1px solid #E8EDF3', display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ width: 40, height: 40, borderRadius: 10, background: bg || '#FFF3EC', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        {icon}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: '#1E2D4A' }}>{title}</div>
        {sub && <div style={{ fontSize: 12, color: '#94A3B8' }}>{sub}</div>}
      </div>
      <button onClick={onClose} style={closeBtn}><X size={18} /></button>
    </div>
  )
}

function ModalFooter({ onCancel, onConfirm, confirmLabel = 'Confirm' }) {
  return (
    <div style={{ padding: '14px 24px 20px', borderTop: '1px solid #E8EDF3', display: 'flex', justifyContent: 'flex-end', gap: 10, position: 'sticky', bottom: 0, background: '#fff' }}>
      <button onClick={onCancel}  style={btnGhost}>Cancel</button>
      <button onClick={onConfirm} style={{ ...btnPrimary, minWidth: 160, justifyContent: 'center' }}>{confirmLabel}</button>
    </div>
  )
}

function UnitSelect({ label, value, onChange, accent, units, onAddUnit }) {
  const ADD = '__add__'
  return (
    <div style={{ minWidth: 160 }}>
      <label style={lbl}>{label}</label>
      <select value={value} onChange={e => e.target.value === ADD ? onAddUnit() : onChange(e.target.value)}
        style={{ ...inputStyle, cursor: 'pointer', fontWeight: 700, color: accent, borderColor: accent + '55', background: '#fff' }}>
        {units.map(u => <option key={u.key} value={u.key}>{u.label}</option>)}
        <option value={ADD}>➕ Add new unit…</option>
      </select>
    </div>
  )
}

const gridInput = {
  width: '100%', padding: '8px 10px', border: '1.5px solid #CBD5E1',
  borderRadius: 7, fontSize: 13, color: '#1E2D4A', outline: 'none',
  background: '#fff', boxSizing: 'border-box', textAlign: 'center',
}

function Req() { return <span style={{ color: '#DC2626' }}> *</span> }
function ErrMsg({ children }) { return <div style={{ fontSize: 13, color: '#DC2626', fontWeight: 600, padding: '6px 10px', background: '#FEF2F2', borderRadius: 7 }}>{children}</div> }
