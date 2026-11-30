/**
 * TaxInvoice — the printed customer bill, laid out like the Tally "Tax Invoice" reference
 * (INVOICE 370 PRJ GARNITES.pdf): US-Letter page, seller / consignee / buyer block on the left,
 * invoice-detail grid on the right, item table with CGST / SGST (or IGST) lines and round off,
 * amount in words, HSN-wise tax summary, declaration and authorised signatory.
 *
 *  <TaxInvoicePaper document={...} />        the paper itself (data comes from GET /invoices/:id/tax-invoice)
 *  <TaxInvoiceModal invoiceId="..." onClose /> preview with Print, Download PDF and editable header details
 */
import { forwardRef, useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Printer, Download, X, Pencil, RefreshCw } from 'lucide-react'
import { invoiceApi } from '../api/financeApi'

// ── Formatting ───────────────────────────────────────────────
const money = n => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dmy = value => {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return String(value)
  return `${String(d.getDate()).padStart(2, '0')}-${MONTHS[d.getMonth()]}-${String(d.getFullYear()).slice(2)}`
}
const pct = n => `${Number(n)}%`

// ── Styles (pt units: the page is 612 x 792 pt, same as the reference PDF) ──
export const TAX_INVOICE_CSS = `
.tinv{width:612pt;min-height:792pt;box-sizing:border-box;background:#fff;color:#000;font-family:Arial,Helvetica,sans-serif;font-size:10pt;line-height:9.6pt;padding:0 34.5pt 0 30pt;position:relative}
.tinv *{box-sizing:border-box}
.tinv .ttl{text-align:center;font-weight:700;font-size:10.5pt;padding:14pt 0 5pt;line-height:11pt}
.tinv .box{border:.75pt solid #000}
.tinv .top{display:grid;grid-template-columns:319pt 1fr;min-height:201pt}
.tinv .left{border-right:.75pt solid #000}
.tinv .party{padding:2pt 3pt 2pt}
.tinv .party>div:not(.kv){max-width:300pt;white-space:pre-line;line-height:9.8pt}
.tinv .party .lbl{margin-bottom:1.5pt}
.tinv .party+.party{border-top:.75pt solid #000}
.tinv .lbl{font-size:9pt}
.tinv .b{font-weight:700}
.tinv .kv{display:flex}.tinv .kv span:first-child{width:74.4pt;flex:none}
.tinv .right{display:grid;grid-template-columns:1fr 1fr;align-content:start}
.tinv .cell{min-height:21.5pt;padding:1.5pt 3pt 1pt;border-bottom:.75pt solid #000;overflow:hidden}
.tinv .cell.l{border-right:.75pt solid #000}
.tinv .cell .lbl{display:block;line-height:10pt}
.tinv .cell .v{display:block;font-weight:700;line-height:11pt;word-break:break-word}
.tinv .cell.wide{grid-column:1 / span 2;border-bottom:0;min-height:50pt}
.tinv table{border-collapse:collapse;width:100%;table-layout:fixed}
.tinv table,.tinv th,.tinv td{background:none;color:#000;text-transform:none;letter-spacing:normal;text-shadow:none;box-shadow:none;border-radius:0}
.tinv th,.tinv td{font-family:inherit;white-space:normal}
.tinv u{text-decoration:underline}
.tinv .items{border-top:.75pt solid #000;height:370pt}
.tinv .items th{font-weight:400;font-size:9pt;line-height:10pt;border-right:.75pt solid #000;border-bottom:.75pt solid #000;padding:1pt 2pt;text-align:center;vertical-align:top;height:20.5pt}
.tinv .items th:last-child,.tinv .items td:last-child{border-right:0}
.tinv .items th small{display:block;font-size:7.3pt;line-height:8pt}
.tinv .items td{border-right:.75pt solid #000;padding:1.5pt 2pt;white-space:nowrap;overflow:hidden;vertical-align:top;font-size:9pt;line-height:10pt}
.tinv .items tr.it{background:#efefef}
.tinv .items tr.it td.desc{font-weight:700;font-size:8.7pt;padding-left:2pt;white-space:normal}
.tinv .items th:nth-child(2){font-size:7.6pt}
.tinv .items th:nth-child(9){font-size:7.4pt;white-space:nowrap}
.tinv .items td.r{text-align:right}
.tinv .items td.per{text-align:center;font-size:7.2pt;padding-left:1pt;padding-right:1pt}
.tinv .items td.c{text-align:center}
.tinv .items tr.tx{background:#efefef}
.tinv .items tr.tx td{font-size:10pt;font-weight:700;padding-top:.5pt;padding-bottom:.5pt;line-height:10.5pt}
.tinv .items tr.tx td.desc{text-align:right;font-style:italic;padding-right:3pt}
.tinv .items tr.gap td{height:18pt}
.tinv .items tr.fill td{height:100%}
.tinv .items tr.tot td{border-top:.75pt solid #000;border-bottom:.75pt solid #000;font-weight:700;height:12.5pt;padding-top:.5pt;padding-bottom:.5pt}
.tinv .items tr.tot td.desc{font-weight:400;text-align:right;font-size:8.9pt}
.tinv .amt-big{font-size:11.4pt}
.tinv .words{padding:1.5pt 3pt 2pt}
.tinv .words .row{display:flex;justify-content:space-between;font-size:7.6pt;line-height:10pt}
.tinv .words .eoe{font-size:9pt;font-style:italic}
.tinv .words .big{font-size:10pt;font-weight:700;line-height:12pt}
.tinv .hsn{border-top:.75pt solid #000}
.tinv .hsn th,.tinv .hsn td{border:.75pt solid #000;font-size:9pt;line-height:9.5pt;padding:0 2pt;font-weight:400}
.tinv .hsn th{text-align:center}
.tinv .hsn td{text-align:right;border-top:0;border-bottom:0}
.tinv .hsn td.h{text-align:left}
.tinv .hsn tr.last td{border-bottom:.75pt solid #000}
.tinv .hsn tr.sum td{font-weight:700}
.tinv .hsn th:first-child,.tinv .hsn td:first-child{border-left:0}
.tinv .hsn th:last-child,.tinv .hsn td:last-child{border-right:0}
.tinv .taxwords{display:flex;gap:6pt;align-items:baseline;padding:1.5pt 3pt;font-size:7.6pt}
.tinv .taxwords b{font-size:9.9pt}
.tinv .bottom{display:grid;grid-template-columns:274pt 1fr;min-height:36pt;border-top:.75pt solid #000}
.tinv .decl{padding:1pt 3pt;font-size:9pt;line-height:9.6pt}
.tinv .decl u{font-size:7.6pt}
.tinv .sig{border-left:.75pt solid #000;padding:1.5pt 3pt;display:flex;flex-direction:column;justify-content:space-between;text-align:right;font-size:7.6pt}
.tinv .sig b{font-weight:700}
.tinv .foot{text-align:center;font-size:7.6pt;padding:6pt 0 10pt}
`

