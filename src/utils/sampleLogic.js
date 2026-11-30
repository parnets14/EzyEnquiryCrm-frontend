/**
 * Pure helpers for the Sample Management page (no React, unit-testable).
 * Server rules live in EzyEnquiry-backend/src/utils/sampleRules.js.
 */

export const ISSUED_TO_TYPES = ['Company', 'Customer', 'Dealer', 'Wholesaler', 'Retailer', 'Architect', 'Contractor', 'Builder', 'Interior Designer', 'Other']

export const STATUS_META = {
  'Issued':             { bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' },
  'Partially Returned': { bg: '#FFF7ED', color: '#C2410C', border: '#FED7AA' },
  'Returned':           { bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' },
  'Damaged':            { bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
  'Closed':             { bg: '#F1F5F9', color: '#475569', border: '#CBD5E1' },
  'Awaiting Approval':  { bg: '#FFFBEB', color: '#B45309', border: '#FDE68A' },
  'Approved':           { bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' },
  'Rejected':           { bg: '#F1F5F9', color: '#64748B', border: '#CBD5E1' },
}
export const STATUSES = Object.keys(STATUS_META)
export const ACCOUNTING = ['No Deposit', 'Deposit Due', 'Deposit Held', 'Deposit Refunded', 'Deposit Forfeited', 'Free', 'Cost Pending', 'Cost Recovered', 'Rejected']

const idOf = (v) => String(v?._id || v || '')
const nameOf = (ref, fallback) => (ref && typeof ref === 'object' ? ref.name : '') || fallback || ''
const r3 = (n) => Math.round((Number(n) + Number.EPSILON) * 1000) / 1000

export const productId = (p) => idOf(p?._id || p?.id)
export const brandIdOf = (p) => idOf(p?.brand_id)
export const categoryIdOf = (p) => idOf(p?.category_id)
export const brandNameOf = (p, brandNames = new Map()) => nameOf(p?.brand_id, p?.brand_name) || brandNames.get(brandIdOf(p)) || ''
export const categoryNameOf = (p, catNames = new Map()) => nameOf(p?.category_id, p?.category_name) || catNames.get(categoryIdOf(p)) || ''

// Some products (older data, bulk imports) carry the category / brand only as
// text, without a linked record. Options are keyed by the trimmed name, so a
// text "Somany" and a linked "Somany" are one option; the id is used only when
// there is no name at all.
const keyOf = (id, name) => {
  const n = String(name || '').trim().toLowerCase()
  return n ? `name:${n}` : id
}
export const categoryKeyOf = (p, catNames) => keyOf(categoryIdOf(p), categoryNameOf(p, catNames))
export const brandKeyOf = (p, brandNames) => keyOf(brandIdOf(p), brandNameOf(p, brandNames))

/** Category / brand dropdowns built from the products themselves (no empty options). */
export function pickerOptions(products = [], { categories = [], brands = [], category = '' } = {}) {
  const catNames = new Map(categories.map((c) => [idOf(c), c.name]))
  const brandNames = new Map(brands.map((b) => [idOf(b), b.name]))
  const uniq = (list) => {
    const m = new Map()
    list.forEach((o) => { if (o.value && o.label && !m.has(o.value)) m.set(o.value, o) })
    return [...m.values()].sort((a, b) => a.label.localeCompare(b.label))
  }
  const active = products.filter((p) => p.is_active !== false)
  return {
    categoryOpts: uniq(active.map((p) => ({ value: categoryKeyOf(p, catNames), label: categoryNameOf(p, catNames).trim() }))),
    // Brands narrow to the chosen category, so every brand offered has products.
    brandOpts: uniq(active.filter((p) => !category || categoryKeyOf(p, catNames) === category)
      .map((p) => ({ value: brandKeyOf(p, brandNames), label: brandNameOf(p, brandNames).trim() }))),
  }
}

/** Products shown in the picker for the chosen category / brand / search. */
export function filterProducts(products = [], { category = '', brand = '', search = '', brands = [], categories = [] } = {}) {
  const q = String(search || '').trim().toLowerCase()
  const brandNames = new Map(brands.map((b) => [idOf(b), b.name]))
  const catNames = new Map(categories.map((c) => [idOf(c), c.name]))
  return products.filter((p) => {
    if (p.is_active === false) return false
    if (category && categoryKeyOf(p, catNames) !== category) return false
    if (brand && brandKeyOf(p, brandNames) !== brand) return false
    if (!q) return true
    return [p.name, p.code, p.size, p.finish, brandNameOf(p, brandNames), categoryNameOf(p, catNames)]
      .some((v) => String(v || '').toLowerCase().includes(q))
  })
}

/**
 * Query for loading stock. No stock_status filter on purpose: older rows keep
 * the quantity only in current_stock (available_stock = 0) and the server's
 * "available" filter would drop them. The list endpoint already reports those
 * rows with available = current_stock, the same number the Inventory page shows.
 */
export const INVENTORY_QUERY = { limit: 5000 }

/** Stock that has no warehouse is held in a bucket the form calls "No warehouse". */
export const NO_WAREHOUSE = 'none'

/**
 * Stock per product per warehouse from /inventory rows:
 * Map(productId -> [{ warehouse_id, warehouse_name, available }]) sorted by most stock.
 * Rows with nothing available are left out.
 */
export function stockByProduct(inventory = []) {
  const m = new Map()
  for (const row of inventory) {
    const pid = idOf(row.product_id)
    if (!pid) continue
    const available = r3(Number(row.available_stock) || 0)
    if (!(available > 0)) continue
    if (!m.has(pid)) m.set(pid, [])
    m.get(pid).push({
      warehouse_id: idOf(row.warehouse_id) || NO_WAREHOUSE,
      warehouse_name: row.warehouse_name || row.warehouse_id?.name || 'No warehouse',
      available,
    })
  }
  for (const list of m.values()) list.sort((a, b) => b.available - a.available)
  return m
}

export const totalStock = (stockMap, pid) => r3((stockMap.get(pid) || []).reduce((a, w) => a + w.available, 0))

// ── Units. Same rules as the server (sampleRules.js): stock is kept in the
//    product's own unit; a sample can go in boxes or pieces when Pcs/Box allows. ──
export const SEND_UNITS = ['Boxes', 'Pieces']
const BOX_RE = /\b(box|boxes|bx|ctn|carton|cartons)\b/i
const PIECE_RE = /^\s*(pc|pcs|piece|pieces|nos|no|unit|units)\s*$/i
export function unitKind(unit) {
  const s = String(unit || '').trim()
  if (BOX_RE.test(s)) return 'box'
  if (PIECE_RE.test(s)) return 'piece'
  return 'other'
}
export function ownUnitLabel(product = {}) {
  const k = unitKind(product.unit)
  if (k === 'box') return 'Boxes'
  if (k === 'piece') return 'Pieces'
  return String(product.unit || '').trim() || 'Units'
}
/**
 * Always Boxes and Pieces: [{ label, factor, exact }], stock quantity = sent x factor.
 * `exact` is false when the product has no Pcs/Box; then stock goes down by the number sent.
 */
export function sendUnitOptions(product = {}) {
  const k = unitKind(product.unit)
  const ppb = Number(product.pcs_per_box) || 0
  if (k === 'piece') return [{ label: 'Pieces', factor: 1, exact: true }, { label: 'Boxes', factor: ppb > 0 ? ppb : 1, exact: ppb > 0 }]
  if (k === 'box') return [{ label: 'Boxes', factor: 1, exact: true }, { label: 'Pieces', factor: ppb > 0 ? 1 / ppb : 1, exact: ppb > 0 }]
  return [{ label: 'Boxes', factor: 1, exact: false }, { label: 'Pieces', factor: 1, exact: false }]
}
/** Pieces in a quantity sent as Boxes / Pieces (no Pcs/Box: 1 box = 1 piece). */
export const piecesOf = (qty, qtyUnit, pcsPerBox) =>
  r3((Number(qty) || 0) * (qtyUnit === 'Boxes' && Number(pcsPerBox) > 0 ? Number(pcsPerBox) : 1))
/** Default price per piece: selling price (else MRP), per piece when the product is sold in boxes. */
export function defaultPiecePrice(product = {}) {
  const price = Number(product.selling_price) > 0 ? Number(product.selling_price) : (Number(product.mrp) || 0)
  const ppb = Number(product.pcs_per_box) || 0
  const per = unitKind(product.unit) === 'box' && ppb > 0 ? price / ppb : price
  return Math.round((per + Number.EPSILON) * 100) / 100
}
/** Value of one line: pieces x price per piece. */
export const lineAmount = (line) => Math.round(piecesOf(line.qty, line.qty_unit, line.pcs_per_box) * (Number(line.price_per_piece) || 0) * 100) / 100
/** Is the stock conversion for this line exact (Pcs/Box known, or sent in the product's own unit)? */
export const lineExact = (line) => !line.product_id || ((line.units || []).find((u) => u.label === line.qty_unit) || { exact: true }).exact
/** Stock taken by one line (0 for items typed in by name). */
export function lineStockQty(line) {
  if (!line.product_id) return 0
  const opt = (line.units || []).find((u) => u.label === line.qty_unit) || { factor: 1 }
  return r3((Number(line.qty) || 0) * opt.factor)
}

// ── Recipient company (chosen first) ──────────────────────────────────────
/**
 * Companies the sample can go to: registered companies (Super Admin sees all
 * of them) plus the company's own customers. The user's own company is left out.
 */
export function recipientOptions(companies = [], customers = [], ownCompanyId = '') {
  const own = String(ownCompanyId || '')
  const list = [
    ...companies.filter((c) => idOf(c) && idOf(c) !== own && String(c.company_code || '') !== 'ADMIN-001').map((c) => ({
      key: `company:${idOf(c)}`, kind: 'Company', id: idOf(c), name: String(c.name || '').trim(),
      sub: [c.company_code, c.city || c.address?.city].filter(Boolean).join(' · '),
      contact: c.mobile || c.owner_user?.mobile || '',
    })),
    ...customers.filter((c) => idOf(c)).map((c) => ({
      key: `customer:${idOf(c)}`, kind: 'Customer', id: idOf(c),
      name: String(c.company_name || c.firm_name || c.name || '').trim(),
      sub: ['Customer', c.company_name && c.name !== c.company_name ? c.name : '', c.city].filter(Boolean).join(' · '),
      contact: c.mobile || c.phone || '',
    })),
  ].filter((o) => o.name)
  return list.sort((x, y) => x.name.localeCompare(y.name))
}

export function filterRecipients(options = [], search = '', max = 50) {
  const q = String(search || '').trim().toLowerCase()
  const hit = q ? options.filter((o) => [o.name, o.sub, o.contact].some((v) => String(v || '').toLowerCase().includes(q))) : options
  return hit.slice(0, max)
}

/** Form fields set when a company is picked (or typed: { kind: 'Other', name }). */
export function recipientFields(option) {
  if (!option) return { issued_to: '', recipient_kind: '', recipient_company_id: '', customer_id: '', contact_number: '' }
  return {
    issued_to: option.name,
    recipient_kind: option.kind,
    recipient_company_id: option.kind === 'Company' ? option.id : '',
    customer_id: option.kind === 'Customer' ? option.id : '',
    contact_number: option.contact || '',
    issued_to_type: option.kind === 'Customer' ? 'Customer' : 'Company',
  }
}

const lineKey = (p) => `${p}-${Math.random().toString(36).slice(2, 8)}`

/** New issue line for a product, defaulting to the warehouse with the most stock. */
export function newIssueLine(product, stockMap) {
  const best = (stockMap.get(productId(product)) || [])[0]
  const units = sendUnitOptions(product)
  return {
    key: lineKey(productId(product)),
    product_id: productId(product), product_name: product.name, product_code: product.code || '', unit: product.unit || '',
    units, qty_unit: units[0].label, oc_number: '',
    pcs_per_box: Number(product.pcs_per_box) || 0, price_per_piece: String(defaultPiecePrice(product)),
    warehouse_id: best?.warehouse_id || '', qty: 1, shade: '', batch_no: '',
  }
}

/** Line for an item that is not in the catalogue (recorded only, no stock moves). */
export function newTypedLine(name) {
  return {
    key: lineKey('typed'), product_id: '', product_name: String(name || '').trim(), product_code: '', unit: '',
    units: SEND_UNITS.map((label) => ({ label, factor: 0, exact: true })), qty_unit: 'Boxes', oc_number: '',
    pcs_per_box: 0, price_per_piece: '',
    warehouse_id: '', qty: 1, shade: '', batch_no: '',
  }
}

/** Available stock for one line's product + warehouse. */
export function lineAvailable(line, stockMap) {
  const w = (stockMap.get(line.product_id) || []).find((x) => x.warehouse_id === String(line.warehouse_id || ''))
  return w ? w.available : 0
}

/** Client-side checks before sending the issue form. Returns an error string or ''. */
export function validateIssueForm(form, lines, stockMap) {
  if (!String(form.issued_to || '').trim()) return 'Select the company the sample is sent to.'
  if (form.issued_to_type && !ISSUED_TO_TYPES.includes(form.issued_to_type)) return 'Select the Issued To Type.'
  if (!lines.length) return 'Add at least one item.'
  // Stock asked per product + warehouse must fit (two lines may share a bucket).
  const asked = new Map()
  const seen = new Set()
  for (const l of lines) {
    const name = String(l.product_name || '').trim()
    if (!name) return 'Type the item name.'
    const qty = Number(l.qty)
    if (!(qty > 0)) return `${name}: enter a quantity greater than 0.`
    if (String(l.price_per_piece ?? '').trim() !== '' && !(Number(l.price_per_piece) >= 0)) return `${name}: price per piece must be 0 or more.`
    const dup = `${l.product_id || `name:${name.toLowerCase()}`}|${l.warehouse_id || ''}|${String(l.shade || '').trim()}|${String(l.batch_no || '').trim()}|${String(l.oc_number || '').trim().toLowerCase()}`
    if (seen.has(dup)) return `${name}: the same item, OC, warehouse, shade and batch is listed twice.`
    seen.add(dup)
    if (!l.product_id) {
      if (!SEND_UNITS.includes(l.qty_unit)) return `${name}: choose Boxes or Pieces.`
      continue
    }
    if (!l.warehouse_id) return `${name}: select a warehouse.`
    const k = `${l.product_id}|${l.warehouse_id}`
    asked.set(k, r3((asked.get(k) || 0) + lineStockQty(l)))
    const avail = lineAvailable(l, stockMap)
    if (asked.get(k) > avail) return `${name}: only ${avail} ${l.unit || ''} available in the selected warehouse.`.replace(/\s+/g, ' ')
  }
  if (Number(form.deposit_amount) < 0) return 'Deposit amount cannot be negative.'
  return ''
}

/** Body for POST /inventory/samples. */
export function issuePayload(form, lines, clientRef) {
  return {
    client_ref: clientRef,
    issued_to: String(form.issued_to || '').trim(), issued_to_type: form.issued_to_type || '',
    recipient_kind: form.recipient_kind || 'Other',
    recipient_company_id: form.recipient_company_id || '', customer_id: form.customer_id || '',
    contact_number: String(form.contact_number || '').trim(), expected_return_date: form.expected_return_date || '',
    deposit_amount: Number(form.deposit_amount) || 0, deposit_collected: !!form.deposit_collected,
    remarks: String(form.remarks || '').trim(),
    items: lines.map((l) => ({
      ...(l.product_id ? { product_id: l.product_id, warehouse_id: l.warehouse_id || '' } : { product_name: String(l.product_name || '').trim() }),
      qty: Number(l.qty), qty_unit: l.qty_unit || '', oc_number: String(l.oc_number || '').trim(),
      price_per_piece: String(l.price_per_piece ?? '').trim() === '' ? null : Number(l.price_per_piece),
      shade: String(l.shade || '').trim(), batch_no: String(l.batch_no || '').trim(),
    })),
  }
}

/** "2 Boxes + 6 Pieces": quantity per sent unit (units are never added together). */
export function qtyByUnit(items = [], pick = (i) => Number(i.qty) || 0) {
  const m = new Map()
  for (const i of items) {
    const u = i.qty_unit || i.unit || ''
    m.set(u, r3((m.get(u) || 0) + pick(i)))
  }
  return [...m.entries()].filter(([, n]) => n > 0)
    .map(([u, n]) => `${n.toLocaleString('en-IN', { maximumFractionDigits: 3 })}${u ? ` ${u}` : ''}`).join(' + ') || '0'
}

/** Distinct OC numbers of a sample, for the table. */
export const ocList = (items = []) => [...new Set(items.map((i) => String(i.oc_number || '').trim()).filter(Boolean))]
export const outstandingOf = (item) => r3((Number(item.qty) || 0) - (Number(item.returned_qty) || 0) - (Number(item.damaged_qty) || 0))

/** One-line product summary for the table: "Glossy Tile +2 more". */
export function productSummary(items = []) {
  if (!items.length) return '—'
  return items.length === 1 ? items[0].product_name : `${items[0].product_name} +${items.length - 1} more`
}

/** Is the expected return date past while pieces are still out? */
export function isOverdue(sample, now = new Date()) {
  if (sample.direction !== 'Outward' || !sample.expected_return_date) return false
  if (!['Issued', 'Partially Returned'].includes(sample.status)) return false
  const d = new Date(sample.expected_return_date)
  d.setHours(23, 59, 59, 999)
  return d < now
}

/** Client-side filter (server also filters); keeps the table instant while typing. */
export function filterSamples(samples = [], { search = '', status = '', direction = '', accounting = '' } = {}) {
  const q = String(search || '').trim().toLowerCase()
  return samples.filter((s) => {
    if (status && s.status !== status) return false
    if (direction && s.direction !== direction) return false
    if (accounting && s.accounting !== accounting) return false
    if (!q) return true
    return [s.sample_no, s.issued_to, s.supplier_name, s.contact_number, ...(s.items || []).flatMap((i) => [i.product_name, i.product_code, i.oc_number])]
      .some((v) => String(v || '').toLowerCase().includes(q))
  })
}
