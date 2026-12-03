/**
 * BulkUploadProducts.jsx — Excel → editable preview → bulk create.
 *
 * Flow:
 *   1. User picks an .xlsx/.xls/.csv file.
 *   2. We parse it in the browser (xlsx) and auto-map each column to a product
 *      field (code, name, size, finish, brand, mrp, …). Each row becomes an
 *      editable form row the user can review and correct before saving.
 *   3. On "Save All" we rebuild a clean spreadsheet from the (possibly edited)
 *      rows and POST it to /products/bulk-upload — the backend resolves
 *      brand/category by name and creates products row-by-row.
 *
 * Reusable in both the admin and company web apps (same productApi).
 */
import { useRef, useState, useMemo, useEffect } from 'react'
import * as XLSX from 'xlsx'
import { X, Upload, Trash2, Loader2, CheckCircle, AlertTriangle, Plus, Search, ArrowUp, ArrowDown, Rows3, Columns3 } from 'lucide-react'
import { productApi } from '../api/productApi'

// Target product fields shown as editable columns. `key` is the backend column
// name the bulk-upload importer understands.
const FIELDS = [
  { key: 'code',          label: 'Code' },
  { key: 'name',          label: 'Product Name' },
  { key: 'size',          label: 'Size' },
  { key: 'thickness',     label: 'Thickness' },
  { key: 'finish',        label: 'Finish / Surface' },
  { key: 'application',   label: 'Uses / Application' },
  { key: 'brand',         label: 'Brand' },
  { key: 'category',      label: 'Category' },
  { key: 'pcs_per_box',   label: 'Pcs/Box' },
  { key: 'sqft_per_box',  label: 'Sqft/Box' },
  { key: 'purchase_price',label: 'Purchase (DP/Box)' },
  { key: 'mrp',           label: 'MRP/Box' },
  { key: 'retail_price',  label: 'Retail Rate' },
  { key: 'gst_percent',   label: 'GST %' },
  { key: 'hsn_code',      label: 'HSN' },
  // Stock quantity: goes straight into the product's stock (Inventory › Stock).
  { key: 'opening_stock', label: 'Stock Qty' },
  // ── More columns (hidden until added) — all understood by the bulk importer ──
  { key: 'warehouse',       label: 'Warehouse',        more: true },
  { key: 'sub_category',    label: 'Sub Category',     more: true },
  { key: 'unit',            label: 'Unit',             more: true },
  { key: 'material',        label: 'Material',         more: true },
  { key: 'color',           label: 'Color',            more: true },
  { key: 'design',          label: 'Design',           more: true },
  { key: 'description',     label: 'Description',      more: true },
  { key: 'selling_price',   label: 'Selling Price',    more: true },
  { key: 'dealer_price',    label: 'Dealer Price',     more: true },
  { key: 'weight_per_box',  label: 'Weight/Box',       more: true },
  { key: 'min_stock_level', label: 'Min Stock',        more: true },
  { key: 'reorder_level',   label: 'Reorder Level',    more: true },
  { key: 'barcode',         label: 'Barcode',          more: true },
  { key: 'manufacturer',    label: 'Manufacturer',     more: true },
  { key: 'origin',          label: 'Origin',           more: true },
]
// Columns shown by default when the file's headers can't be matched
const DEFAULT_KEYS = FIELDS.filter(f => !f.more).map(f => f.key)
const blankRow = () => Object.fromEntries(FIELDS.map(f => [f.key, '']))