const DASH = ''
function Party({ label, p }) {
  return (
    <div className="party">
      {label && <div className="lbl">{label}</div>}
      <div className="b">{p.name}</div>
      <div>{p.address}</div>
      {p.gstin ? <div className="kv"><span>GSTIN/UIN</span><span>: {p.gstin}</span></div> : null}
      {p.state_name ? <div className="kv"><span>State Name</span><span>: {p.state_name}{p.state_code ? `, Code : ${p.state_code}` : ''}</span></div> : null}
    </div>
  )
}

function Cell({ label, value, left, wide }) {
  return (
    <div className={`cell${left ? ' l' : ''}${wide ? ' wide' : ''}`}>
      <span className="lbl">{label}</span>
      <span className="v">{value || DASH}</span>
    </div>
  )
}

/** The paper. All numbers come from the backend document; this only lays them out. */
export const TaxInvoicePaper = forwardRef(function TaxInvoicePaper({ document: d }, ref) {
  if (!d) return null
  const h = d.header || {}
  const s = d.seller || {}
  const intra = d.intra
  const refText = h.reference_no ? `${h.reference_no} dt. ${dmy(h.reference_date || h.date)}` : ''
  const orderDate = h.buyers_order_no ? dmy(h.buyers_order_date || h.date) : dmy(h.buyers_order_date)

  return (
    <div className="tinv" ref={ref}>
      <style>{TAX_INVOICE_CSS}</style>
      <div className="ttl">{d.title || 'Tax Invoice'}</div>

      <div className="box">
        <div className="top">
          <div className="left">
            <div className="party" style={{ minHeight: '51pt' }}>
              <div className="b">{s.name}</div>
              <div>{s.address}</div>
              {s.gstin ? <div>GSTIN/UIN: {s.gstin}</div> : null}
              {s.state_name ? <div>State Name : {s.state_name}{s.state_code ? `, Code : ${s.state_code}` : ''}</div> : null}
            </div>
            <Party label="Consignee (Ship to)" p={d.consignee} />
            <Party label="Buyer (Bill to)" p={d.buyer} />
          </div>
          <div className="right">
            <Cell left label={d.labels?.invoice_no || 'Invoice No.'} value={h.invoice_no} />
            <Cell label="Dated" value={dmy(h.date)} />
            <Cell left label="Delivery Note" value={h.delivery_note} />
            <Cell label="Mode/Terms of Payment" value={h.mode_of_payment} />
            <Cell left label={d.labels?.reference || 'Reference No. & Date.'} value={refText} />
            <Cell label="Other References" value={h.other_references} />
            <Cell left label="Buyer's Order No." value={h.buyers_order_no} />
            <Cell label="Dated" value={orderDate} />
            <Cell left label="Dispatch Doc No." value={h.dispatch_doc_no} />
            <Cell label="Delivery Note Date" value={dmy(h.delivery_note_date)} />
            <Cell left label="Dispatched through" value={h.dispatched_through} />
            <Cell label="Destination" value={h.destination} />
            <Cell left label="Bill of Lading/LR-RR No." value={h.bill_of_lading} />
            <Cell label="Motor Vehicle No." value={h.vehicle_no} />
            <Cell wide label="Terms of Delivery" value={h.terms_of_delivery} />
          </div>
        </div>

        <table className="items">
          <colgroup>
            <col style={{ width: '14pt' }} /><col style={{ width: '168pt' }} /><col style={{ width: '46pt' }} />
            <col style={{ width: '40pt' }} /><col style={{ width: '62pt' }} /><col style={{ width: '45pt' }} />
            <col style={{ width: '47pt' }} /><col style={{ width: '25pt' }} /><col style={{ width: '31pt' }} />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th>Sl<small>No.</small></th><th>Description of Goods</th><th>HSN/SAC</th><th>Part No.</th>
              <th>Quantity</th><th>Rate<small>(Incl. of Tax)</small></th><th>Rate</th><th>per</th><th>Disc. %</th><th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {d.items.map(it => (
              <tr className="it" key={it.sl}>
                <td className="r">{it.sl}</td>
                <td className="desc">{it.description}</td>
                <td>{it.hsn}</td>
                <td>{it.part_no}</td>
                <td className="r b">{it.qty_text}</td>
                <td className="r">{money(it.rate_incl)}</td>
                <td className="r">{money(it.rate)}</td>
                <td className="per">{it.per}</td>
                <td className="r">{it.disc ? money(it.disc) : ''}</td>
                <td className="r b" style={{ fontSize: '10pt' }}>{money(it.amount)}</td>
              </tr>
            ))}
            <tr className="gap"><td /><td /><td /><td /><td /><td /><td /><td /><td /><td /></tr>
            {d.tax_lines.map(t => (
              <tr className="tx" key={t.label}>
                <td /><td className="desc">{t.label}</td><td /><td /><td /><td /><td /><td /><td />
                <td className="r">{money(t.amount)}</td>
              </tr>
            ))}
            <tr className="fill"><td /><td /><td /><td /><td /><td /><td /><td /><td /><td /></tr>
            <tr className="tot">
              <td /><td className="desc">Total</td><td /><td />
              <td className="r">{d.total_qty}</td><td /><td /><td /><td />
              <td className="r amt-big">₹ {money(d.total)}</td>
            </tr>
          </tbody>
        </table>

        <div className="words">
          <div className="row"><span>Amount Chargeable (in words)</span><span className="eoe">E. &amp; O.E</span></div>
          <div className="big">{d.total_words}</div>
        </div>

        <table className="hsn">
          <colgroup>
            <col style={{ width: '282pt' }} /><col style={{ width: '50pt' }} />
            {intra
              ? <><col style={{ width: '30.5pt' }} /><col style={{ width: '48.5pt' }} /><col style={{ width: '31pt' }} /><col style={{ width: '50pt' }} /></>
              : <><col style={{ width: '60pt' }} /><col style={{ width: '60pt' }} /></>}
            <col />
          </colgroup>
          <thead>
            <tr>
              <th rowSpan={2}>HSN/SAC</th><th rowSpan={2}>Taxable<br />Value</th>
              {intra ? <><th colSpan={2}>CGST</th><th colSpan={2}>SGST/UTGST</th></> : <th colSpan={2}>IGST</th>}
              <th rowSpan={2}>Total<br />Tax Amount</th>
            </tr>
            <tr>{intra ? <><th>Rate</th><th>Amount</th><th>Rate</th><th>Amount</th></> : <><th>Rate</th><th>Amount</th></>}</tr>
          </thead>
          <tbody>
            {d.hsn_summary.map((g, i) => (
              <tr key={`${g.hsn}${i}`}>
                <td className="h">{g.hsn}</td><td>{money(g.taxable)}</td>
                {intra
                  ? <><td>{pct(g.cgst_rate)}</td><td>{money(g.cgst)}</td><td>{pct(g.sgst_rate)}</td><td>{money(g.sgst)}</td></>
                  : <><td>{pct(g.igst_rate)}</td><td>{money(g.igst)}</td></>}
                <td>{money(g.total_tax)}</td>
              </tr>
            ))}
            <tr className="last sum">
              <td style={{ textAlign: 'right' }}>Total</td><td>{money(d.hsn_totals.taxable)}</td>
              {intra ? <><td /><td>{money(d.hsn_totals.cgst)}</td><td /><td>{money(d.hsn_totals.sgst)}</td></> : <><td /><td>{money(d.hsn_totals.igst)}</td></>}
              <td>{money(d.hsn_totals.total_tax)}</td>
            </tr>
          </tbody>
        </table>

        <div className="taxwords"><span>Tax Amount (in words) :</span><b>{d.tax_words}</b></div>

        <div className="bottom">
          <div className="decl"><u>Declaration</u><br />{d.declaration}</div>
          <div className="sig"><b>for {d.signatory_for}</b><span>Authorised Signatory</span></div>
        </div>
      </div>
      <div className="foot">{d.footer}</div>
    </div>
  )
})

