import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import TaxInvoiceModal from '../components/TaxInvoice'
import { Plus, ArrowLeft, Trash2, Send, Check, Receipt, RefreshCw } from 'lucide-react'
import api from '../api/index'
import { invoiceApi } from '../api/financeApi'
import { showroomEnquiryApi } from '../api/showroomEnquiryApi'
import { stoneApi } from '../api/stoneApi'
import { useAuth } from '../context/AuthContext'

const money = value => `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const unwrap = result => result?.data?.data ?? result?.data ?? result
const idOf = row => row?._id || row?.id
const newItem = () => ({ product_id: '', product_name: '', product_code: '', unit: 'Sq Ft', qty: 1, rate: 0, gst_percent: 0, size: '', finish: '', hsn_code: '', source: 'manual' })
const input = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', border: '1px solid #d9e0ea', borderRadius: 8, background: '#fff', color: '#1e2d4a' }
const label = { display: 'block', marginBottom: 5, color: '#607089', fontSize: 12, fontWeight: 700 }
const card = { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 18, marginBottom: 14 }

export default function ShowroomEnquiries({ products: ownProducts = [], customers = [] }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [billId, setBillId] = useState(null)   // Tax Invoice preview
  const goToBills = () => navigate('/finance/invoice-management')
  const canApprove = ['Super Admin', 'Company Owner', 'Accountant'].includes(user?.role)
  const [rows, setRows] = useState([])
  // Own products plus the EzyEnquiry (platform) products the admin has given this company access to.
  const [sharedProducts, setSharedProducts] = useState([])
  useEffect(() => {
    api.get('/products/for-select', { params: { include_shared: true, limit: 1000 } })
      .then(res => setSharedProducts(res?.data?.data?.products || []))
      .catch(() => { /* picker falls back to own products */ })
  }, [])
  const products = useMemo(() => {
    const seen = new Set()
    return [...ownProducts, ...sharedProducts].filter(p => { const id = String(p._id || p.id); if (seen.has(id)) return false; seen.add(id); return true })
  }, [ownProducts, sharedProducts])
  const [stoneSheets, setStoneSheets] = useState(() => stoneApi.list())
  // Stone Calculator sheets live on the server: load them for the sheet picker.
  useEffect(() => { stoneApi.load().then(() => setStoneSheets(stoneApi.list())).catch(() => {}) }, [])
  const [screen, setScreen] = useState('list')
  const [selected, setSelected] = useState(null)
  const [editingDraft, setEditingDraft] = useState(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [discount, setDiscount] = useState('0')
  const [customer, setCustomer] = useState({ customer_id: '', name: '', phone: '', email: '', address: '' })
  const [items, setItems] = useState([])
  const [productChoice, setProductChoice] = useState('')
  const [stoneChoice, setStoneChoice] = useState('')

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const result = await showroomEnquiryApi.list({ limit: 500 })
      const data = unwrap(result)
      setRows(data?.quotations || data?.data?.quotations || (Array.isArray(data) ? data : []))
    } catch (err) { setError(err?.response?.data?.message || 'Could not load showroom enquiries.') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { refresh() }, [refresh])

  const lineTotals = useMemo(() => items.map(item => {
    const base = Math.max(0, Number(item.qty) || 0) * Math.max(0, Number(item.rate) || 0)
    const tax = base * Math.max(0, Number(item.gst_percent) || 0) / 100
    return { base, tax, total: base + tax }
  }), [items])
  const subtotal = lineTotals.reduce((sum, line) => sum + line.base, 0)
  const gstTotal = lineTotals.reduce((sum, line) => sum + line.tax, 0)
  const grandTotal = subtotal + gstTotal

  const startNew = () => {
    setSelected(null); setEditingDraft(null); setItems([]); setCustomer({ customer_id: '', name: '', phone: '', email: '', address: '' }); setError(''); setScreen('compose')
  }
  const editDraft = quotation => {
    setEditingDraft(quotation)
    setCustomer({ customer_id: quotation.customer_id || '', name: quotation.customer_name || '', phone: quotation.customer_phone || '', email: quotation.customer_email || '', address: quotation.delivery_no || '' })
    setItems((quotation.items || []).map(item => ({ ...newItem(), ...item })))
    setSelected(null); setError(''); setScreen('compose')
  }
  const addProduct = () => {
    const product = products.find(p => String(idOf(p)) === String(productChoice))
    if (!product) return
    setItems(current => [...current, {
      ...newItem(), source: 'product', product_id: idOf(product), product_name: product.name || '', product_code: product.code || '',
      unit: product.unit || 'Sq Ft', rate: Number(product.retail_price || product.mrp || 0), gst_percent: Number(product.gst_percent || 0),
      size: product.size || '', finish: product.finish || '', hsn_code: product.hsn_code || '',
    }])
    setProductChoice('')
  }
  const addStoneSheet = () => {
    const sheet = stoneSheets.find(s => s.id === stoneChoice)
    if (!sheet) return
    const dimensions = (sheet.rows || []).map(r => `${r.length} × ${r.width}`).join(', ')
    setItems(current => [...current, { ...newItem(), source: 'stone-sheet', product_name: [sheet.product, sheet.name].filter(Boolean).join(' — ') || 'Stone sheet', unit: sheet.outputUnit === 'feet' ? 'Sq Ft' : (sheet.outputUnit || 'Sq Ft'), qty: Number(sheet.total || 1), size: dimensions, finish: sheet.sheetType || '' }])
    setStoneChoice('')
  }
  const patchItem = (index, changes) => setItems(current => current.map((item, i) => i === index ? { ...item, ...changes } : item))
  const saveDraftOrSend = async status => {
    setError('')
    if (!customer.name.trim()) return setError('Enter the customer name first.')
    if (!items.length || items.some(item => !item.product_name.trim() || Number(item.qty) <= 0)) return setError('Add at least one item with a name and valid quantity.')
    setBusy(true)
    const calculatedItems = items.map((item, i) => ({ ...item, product_id: item.product_id || null, qty: Number(item.qty), rate: Number(item.rate) || 0, gst_percent: Number(item.gst_percent) || 0, disc: 0, total: lineTotals[i].total }))
    const payload = { source: 'Showroom Enquiry', created_by_type: user?.role || 'Admin', created_by_name: user?.name || '', customer_id: customer.customer_id || null, customer_name: customer.name.trim(), customer_phone: customer.phone.trim(), customer_email: customer.email.trim(), delivery_no: customer.address.trim(), items: calculatedItems, subtotal, gst_amount: gstTotal, grand_total: grandTotal, discount_amount: 0, remarks: 'Showroom sales enquiry', status }
    try {
      const result = editingDraft
        ? unwrap(await showroomEnquiryApi.update(idOf(editingDraft), payload))
        : unwrap(await showroomEnquiryApi.create(payload))
      if (status === 'sent' && idOf(result)) await showroomEnquiryApi.updateStatus(idOf(result), 'sent')
      setEditingDraft(null)
      setScreen('list'); await refresh()
    } catch (err) { setError(err?.response?.data?.message || 'Could not save this enquiry.') }
    finally { setBusy(false) }
  }

  const approve = async quotation => {
    if (!canApprove || busy) return
    const amountOff = Math.min(Math.max(0, Number(discount) || 0), Number(quotation.subtotal || 0))
    const ratio = Number(quotation.subtotal) ? (Number(quotation.subtotal) - amountOff) / Number(quotation.subtotal) : 1
    const gst = (quotation.items || []).reduce((sum, item) => sum + Number(item.qty || 0) * Number(item.rate || 0) * ratio * Number(item.gst_percent || 0) / 100, 0)
    setBusy(true); setError('')
    try {
      await showroomEnquiryApi.update(idOf(quotation), { discount_amount: amountOff, gst_amount: gst, grand_total: Math.max(0, Number(quotation.subtotal || 0) - amountOff) + gst })
      const approved = unwrap(await showroomEnquiryApi.updateStatus(idOf(quotation), 'accepted'))
      setSelected(current => current ? { ...current, ...(approved || {}), status: 'accepted', discount_amount: amountOff, gst_amount: gst, grand_total: Math.max(0, Number(quotation.subtotal || 0) - amountOff) + gst } : current)
      await refresh()
    } catch (err) { setError(err?.response?.data?.message || 'Could not approve enquiry.') }
    finally { setBusy(false) }
  }

  const createBill = async quotation => {
    if (!canApprove || busy || quotation.invoice_id || quotation.invoice_no) return
    const amountOff = Number(quotation.discount_amount || 0)
    const ratio = Number(quotation.subtotal) ? (Number(quotation.subtotal) - amountOff) / Number(quotation.subtotal) : 1
    const invoiceItems = (quotation.items || []).map(item => {
      const taxable = Number(item.qty || 0) * Number(item.rate || 0) * ratio
      const gstAmount = taxable * Number(item.gst_percent || 0) / 100
      return { product_id: item.product_id || null, product_name: item.product_name, product_code: item.product_code || '', unit: item.unit || 'Sq Ft', size: item.size || '', finish: item.finish || '', hsn_code: item.hsn_code || '', qty: Number(item.qty || 0), rate: Number(item.rate || 0), gst_percent: Number(item.gst_percent || 0), disc: amountOff && quotation.subtotal ? amountOff / quotation.subtotal * 100 : 0, taxable_amount: taxable, gst_amount: gstAmount, total: taxable + gstAmount }
    })
    setBusy(true); setError('')
    try {
      const gst = invoiceItems.reduce((sum, item) => sum + item.gst_amount, 0)
      const total = invoiceItems.reduce((sum, item) => sum + item.total, 0)
      const inv = unwrap(await invoiceApi.create({ quotation_id: idOf(quotation), quotation_no: quotation.quotation_no, customer_id: quotation.customer_id || null, customer_name: quotation.customer_name, customer_phone: quotation.customer_phone, customer_email: quotation.customer_email, billing_address: quotation.delivery_no || '', shipping_address: quotation.delivery_no || '', invoice_date: new Date().toISOString(), items: invoiceItems, subtotal: Math.max(0, Number(quotation.subtotal || 0) - amountOff), discount_amount: amountOff, gst_amount: gst, grand_total: total, remarks: `Approved showroom enquiry ${quotation.quotation_no}` }))
      await showroomEnquiryApi.update(idOf(quotation), { invoice_id: idOf(inv), invoice_no: inv?.invoice_no || '' })
      await showroomEnquiryApi.updateStatus(idOf(quotation), 'converted')
      setSelected(null)
      await refresh()
    } catch (err) { setError(err?.response?.data?.message || 'Bill generation failed. Refresh before retrying to avoid duplicates.') }
    finally { setBusy(false) }
  }

  const statusLabel = q => q.invoice_no || q.status === 'converted' ? 'Bill Generated' : q.status === 'accepted' ? 'Approved' : q.status === 'sent' ? 'Sent for Approval' : 'Draft'
  const selectedSubtotal = Number(selected?.subtotal || 0)
  const previewDiscount = selected?.status === 'sent' ? Math.min(Math.max(0, Number(discount) || 0), selectedSubtotal) : Number(selected?.discount_amount || 0)
  const previewRatio = selectedSubtotal ? (selectedSubtotal - previewDiscount) / selectedSubtotal : 1
  const previewGst = selected ? (selected.items || []).reduce((sum, item) => sum + Number(item.qty || 0) * Number(item.rate || 0) * previewRatio * Number(item.gst_percent || 0) / 100, 0) : 0
  const previewTotal = Math.max(0, selectedSubtotal - previewDiscount) + previewGst
  return <div style={{ padding: 20, maxWidth: 1440, margin: '0 auto' }}>
    {billId && <TaxInvoiceModal invoiceId={billId} onClose={() => setBillId(null)} />}
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 18, flexWrap: 'wrap' }}>
      {screen === 'compose' && <button className="btn btn-outline" onClick={() => setScreen('list')}><ArrowLeft size={16}/> Back</button>}
      <div style={{ flex: 1 }}><div style={{ fontSize: 23, fontWeight: 800, color: '#1e2d4a' }}>{editingDraft ? `Edit Draft ${editingDraft.quotation_no || ''}` : 'Showroom Enquiries'}</div><div style={{ color: '#718096', marginTop: 4 }}>Customer visit → item review → approval → bill</div></div>
      {screen === 'list' && <><button className="btn btn-outline" onClick={() => { stoneApi.load(true).catch(() => {}).then(() => setStoneSheets(stoneApi.list())); refresh() }}><RefreshCw size={15}/> Refresh</button><button className="btn btn-primary" onClick={startNew}><Plus size={16}/> New Enquiry</button></>}
    </div>
    {error && <div role="alert" style={{ ...card, color: '#b42318', background: '#fff5f4', borderColor: '#fecdca' }}>{error}</div>}
    {screen === 'compose' ? <>
      <section style={card}><h3 style={{ margin: '0 0 15px', color: '#1e2d4a' }}>1. Customer Details</h3><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 12 }}>
        <div><label style={label}>Customer name *</label><input list="showroom-customers" style={input} value={customer.name} onChange={e => { const c = customers.find(x => x.name === e.target.value); setCustomer(c ? { customer_id: idOf(c), name: c.name || '', phone: c.mobile || '', email: c.email || '', address: c.address || '' } : { ...customer, customer_id: '', name: e.target.value }) }} placeholder="Name"/><datalist id="showroom-customers">{customers.map(c => <option key={idOf(c)} value={c.name}/>)}</datalist></div>
        <div><label style={label}>Phone</label><input style={input} value={customer.phone} onChange={e => setCustomer({ ...customer, phone: e.target.value })} placeholder="Phone number"/></div><div><label style={label}>Email</label><input style={input} value={customer.email} onChange={e => setCustomer({ ...customer, email: e.target.value })} placeholder="Email"/></div><div><label style={label}>Address</label><input style={input} value={customer.address} onChange={e => setCustomer({ ...customer, address: e.target.value })} placeholder="Billing / delivery address"/></div>
      </div></section>
      <section style={card}><h3 style={{ margin: '0 0 14px', color: '#1e2d4a' }}>2. Add Items</h3>
      {!customer.name.trim() && <div role="status" style={{ margin: '-6px 0 12px', padding: '8px 12px', borderRadius: 8, background: '#fff7ed', border: '1px solid #fed7aa', color: '#9a3412', fontSize: 13 }}>Enter the <b>customer name</b> in step 1 first. Items can be added only after that.</div>}
      {customer.name.trim() && products.length === 0 && <div role="status" style={{ margin: '-6px 0 12px', fontSize: 12.5, color: '#64748b' }}>No products found for this company yet. Add products under Products, or use "Add Manual Item".</div>}<div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 12, marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 7 }}><select style={input} value={productChoice} disabled={!customer.name.trim()} onChange={e => setProductChoice(e.target.value)}><option value="">{products.length ? 'Select from products…' : 'No products available'}</option>{products.map(p => <option key={idOf(p)} value={idOf(p)}>{p.name}{p.is_platform_product ? ' · EzyEnquiry' : ''}</option>)}</select><button className="btn btn-outline" type="button" disabled={!customer.name.trim() || !productChoice} onClick={addProduct}>Add</button></div>
        <div style={{ display: 'flex', gap: 7 }}><select style={input} value={stoneChoice} disabled={!customer.name.trim()} onChange={e => setStoneChoice(e.target.value)}><option value="">Select Stone Calculation sheet…</option>{stoneSheets.map(s => <option key={s.id} value={s.id}>{s.name || s.party} · {s.product} · {s.total || 0}</option>)}</select><button className="btn btn-outline" type="button" disabled={!customer.name.trim() || !stoneChoice} onClick={addStoneSheet}>Add</button></div>
        <button className="btn btn-outline" type="button" disabled={!customer.name.trim()} onClick={() => setItems(current => [...current, newItem()])}><Plus size={15}/> Add Manual Item</button>
      </div>
      {!items.length ? <div style={{ padding: 22, textAlign: 'center', color: '#718096', background: '#f8fafc', borderRadius: 9 }}>Add items from the product list, saved stone sheets, or enter one manually.</div> : <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 850 }}><thead><tr>{['Item / Details','Qty','Unit','Price','GST %','Amount',''].map(t => <th key={t} style={{ padding: 9, textAlign: 'left', color: '#607089', fontSize: 12 }}>{t}</th>)}</tr></thead><tbody>{items.map((item, i) => <tr key={i} style={{ borderTop: '1px solid #edf0f4' }}><td style={{ padding: 7, minWidth: 220 }}><input style={input} value={item.product_name} placeholder="Item name" onChange={e => patchItem(i, { product_name: e.target.value })}/><input style={{ ...input, marginTop: 5 }} value={item.size || ''} placeholder="Dimensions / size (optional)" onChange={e => patchItem(i, { size: e.target.value })}/></td><td style={{ padding: 7, width: 90 }}><input type="number" min="0.01" style={input} value={item.qty} onChange={e => patchItem(i, { qty: e.target.value })}/></td><td style={{ padding: 7, width: 105 }}><input style={input} value={item.unit} onChange={e => patchItem(i, { unit: e.target.value })}/></td><td style={{ padding: 7, width: 125 }}><input type="number" min="0" style={input} value={item.rate} onChange={e => patchItem(i, { rate: e.target.value })}/></td><td style={{ padding: 7, width: 85 }}><input type="number" min="0" style={input} value={item.gst_percent} onChange={e => patchItem(i, { gst_percent: e.target.value })}/></td><td style={{ padding: 7, whiteSpace: 'nowrap' }}>{money(lineTotals[i]?.total)}</td><td><button type="button" title="Remove item" onClick={() => setItems(current => current.filter((_, at) => at !== i))} style={{ border: 0, background: 'transparent', color: '#b42318', cursor: 'pointer' }}><Trash2 size={17}/></button></td></tr>)}</tbody></table></div>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}><div style={{ width: 300, display: 'grid', gridTemplateColumns: '1fr auto', gap: 8 }}><span>Subtotal</span><b>{money(subtotal)}</b><span>GST</span><b>{money(gstTotal)}</b><span style={{ fontSize: 17 }}>Total</span><b style={{ fontSize: 17 }}>{money(grandTotal)}</b></div></div>
      </section>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}><button disabled={busy} className="btn btn-outline" onClick={() => saveDraftOrSend('draft')}>Save Draft</button><button disabled={busy} className="btn btn-primary" onClick={() => saveDraftOrSend('sent')}><Send size={15}/> {busy ? 'Saving…' : 'Send for Approval'}</button></div>
    </> : <section style={card}>{loading ? <div style={{ padding: 30, textAlign: 'center' }}>Loading enquiries…</div> : !rows.length ? <div style={{ padding: 36, textAlign: 'center', color: '#718096' }}>No showroom enquiries yet. Create one to start.</div> : <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', minWidth: 800, borderCollapse: 'collapse' }}><thead><tr>{['Enquiry','Customer','Items','Total','Status','Action'].map(t => <th key={t} style={{ padding: 12, textAlign: 'left', color: '#607089', background: '#f8fafc' }}>{t}</th>)}</tr></thead><tbody>{rows.map(q => <tr key={idOf(q)} style={{ borderTop: '1px solid #edf0f4' }}><td style={{ padding: 12 }}><b>{q.quotation_no || `ENQ-${String(idOf(q)).slice(-6)}`}</b><small style={{ display: 'block', color: '#718096' }}>{new Date(q.created_at || q.quotation_date || Date.now()).toLocaleDateString()}</small></td><td style={{ padding: 12 }}><b>{q.customer_name}</b><small style={{ display: 'block', color: '#718096' }}>{q.customer_phone || q.customer_email}</small></td><td style={{ padding: 12 }}>{(q.items || []).length} item(s)</td><td style={{ padding: 12 }}>{money(q.grand_total)}</td><td style={{ padding: 12 }}><span style={{ padding: '5px 9px', borderRadius: 20, fontSize: 12, fontWeight: 700, background: q.status === 'accepted' ? '#ecfdf3' : q.status === 'converted' ? '#eff6ff' : q.status === 'sent' ? '#fff7ed' : '#f1f5f9', color: q.status === 'accepted' ? '#027a48' : q.status === 'converted' ? '#175cd3' : q.status === 'sent' ? '#c2410c' : '#475467' }}>{statusLabel(q)}</span>{q.invoice_no && <small style={{ display: 'block', color: '#718096', marginTop: 4 }}>Bill {q.invoice_no}</small>}</td><td style={{ padding: 12, whiteSpace: 'nowrap' }}><button className="btn btn-outline" onClick={() => { setSelected(q); setDiscount(String(q.discount_amount || 0)); setError('') }}>Review</button>{(q.status === 'converted' || q.invoice_no) && <button className="btn btn-primary" style={{ marginLeft: 8 }} onClick={() => (q.invoice_id ? setBillId(q.invoice_id) : q.invoice_no ? setBillId(q.invoice_no) : goToBills())}><Receipt size={14}/> View Bill</button>}</td></tr>)}</tbody></table></div>}</section>}
    {screen === 'list' && selected && <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: '#0f172a88', display: 'grid', placeItems: 'center', padding: 18 }} onClick={() => setSelected(null)}><section style={{ ...card, width: 'min(100%,1000px)', maxHeight: '90vh', overflow: 'auto', margin: 0, boxShadow: '0 20px 70px #0003' }} onClick={e => e.stopPropagation()}><div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 15 }}><div style={{ flex: 1 }}><h3 style={{ margin: 0 }}>Review {selected.quotation_no || 'Showroom Enquiry'}</h3><div style={{ color: '#718096', marginTop: 4 }}>{selected.customer_name} · {selected.customer_phone || 'No phone'} · {statusLabel(selected)}</div></div><button className="btn btn-outline" onClick={() => setSelected(null)}>Close</button></div><div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 600 }}><thead><tr>{['Item','Qty','Dimensions','Rate','GST','Line Total'].map(t => <th key={t} style={{ padding: 9, textAlign: 'left', background: '#f8fafc' }}>{t}</th>)}</tr></thead><tbody>{(selected.items || []).map((item, i) => <tr key={i} style={{ borderTop: '1px solid #edf0f4' }}><td style={{ padding: 9 }}>{item.product_name}</td><td style={{ padding: 9 }}>{item.qty} {item.unit}</td><td style={{ padding: 9 }}>{item.size || '—'}</td><td style={{ padding: 9 }}>{money(item.rate)}</td><td style={{ padding: 9 }}>{item.gst_percent || 0}%</td><td style={{ padding: 9 }}>{money(item.total || Number(item.qty || 0) * Number(item.rate || 0) * (1 + Number(item.gst_percent || 0) / 100))}</td></tr>)}</tbody></table></div><div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}><div style={{ width: 300, display: 'grid', gridTemplateColumns: '1fr auto', gap: 9 }}><span>Subtotal</span><b>{money(selected.subtotal)}</b><label style={{ alignSelf: 'center' }}>Discount (₹)</label>{canApprove && selected.status === 'sent' ? <input type="number" min="0" max={selected.subtotal} style={input} value={discount} onChange={e => setDiscount(e.target.value)}/> : <b>{money(selected.discount_amount)}</b>}<span>GST after discount</span><b>{money(previewGst)}</b><span style={{ fontSize: 17 }}>Final payable</span><b style={{ fontSize: 17 }}>{money(previewTotal)}</b></div></div><div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>{selected.status === 'draft' && <button className="btn btn-outline" onClick={() => editDraft(selected)}>Edit Draft</button>}{canApprove && selected.status === 'sent' && <button className="btn btn-primary" disabled={busy} onClick={() => approve(selected)}><Check size={15}/> Approve</button>}{canApprove && selected.status === 'accepted' && !selected.invoice_no && !selected.invoice_id && <button className="btn btn-primary" disabled={busy} onClick={() => createBill(selected)}><Receipt size={15}/> {busy ? 'Generating…' : 'Generate Bill'}</button>}{selected.invoice_no && <span style={{ alignSelf: 'center', color: '#027a48', fontWeight: 700 }}>Bill {selected.invoice_no} generated</span>}{selected.status === 'sent' && !canApprove && <span style={{ alignSelf: 'center', color: '#718096' }}>Awaiting Admin/Accounts review</span>}</div></section></div>}
  </div>
}
