import { useState, useEffect, useMemo, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Boxes, AlertTriangle, Package, Warehouse, RefreshCw, PackageX, IndianRupee, Lock, Truck,
  Layers, ShieldAlert, Plus, Eye, ArrowDownLeft, ArrowUpRight, ArrowLeftRight, SlidersHorizontal,
} from 'lucide-react'
import { inventoryApi } from '../api/inventoryApi'
import './InventoryDashboard.css'

const fmtN = n => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })
const fmtMoney = n => {
  const v = Number(n || 0), abs = Math.abs(v)
  if (abs >= 1e7) return `₹${(v / 1e7).toFixed(2)}Cr`
  if (abs >= 1e5) return `₹${(v / 1e5).toFixed(2)}L`
  if (abs >= 1e3) return `₹${(v / 1e3).toFixed(1)}k`
  return `₹${v.toLocaleString('en-IN')}`
}
const num = v => Number(v) || 0
const availOf = r => (num(r.available_stock) > 0 ? num(r.available_stock) : num(r.current_stock))
const physOf = r => (num(r.physical_stock) > 0 ? num(r.physical_stock) : num(r.current_stock))
const listOf = (res, key) => {
  const d = res?.data || res
  return Array.isArray(d) ? d : (Array.isArray(d?.[key]) ? d[key] : [])
}
const when = d => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—')

// Movement label + colour for the activity feed.
function movementKind(m) {
  const t = String(m.movement_type || '')
  const isIn = num(m.inward) > 0 || ['Stock In', 'Transfer In', 'Sales Return', 'Opening', 'Transit In'].includes(t)
  if (t.startsWith('Transfer') || t.startsWith('Transit')) return { label: 'Transfer', tone: 'blue', Icon: ArrowLeftRight }
  if (t === 'Adjustment') return { label: 'Adjustment', tone: 'purple', Icon: SlidersHorizontal }
  if (t === 'Sales Return') return { label: 'Sales Return', tone: 'green', Icon: ArrowDownLeft }
  if (isIn) return { label: t === 'Opening' ? 'Opening' : 'Stock In', tone: 'green', Icon: ArrowDownLeft }
  return { label: t === 'Dispatch' ? 'Dispatch' : 'Stock Out', tone: 'red', Icon: ArrowUpRight }
}