// ── Header fields the user can fill before printing ──────────
const DETAIL_FIELDS = [
  ['delivery_note', 'Delivery Note'], ['mode_of_payment', 'Mode/Terms of Payment'],
  ['reference_no', 'Reference No.'], ['reference_date', 'Reference Date', 'date'],
  ['other_references', 'Other References'], ['buyers_order_no', "Buyer's Order No."],
  ['buyers_order_date', "Buyer's Order Date", 'date'], ['dispatch_doc_no', 'Dispatch Doc No.'],
  ['delivery_note_date', 'Delivery Note Date', 'date'], ['dispatched_through', 'Dispatched through'],
  ['destination', 'Destination'], ['bill_of_lading', 'Bill of Lading/LR-RR No.'],
  ['vehicle_no', 'Motor Vehicle No.'], ['terms_of_delivery', 'Terms of Delivery'],
  ['buyer_gstin', 'Buyer GSTIN'], ['consignee_name', 'Consignee name (if different)'],
]

/** Opens the bill in a print window (browser "Save as PDF" also works from there). */
export function printTaxInvoice(el, title = 'Tax Invoice') {
  const w = window.open('', '_blank', 'width=900,height=1000')
  if (!w) { alert('Allow pop-ups to print the invoice.'); return }
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
    <style>@page{size:letter;margin:0}html,body{margin:0;background:#fff}</style></head><body>${el.outerHTML}</body></html>`)
  w.document.close()
  w.focus()
  setTimeout(() => { w.print() }, 400)
}

export async function downloadTaxInvoicePdf(el, filename) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
  const canvas = await html2canvas(el, { scale: 2, backgroundColor: '#ffffff', useCORS: true })
  const pdf = new jsPDF({ unit: 'pt', format: 'letter' })
  const pageW = pdf.internal.pageSize.getWidth()
  const pageH = pdf.internal.pageSize.getHeight()
  const ratio = pageW / canvas.width
  const sliceH = Math.floor(pageH / ratio)
  for (let y = 0, page = 0; y < canvas.height; y += sliceH, page++) {
    const part = document.createElement('canvas')
    part.width = canvas.width
    part.height = Math.min(sliceH, canvas.height - y)
    part.getContext('2d').drawImage(canvas, 0, y, canvas.width, part.height, 0, 0, canvas.width, part.height)
    if (page) pdf.addPage()
    pdf.addImage(part.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, pageW, part.height * ratio)
  }
  pdf.save(filename)
}

