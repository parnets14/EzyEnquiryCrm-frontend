/**
 * PurchaseDetails.jsx — read-only, full breakdown of a Stone Calculator purchase sheet.
 * Shows supplier info, block / thickness / truck, every row with area & amount,
 * and the bill summary (Sub Total + GST + Loading + Unloading + Transportation + Insurance = Final Total).
 * Used by StoneCalculation (View) and PurchaseLedger.
 */
import { Phone, MapPin, Truck, Box, Ruler, Calendar, User } from 'lucide-react'
import { fmtArea, unitLabel, AREA_SYMBOL } from '../config/stoneUnits'
import { calcPurchase } from '../config/purchaseCalc'

const ORANGE = '#F26522'
const NAVY   = '#1E2D4A'

const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fmtDate = (iso) => {
  if (!iso) return '—'
  const d = new Date(iso)
  return isNaN(d) ? iso : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}
const th = { padding: '10px 12px', textAlign: 'center', fontWeight: 700, fontSize: 12, color: '#fff', background: NAVY, whiteSpace: 'nowrap' }
const td = { padding: '9px 12px', textAlign: 'center', color: NAVY, borderBottom: '1px solid #F1F5F9', fontSize: 13 }

export default function PurchaseDetails({ sheet, materialLabel }) {
  const c = calcPurchase(sheet)
  const sym = AREA_SYMBOL[c.outU] || 'ft²'

  const info = [
    [<User size={14} />,     'Supplier',  sheet.party || '—'],
    [<Phone size={14} />,    'Mobile',    sheet.partyPhone || '—'],
    [<MapPin size={14} />,   'Address',   [sheet.partyAddress, sheet.partyCity].filter(Boolean).join(', ') || '—'],
    [<Calendar size={14} />, 'Date',      fmtDate(sheet.date)],
    [<Box size={14} />,      'Block No',  c.blockNo || '—'],
    [<Ruler size={14} />,    'Thickness', c.thickness || '—'],
    [<Truck size={14} />,    'Truck No',  sheet.truckNumber || '—'],
  ]

  const summary = [
    ['Total Area', `${fmtArea(c.totalArea)} ${sym}`],
    ...(c.qtyOn ? [['Total Pieces', c.totalPieces]] : []),
    ['Sub Total', inr(c.subTotal)],
    ['GST Amount', inr(c.gst)],
    ['Loading Charge', inr(c.loading)],
    ['Unloading Charge', inr(c.unloading)],
    ['Transportation', inr(c.transport)],
    ['Insurance', inr(c.insurance)],
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Info grid */}
      <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 12, padding: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: NAVY, marginBottom: 12 }}>
          Purchase Details {materialLabel ? `— ${materialLabel}` : ''}{sheet.name ? ` (${sheet.name})` : ''}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 12 }}>
          {info.map(([icon, k, v]) => (
            <div key={k} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', background: '#F8FAFC', borderRadius: 9 }}>
              <span style={{ color: ORANGE, marginTop: 2 }}>{icon}</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#64748B' }}>{k}</div>
                <div style={{ fontSize: 13, fontWeight: 700, color: NAVY, wordBreak: 'break-word' }}>{v}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Rows + summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(260px,320px)', gap: 14, alignItems: 'start' }}>
        <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 12, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 560 }}>
            <thead>
              <tr style={{ background: NAVY }}>
                <th style={th}>No.</th>
                <th style={th}>Length ({unitLabel(c.inU)})</th>
                <th style={th}>Width ({unitLabel(c.inU)})</th>
                {c.qtyOn && <th style={th}>Pieces</th>}
                <th style={th}>Area ({sym})</th>
                <th style={{ ...th, background: ORANGE }}>Rate (₹/{sym})</th>
                <th style={{ ...th, background: ORANGE }}>Amount (₹)</th>
                <th style={th}>Remarks</th>
              </tr>
            </thead>
            <tbody>
              {c.rows.map(r => (
                <tr key={r.no}>
                  <td style={{ ...td, fontWeight: 700, color: '#64748B' }}>{r.no}</td>
                  <td style={td}>{r.length || '—'}</td>
                  <td style={td}>{r.width || '—'}</td>
                  {c.qtyOn && <td style={td}>{r.pieces}</td>}
                  <td style={{ ...td, fontFamily: 'monospace', fontWeight: 700 }}>{fmtArea(r.totalArea)}</td>
                  <td style={td}>{r.rate ? inr(r.rate) : '—'}</td>
                  <td style={{ ...td, fontWeight: 700, color: ORANGE }}>{r.amount ? inr(r.amount) : '—'}</td>
                  <td style={{ ...td, color: '#64748B' }}>{r.remarks || '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ background: '#F8FAFC' }}>
                <td style={{ ...td, fontWeight: 800 }} colSpan={c.qtyOn ? 4 : 3}>Total ({c.rows.length} rows)</td>
                <td style={{ ...td, fontWeight: 900, fontFamily: 'monospace' }}>{fmtArea(c.totalArea)} {sym}</td>
                <td style={td}></td>
                <td style={{ ...td, fontWeight: 900, color: ORANGE }}>{inr(c.subTotal)}</td>
                <td style={td}></td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 12, padding: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: NAVY, marginBottom: 10 }}>Bill Summary</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
            {summary.map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <span style={{ color: '#64748B' }}>{k}</span>
                <b style={{ color: NAVY, fontFamily: 'monospace' }}>{v}</b>
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed #CBD5E1', paddingTop: 8 }}>
              <span style={{ color: '#64748B', fontWeight: 700 }}>Additional Charges</span>
              <b style={{ color: NAVY, fontFamily: 'monospace' }}>{inr(c.additional)}</b>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: `2px solid ${ORANGE}`, paddingTop: 10, marginTop: 4 }}>
              <b style={{ color: NAVY, fontSize: 14 }}>Final Total</b>
              <b style={{ color: ORANGE, fontSize: 17, fontFamily: 'monospace' }}>{inr(c.finalTotal)}</b>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