// Map a spreadsheet header (lowercased) to one of our field keys. Covers the
// BDM sheet headers plus common aliases.
function headerToFieldKey(rawHeader) {
  const h = String(rawHeader || '').trim().toLowerCase().replace(/[\s./_-]+/g, '')
  const table = {
    // code
    bdmcode: 'code', code: 'code', productcode: 'code', sku: 'code', itemcode: 'code',
    // name
    productname: 'name', name: 'name', item: 'name', itemname: 'name', description: 'name',
    // size / dims
    size: 'size', dimensions: 'size', dimension: 'size',
    thickness: 'thickness',
    // finish / surface
    finish: 'finish', surface: 'finish',
    // uses
    uses: 'application', application: 'application', use: 'application',
    // brand / category
    brand: 'brand', company: 'brand',
    category: 'category', producttype: 'category', type: 'category',
    // packaging
    pkg: 'pcs_per_box', pcsperbox: 'pcs_per_box', pcsbox: 'pcs_per_box', piecesperbox: 'pcs_per_box',
    coverage: 'sqft_per_box', sqftperbox: 'sqft_per_box', sqftbox: 'sqft_per_box', area: 'sqft_per_box',
    // prices
    dpbox: 'purchase_price', purchaseprice: 'purchase_price', cost: 'purchase_price', dealerprice: 'purchase_price',
    mrpbox: 'mrp', mrp: 'mrp',
    mrpsqft: 'retail_price', retailrate: 'retail_price', retailprice: 'retail_price', sellingprice: 'retail_price',
    gst: 'gst_percent', gstpercent: 'gst_percent', tax: 'gst_percent',
    hsn: 'hsn_code', hsncode: 'hsn_code',
    // more columns
    subcategory: 'sub_category', unit: 'unit', uom: 'unit', material: 'material',
    color: 'color', colour: 'color', design: 'design', details: 'description', remarks: 'description',
    sellingrate: 'selling_price', rate: 'selling_price', price: 'selling_price',
    dealerrate: 'dealer_price', weight: 'weight_per_box', weightperbox: 'weight_per_box',
    minstock: 'min_stock_level', minstocklevel: 'min_stock_level', reorder: 'reorder_level', reorderlevel: 'reorder_level',
    barcode: 'barcode', ean: 'barcode', manufacturer: 'manufacturer', make: 'manufacturer', origin: 'origin', country: 'origin',
    // stock quantity ("Unit" alone stays the unit of measure)
    stock: 'opening_stock', stockqty: 'opening_stock', qty: 'opening_stock', quantity: 'opening_stock',
    units: 'opening_stock', openingstock: 'opening_stock', openingqty: 'opening_stock',
    currentstock: 'opening_stock', closingstock: 'opening_stock', availablestock: 'opening_stock',
    warehouse: 'warehouse',
    // columns we intentionally ignore (Location / Godown hold other codes, e.g. "CTL")
    location: '', godown: '', dpsqft: '',
  }
  return table[h] ?? ''
}

// Pull "1 Pcs Pkg" → 1
function parsePcs(val) {
  const m = String(val || '').match(/(\d+)/)
  return m ? m[1] : ''
}

const BTN = { display: 'inline-flex', alignItems: 'center', gap: 6 }

