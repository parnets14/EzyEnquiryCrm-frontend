import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ComposedChart, Bar, Line, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import {
  TrendingUp, ShoppingBag, MessageSquare, Package, CreditCard, ShoppingCart,
  PackagePlus, Boxes, Receipt, ArrowUpRight, ArrowDownRight, Minus, Users,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { MODULES, canAccess, onPermissionsChange, hasFeature } from '../config/permissions'
import './Dashboard.css'

const statusColors = {
  New: 'badge-blue', Viewed: 'badge-cyan', Replied: 'badge-yellow',
  Negotiation: 'badge-orange', Confirmed: 'badge-green', Cancelled: 'badge-red',
}

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`

// Compact money for KPI cards: 1.2L, 3.4Cr, 12.5k
const inrShort = (n) => {
  const v = Number(n || 0)
  const abs = Math.abs(v)
  if (abs >= 1e7) return `₹${(v / 1e7).toFixed(2)}Cr`
  if (abs >= 1e5) return `₹${(v / 1e5).toFixed(2)}L`
  if (abs >= 1e3) return `₹${(v / 1e3).toFixed(1)}k`
  return `₹${v.toLocaleString('en-IN')}`
}

const axisMoney = (v) => {
  const abs = Math.abs(v)
  if (abs >= 1e7) return `₹${+(v / 1e7).toFixed(1)}Cr`
  if (abs >= 1e5) return `₹${+(v / 1e5).toFixed(1)}L`
  if (abs >= 1e3) return `₹${+(v / 1e3).toFixed(0)}k`
  return `₹${v}`
}

// Percent change between two numbers; null when there is no base to compare to.
const pctChange = (cur, prev) => (prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null)

// Small trend line with a soft fill under it.
function Sparkline({ data = [], w = 84, h = 32 }) {
  if (data.length < 2 || data.every(v => !v)) return null
  const min = Math.min(...data), max = Math.max(...data)
  const span = max - min || 1
  const pts = data.map((v, i) => [(i / (data.length - 1)) * w, h - 3 - ((v - min) / span) * (h - 7)])
  const line = pts.map(p => p.join(',')).join(' ')
  const area = `0,${h} ${line} ${w},${h}`
  return (
    <svg className="kpi-spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polygon points={area} fill="currentColor" opacity="0.12" />
      <polyline points={line} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="chart-tip">
      <div className="chart-tip-title">{label}</div>
      {payload.map(p => (
        <div className="chart-tip-row" key={p.dataKey}>
          <span><i className="pdot" style={{ background: p.color || p.stroke }} />{p.name}</span>
          <b>{inr(p.value)}</b>
        </div>
      ))}
    </div>
  )
}

export default function Dashboard({
  inventory = [], purchases = [], enquiries = [], orders = [],
  dispatches = [], sales = [], payments = { receivables: [], payables: [], history: [] },
  dashboardStats = null, customers = [], products = [],
}) {
  const navigate = useNavigate()
  const { user } = useAuth()

  // Re-render when live permissions finish loading so quick actions stay accurate.
  const [, setPermTick] = useState(0)
  useEffect(() => onPermissionsChange(() => setPermTick(t => t + 1)), [])

  // ── Prefer live dashboardStats from API, fall back to local calcs ─
  const todaySales      = dashboardStats?.todaySales      ?? sales.reduce((a, s) => a + (s.total_amount || s.total || 0), 0)
  const totalPurchase   = dashboardStats?.totalPurchase   ?? purchases.reduce((a, p) => a + (p.total_amount || p.total || 0), 0)
  const pendingOrders   = dashboardStats?.pendingOrders   ?? orders.filter(o => !['Delivered', 'Cancelled'].includes(o.status)).length
  const activeEnquiries = enquiries.filter(e => !['Confirmed', 'Cancelled'].includes(e.status)).length
  const newEnquiries    = enquiries.filter(e => e.status === 'New').length
  const inTransit       = dispatches.filter(d => ['Dispatched', 'In Transit'].includes(d.status)).length

  // Stock derived values
  const totalStock    = dashboardStats?.totalStock ?? inventory.reduce((a, i) => a + (i.current_stock ?? i.current ?? 0), 0)
  const lowStockItems = inventory.filter(i => (i.current_stock ?? i.current ?? 0) <= (i.low_stock_alert ?? i.lowAlert ?? 0))
  const outstandingRcv = dashboardStats?.totalOutstanding ?? (payments.receivables || []).reduce((a, r) => a + (r.outstanding || 0), 0)
  const receivablesPending = (payments.receivables || []).filter(r => r.outstanding > 0).length

  // Chart data — last 6 months, fully dynamic from purchases + sales props
  const rawTrend = dashboardStats?.trend || []
  const chartData = useMemo(() => {
    if (rawTrend.length > 0) {
      return rawTrend.map(t => ({
        month:    t.period || t.month || '',
        sales:    t.total_sales    || t.sales    || 0,
        purchase: t.total_purchase || t.purchase || 0,
        profit:   (t.total_sales || t.sales || 0) - (t.total_purchase || t.purchase || 0),
      }))
    }

    const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
    const now = new Date()
    const slots = []
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      slots.push({
        key:      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        month:    `${MONTH_NAMES[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`,
        sales:    0,
        purchase: 0,
        profit:   0,
      })
    }

    purchases.forEach(p => {
      const raw = p.purchase_date || p.date || ''
      if (!raw) return
      const d = new Date(raw)
      if (isNaN(d.getTime())) return
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      const slot = slots.find(s => s.key === key)
      if (slot) slot.purchase += (p.total_amount || p.total || 0)
    })

    sales.forEach(s => {
      const raw = s.sale_date || s.date || s.created_at || ''
      if (!raw) return
      const d = new Date(raw)
      if (isNaN(d.getTime())) return
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      const slot = slots.find(sl => sl.key === key)
      if (slot) slot.sales += (s.total_amount || s.amount || s.total || 0)
    })

    slots.forEach(s => { s.profit = s.sales - s.purchase })
    return slots
  }, [rawTrend, purchases, sales])

  const recentEnquiries = dashboardStats?.recentEnquiries || enquiries.slice(0, 5)

  // ── Month-wise totals (from raw sales + purchases) ──
  const monthlyMap = useMemo(() => {
    const map = {}   // key 'YYYY-MM' -> { sales, purchase }
    const bump = (raw, field, val) => {
      if (!raw) return
      const d = new Date(raw)
      if (isNaN(d.getTime())) return
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      map[key] = map[key] || { sales: 0, purchase: 0 }
      map[key][field] += (val || 0)
    }
    sales.forEach(s => bump(s.sale_date || s.date || s.created_at, 'sales', s.total_amount || s.amount || s.total || 0))
    purchases.forEach(p => bump(p.purchase_date || p.date, 'purchase', p.total_amount || p.total || 0))
    return map
  }, [sales, purchases])

  const monthKey = (offset = 0) => {
    const d = new Date(new Date().getFullYear(), new Date().getMonth() + offset, 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  }
  const nowKey = monthKey(0)
  const [selectedMonth, setSelectedMonth] = useState(nowKey)

  const selMonthData = monthlyMap[selectedMonth] || { sales: 0, purchase: 0 }
  const selProfit = selMonthData.sales - selMonthData.purchase
  const margin = selMonthData.sales > 0 ? `${Math.round((selProfit / selMonthData.sales) * 100)}%` : '—'

  const cur = monthlyMap[nowKey] || { sales: 0, purchase: 0 }
  const prev = monthlyMap[monthKey(-1)] || { sales: 0, purchase: 0 }
  const salesDelta = pctChange(cur.sales, prev.sales)
  const purchaseDelta = pctChange(cur.purchase, prev.purchase)

  // Delta line shown under each KPI value.
  const deltaLine = (pct, fallback) => (pct === null
    ? { dir: 'flat', text: fallback }
    : { dir: pct >= 0 ? 'up' : 'down', text: `${Math.abs(pct)}% vs last month` })

  // ── What this company's plan shows (Free = basic, Silver = standard, Gold+ = advanced) ──
  const role = user?.role
  const showChart  = canAccess(role, MODULES.SALES) && hasFeature(role, 'dashboard_standard')
  const showProfit = showChart && canAccess(role, MODULES.PURCHASES) && hasFeature(role, 'dashboard_advanced')
  const showEnquiryCard = canAccess(role, MODULES.ENQUIRIES)
  const showOrderCard = canAccess(role, MODULES.ORDERS)
  const cardCount = [showChart, showEnquiryCard, showOrderCard].filter(Boolean).length

  // ── KPI cards ──
  const allKpis = [
    {
      module: MODULES.SALES,
      label: "Today's Sales", value: inrShort(todaySales), full: inr(todaySales), icon: TrendingUp, tint: 'blue',
      spark: chartData.map(d => d.sales),
      delta: deltaLine(salesDelta, `${sales.length} invoice${sales.length !== 1 ? 's' : ''}`),
    },
    {
      module: MODULES.PURCHASES,
      label: 'Purchase', value: inrShort(totalPurchase), full: inr(totalPurchase), icon: ShoppingBag, tint: 'green',
      spark: chartData.map(d => d.purchase),
      delta: deltaLine(purchaseDelta, `${purchases.length} entr${purchases.length !== 1 ? 'ies' : 'y'}`),
    },
    {
      module: MODULES.INVENTORY,
      label: 'Stock Available', value: `${Number(totalStock).toLocaleString('en-IN', { maximumFractionDigits: 0 })} Pcs`, icon: Package, tint: 'orange',
      delta: lowStockItems.length > 0
        ? { dir: 'down', text: `${lowStockItems.length} low on stock` }
        : { dir: 'up', text: 'All stock OK' },
    },
    {
      module: MODULES.PAYMENTS,
      label: 'Outstanding', value: inrShort(outstandingRcv), full: inr(outstandingRcv), icon: CreditCard, tint: 'purple',
      delta: outstandingRcv > 0
        ? { dir: 'down', text: `${receivablesPending} payment${receivablesPending !== 1 ? 's' : ''} pending` }
        : { dir: 'up', text: 'Nothing pending' },
    },
    // Basic KPIs: fill the row for plans that do not include sales / purchases / stock.
    {
      module: MODULES.ENQUIRIES,
      label: 'Active Enquiries', value: String(activeEnquiries), icon: MessageSquare, tint: 'blue',
      delta: { dir: newEnquiries > 0 ? 'up' : 'flat', text: `${newEnquiries} new` },
    },
    {
      module: MODULES.CUSTOMERS,
      label: 'Customers', value: String(customers.length), icon: Users, tint: 'green',
      delta: { dir: 'flat', text: 'Total customers' },
    },
    {
      module: MODULES.PRODUCTS,
      label: 'Products', value: String(products.length), icon: Package, tint: 'purple',
      delta: { dir: 'flat', text: 'In your catalogue' },
    },
  ]
  // Only KPIs for modules the plan (and role) allow; at most one row of four.
  const kpis = allKpis.filter(k => canAccess(role, k.module)).slice(0, 4)

  // ── Quick actions (only modules this user may open) ──
  const quick = [
    { to: '/marketplace/enquiry-management',          module: MODULES.ENQUIRIES,  icon: MessageSquare, tint: 'blue',   title: 'Enquiries',      sub: `${activeEnquiries} active · ${newEnquiries} new` },
    { to: '/marketplace/order-management',            module: MODULES.ORDERS,     icon: ShoppingCart,  tint: 'green',  title: 'Orders',         sub: `${pendingOrders} pending · ${inTransit} in transit` },
    { to: '/product-management/products',             module: MODULES.PRODUCTS,   icon: Package,       tint: 'purple', title: 'Add Product',    sub: 'New product' },
    { to: '/purchase-inventory/purchase-management',  module: MODULES.PURCHASES,  icon: PackagePlus,   tint: 'teal',   title: 'Purchase Entry', sub: 'Record purchase' },
    { to: '/purchase-inventory/inventory-management', module: MODULES.INVENTORY,  icon: Boxes,         tint: 'orange', title: 'Check Stock',    sub: 'Inventory status' },
    { to: '/finance/invoice-management',              module: MODULES.INVOICES,   icon: Receipt,       tint: 'pink',   title: 'Invoices',       sub: 'Sales invoices' },
  ].filter(q => canAccess(role, q.module))

  const firstName = (user?.name || 'there').trim().split(/\s+/)[0]
  const enquiryRows = (recentEnquiries.length ? recentEnquiries : enquiries).slice(0, 8)

  return (
    <div className="dash">
      {/* ── Welcome header ── */}
      <div className="dash-head">
        <div>
          <div className="dash-head-title">Welcome Back, {firstName}!</div>
          <div className="dash-head-sub">
            {dashboardStats?.companyName ? `${dashboardStats.companyName} · ` : ''}Here&apos;s what&apos;s happening with your business today.
          </div>
        </div>
        <div className="dash-head-meta">
          {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
          {' · '}
          {new Date().toLocaleDateString('en-IN', { weekday: 'long' })}
        </div>
      </div>

      {/* ── KPI cards ── */}
      <div className="kpi-grid">
        {kpis.map(k => {
          const Icon = k.icon
          return (
            <div className={`kpi kpi-${k.tint}`} key={k.label} title={k.full || undefined}>
              <div className="kpi-icon"><Icon /></div>
              <div className="kpi-body">
                <div className="kpi-label">{k.label}</div>
                <div className="kpi-value">{k.value}</div>
                <div className={`kpi-delta ${k.delta.dir}`}>
                  {k.delta.dir === 'up' && <ArrowUpRight size={11} />}
                  {k.delta.dir === 'down' && <ArrowDownRight size={11} />}
                  {k.delta.dir === 'flat' && <Minus size={11} />}
                  {k.delta.text}
                </div>
              </div>
              {k.spark && <Sparkline data={k.spark} />}
            </div>
          )
        })}
      </div>

      {/* ── Quick actions ── */}
      {quick.length > 0 && (
        <div className="quick-grid" style={{ gridTemplateColumns: `repeat(${quick.length}, minmax(0, 1fr))` }}>
          {quick.map(q => {
            const Icon = q.icon
            return (
              <button type="button" className={`quick quick-${q.tint}`} key={q.to} onClick={() => navigate(q.to)}>
                <span className="quick-icon"><Icon /></span>
                <span className="quick-text">
                  <span className="quick-title">{q.title}</span>
                  <span className="quick-sub">{q.sub}</span>
                </span>
              </button>
            )
          })}
        </div>
      )}

      {/* ── Sales overview | Recent enquiries | Recent orders ── */}
      <div className={`dash-row${showChart ? '' : ' lite'}${cardCount === 1 ? ' one' : ''}`} style={cardCount === 0 ? { display: 'none' } : undefined}>
        {showChart && (
        <div className="dcard card-chart">
          <div className="dcard-head">
            <span className="dcard-title">Sales Overview</span>
            <div className="chart-legend">
              {[['#FD5C02', 'Sales'], ['#3B82F6', 'Purchase'], ['#10B981', 'Profit']].filter(([, l]) => showProfit || l === 'Sales').map(([c, l]) => (
                <span key={l}><span className="dot" style={{ background: c }} />{l}</span>
              ))}
              <span className="chart-range">Last 6 months</span>
            </div>
          </div>

          {showProfit && (
          <div className="profit-strip">
            <div className="ps-main">
              <span className="ps-label">Net Profit</span>
              <span className={`ps-value ${selProfit < 0 ? 'neg' : ''}`}>{inr(selProfit)}</span>
            </div>
            <div className="ps-item"><span>Sales</span><b>{inrShort(selMonthData.sales)}</b></div>
            <div className="ps-item"><span>Purchase</span><b>{inrShort(selMonthData.purchase)}</b></div>
            <div className="ps-item"><span>Margin</span><b>{margin}</b></div>
            <input
              type="month"
              className="profit-month-input"
              value={selectedMonth}
              max={nowKey}
              onChange={e => setSelectedMonth(e.target.value || nowKey)}
            />
          </div>
          )}

          <div className="dcard-body dcard-chart">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} barGap={3} margin={{ top: 8, right: 10, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id="gSales" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FD5C02" stopOpacity={1} />
                    <stop offset="100%" stopColor="#FD5C02" stopOpacity={0.65} />
                  </linearGradient>
                  <linearGradient id="gPurchase" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#3B82F6" stopOpacity={1} />
                    <stop offset="100%" stopColor="#3B82F6" stopOpacity={0.65} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#EEF2F7" strokeDasharray="3 3" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#94A3B8' }} tickFormatter={axisMoney} axisLine={false} tickLine={false} width={42} tickCount={4} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(100,116,139,0.07)' }} />
                <Bar dataKey="sales"    name="Sales"    fill="url(#gSales)"    radius={[4, 4, 0, 0]} maxBarSize={20} />
                {showProfit && <Bar dataKey="purchase" name="Purchase" fill="url(#gPurchase)" radius={[4, 4, 0, 0]} maxBarSize={20} />}
                {showProfit && <Line dataKey="profit"  name="Profit"   type="monotone" stroke="#10B981" strokeWidth={2.5}
                  dot={{ r: 3, fill: '#fff', stroke: '#10B981', strokeWidth: 2 }} activeDot={{ r: 5 }} />}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
        )}

        {showEnquiryCard && (
        <div className="dcard">
          <div className="dcard-head">
            <span className="dcard-title">Recent Enquiries</span>
            <span className="dcard-count">{enquiries.length} total</span>
          </div>
          <div className="dcard-body dcard-scroll flush">
            {enquiryRows.map(e => (
              <div className="dlist-row" key={e._id || e.id}>
                <div className="dlist-main">
                  <div className="dlist-title">{e.retailer_name || e.retailer || '—'}</div>
                  <div className="dlist-sub">
                    <span className="dlist-code">{e.enq_code || e.id || ''}</span>
                    {(e.product_name || e.product) && <> · {e.product_name || e.product}</>}
                  </div>
                </div>
                <div className="dlist-end">
                  <span className={`badge ${statusColors[e.status] || 'badge-gray'}`}>{e.status}</span>
                  <div className="dlist-sub">{e.qty} {e.unit}</div>
                </div>
              </div>
            ))}
            {enquiries.length === 0 && <div className="dash-empty">No enquiries yet</div>}
          </div>
        </div>
        )}

        {showOrderCard && (
        <div className="dcard">
          <div className="dcard-head">
            <span className="dcard-title">Recent Orders</span>
            <span className="dcard-count">{orders.length} total</span>
          </div>
          <div className="dcard-body dcard-scroll flush">
            {orders.slice(0, 8).map(o => (
              <div className="dlist-row" key={o._id || o.id}>
                <div className="dlist-main">
                  <div className="dlist-title">{o.customer_name || o.customer || '—'}</div>
                  <div className="dlist-sub">
                    <span className="dlist-code">{o.order_code || o.id || ''}</span>
                    {(o.product_name || o.product) && <> · {o.product_name || o.product}</>}
                  </div>
                </div>
                <div className="dlist-end">
                  <span className={`badge ${
                    o.status === 'Delivered'        ? 'badge-green' :
                    o.status === 'Out for Delivery' ? 'badge-purple' :
                    o.status === 'Dispatched'       ? 'badge-orange' :
                    o.status === 'Packing'          ? 'badge-yellow' : 'badge-cyan'
                  }`}>{o.status}</span>
                  <div className="dlist-amount">{inr(o.total_amount || o.total || 0)}</div>
                </div>
              </div>
            ))}
            {orders.length === 0 && <div className="dash-empty">No orders yet</div>}
          </div>
        </div>
        )}
      </div>

    </div>
  )
}