export function TaxInvoiceModal({ invoiceId, onClose }) {
  const paperRef = useRef(null)
  const [state, setState] = useState({ loading: true, error: '', doc: null, details: {} })
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({})
  const [saving, setSaving] = useState(false)
  const [pdfBusy, setPdfBusy] = useState(false)

  const load = useCallback(async () => {
    setState(s => ({ ...s, loading: true, error: '' }))
    try {
      const res = await invoiceApi.taxInvoice(invoiceId)
      const data = res?.data || res
      setState({ loading: false, error: '', doc: data.document, details: data.details || {} })
      setForm(data.details || {})
    } catch (err) {
      setState({ loading: false, error: err?.response?.data?.message || 'Could not load the invoice.', doc: null, details: {} })
    }
  }, [invoiceId])
  useEffect(() => { load() }, [load])

  const save = async () => {
    setSaving(true)
    try { await invoiceApi.saveTaxInvoiceDetails(invoiceId, form); setEditing(false); await load() }
    catch (err) { setState(s => ({ ...s, error: err?.response?.data?.message || 'Could not save the details.' })) }
    finally { setSaving(false) }
  }
  const invNo = state.doc?.header?.invoice_no || 'invoice'
  const pdf = async () => {
    if (!paperRef.current) return
    setPdfBusy(true)
    try { await downloadTaxInvoicePdf(paperRef.current, `Invoice-${invNo}.pdf`) } finally { setPdfBusy(false) }
  }

  return createPortal(
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 2500, alignItems: 'flex-start', overflowY: 'auto' }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#E5E7EB', borderRadius: 12, margin: '24px auto', width: 'min(900px, 96vw)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 16px', background: '#fff', borderRadius: '12px 12px 0 0', borderBottom: '1px solid #E2E8F0', flexWrap: 'wrap' }}>
          <b style={{ fontSize: 15 }}>Tax Invoice {state.doc ? `· ${invNo}` : ''}</b>
          <span style={{ flex: 1 }} />
          <button className="btn btn-secondary btn-sm" disabled={!state.doc} onClick={() => setEditing(e => !e)}><Pencil size={13} /> {editing ? 'Hide details' : 'Edit details'}</button>
          <button className="btn btn-secondary btn-sm" disabled={!state.doc || pdfBusy} onClick={pdf}><Download size={13} /> {pdfBusy ? 'Preparing…' : 'Download PDF'}</button>
          <button className="btn btn-primary btn-sm" disabled={!state.doc} onClick={() => printTaxInvoice(paperRef.current, `Invoice ${invNo}`)}><Printer size={13} /> Print</button>
          <button className="btn-ghost" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        {state.error && <div className="alert alert-danger" style={{ margin: 12 }}>{state.error}</div>}
        {state.loading && <div style={{ padding: 40, textAlign: 'center' }}><RefreshCw size={22} style={{ animation: 'spin 1s linear infinite' }} /></div>}

        {editing && state.doc && (
          <div style={{ background: '#fff', padding: 16, borderBottom: '1px solid #E2E8F0' }}>
            <div style={{ fontSize: 12, color: '#64748B', marginBottom: 10 }}>These fill the right-hand box of the printed bill. Leave a field empty to keep it blank.</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 10 }}>
              {DETAIL_FIELDS.map(([key, label, type]) => (
                <label key={key} style={{ fontSize: 12, fontWeight: 600, color: '#475569' }}>
                  {label}
                  <input className="form-control" type={type === 'date' ? 'date' : 'text'} style={{ marginTop: 4 }}
                    value={form[key] || ''} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} />
                </label>
              ))}
            </div>
            <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn btn-secondary btn-sm" onClick={() => { setForm(state.details); setEditing(false) }}>Cancel</button>
              <button className="btn btn-primary btn-sm" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
        )}

        {state.doc && (
          <div style={{ overflowX: 'auto', padding: 16 }}>
            <div style={{ width: '612pt', margin: '0 auto', boxShadow: '0 2px 14px rgba(0,0,0,.25)' }}>
              <TaxInvoicePaper ref={paperRef} document={state.doc} />
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}

export default TaxInvoiceModal