// Shared look for the floating panels
const PANEL = {
  position: 'absolute', top: 'calc(100% + 6px)', zIndex: 30, width: 380, background: '#fff',
  border: '1px solid var(--border,#e5e7eb)', borderRadius: 12, boxShadow: '0 14px 36px rgba(15,23,42,.18)', padding: 12,
}
const PANEL_TITLE = { fontSize: 13, fontWeight: 800, marginBottom: 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }
const SMALL_BTN = { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 9px', fontSize: 11, fontWeight: 700, borderRadius: 7, cursor: 'pointer', border: '1px solid var(--border,#e5e7eb)', background: '#fff' }

// Close a panel when clicking outside it
function useOutside(ref, onOutside, active) {
  useEffect(() => {
    if (!active) return
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) onOutside() }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [ref, onOutside, active])
}

// ── Add Row panel: search an existing row, then insert above / below it ─────
function RowInsertPanel({ rows, onInsert, onClose }) {
  const ref = useRef(null)
  const [q, setQ] = useState('')
  useOutside(ref, onClose, true)
  const query = q.trim().toLowerCase()
  const matches = rows
    .map((r, idx) => ({ r, idx }))
    .filter(({ r, idx }) => !query
      || String(idx + 1) === query
      || ['code', 'name', 'brand', 'size', 'hsn_code'].some(k => String(r[k] ?? '').toLowerCase().includes(query)))
    .slice(0, 50)

  return (
    <div ref={ref} style={{ ...PANEL, right: 0 }} role="dialog" aria-label="Insert row">
      <div style={PANEL_TITLE}>
        <span>Insert a new row</span>
        <button type="button" className="btn btn-ghost btn-xs" onClick={onClose} aria-label="Close"><X size={14} /></button>
      </div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        <button type="button" style={SMALL_BTN} onClick={() => onInsert(0)}><ArrowUp size={12} /> At top</button>
        <button type="button" style={SMALL_BTN} onClick={() => onInsert(rows.length)}><ArrowDown size={12} /> At end</button>
      </div>
      <div style={{ position: 'relative', marginBottom: 8 }}>
        <Search size={13} style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
        <input className="form-input" autoFocus value={q} onChange={e => setQ(e.target.value)}
          placeholder="Find row by no., code, name, brand…" aria-label="Find a row"
          style={{ paddingLeft: 26, fontSize: 12, width: '100%' }} />
      </div>
      <div style={{ maxHeight: 260, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
        {matches.length === 0 && <div style={{ fontSize: 12, color: '#94a3b8', padding: 10, textAlign: 'center' }}>No row matches.</div>}
        {matches.map(({ r, idx }) => (
          <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 8, background: '#F8FAFC' }}>
            <span style={{ minWidth: 28, fontSize: 11, fontWeight: 800, color: '#64748b' }}>#{idx + 1}</span>
            <div style={{ flex: 1, minWidth: 0, fontSize: 12 }}>
              <div style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name || <em style={{ color: '#94a3b8' }}>(no name)</em>}</div>
              {(r.code || r.brand) && <div style={{ fontSize: 11, color: '#64748b' }}>{[r.code, r.brand].filter(Boolean).join(' · ')}</div>}
            </div>
            <button type="button" style={SMALL_BTN} title={`Insert above row ${idx + 1}`} onClick={() => onInsert(idx)}><ArrowUp size={11} /> Above</button>
            <button type="button" style={SMALL_BTN} title={`Insert below row ${idx + 1}`} onClick={() => onInsert(idx + 1)}><ArrowDown size={11} /> Below</button>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Add Column panel: user types the column name and picks where it goes ────
function ColumnInsertPanel({ columns, onInsert, onClose }) {
  const ref = useRef(null)
  const [name, setName]   = useState('')
  const [after, setAfter] = useState('__end')
  const [err, setErr]     = useState('')
  useOutside(ref, onClose, true)

  const submit = () => {
    const label = name.trim()
    if (!label) return setErr('Please enter a column name.')
    if (columns.some(c => c.label.toLowerCase() === label.toLowerCase())) return setErr(`"${label}" column already exists.`)
    onInsert(label, after)
  }

  return (
    <div ref={ref} style={{ ...PANEL, right: 0, width: 340 }} role="dialog" aria-label="Add column">
      <div style={PANEL_TITLE}>
        <span>Add Column</span>
        <button type="button" className="btn btn-ghost btn-xs" onClick={onClose} aria-label="Close"><X size={14} /></button>
      </div>
      <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 4 }}>Column name</label>
      <input className="form-input" autoFocus value={name}
        onChange={e => { setName(e.target.value); setErr('') }}
        onKeyDown={e => { if (e.key === 'Enter') submit() }}
        placeholder="e.g. Color, Unit, Barcode…" aria-label="Column name"
        style={{ fontSize: 13, width: '100%', marginBottom: 10 }} />
      <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 4 }}>Position</label>
      <select className="form-input" value={after} onChange={e => setAfter(e.target.value)} style={{ fontSize: 12, width: '100%', marginBottom: 10 }} aria-label="Column position">
        <option value="">At the start (before column 1)</option>
        {columns.map((c, i) => <option key={c.key} value={c.key}>After column {i + 1} — {c.label}</option>)}
        <option value="__end">At the end</option>
      </select>
      {err && <div className="form-error" style={{ marginBottom: 8, fontSize: 12 }}>{err}</div>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn-primary btn-sm" style={BTN} onClick={submit}><Plus size={13} /> Add Column</button>
      </div>
    </div>
  )
}

// ── "+" menu: choose Add Row or Add Column ──────────────────────────────────
function AddMenu({ onPick, onClose }) {
  const ref = useRef(null)
  useOutside(ref, onClose, true)
  const item = { display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '9px 12px', border: 'none', background: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600, borderRadius: 8, textAlign: 'left' }
  return (
    <div ref={ref} role="menu" style={{ ...PANEL, right: 0, width: 190, padding: 6 }}>
      <button type="button" role="menuitem" style={item} onClick={() => onPick('row')}
        onMouseEnter={e => e.currentTarget.style.background = '#F3F4F6'} onMouseLeave={e => e.currentTarget.style.background = 'none'}>
        <Rows3 size={15} color="#217346" /> Add Row
      </button>
      <button type="button" role="menuitem" style={item} onClick={() => onPick('col')}
        onMouseEnter={e => e.currentTarget.style.background = '#F3F4F6'} onMouseLeave={e => e.currentTarget.style.background = 'none'}>
        <Columns3 size={15} color="#217346" /> Add Column
      </button>
    </div>
  )
}

export default function BulkUploadProducts({ onClose, onDone }) {
  const fileRef = useRef(null)
  const [fileName, setFileName] = useState('')
  const [rows, setRows] = useState([])          // array of field-keyed objects
  const [visibleFieldKeys, setVisibleFieldKeys] = useState(DEFAULT_KEYS)
  const [parsing, setParsing] = useState(false)
  const [parseError, setParseError] = useState('')
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState(null)    // { total, imported, errors }
  const [search, setSearch] = useState('')

  const handleFile = async (file) => {
    if (!file) return
    setParseError(''); setResult(null); setRows([]); setVisibleFieldKeys(DEFAULT_KEYS); setCustomCols([])
    setFileName(file.name)
    setParsing(true)
    try {
      const ext = file.name.split('.').pop().toLowerCase()

      if (ext === 'pdf') {
        // ── PDF: send to backend parser, get rows back ──────────
        const res = await productApi.pdfPreview(file)
        const data = res?.data || res || {}
        const pdfRows = Array.isArray(data.rows) ? data.rows : []
        if (data.warning) setParseError(data.warning)
        if (!pdfRows.length && !data.warning) {
          setParseError('No products could be extracted from this PDF. It may be image-based.')
          return
        }
        // Map PDF rows to our FIELDS format
        const mapped = pdfRows.map(r => {
          const obj = {}
          FIELDS.forEach(f => { obj[f.key] = String(r[f.key] ?? '').trim() })
          // Extra fields from PDF parser that aren't in FIELDS — preserve as description
          if (!obj.description && r.description) obj.description = r.description
          return obj
        })
        setRows(mapped)
        setVisibleFieldKeys(DEFAULT_KEYS)
      } else {
        // ── Excel / CSV: parse in-browser ─────────────────────
        const buf = await file.arrayBuffer()
        const wb = XLSX.read(buf, { type: 'array' })
        const ws = wb.Sheets[wb.SheetNames[0]]
        const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
        if (!matrix.length) throw new Error('The spreadsheet is empty.')

        const headerRow = matrix[0]
        const colKeys = headerRow.map(headerToFieldKey)
        const matchedFieldKeys = [...new Set(colKeys.filter(Boolean))]

        const mapped = matrix.slice(1)
          .filter(r => r.some(c => String(c).trim() !== ''))
          .map(r => {
            const obj = {}
            FIELDS.forEach(f => { obj[f.key] = '' })
            colKeys.forEach((key, i) => {
              if (!key) return
              let v = r[i]
              if (key === 'pcs_per_box') v = parsePcs(v)
              // "20 Box" / "1,200 units" -> 20 / 1200
              if (key === 'opening_stock') { const m = String(v ?? '').replace(/,/g, '').match(/\d+(\.\d+)?/); v = m ? m[0] : '' }
              obj[key] = v == null ? '' : String(v).trim()
            })
            return obj
          })

        if (!mapped.length) throw new Error('No data rows found below the header.')
        setRows(mapped)
        // Stock Qty is always shown, so a quantity can be typed even if the file has no stock column.
        setVisibleFieldKeys(matchedFieldKeys.length ? [...new Set([...matchedFieldKeys, 'opening_stock'])] : DEFAULT_KEYS)
      }
    } catch (e) {
      setParseError(e?.response?.data?.message || e.message || 'Failed to read the file.')
    } finally {
      setParsing(false)
    }
  }

  const updateCell = (idx, key, value) => {
    setRows(prev => prev.map((r, i) => i === idx ? { ...r, [key]: value } : r))
  }
  // ── Rows: insert a blank row at any position ─────────────────────────────
  // at = index the new row will take (0 = top, rows.length = end)
  const insertRowAt = (at) => {
    const pos = Math.max(0, Math.min(at, rows.length))
    setRows(prev => [...prev.slice(0, pos), blankRow(), ...prev.slice(pos)])
    setSearch('')
    setFlashIdx(pos)
    setRowPanel(false)
    // bring the new row into view and focus its first cell
    setTimeout(() => {
      const el = document.querySelector(`[data-bup-row="${pos}"]`)
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      el?.querySelector('input')?.focus()
    }, 50)
    setTimeout(() => setFlashIdx(null), 2200)
  }
  const removeRow = (idx) => setRows(prev => prev.filter((_, i) => i !== idx))

  // ── Columns: user types a name; it goes at the chosen position ───────────
  // If the name matches a known product field (e.g. "Color", "Unit", "HSN")
  // that field is used, so the value is saved on the product. Otherwise a
  // custom column is created — its values are added to the product Description.
  // afterKey = '' → put first; '__end' → put last; otherwise right after that column
  const [customCols, setCustomCols] = useState([])   // [{ key, label }]
  const insertColumn = (label, afterKey) => {
    const lower = label.toLowerCase()
    const known = FIELDS.find(f => f.label.toLowerCase() === lower)?.key || headerToFieldKey(label)
    let key = known
    if (!key || visibleFieldKeys.includes(key)) {
      // unique key for a custom column, e.g. "custom_shade_2"
      const slug = lower.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'col'
      let n = 1
      while (customCols.some(c => c.key === `custom_${slug}_${n}`)) n++
      key = `custom_${slug}_${n}`
      setCustomCols(prev => [...prev, { key, label, custom: true }])
    }
    setVisibleFieldKeys(prev => {
      const list = prev.filter(k => k !== key)
      if (afterKey === '__end' || afterKey == null) return [...list, key]
      if (afterKey === '') return [key, ...list]
      const at = list.indexOf(afterKey)
      return at < 0 ? [...list, key] : [...list.slice(0, at + 1), key, ...list.slice(at + 1)]
    })
    setColPanel(false)
  }

  // Panels: "+" menu → Add Row panel / Add Column panel
  const [addMenu, setAddMenu]   = useState(false)
  const [rowPanel, setRowPanel] = useState(false)
  const [colPanel, setColPanel] = useState(false)
  const [flashIdx, setFlashIdx] = useState(null)

  const allCols = [...FIELDS, ...customCols]
  const visibleFields = visibleFieldKeys.map(k => allCols.find(f => f.key === k)).filter(Boolean)

  const validRowCount = rows.filter(r => String(r.name).trim()).length

  // Filtered view: keep original indices so edits/removes map to the real row.
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    const indexed = rows.map((row, idx) => ({ row, idx }))
    if (!q) return indexed
    return indexed.filter(({ row }) =>
      Object.values(row).some(v => String(v ?? '').toLowerCase().includes(q))
    )
  }, [rows, search])

  const handleSave = async () => {
    const payloadRows = rows.filter(r => String(r.name).trim())
    if (!payloadRows.length) {
      setParseError('At least one row must have a Product Name.')
      return
    }
    setSaving(true); setParseError(''); setResult(null)
    try {
      // Rebuild a clean spreadsheet from the edited rows and send it to the
      // existing bulk-upload endpoint (it resolves brand/category by name).
      const headers = FIELDS.map(f => f.key)
      // Custom columns aren't product fields — keep their values in the Description
      const usedCustom = customCols.filter(c => visibleFieldKeys.includes(c.key))
      const withCustom = payloadRows.map(r => {
        const extra = usedCustom
          .map(c => String(r[c.key] ?? '').trim() ? `${c.label}: ${String(r[c.key]).trim()}` : '')
          .filter(Boolean)
        if (!extra.length) return r
        return { ...r, description: [String(r.description || '').trim(), ...extra].filter(Boolean).join(' | ') }
      })
      const aoa = [headers, ...withCustom.map(r => headers.map(h => r[h] ?? ''))]
      const ws = XLSX.utils.aoa_to_sheet(aoa)
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'Products')
      const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
      const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      const file = new File([blob], 'bulk-products.xlsx', { type: blob.type })

      const res = await productApi.bulkUpload(file)
      const data = res?.data || res || {}
      const importedCount = data.imported ?? 0
      const errorCount = (data.errors || []).length
      const warnings = data.warnings || []

      // If any products were imported, trigger refresh and close.
      // If there were also some errors or notes, show a brief result first.
      if (importedCount > 0 && errorCount === 0 && warnings.length === 0) {
        // All good — refresh and close silently.
        await onDone?.()
      } else if (importedCount > 0) {
        // Partial or with notes — show the result screen, refresh the list in the background.
        setResult({ total: data.total ?? payloadRows.length, imported: importedCount, errors: data.errors || [], warnings })
        await onDone?.()
      } else {
        // Nothing imported (all errors)
        setResult({ total: data.total ?? payloadRows.length, imported: 0, errors: data.errors || [], warnings })
      }
    } catch (e) {
      setParseError(e?.response?.data?.message || 'Bulk upload failed. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: 'var(--card, #fff)', borderRadius: 12, width: '98vw', height: '95vh', maxWidth: '98vw', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid var(--border, #e5e7eb)' }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>Upload Products from Excel</div>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        {/* Body */}
        <div style={{ padding: 20, overflow: 'auto', flex: 1, display: 'flex', flexDirection: 'column' }}>
          {/* Step 1 — pick file */}
          {!rows.length && !result && (
            <div style={{ textAlign: 'center', padding: '28px 16px' }}>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv,.pdf"
                style={{ display: 'none' }}
                onChange={e => handleFile(e.target.files?.[0])}
              />
              <div
                onClick={() => fileRef.current?.click()}
                style={{ cursor: 'pointer', border: '2px dashed var(--border, #cbd5e1)', borderRadius: 10, padding: '36px 20px', maxWidth: 460, margin: '0 auto' }}
              >
                {parsing
                  ? <><Loader2 className="spin" style={{ width: 28, margin: '0 auto 10px', display: 'block' }} /><div>Reading file… (PDF parsing may take a moment)</div></>
                  : <><Upload style={{ width: 28, margin: '0 auto 10px', display: 'block', color: 'var(--text-muted,#64748b)' }} />
                      <div style={{ fontWeight: 600 }}>Click to choose an Excel, CSV or PDF file</div>
                      <div className="form-hint" style={{ marginTop: 4 }}>.xlsx, .xls, .csv — or a catalogue <strong>.pdf</strong> (text-based)</div>
                    </>
                }
              </div>
              <div className="form-hint" style={{ marginTop: 14, maxWidth: 520, margin: '14px auto 0' }}>
                <strong>Excel/CSV:</strong> Columns auto-matched (BDMCODE→Code, PRODUCT NAME→Name, SURFACE→Finish, BRAND, COVERAGE→Sqft/Box, DP/BOX→Purchase, MRP/BOX→MRP).<br/>
                <strong>PDF catalogues supported:</strong> JK Creanza (Tiles), VARSO MRP, CERA Catalogue (Sanitaryware). Image-only PDFs (BDM Poster, KalingaStone) cannot be auto-parsed — use Excel for those.
              </div>
              {parseError && <div className="form-error" style={{ marginTop: 14 }}>{parseError}</div>}
            </div>
          )}

          {/* Step 2 — editable preview */}
          {rows.length > 0 && !result && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 10, flexWrap: 'wrap' }}>
                <div style={{ fontSize: 13, color: 'var(--text-muted,#64748b)' }}>
                  <strong>{fileName}</strong> — {validRowCount} product{validRowCount !== 1 ? 's' : ''} ready{search.trim() ? ` · showing ${visible.length} match${visible.length !== 1 ? 'es' : ''}` : ''}. Review &amp; edit, then save.
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {/* One "+" button → Add Row / Add Column */}
                  <div style={{ position: 'relative' }}>
                    <button className="btn btn-primary btn-sm" disabled={saving}
                      onMouseDown={e => e.stopPropagation()}
                      onClick={() => { setRowPanel(false); setColPanel(false); setAddMenu(o => !o) }}
                      aria-haspopup="menu" aria-expanded={addMenu} aria-label="Add row or column" title="Add row or column"
                      style={{ ...BTN, width: 34, height: 32, justifyContent: 'center', padding: 0 }}>
                      <Plus size={18} />
                    </button>
                    {addMenu && (
                      <AddMenu onClose={() => setAddMenu(false)}
                        onPick={kind => { setAddMenu(false); if (kind === 'row') setRowPanel(true); else setColPanel(true) }} />
                    )}
                    {rowPanel && <RowInsertPanel rows={rows} onInsert={insertRowAt} onClose={() => setRowPanel(false)} />}
                    {colPanel && <ColumnInsertPanel columns={visibleFields} onInsert={insertColumn} onClose={() => setColPanel(false)} />}
                  </div>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <Search size={14} style={{ position: 'absolute', left: 8, color: 'var(--text-muted,#94a3b8)' }} />
                    <input
                      className="form-input"
                      placeholder="Filter rows (code, name, brand…)"
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      style={{ paddingLeft: 28, fontSize: 13, minWidth: 260 }}
                    />
                  </div>
                  <button className="btn btn-ghost btn-sm" onClick={() => { setRows([]); setFileName(''); setSearch(''); setParseError(''); setCustomCols([]) }}>Choose a different file</button>
                </div>
              </div>
              {/* Excel-style grid: column numbers on top, row numbers on the left */}
              <div className="bup-sheet" style={{ overflow: 'auto', border: '1px solid #D1D5DB', borderRadius: 6, flex: 1, minHeight: 0, background: '#fff' }}>
                <table style={{ borderCollapse: 'separate', borderSpacing: 0, fontSize: 12, minWidth: '100%' }}>
                  <thead>
                    {/* Row 1: column numbers 1, 2, 3 … */}
                    <tr>
                      <th className="bup-corner" style={{ top: 0 }} aria-hidden="true"></th>
                      {visibleFields.map((f, ci) => (
                        <th key={f.key} className="bup-colnum" style={{ top: 0 }}>{ci + 1}</th>
                      ))}
                      <th className="bup-colnum" style={{ top: 0, width: 44 }} aria-hidden="true"></th>
                    </tr>
                    {/* Row 2: column names */}
                    <tr>
                      <th className="bup-corner" style={{ top: 26 }}>#</th>
                      {visibleFields.map(f => (
                        <th key={f.key} className="bup-colname" style={{ top: 26, minWidth: f.key === 'name' ? 220 : 130 }}>
                          {f.label}{f.key === 'name' && <span style={{ color: '#DC2626' }}> *</span>}
                        </th>
                      ))}
                      <th className="bup-colname" style={{ top: 26, width: 44 }} aria-label="Row actions"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map(({ row, idx }) => {
                      const missingName = !String(row.name ?? '').trim()
                      return (
                        <tr key={idx} data-bup-row={idx} className={flashIdx === idx ? 'bup-flash' : undefined}>
                          <td className="bup-rownum">{idx + 1}</td>
                          {visibleFields.map(f => (
                            <td key={f.key} className={'bup-cell' + (f.key === 'name' && missingName ? ' bup-missing' : '')}>
                              <input
                                value={row[f.key] ?? ''}
                                onChange={e => updateCell(idx, f.key, e.target.value)}
                                aria-label={`Row ${idx + 1} ${f.label}`}
                              />
                            </td>
                          ))}
                          <td className="bup-cell" style={{ textAlign: 'center' }}>
                            <button type="button" className="bup-del" title={`Delete row ${idx + 1}`} aria-label={`Delete row ${idx + 1}`} onClick={() => removeRow(idx)}>
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              {parseError && <div className="form-error" style={{ marginTop: 12 }}>{parseError}</div>}
            </>
          )}

          {/* Step 3 — result */}
          {result && (
            <div style={{ padding: '12px 4px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                <CheckCircle style={{ width: 22, color: 'var(--success,#059669)' }} />
                <div style={{ fontSize: 15, fontWeight: 700 }}>
                  {result.imported} of {result.total} products imported
                </div>
              </div>
              {result.errors?.length > 0 && (
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#B45309', fontWeight: 600, marginBottom: 6 }}>
                    <AlertTriangle size={16} /> {result.errors.length} row(s) skipped
                  </div>
                  <div style={{ maxHeight: 200, overflow: 'auto', border: '1px solid var(--border,#e5e7eb)', borderRadius: 8 }}>
                    <table className="table" style={{ fontSize: 12 }}>
                      <thead><tr><th>Row</th><th>Field</th><th>Reason</th></tr></thead>
                      <tbody>
                        {result.errors.map((e, i) => (
                          <tr key={i}><td>{e.row}</td><td>{e.field}</td><td>{e.message}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {result.warnings?.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontSize: 13, color: '#475569', fontWeight: 600, marginBottom: 6 }}>
                    {result.warnings.length} note(s) — these products were imported
                  </div>
                  <div style={{ maxHeight: 160, overflow: 'auto', border: '1px solid var(--border,#e5e7eb)', borderRadius: 8 }}>
                    <table className="table" style={{ fontSize: 12 }}>
                      <thead><tr><th>Row</th><th>Field</th><th>Note</th></tr></thead>
                      <tbody>
                        {result.warnings.map((w, i) => (
                          <tr key={i}><td>{w.row}</td><td>{w.field}</td><td>{w.message}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '14px 20px', borderTop: '1px solid var(--border,#e5e7eb)' }}>
          {result
            ? <button className="btn btn-primary" onClick={onClose}>Done</button>
            : (
              <>
                <button className="btn btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
                {rows.length > 0 && (
                  <button className="btn btn-primary" style={BTN} onClick={handleSave} disabled={saving || !validRowCount}>
                    {saving ? <><Loader2 className="spin" size={15} /> Saving…</> : <><Plus size={15} /> Save {validRowCount} Product{validRowCount !== 1 ? 's' : ''}</>}
                  </button>
                )}
              </>
            )
          }
        </div>
      </div>
      <style>{`.spin{animation:bupspin 1s linear infinite}@keyframes bupspin{to{transform:rotate(360deg)}}.bup-sheet th,.bup-sheet td{border-right:1px solid #E5E7EB;border-bottom:1px solid #E5E7EB;padding:0}.bup-corner{position:sticky;left:0;z-index:4;width:46px;min-width:46px;height:26px;background:#E5E7EB;color:#6B7280;font-size:11px;font-weight:700;text-align:center}.bup-colnum{position:sticky;z-index:3;height:26px;background:#F3F4F6;color:#6B7280;font-size:11px;font-weight:700;text-align:center}.bup-colname{position:sticky;z-index:3;height:30px;background:#F9FAFB;color:#111827;font-size:11px;font-weight:800;text-align:left;padding:0 10px!important;white-space:nowrap;text-transform:uppercase;letter-spacing:.03em;border-bottom:2px solid #D1D5DB!important}.bup-rownum{position:sticky;left:0;z-index:2;width:46px;min-width:46px;background:#F3F4F6;color:#6B7280;font-size:11px;font-weight:700;text-align:center}.bup-cell input{width:100%;height:30px;border:none;outline:none;background:transparent;padding:0 10px;font-size:12px;color:#111827;box-sizing:border-box}.bup-cell input:focus{outline:2px solid #217346;outline-offset:-2px;background:#fff}.bup-sheet tbody tr:hover td.bup-cell{background:#F8FAFC}.bup-sheet tbody tr:hover td.bup-rownum{background:#E5E7EB;color:#111827}.bup-missing{background:#FEF2F2!important}.bup-flash td{background:#E8F5EE!important;transition:background .4s}.bup-del{border:none;background:none;color:#9CA3AF;cursor:pointer;padding:6px;border-radius:6px;display:inline-flex}.bup-del:hover{color:#DC2626;background:#FEF2F2}`}</style>
    </div>
  )
}
