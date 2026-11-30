import { useState, useEffect, useCallback, useMemo } from 'react'
import {
  Search, AlertTriangle, Package, Warehouse as WarehouseIcon, RefreshCw, X,
  Eye, Edit3, Boxes, ShieldAlert, PackageX, Plus, ChevronLeft, ChevronRight, ChevronDown, RotateCcw,
} from 'lucide-react'
import { inventoryApi } from '../api/inventoryApi'
import StockAdjustmentModal from '../components/StockAdjustmentModal'
import { useAuth } from '../context/AuthContext'

// Testing tool: select + delete stock rows. Only in `npm run dev` (never in the
// Netlify build); the server also refuses unless ALLOW_STOCK_DELETE=true.
const DELETE_TOOL = import.meta.env.DEV

const PAGE_SIZE = 10

/* ─────────────────────────────────────────────────────────────
   Helpers
───────────────────────────────────────────────────────────── */
const fmtN = n => Number(n || 0).toLocaleString('en-IN')

// A row's sellable quantity (backward-compat with legacy current_stock).
const availOf = row => (Number(row.available_stock) || 0) > 0
  ? Number(row.available_stock)
  : (Number(row.current_stock) || 0)
const physOf = row => (Number(row.physical_stock) || 0) > 0
  ? Number(row.physical_stock)
  : (Number(row.current_stock) || 0)

function stockStatus(row) {
  const avail = availOf(row)
  const alert = Number(row.low_stock_alert) || 0
  if (avail <= 0)                  return 'out'
  if (alert > 0 && avail <= alert) return 'low'
  return 'ok'
}

const STATUS_STYLE = {
  ok:  { bg:'#ecfdf5', color:'#059669', border:'#a7f3d0', label:'In Stock' },
  low: { bg:'#fffbeb', color:'#d97706', border:'#fde68a', label:'Low Stock' },
  out: { bg:'#fef2f2', color:'#dc2626', border:'#fecaca', label:'Out of Stock' },
}

