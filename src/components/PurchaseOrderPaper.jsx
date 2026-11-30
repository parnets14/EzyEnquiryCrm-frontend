/**
 * PurchaseOrderPaper — printable Marketplace Purchase Order.
 * Same page size and print / PDF helpers as the Tax Invoice (components/TaxInvoice.jsx).
 * All numbers come from the saved PO; this only lays them out.
 */
import { forwardRef } from 'react'
import { amountInWords } from '../utils/poLogic'

const money = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const qty = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 })
const dmy = (v) => {
  if (!v) return '—'
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

const CSS = `
.popaper{width:612pt;min-height:792pt;box-sizing:border-box;background:#fff;color:#000;font-family:Arial,Helvetica,sans-serif;font-size:9pt;line-height:11pt;padding:22pt 26pt}
.popaper *{box-sizing:border-box}
.popaper h1{font-size:15pt;margin:0 0 2pt;text-align:center;letter-spacing:1pt}
.popaper .sub{text-align:center;font-size:8pt;color:#333;margin-bottom:10pt}
.popaper .grid{display:grid;grid-template-columns:1fr 1fr;border:.75pt solid #000}
.popaper .grid>div{padding:5pt 6pt}
.popaper .grid>div+div{border-left:.75pt solid #000}
.popaper .lbl{font-size:7.5pt;color:#444;text-transform:uppercase;letter-spacing:.4pt;margin-bottom:2pt}
.popaper .b{font-weight:700}
.popaper .meta{display:grid;grid-template-columns:repeat(4,1fr);border:.75pt solid #000;border-top:0}
.popaper .meta>div{padding:4pt 6pt;border-left:.75pt solid #000}
.popaper .meta>div:first-child{border-left:0}
.popaper table{width:100%;border-collapse:collapse;margin-top:8pt;table-layout:fixed}
.popaper th,.popaper td{border:.75pt solid #000;padding:3pt 4pt;vertical-align:top;background:none;color:#000;text-transform:none;letter-spacing:normal;font-size:8pt}
.popaper th{font-weight:700;text-align:center;background:#efefef}
.popaper td.r{text-align:right;white-space:nowrap}
.popaper .tot{margin-left:auto;width:230pt;margin-top:6pt;border:.75pt solid #000}
.popaper .tot div{display:flex;justify-content:space-between;padding:2.5pt 6pt}
.popaper .tot div.g{border-top:.75pt solid #000;font-weight:700;font-size:10pt}
.popaper .words{margin-top:6pt;border:.75pt solid #000;padding:4pt 6pt}
.popaper .terms{display:grid;grid-template-columns:1fr 1fr;gap:0;margin-top:8pt;border:.75pt solid #000}
.popaper .terms>div{padding:5pt 6pt;min-height:40pt}
.popaper .terms>div+div{border-left:.75pt solid #000}
.popaper .sign{display:grid;grid-template-columns:1fr 1fr 1fr;gap:14pt;margin-top:34pt}
.popaper .sign>div{border-top:.75pt solid #000;padding-top:3pt;text-align:center;font-size:8pt}
.popaper .foot{text-align:center;font-size:7pt;color:#555;margin-top:14pt}
`

function Party({ title, p = {} }) {
  return (
    <div>
      <div className="lbl">{title}</div>
      <div className="b">{p.name || '—'}{p.company_code ? ` (${p.company_code})` : ''}</div>
      <div>{[p.address, p.city, p.state, p.pin_code].filter(Boolean).join(', ') || '—'}</div>
      {p.gst_number ? <div>GSTIN: {p.gst_number}</div> : null}
      {p.mobile || p.email ? <div>{[p.mobile, p.email].filter(Boolean).join(' · ')}</div> : null}
    </div>
  )
}

const PurchaseOrderPaper = forwardRef(function PurchaseOrderPaper({ po }, ref) {
  if (!po) return null
  const items = po.items || []
  const lines = items.filter((i) => i.line_status !== 'Rejected')
  return (
    <div className="popaper" ref={ref}>
      <style>{CSS}</style>
      <h1>PURCHASE ORDER</h1>
      <div className="sub">{po.status ? `Status: ${po.status}` : ''}</div>

      <div className="grid">
        <Party title="Buyer (Bill to)" p={po.buyer} />
        <Party title="Seller (Supplier)" p={po.seller} />
      </div>
      <div className="meta">
        <div><div className="lbl">PO Number</div><div className="b">{po.po_number}</div></div>
        <div><div className="lbl">PO Date</div><div className="b">{dmy(po.date || po.created_at)}</div></div>
        <div><div className="lbl">Expected Delivery</div><div className="b">{dmy(po.expected_delivery_date)}</div></div>
        <div><div className="lbl">Payment Terms</div><div className="b">{po.payment_terms || '—'}</div></div>
      </div>

      <table>
        <colgroup>
          <col style={{ width: '18pt' }} /><col style={{ width: '128pt' }} /><col style={{ width: '50pt' }} /><col style={{ width: '50pt' }} />
          <col style={{ width: '44pt' }} /><col style={{ width: '40pt' }} /><col style={{ width: '42pt' }} /><col style={{ width: '50pt' }} />
          <col style={{ width: '32pt' }} /><col style={{ width: '28pt' }} /><col />
        </colgroup>
        <thead>
          <tr>
            <th>#</th><th>Product</th><th>Code</th><th>Brand</th><th>Size</th><th>Surface</th>
            <th>Qty</th><th>Rate</th><th>Disc %</th><th>GST %</th><th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((i, n) => (
            <tr key={i.line_id || n}>
              <td className="r">{n + 1}</td>
              <td>{i.product_name}{i.hsn_code ? <div style={{ fontSize: '7pt' }}>HSN {i.hsn_code}</div> : null}</td>
              <td>{i.product_code || '—'}</td>
              <td>{i.brand || '—'}</td>
              <td>{i.size || '—'}</td>
              <td>{i.surface || '—'}</td>
              <td className="r">{qty(i.quantity)} {i.unit}</td>
              <td className="r">{money(i.rate)}</td>
              <td className="r">{i.discount ? money(i.discount) : '—'}</td>
              <td className="r">{Number(i.gst_percent || 0)}%</td>
              <td className="r">{money(i.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="tot">
        <div><span>Subtotal (after discount)</span><span>₹ {money(po.subtotal)}</span></div>
        {Number(po.discount_total) > 0 && <div><span>Discount included</span><span>₹ {money(po.discount_total)}</span></div>}
        <div><span>GST</span><span>₹ {money(po.gst_total)}</span></div>
        {Number(po.freight_charges) > 0 && <div><span>Freight</span><span>₹ {money(po.freight_charges)}</span></div>}
        {Number(po.other_charges) > 0 && <div><span>Other charges</span><span>₹ {money(po.other_charges)}</span></div>}
        <div className="g"><span>Grand Total</span><span>₹ {money(po.grand_total)}</span></div>
      </div>
      <div className="words"><span className="lbl">Amount in words: </span><b>{amountInWords(po.grand_total)}</b></div>
      {items.length !== lines.length && (
        <div style={{ marginTop: '4pt', fontSize: '7.5pt' }}>
          {items.length - lines.length} line(s) rejected by the seller are not included above.
        </div>
      )}

      <div className="terms">
        <div>
          <div className="lbl">Delivery</div>
          <div>{po.delivery_address || '—'}</div>
          <div style={{ marginTop: '3pt' }}>Expected by: {dmy(po.expected_delivery_date)}</div>
        </div>
        <div>
          <div className="lbl">Terms & Notes</div>
          <div>Payment: {po.payment_terms || '—'}</div>
          {po.notes ? <div style={{ marginTop: '3pt', whiteSpace: 'pre-line' }}>{po.notes}</div> : null}
        </div>
      </div>

      <div className="sign">
        <div>Prepared by{po.created_by_name ? `: ${po.created_by_name}` : ''}</div>
        <div>Authorised Signatory<br /><b>for {po.buyer?.name || 'Buyer'}</b></div>
        <div>Accepted by<br /><b>for {po.seller?.name || 'Seller'}</b></div>
      </div>
      <div className="foot">This is a computer generated purchase order.</div>
    </div>
  )
})

export default PurchaseOrderPaper