export default function InventoryDashboard() {
  const navigate = useNavigate()
  const [rows, setRows] = useState([])
  const [warehouses, setWarehouses] = useState([])
  const [movements, setMovements] = useState([])
  const [inTransit, setInTransit] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('category')
  const [updatedAt, setUpdatedAt] = useState(null)

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    setError('')
    const [invRes, whRes, movRes, trfRes] = await Promise.allSettled([
      inventoryApi.list({ limit: 500, _t: Date.now() }),
      inventoryApi.listWarehouses(),
      inventoryApi.listMovements({ limit: 10 }),
      inventoryApi.listTransfers({ status: 'In Transit', limit: 200 }),
    ])
    if (invRes.status === 'fulfilled') setRows(listOf(invRes.value, 'inventory').filter(r => r.product_id))
    else setError(invRes.reason?.response?.data?.message || 'Could not load inventory.')
    if (whRes.status === 'fulfilled') setWarehouses(listOf(whRes.value, 'warehouses'))
    if (movRes.status === 'fulfilled') setMovements(listOf(movRes.value, 'movements'))
    if (trfRes.status === 'fulfilled') {
      setInTransit(listOf(trfRes.value, 'transfers')
        .filter(t => t.status === 'In Transit')
        .reduce((a, t) => a + num(t.quantity), 0))
    }
    setUpdatedAt(new Date())
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
    const id = setInterval(() => load(true), 60000)   // keep the numbers fresh without a page reload
    return () => clearInterval(id)
  }, [load])

  const stats = useMemo(() => {
    let physical = 0, available = 0, reserved = 0, damaged = 0, value = 0, low = 0, out = 0
    const products = new Set()
    for (const r of rows) {
      const av = availOf(r), ph = physOf(r), alert = num(r.low_stock_alert)
      products.add(String(r.product_id?._id || r.product_id))
      physical += ph; available += av
      reserved += num(r.reserved_stock) + num(r.picking_stock) + num(r.packed_stock)
      damaged += num(r.blocked_stock)
      value += ph * num(r.purchase_rate)
      const everStocked = num(r.stock_in) > 0 || ph > 0
      if (av <= 0 && everStocked) out++
      else if (av > 0 && alert > 0 && av <= alert) low++
    }
    return { physical, available, reserved, damaged, value, low, out, products: products.size }
  }, [rows])

  const alerts = useMemo(() => rows
    .map(r => ({ r, av: availOf(r), alert: num(r.low_stock_alert), reorder: num(r.reorder_level) || num(r.low_stock_alert) }))
    .filter(x => x.alert > 0 && x.av <= x.alert && (x.av > 0 || num(x.r.stock_in) > 0 || physOf(x.r) > 0))
    .sort((a, b) => a.av - b.av), [rows])

  // Stock overview grouped by the chosen dimension.
  const overview = useMemo(() => {
    const keyOf = {
      category: r => r.category_name || 'Uncategorised',
      brand: r => r.brand_name || 'No brand',
      warehouse: r => r.warehouse_name || 'No warehouse',
      product: r => r.product_name || '—',
    }[tab]
    const map = new Map()
    for (const r of rows) {
      const k = keyOf(r)
      const g = map.get(k) || { name: k, qty: 0, value: 0, items: 0 }
      g.qty += physOf(r); g.value += physOf(r) * num(r.purchase_rate); g.items++
      map.set(k, g)
    }
    const list = [...map.values()].filter(g => g.qty > 0).sort((a, b) => b.qty - a.qty)
    const max = Math.max(1, ...list.map(g => g.qty))
    return { list: list.slice(0, 8), max, hidden: Math.max(0, list.length - 8) }
  }, [rows, tab])

  const kpis = [
    { label: 'Total Stock Value', value: fmtMoney(stats.value), full: `₹${fmtN(stats.value)}`, icon: IndianRupee, tone: 'green' },
    { label: 'Total Products', value: fmtN(stats.products), icon: Package, tone: 'blue' },
    { label: 'Physical Stock', value: fmtN(stats.physical), icon: Boxes, tone: 'indigo' },
    { label: 'Available Stock', value: fmtN(stats.available), icon: Layers, tone: 'green' },
    { label: 'Reserved Stock', value: fmtN(stats.reserved), icon: Lock, tone: 'purple' },
    { label: 'Damaged Stock', value: fmtN(stats.damaged), icon: ShieldAlert, tone: 'orange' },
    { label: 'Low Stock Products', value: fmtN(stats.low), icon: AlertTriangle, tone: 'yellow' },
    { label: 'Out of Stock', value: fmtN(stats.out), icon: PackageX, tone: 'red', hint: 'Products that had stock and are now at zero' },
    { label: 'Stock In Transit', value: fmtN(inTransit), icon: Truck, tone: 'teal' },
    { label: 'Warehouses', value: fmtN(warehouses.length), icon: Warehouse, tone: 'blue' },
  ]
  const TABS = [['category', 'Category'], ['brand', 'Brand'], ['warehouse', 'Warehouse'], ['product', 'Product']]

  return (
    <div className="idash">
      <div className="idash-head">
        <div>
          <div className="idash-title">Inventory Dashboard</div>
          <div className="idash-sub">
            Live stock from your inventory records{updatedAt ? ` · updated ${updatedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''}
          </div>
        </div>
        <div className="idash-actions">
          <button className="btn btn-secondary btn-sm" onClick={() => load()} disabled={loading}>
            <RefreshCw size={13} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} /> Refresh
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/purchase-inventory/inventory-management')}>
            <Eye size={13} /> View Stock
          </button>
          <button className="btn btn-primary btn-sm" onClick={() => navigate('/purchase-inventory/stock-adjustment')}>
            <Plus size={13} /> Stock Adjustment
          </button>
        </div>
      </div>

      {error && <div className="idash-error">{error} <button onClick={() => load()}>Retry</button></div>}

      <div className="idash-kpis">
        {kpis.map(k => {
          const Icon = k.icon
          return (
            <div className={`ikpi ikpi-${k.tone}`} key={k.label} title={k.hint || k.full || undefined}>
              <div className="ikpi-icon"><Icon /></div>
              <div className="ikpi-body">
                <div className="ikpi-label">{k.label}</div>
                <div className="ikpi-value">{loading ? '…' : k.value}</div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="idash-grid">
        {/* Stock overview */}
        <div className="icard">
          <div className="icard-head">
            <span className="icard-title">Stock Overview</span>
            <div className="itabs">
              {TABS.map(([key, label]) => (
                <button key={key} className={`itab${tab === key ? ' on' : ''}`} onClick={() => setTab(key)}>{label}</button>
              ))}
            </div>
          </div>
          <div className="icard-body">
            {overview.list.length === 0 && <div className="idash-empty">{loading ? 'Loading…' : 'No stock to show yet'}</div>}
            {overview.list.map(g => (
              <div className="ibar" key={g.name}>
                <div className="ibar-top">
                  <span className="ibar-name" title={g.name}>{g.name}</span>
                  <span className="ibar-val"><b>{fmtN(g.qty)}</b> <i>{fmtMoney(g.value)}</i></span>
                </div>
                <div className="ibar-track"><div className="ibar-fill" style={{ width: `${Math.max(3, (g.qty / overview.max) * 100)}%` }} /></div>
              </div>
            ))}
            {overview.hidden > 0 && <div className="idash-more">+ {overview.hidden} more</div>}
          </div>
        </div>

        {/* Low stock alerts */}
        <div className="icard">
          <div className="icard-head">
            <span className="icard-title"><AlertTriangle size={14} color="#D97706" /> Low Stock Alerts</span>
            <span className="icount warn">{alerts.length}</span>
          </div>
          <div className="icard-body flush">
            {alerts.length === 0 ? (
              <div className="idash-empty">{loading ? 'Loading…' : 'All stock levels are healthy'}</div>
            ) : (
              <table className="itable">
                <thead><tr><th>Product</th><th>Warehouse</th><th>Avail.</th><th>Reorder</th></tr></thead>
                <tbody>
                  {alerts.map(({ r, av, reorder }) => (
                    <tr key={r._id}>
                      <td>
                        <div className="itable-name" title={r.product_name}>{r.product_name || '—'}</div>
                        <div className="itable-code">{r.product_code || ''}</div>
                      </td>
                      <td className="itable-muted">{r.warehouse_name || '—'}</td>
                      <td><span className={`ipill ${av <= 0 ? 'red' : 'yellow'}`}>{fmtN(av)}</span></td>
                      <td className="itable-muted">{fmtN(reorder)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Recent activity */}
        <div className="icard">
          <div className="icard-head">
            <span className="icard-title">Recent Activity</span>
            <button className="ilink" onClick={() => navigate('/purchase-inventory/stock-ledger')}>View ledger</button>
          </div>
          <div className="icard-body flush">
            {movements.length === 0 ? (
              <div className="idash-empty">{loading ? 'Loading…' : 'No stock movements yet'}</div>
            ) : movements.map(m => {
              const kind = movementKind(m)
              const Icon = kind.Icon
              const name = m.product_name || m.product_id?.name || '—'
              return (
                <div className="iact" key={m._id}>
                  <span className={`iact-icon ${kind.tone}`}><Icon size={13} /></span>
                  <div className="iact-main">
                    <div className="iact-title" title={name}>{name}</div>
                    <div className="iact-sub">{kind.label} · {m.warehouse_id?.name || m.warehouse_name || 'No warehouse'} · {when(m.movement_date)}</div>
                  </div>
                  <span className={`iact-qty ${kind.tone}`}>{kind.tone === 'red' ? '−' : kind.tone === 'green' ? '+' : ''}{fmtN(m.quantity)}</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