/* ─────────────────────────────────────────────────────────────
   Main component
───────────────────────────────────────────────────────────── */
export default function InventoryManagement() {
  const [search,       setSearch]       = useState('')
  const [statusFilter, setStatusFilter] = useState('all')   // all | ok | low | out | damaged
  const [warehouseFilter, setWFilter]   = useState('all')
  const [page, setPage]                 = useState(1)
  const [showAll, setShowAll]           = useState(false)   // 'View all stock' toggle

  // Stock Details (View) panel
  const [viewTarget, setViewTarget] = useState(null)   // the inventory row
  const [viewDetail, setViewDetail] = useState(null)   // fetched detail (+movements)
  const [viewLoading, setViewLoading] = useState(false)

  const { user } = useAuth()
  const canDelete = DELETE_TOOL && ['Super Admin', 'Company Owner'].includes(user?.role)
  const [selected, setSelected] = useState(() => new Set())
  const [deleting, setDeleting] = useState(false)
  const [deleteMsg, setDeleteMsg] = useState('')
  const [inventory,  setInventory]  = useState([])
  const [, setSummary] = useState(null)   // tiles now add up the listed rows
  const [warehouses, setWarehouses] = useState([])
  const [loading,    setLoading]    = useState(false)

  const [adjModalOpen, setAdjModalOpen] = useState(false)

  // Per-row quick adjust
  const [adjustTarget, setAdjustTarget] = useState(null)
  const [adjForm,      setAdjForm]      = useState({ adjustment: '', reason: '', purchase_rate: '' })
  const [adjSaving,    setAdjSaving]    = useState(false)
  const [adjMsg,       setAdjMsg]       = useState('')

  // ── Load ─────────────────────────────────────────────────
  const loadInventory = useCallback(async () => {
    setLoading(true)
    try {
      // Load every stock row (was 500), so the list and tiles are never cut off.
      const params = { limit: 5000, _t: Date.now() }
      if (warehouseFilter !== 'all') params.warehouse_id = warehouseFilter
      const [invRes, sumRes, whRes] = await Promise.allSettled([
        inventoryApi.list(params),
        inventoryApi.getSummary ? inventoryApi.getSummary() : Promise.resolve(null),
        inventoryApi.listWarehouses ? inventoryApi.listWarehouses() : Promise.resolve(null),
      ])
      if (invRes.status === 'fulfilled') {
        const d = invRes.value?.data || invRes.value
        setInventory(Array.isArray(d) ? d : (Array.isArray(d?.inventory) ? d.inventory : []))
      }
      if (sumRes.status === 'fulfilled' && sumRes.value) {
        setSummary(sumRes.value?.data || sumRes.value)
      }
      if (whRes.status === 'fulfilled' && whRes.value) {
        const d = whRes.value?.data || whRes.value
        setWarehouses(Array.isArray(d) ? d : (Array.isArray(d?.warehouses) ? d.warehouses : []))
      }
    } finally {
      setLoading(false)
    }
  }, [warehouseFilter])

  useEffect(() => { loadInventory() }, [loadInventory])

  // ── Filter ───────────────────────────────────────────────
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return inventory.filter(inv => {
      if (!inv.product_id) return false
      const hay = [inv.product_name, inv.product_code, inv.brand_name, inv.category_name, inv.warehouse_name]
        .map(v => (v || '').toLowerCase())
      const matchSearch = !q || hay.some(h => h.includes(q))
      const st = stockStatus(inv)
      let matchStatus = true
      if (statusFilter === 'damaged') matchStatus = (Number(inv.blocked_stock) || 0) > 0
      else if (statusFilter !== 'all') matchStatus = st === statusFilter
      return matchSearch && matchStatus
    })
  }, [inventory, search, statusFilter])

  // ── Pagination (10 rows per page) ──────────────────────────
  const total       = filtered.length
  const pageSize    = showAll ? Math.max(total, 1) : PAGE_SIZE
  const totalPages  = Math.max(1, Math.ceil(total / pageSize))
  const safePage    = Math.min(page, totalPages)
  const paged       = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)

  // ── Select + delete (testing tool) ──────────────────────
  const rowId = inv => String(inv._id || inv.id || '')
  const allIds = filtered.map(rowId).filter(Boolean)
  const allSelected = allIds.length > 0 && allIds.every(id => selected.has(id))
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(allIds))
  const toggleOne = id => setSelected(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id); else next.add(id)
    return next
  })
  const deleteSelected = async () => {
    const ids = [...selected]
    if (!ids.length) return
    if (!window.confirm(`Delete stock of ${ids.length} selected row(s)? This cannot be undone.`)) return
    setDeleting(true); setDeleteMsg('')
    try {
      const res = await inventoryApi.bulkDelete(ids)
      const d = res?.data || res || {}
      const skipped = d.skipped?.length ? ` ${d.skipped.length} skipped (stock held for open orders).` : ''
      setDeleteMsg(`✓ ${d.deleted ?? 0} stock row(s) deleted.${skipped}`)
      setSelected(new Set())
      loadInventory()
    } catch (e) {
      setDeleteMsg(e?.response?.data?.message || 'Delete failed.')
    } finally { setDeleting(false) }
  }

  // ── KPI totals (prefer server summary, fall back to rows) ─
  // Tiles add up exactly the rows the table can show (same search + warehouse
  // filter, ignoring the status tile itself so the other tiles do not drop to 0).
  // Available = the sum of the "Available" column; items = number of rows.
  const kpis = useMemo(() => {
    const q = search.trim().toLowerCase()
    const rows = inventory.filter(inv => {
      if (!inv.product_id) return false
      if (!q) return true
      return [inv.product_name, inv.product_code, inv.brand_name, inv.category_name, inv.warehouse_name]
        .some(v => (v || '').toLowerCase().includes(q))
    })
    return {
      items:     rows.length,
      available: rows.reduce((a, r) => a + availOf(r), 0),
      damaged:   rows.reduce((a, r) => a + (Number(r.blocked_stock) || 0), 0),
      low:       rows.filter(r => stockStatus(r) === 'low').length,
      out:       rows.filter(r => stockStatus(r) === 'out').length,
    }
  }, [inventory, search])


  // ── Quick adjust submit ──────────────────────────────────
  const handleAdjust = async () => {
    if (!adjustTarget) return
    const adj = parseFloat(adjForm.adjustment)
    if (!adj || isNaN(adj)) { setAdjMsg('Enter a valid non-zero quantity.'); return }
    setAdjSaving(true); setAdjMsg('')
    try {
      const payload = {
        product_id:   adjustTarget.product_id?._id || adjustTarget.product_id,
        warehouse_id: adjustTarget.warehouse_id?._id || adjustTarget.warehouse_id || undefined,
        adjustment:   adj,
        reason:       adjForm.reason || (adj > 0 ? 'Manual stock in' : 'Manual stock out'),
        reference_type: 'Manual',
      }
      if (adjForm.purchase_rate) payload.purchase_rate = parseFloat(adjForm.purchase_rate)
      await inventoryApi.adjust(payload)
      setAdjMsg(`✓ Stock ${adj > 0 ? 'added' : 'deducted'} successfully.`)
      setTimeout(() => {
        setAdjustTarget(null)
        setAdjForm({ adjustment: '', reason: '', purchase_rate: '' })
        setAdjMsg('')
        loadInventory()
      }, 1000)
    } catch (e) {
      setAdjMsg(e?.response?.data?.message || 'Adjustment failed.')
    } finally {
      setAdjSaving(false)
    }
  }

  // ── Open Stock Details (View) ────────────────────────────
  const openView = async (row) => {
    setViewTarget(row)
    setViewDetail(null)
    const id = row._id || row.id
    if (!id) return
    setViewLoading(true)
    try {
      const res = await inventoryApi.get(id)
      setViewDetail(res?.data || res)
    } catch { setViewDetail(null) } finally { setViewLoading(false) }
  }

  // inline filter select — same look as the Products page
  const FS = ({ val, setVal, opts, ph }) => (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <select
        value={val}
        onChange={e => setVal(e.target.value)}
        style={{
          fontSize: 12,
          padding: '7px 28px 7px 12px',
          border: val ? '1.5px solid #FD5C02' : '1.5px solid var(--border)',
          borderRadius: 8,
          appearance: 'none',
          cursor: 'pointer',
          outline: 'none',
          background: val ? '#FFF3EC' : 'var(--surface)',
          color: val ? '#D94B00' : 'var(--text-muted)',
          fontWeight: val ? 700 : 500,
          minWidth: 120,
          boxShadow: val ? '0 0 0 3px rgba(253,92,2,0.10)' : 'var(--shadow)',
          transition: 'all 0.15s',
        }}
      >
        <option value="" style={{ color: 'var(--text-muted)' }}>{ph}</option>
        {opts.map(o => (
          <option key={o.value} value={o.value} style={{ color: 'var(--text)' }}>{o.label}</option>
        ))}
      </select>
      <ChevronDown
        size={11}
        style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: val ? '#FD5C02' : 'var(--text-muted)' }}
      />
    </div>
  )

  const chipX = (label, onClear) => (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 8px 3px 10px',
      borderRadius: 20, fontSize: 11, fontWeight: 600,
      background: '#FFF3EC', color: '#D94B00', border: '1px solid #FED7B8',
    }}>
      {label}
      <button
        onClick={onClear}
        style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#D94B00', lineHeight: 1, padding: '0 1px', fontSize: 14, display: 'flex', alignItems: 'center' }}
      >×</button>
    </span>
  )

  const STATUS_OPTS = [
    { value: 'ok',      label: 'In Stock' },
    { value: 'low',     label: 'Low Stock' },
    { value: 'out',     label: 'Out of Stock' },
    { value: 'damaged', label: 'Has Damaged' },
  ]
  const warehouseOpts = warehouses.map(w => ({ value: String(w._id || w.id), label: w.name }))
  const statusFilterValue = statusFilter === 'all' ? '' : statusFilter
  const warehouseFilterValue = warehouseFilter === 'all' ? '' : warehouseFilter
  const activeFilters = [statusFilterValue, warehouseFilterValue].filter(Boolean).length
  const clearAll = () => { setSearch(''); setStatusFilter('all'); setWFilter('all'); setPage(1) }

  // Stat cards — same style as the Products page
  const STAT_STYLES = {
    green:  { bg: '#ECFDF5', iconBg: '#D1FAE5', iconColor: '#059669', textColor: '#047857', borderColor: '#A7F3D0' },
    yellow: { bg: '#FFFBEB', iconBg: '#FEF3C7', iconColor: '#D97706', textColor: '#B45309', borderColor: '#FDE68A' },
    red:    { bg: '#FEF2F2', iconBg: '#FEE2E2', iconColor: '#DC2626', textColor: '#B91C1C', borderColor: '#FECACA' },
    orange: { bg: '#FFF7ED', iconBg: '#FFEDD5', iconColor: '#EA580C', textColor: '#C2410C', borderColor: '#FED7AA' },
  }
  const stats = [
    { label: 'Available Stock', val: fmtN(kpis.available), sub: `units across ${fmtN(kpis.items)} item${kpis.items === 1 ? '' : 's'}`, tone: 'green',  icon: Boxes, filterKey: 'all' },
    { label: 'Low Stock SKUs',  val: fmtN(kpis.low),       sub: 'items',  tone: 'yellow', icon: AlertTriangle, filterKey: 'low' },
    { label: 'Out of Stock',    val: fmtN(kpis.out),       sub: 'items',  tone: 'red',    icon: ShieldAlert,   filterKey: 'out' },
    { label: 'Damaged / QC',    val: fmtN(kpis.damaged),   sub: 'units',  tone: 'orange', icon: PackageX,      filterKey: 'damaged' },
  ]

  return (
    <>
      {/* Breadcrumb */}
      <div className="breadcrumb">
        <span>Purchase &amp; Inventory</span>
        <span className="breadcrumb-sep">›</span>
        <span className="breadcrumb-active">Inventory Management</span>
      </div>

      {/* Page Header */}
      <div className="page-header">
        <div className="page-header-left">
          <div className="page-title">Inventory Management</div>
          <div className="page-desc">Live stock of every product in every warehouse. Add or remove stock and see its full history.</div>
        </div>
        <div className="page-header-actions">
          <button className="btn btn-secondary" onClick={loadInventory} disabled={loading} style={{ gap: 6 }}>
            <RefreshCw size={14} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} /> Refresh
          </button>
          <button className="btn btn-primary" onClick={() => setAdjModalOpen(true)}>
            <Plus size={14} /> Create Stock Adjustment
          </button>
        </div>
      </div>

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginBottom: 16 }}>
        {stats.map(s => {
          const st = STAT_STYLES[s.tone]
          const Icon = s.icon
          const isSelected = s.filterKey === 'all' ? statusFilter === 'all' : statusFilter === s.filterKey
          return (
            <div
              key={s.label}
              onClick={() => { setStatusFilter(s.filterKey === 'all' || statusFilter === s.filterKey ? 'all' : s.filterKey); setPage(1) }}
              style={{
                background: isSelected ? st.iconBg : st.bg,
                border: `1.5px solid ${isSelected ? st.iconColor : st.borderColor}`,
                borderRadius: 10, padding: '14px 16px', cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: 12,
                boxShadow: isSelected ? `0 0 0 3px ${st.borderColor}` : 'var(--shadow)',
                transition: 'all 0.15s',
              }}
            >
              <div style={{ width: 40, height: 40, borderRadius: 9, flexShrink: 0, background: st.iconBg, border: `1px solid ${st.borderColor}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon size={17} style={{ color: st.iconColor }} />
              </div>
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: st.textColor, marginBottom: 2 }}>{s.label}</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: st.textColor, lineHeight: 1 }}>{s.val}</div>
                {s.sub && <div style={{ fontSize: 10.5, color: st.textColor, opacity: 0.8, marginTop: 3 }}>{s.sub}</div>}
              </div>
            </div>
          )
        })}
      </div>

      {/* ── FILTER BAR ── */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div style={{ padding: '12px 16px', borderBottom: activeFilters > 0 ? '1px solid var(--border)' : 'none', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div className="search-bar" style={{ flex: '1 1 240px', maxWidth: 320 }}>
            <Search size={15} />
            <input placeholder="Search product, code, brand, warehouse…" value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} />
            {search && (
              <button onClick={() => setSearch('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', padding: 0 }}>
                <X size={12} />
              </button>
            )}
          </div>

          <div style={{ width: 1, height: 24, background: 'var(--border)', flexShrink: 0 }} />
          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', flexShrink: 0 }}>Filters:</span>

          <FS val={statusFilterValue} setVal={v => { setStatusFilter(v || 'all'); setPage(1) }} ph="Status" opts={STATUS_OPTS} />
          {warehouseOpts.length > 0 && (
            <FS val={warehouseFilterValue} setVal={v => { setWFilter(v || 'all'); setPage(1) }} ph="Warehouse" opts={warehouseOpts} />
          )}

          {(search || activeFilters > 0) && (
            <button
              onClick={clearAll}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 12px', borderRadius: 7,
                fontSize: 12, fontWeight: 600, background: '#FEF2F2', color: '#DC2626', border: '1px solid #FECACA',
                cursor: 'pointer', whiteSpace: 'nowrap',
              }}
            >
              <RotateCcw size={12} /> Clear {activeFilters > 0 ? `(${activeFilters})` : ''}
            </button>
          )}
        </div>

        {activeFilters > 0 && (
          <div style={{ padding: '8px 16px', display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', marginRight: 2 }}>Active:</span>
            {statusFilterValue && chipX(`Status: ${STATUS_OPTS.find(o => o.value === statusFilterValue)?.label || statusFilterValue}`, () => setStatusFilter('all'))}
            {warehouseFilterValue && chipX(`Warehouse: ${warehouseOpts.find(o => o.value === warehouseFilterValue)?.label || warehouseFilterValue}`, () => setWFilter('all'))}
          </div>
        )}
      </div>

      {/* ── TABLE CARD ── */}
      <div className="card">
        <div className="card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <span className="card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            Live Stock
            <span style={{
              fontSize: 11.5, fontWeight: 800, color: '#1E2D4A', background: '#F4F6FA',
              border: '1px solid #000', padding: '2px 10px', borderRadius: 4, letterSpacing: '.2px',
            }}>
              {filtered.length}{filtered.length !== inventory.length ? ` of ${inventory.length}` : ''}
            </span>
          </span>
          <button
            type="button"
            onClick={() => { setShowAll(v => !v); setPage(1) }}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700,
              padding: '6px 12px', borderRadius: 6, cursor: 'pointer', whiteSpace: 'nowrap',
              border: '1px solid #FD5C02',
              background: showAll ? '#FD5C02' : '#FFF3EC',
              color: showAll ? '#fff' : '#FD5C02',
            }}
          >
            {showAll ? `Showing all ${total} · Show 10 per page` : `View All Stock (${total})`}
          </button>
        </div>

        {canDelete && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 16px', borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={toggleAll} disabled={!allIds.length}>
              {allSelected ? `Unselect all (${allIds.length})` : `Select all (${allIds.length})`}
            </button>
            <button type="button" className="btn btn-sm" disabled={!selected.size || deleting} onClick={deleteSelected}
              style={{ background: selected.size ? '#DC2626' : '#FCA5A5', color: '#fff', fontWeight: 700 }}>
              {deleting ? 'Deleting…' : `Delete selected${selected.size ? ` (${selected.size})` : ''}`}
            </button>
            {deleteMsg && <span style={{ fontSize: 12.5, fontWeight: 600, color: deleteMsg.startsWith('✓') ? '#059669' : '#DC2626' }}>{deleteMsg}</span>}
          </div>
        )}

        <style>{`
          /* ═══ Compact inventory table — same look as the Products table ═══ */
          .table-wrap.inv-compact { max-height: calc(100vh - 300px); overflow: auto; }
          .inv-compact table { border-collapse: separate; border-spacing: 0; width: 100%; }
          .inv-compact thead th {
            padding: 9px 12px !important;
            background: linear-gradient(135deg,#1E2D4A,#01152D) !important;
            color: #CBD9EC !important;
            font-family: Arial, Helvetica, sans-serif;
            font-size: 10px; font-weight: 800; letter-spacing: .6px; text-transform: uppercase;
            text-align: center !important; white-space: nowrap;
            border: none !important; border-right: 1px solid rgba(255,255,255,.18) !important;
            position: sticky; top: 0; z-index: 2;
          }
          .inv-compact thead th:first-child { border-radius: 10px 0 0 10px; }
          .inv-compact thead th:last-child  { border-radius: 0 10px 10px 0; border-right: none !important; }
          .inv-compact td {
            padding: 5px 10px; font-size: 13px; line-height: 1.25;
            font-family: Arial, Helvetica, sans-serif; font-weight: 700;
            text-align: center; color: #000;
            white-space: nowrap; vertical-align: middle;
            background: #fff;
            border-right: 1px solid #C7CFDA; border-bottom: 1px solid #C7CFDA;
          }
          .inv-compact td:first-child { border-left: 1px solid #C7CFDA; }
          .inv-compact tbody tr:first-child td { border-top: 1px solid #C7CFDA; }
          .inv-compact tbody tr:first-child td:first-child { border-top-left-radius: 10px; }
          .inv-compact tbody tr:first-child td:last-child  { border-top-right-radius: 10px; }
          .inv-compact tbody tr:last-child td:first-child  { border-bottom-left-radius: 10px; }
          .inv-compact tbody tr:last-child td:last-child   { border-bottom-right-radius: 10px; }
          .inv-compact tbody tr:hover td { background: #FFF8F3; }
          .inv-compact .inv-code { font-family: monospace; }
          .inv-compact .inv-name { max-width: 220px; overflow: hidden; text-overflow: ellipsis; margin: 0 auto; }
          .inv-compact .inv-muted { color: #94A3B8; font-weight: 400; }
        `}</style>

        <div className="table-wrap inv-compact">
          <table>
            <thead>
              <tr>
                {canDelete && <th aria-label="Select" />}
                <th>#</th>
                <th>Code</th>
                <th>Product</th>
                <th>Brand</th>
                <th>Warehouse</th>
                <th>Added By</th>
                <th>Avg Price</th>
                <th>GST</th>
                <th>Stock Value</th>
                <th>Total Qty</th>
                <th>Available</th>
                <th>Damaged</th>
                <th>Min Level</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={canDelete ? 16 : 15} style={{ padding: 36, color: 'var(--text-muted)', fontWeight: 400 }}>
                  <RefreshCw size={24} style={{ opacity: .3, display: 'block', margin: '0 auto 8px', animation: 'spin 1s linear infinite' }} />
                  Loading inventory…
                </td></tr>
              )}
              {!loading && filtered.length === 0 && (
                <tr><td colSpan={canDelete ? 16 : 15} style={{ padding: 36, color: 'var(--text-muted)', fontWeight: 400 }}>
                  <Package size={32} style={{ opacity: .2, display: 'block', margin: '0 auto 8px' }} />
                  {search || statusFilter !== 'all' || warehouseFilter !== 'all'
                    ? 'No matching records.'
                    : 'No inventory yet. Use “Create Stock Adjustment” to add stock.'}
                </td></tr>
              )}
              {!loading && paged.map((inv, i) => {
                const id    = String(inv._id || inv.id || i)
                const rowNo = (safePage - 1) * pageSize + i + 1
                const st    = stockStatus(inv)
                const ss    = STATUS_STYLE[st]
                const avail = availOf(inv)
                const phys  = physOf(inv)
                const blk   = Number(inv.blocked_stock)  || 0
                const alert = Number(inv.low_stock_alert) || 0
                const unit  = inv.unit || ''
                const rate  = Number(inv.purchase_rate)  || 0
                const gst   = inv.gst_percent
                const value = avail * rate
                const dash  = <span className="inv-muted">—</span>

                return (
                  <tr key={id}>
                    {canDelete && <td><input type="checkbox" checked={selected.has(rowId(inv))} onChange={() => toggleOne(rowId(inv))} aria-label="Select row" /></td>}
                    <td style={{ color: '#64748B' }}>{rowNo}</td>
                    <td className="inv-code">{inv.product_code || dash}</td>
                    <td><div className="inv-name" title={inv.product_name || ''}>{inv.product_name || dash}</div></td>
                    <td>{inv.brand_name || dash}</td>
                    <td>{inv.warehouse_name || dash}</td>
                    <td style={{ fontSize: 12 }}><AddedBy type={inv.added_by_type} name={inv.added_by_name} company={companyOf(inv)} /></td>
                    <td>{rate > 0 ? `₹${fmtN(rate)}` : dash}</td>
                    <td>{gst != null ? `${gst}%` : dash}</td>
                    <td style={{ color: '#0f766e' }}>{value > 0 ? `₹${fmtN(value)}` : dash}</td>
                    <td style={{ color: '#1d4ed8' }}>{fmtN(phys)}</td>
                    <td>
                      <span style={{ display: 'inline-block', padding: '2px 12px', borderRadius: 20, fontWeight: 800, background: ss.bg, color: ss.color }}>
                        {fmtN(avail)}{unit ? ` ${unit}` : ''}
                      </span>
                    </td>
                    <td>
                      {blk > 0
                        ? <span style={{ display: 'inline-block', padding: '2px 9px', borderRadius: 20, fontWeight: 800, background: '#fff7ed', color: '#b45309', border: '1px solid #fed7aa' }}>{fmtN(blk)}</span>
                        : dash}
                    </td>
                    <td>{alert > 0 ? fmtN(alert) : dash}</td>
                    <td>
                      <span style={{ background: ss.bg, color: ss.color, border: `1px solid ${ss.border}`, borderRadius: 20, padding: '3px 10px', fontWeight: 700, fontSize: 11, whiteSpace: 'nowrap' }}>
                        {ss.label}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                        <button title="View stock details" onClick={() => openView(inv)}
                          style={{ ...iconBtn, background: '#eff6ff', border: '1px solid #bfdbfe', color: '#2563eb' }}>
                          <Eye size={14} />
                        </button>
                        <button title="Add or remove stock" onClick={() => { setAdjustTarget(inv); setAdjForm({ adjustment: '', reason: '', purchase_rate: inv.purchase_rate || '' }); setAdjMsg('') }}
                          style={{ ...iconBtn, background: '#f0fdf4', border: '1px solid #a7f3d0', color: '#059669' }}>
                          <Edit3 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {total > 0 && (
          <div className="pagination">
            <span className="pagination-info">
              {showAll ? `Showing all ${total}` : `${(safePage - 1) * pageSize + 1}–${Math.min(safePage * pageSize, total)} of ${total}`}
            </span>
            <button
              className={`pagination-btn${showAll ? ' active' : ''}`}
              style={{ width: 'auto', padding: '0 12px', fontWeight: 600, whiteSpace: 'nowrap' }}
              onClick={() => { setShowAll(v => !v); setPage(1) }}
            >
              {showAll ? 'Show 10 per page' : 'View All Stock'}
            </button>
            {!showAll && (
              <>
                <button className="pagination-btn" disabled={safePage === 1} onClick={() => setPage(p => Math.max(1, p - 1))}>
                  <ChevronLeft size={13} />
                </button>
                {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
                  const n = totalPages <= 5 ? i + 1 : Math.max(1, Math.min(safePage - 2, totalPages - 4)) + i
                  return (
                    <button key={n} className={`pagination-btn${n === safePage ? ' active' : ''}`} onClick={() => setPage(n)}>
                      {n}
                    </button>
                  )
                })}
                <button className="pagination-btn" disabled={safePage === totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>
                  <ChevronRight size={13} />
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* ── Quick adjust modal ── */}
      {adjustTarget && (
        <div className="modal-overlay" onClick={() => { setAdjustTarget(null); setAdjMsg('') }}>
          <div className="modal" style={{ maxWidth:480 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                <Edit3 size={16} style={{ color:'var(--primary)' }}/>
                <span className="modal-title">Adjust Stock</span>
              </div>
              <button className="modal-close" onClick={() => { setAdjustTarget(null); setAdjMsg('') }}><X size={16}/></button>
            </div>
            <div style={{ padding:20 }}>
              <div style={{ background:'var(--bg)', borderRadius:8, padding:'10px 14px', marginBottom:16, border:'1px solid var(--border)' }}>
                <div style={{ fontWeight:800, fontSize:14 }}>{adjustTarget.product_name}</div>
                <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:3 }}>
                  {adjustTarget.product_code && <span style={{ fontFamily:'monospace' }}>{adjustTarget.product_code} · </span>}
                  Available: <strong>{fmtN(availOf(adjustTarget))} {adjustTarget.unit}</strong>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Adjustment Quantity *</label>
                {/* Plain text box: changes only by typing (no scroll / arrow / spinner). Enter saves. */}
                <input className="form-control" type="text" inputMode="decimal" autoComplete="off" autoFocus
                  placeholder="+ to add   /   − to remove"
                  value={adjForm.adjustment}
                  onChange={e => {
                    const v = e.target.value.replace(/[^\d.-]/g, '')
                    if (/^-?\d*\.?\d*$/.test(v)) setAdjForm(f => ({ ...f, adjustment: v }))
                  }}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (!adjSaving) handleAdjust() } }}/>
                {adjForm.adjustment && Number(adjForm.adjustment) !== 0 && (
                  <div style={{ marginTop:6, fontSize:12, fontWeight:600, color: Number(adjForm.adjustment) > 0 ? '#059669' : '#dc2626' }}>
                    {Number(adjForm.adjustment) > 0
                      ? `▲ Add ${fmtN(Math.abs(Number(adjForm.adjustment)))} ${adjustTarget.unit}`
                      : `▼ Remove ${fmtN(Math.abs(Number(adjForm.adjustment)))} ${adjustTarget.unit}`}
                  </div>
                )}
              </div>
              <div className="form-group">
                <label className="form-label">Reason / Note</label>
                <input className="form-control"
                  placeholder="e.g. Physical count correction, damaged goods"
                  value={adjForm.reason}
                  onChange={e => setAdjForm(f => ({ ...f, reason: e.target.value }))}/>
              </div>

              {adjMsg && (
                <div style={{
                  padding:'8px 12px', borderRadius:8, fontSize:12, fontWeight:600,
                  background: adjMsg.startsWith('✓') ? '#ecfdf5' : '#fef2f2',
                  color:      adjMsg.startsWith('✓') ? '#059669' : '#dc2626',
                  border:     `1px solid ${adjMsg.startsWith('✓') ? '#a7f3d0' : '#fecaca'}`,
                }}>
                  {adjMsg}
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => { setAdjustTarget(null); setAdjMsg('') }}>Cancel</button>
              <button className="btn btn-primary" disabled={adjSaving || !adjForm.adjustment} onClick={handleAdjust}>
                {adjSaving ? 'Saving…' : 'Apply Adjustment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Stock Details (View) panel ── */}
      {viewTarget && (() => {
        const d      = viewDetail || viewTarget
        const avail  = availOf(d)
        const phys   = physOf(d)
        const res    = Number(d.reserved_stock) || 0
        const blk    = Number(d.blocked_stock)  || 0
        const packed = Number(d.packed_stock)   || 0
        const disp   = Number(d.dispatched_qty) || 0
        const rate   = Number(d.purchase_rate)  || 0
        const value  = avail * rate
        const prod   = viewDetail?.product_id && typeof viewDetail.product_id === 'object' ? viewDetail.product_id : {}
        const st     = stockStatus(d)
        const ss     = STATUS_STYLE[st]
        const moves  = viewDetail?.movements || []
        const unit   = d.unit || prod.unit || ''

        return (
          <div className="modal-overlay" onClick={() => setViewTarget(null)}>
            <div className="modal" style={{ maxWidth:820, width:'96%', maxHeight:'92vh', overflowY:'auto' }} onClick={e => e.stopPropagation()}>
              <div className="modal-header">
                <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                  <Package size={17} style={{ color:'var(--primary)' }}/>
                  <span className="modal-title">Stock Details — {d.product_name || prod.name || d.product_code}</span>
                </div>
                <button className="modal-close" onClick={() => setViewTarget(null)}><X size={18}/></button>
              </div>

              <div style={{ padding:20 }}>
                {/* Status badge line */}
                <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:16 }}>
                  <span style={{ background:ss.bg, color:ss.color, border:`1px solid ${ss.border}`, borderRadius:20, padding:'4px 12px', fontWeight:800, fontSize:12 }}>{ss.label}</span>
                  {viewLoading && <span style={{ fontSize:12, color:'var(--text-muted)' }}><RefreshCw size={12} style={{ verticalAlign:'-2px', animation:'spin 1s linear infinite' }}/> Loading…</span>}
                </div>

                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:16 }}>
                  {/* Product Information */}
                  <div style={{ background:'#f0f7ff', border:'1px solid #dbeafe', borderRadius:12, padding:16 }}>
                    <div style={secLabel}>Product Information</div>
                    <InfoRow label="Product Code" value={d.product_code || prod.code || '—'} mono />
                    <InfoRow label="Item Name"    value={d.product_name || prod.name || '—'} />
                    <InfoRow label="Brand"        value={d.brand_name || prod.brand_id?.name || '—'} />
                    <InfoRow label="Category"     value={d.category_name || prod.category_id?.name || '—'} />
                    {prod.hsn_code && <InfoRow label="HSN Code" value={prod.hsn_code} mono />}
                    {prod.size && <InfoRow label="Size" value={prod.size} />}
                    <InfoRow label="Unit"         value={unit || '—'} />
                  </div>

                  {/* Stock Summary */}
                  <div style={{ background:'#f8fafc', border:'1px solid var(--border)', borderRadius:12, padding:16 }}>
                    <div style={secLabel}>Stock Summary</div>
                    <InfoRow label="Warehouse"       value={d.warehouse_name || 'Unassigned'} />
                    <InfoRow label="Physical (Total)" value={`${fmtN(phys)} ${unit}`} strong />
                    <InfoRow label="Available (Net)"  value={`${fmtN(avail)} ${unit}`} valueColor={ss.color} strong />
                    <InfoRow label="Reserved"         value={`${fmtN(res)} ${unit}`} valueColor={res > 0 ? '#7c3aed' : undefined} />
                    <InfoRow label="Packed"           value={`${fmtN(packed)} ${unit}`} />
                    <InfoRow label="Damaged / QC"     value={`${fmtN(blk)} ${unit}`} valueColor={blk > 0 ? '#b45309' : undefined} />
                    <InfoRow label="Total Dispatched" value={`${fmtN(disp)} ${unit}`} />
                    <InfoRow label="Total Stock Value" value={value > 0 ? `₹${fmtN(value)}` : '—'} />
                  </div>
                </div>

                {/* Movement history */}
                <div style={{ marginTop:16 }}>
                  <div style={secLabel}>Recent Stock Movements</div>
                  {moves.length === 0 ? (
                    <div style={{ textAlign:'center', color:'var(--text-muted)', fontSize:13, padding:'20px 0', border:'1px dashed var(--border)', borderRadius:10 }}>
                      No stock movement history yet.
                    </div>
                  ) : (
                    <div className="table-wrap" style={{ border:'1px solid var(--border)', borderRadius:10 }}>
                      <table>
                        <thead>
                          <tr>
                            <th style={th}>Date</th>
                            <th style={th}>Type</th>
                            <th style={th}>Reference</th>
                            <th style={{ ...th, textAlign:'center' }}>Qty In</th>
                            <th style={{ ...th, textAlign:'center' }}>Qty Out</th>
                            <th style={{ ...th, textAlign:'center' }}>Balance</th>
                            <th style={th}>Remarks</th>
                          </tr>
                        </thead>
                        <tbody>
                          {moves.map((m, i) => {
                            const isIn = m.movement_type === 'Stock In' || m.movement_type === 'Transfer In'
                            const ref  = movementRef(m)
                            return (
                              <tr key={m._id || i}>
                                <td style={{ ...td, fontSize:12, whiteSpace:'nowrap' }}>{m.movement_date ? new Date(m.movement_date).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '—'}</td>
                                <td style={{ ...td, fontSize:12 }}>
                                  <span style={{
                                    display:'inline-block', padding:'2px 8px', borderRadius:5, fontSize:11, fontWeight:700,
                                    color: isIn ? '#059669' : '#dc2626',
                                    background: isIn ? '#ecfdf5' : '#fef2f2',
                                    border: `1px solid ${isIn ? '#a7f3d0' : '#fecaca'}`,
                                  }}>{isIn ? 'IN' : 'OUT'}</span>
                                  <div style={{ fontSize:10, color:'var(--text-muted)', marginTop:2 }}>{ref.source}</div>
                                </td>
                                <td style={{ ...td, fontSize:11.5 }}>
                                  <div style={{ fontFamily:'monospace', fontWeight:600 }}>{ref.code}</div>
                                </td>
                                <td style={{ ...td, textAlign:'center', fontWeight:700, color:'#059669' }}>{isIn ? fmtN(m.quantity) : '—'}</td>
                                <td style={{ ...td, textAlign:'center', fontWeight:700, color:'#dc2626' }}>{!isIn ? fmtN(m.quantity) : '—'}</td>
                                <td style={{ ...td, textAlign:'center', fontSize:12, fontWeight:700 }}>{fmtN(m.new_stock)}</td>
                                <td style={{ ...td, fontSize:12, color:'var(--text-muted)', maxWidth:220, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{m.notes || '—'}</td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {/* ── Create Stock Adjustment (multi-product add/remove) ── */}
      <StockAdjustmentModal
        open={adjModalOpen}
        onClose={() => setAdjModalOpen(false)}
        onSaved={loadInventory}
      />

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </>
  )
}

/* ── Friendly source label + reference code for a stock movement ── */
function movementRef(m) {
  const rt = String(m.reference_type || '').toLowerCase()
  const source = rt.includes('purchase') ? 'Purchase / GRN'
    : rt.includes('sale')     ? 'Sale / Dispatch'
    : rt.includes('order')    ? 'Order'
    : rt.includes('transfer') ? 'Transfer'
    : rt.includes('manual')   ? 'Manual Adjustment'
    : (m.reference_type || '—')
  const code = m.invoice_number || m.reference_id || '—'
  return { source, code }
}

/* ── "Added By" badge — Admin / Staff App / Retailer App + person name ── */
/* Company that owns the stock row's product (name only).
   The platform's own company ("EzyEnquiry Admin", code ADMIN-…) is shown as "EzyEnquiry". */
function companyOf(inv) {
  const co = inv.product_id && typeof inv.product_id === 'object' && typeof inv.product_id.company_id === 'object'
    ? inv.product_id.company_id : null
  const name = inv.added_by_company || co?.name || ''
  const code = String(inv.added_by_company_code || co?.company_code || '').toUpperCase()
  return code.startsWith('ADMIN') ? name.replace(/\s+admin$/i, '') : name
}

function AddedBy({ type, name, company }) {
  // Only the company name; the old type badge is the fallback when it is unknown.
  if (company) {
    return <div style={{ fontSize: 12, fontWeight: 700, color: '#1E2D4A' }}>{company}</div>
  }
  const t = String(type || '').toLowerCase()
  const cfg = t.includes('staff')
    ? { label: 'Staff App',    color: '#7c3aed', bg: '#f5f3ff', border: '#ddd6fe' }
    : t.includes('retail')
    ? { label: 'Retailer App', color: '#0369a1', bg: '#eff6ff', border: '#bfdbfe' }
    : t.includes('whole')
    ? { label: 'Wholesaler',   color: '#b45309', bg: '#fff7ed', border: '#fed7aa' }
    : t.includes('admin')
    ? { label: 'Admin',        color: '#1d4ed8', bg: '#eef2ff', border: '#c7d2fe' }
    : { label: 'Unknown',      color: '#475569', bg: '#f1f5f9', border: '#e2e8f0' }
  return (
    <div>
      <span style={{
        display:'inline-block', fontSize:10, fontWeight:800, letterSpacing:'.03em',
        color: cfg.color, background: cfg.bg, border:`1px solid ${cfg.border}`,
        borderRadius:5, padding:'2px 7px',
      }}>{cfg.label}</span>
      {name ? <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:3 }}>{name}</div> : null}
    </div>
  )
}

/* ── Label/value row used in the Stock Details panel ── */
function InfoRow({ label, value, mono, strong, valueColor }) {
  return (
    <div style={{ display:'flex', justifyContent:'space-between', alignItems:'baseline', gap:12, padding:'5px 0', borderBottom:'1px dashed rgba(0,0,0,.06)' }}>
      <span style={{ fontSize:12, color:'var(--text-muted)' }}>{label}</span>
      <span style={{
        fontSize:13, textAlign:'right',
        fontWeight: strong ? 800 : 600,
        fontFamily: mono ? 'monospace' : 'inherit',
        color: valueColor || 'var(--text)',
      }}>{value}</span>
    </div>
  )
}

/* ── Shared micro-styles ── */
const th = {
  padding:'9px 12px', textAlign:'left',
  fontSize:11, fontWeight:700, textTransform:'uppercase', letterSpacing:'.4px',
  color:'var(--text-muted)', whiteSpace:'nowrap', borderBottom:'1px solid var(--border)',
}
const td = { padding:'10px 12px', fontSize:13, verticalAlign:'middle' }
const emptyCell = { textAlign:'center', padding:40, color:'var(--text-muted)' }
const iconBtn = { display:'flex', alignItems:'center', justifyContent:'center', width:28, height:28, borderRadius:7, cursor:'pointer', flexShrink:0 }
const secLabel = { fontSize:11, fontWeight:800, textTransform:'uppercase', letterSpacing:'.06em', color:'var(--primary)', marginBottom:10 }
