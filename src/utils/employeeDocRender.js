/**
 * Employee Document Vault — HTML template engine + master stylesheet.
 *
 * One stylesheet (DOC_CSS) and one markup builder are shared by the live
 * preview, Print, Portal View and PDF download, so every output is identical.
 *
 * Design values come from the master PDF:
 *   header #142D4B · title #123250 · meta #6B7280 · body #333 14px / 1.6
 *   table border #E6EEF5, alternating White / #EEF5FB, label column 35 %
 *   incentive table header #1E344D, alternating White / #F0F5FA
 */
import { COMPANY_DEFAULT, incentiveRatePct, incentiveExample } from '../config/employeeDocuments.js'

const esc = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const BLANK = '<span class="edv-blank"></span>'

/**
 * Replace [TOKEN] with escaped employee data.
 *  - empty value  -> blank line to fill by hand
 *  - unknown token -> left as literal text (e.g. "[FIELD_NAME]" in doc 16)
 */
export function fillTemplate(text, data) {
  return esc(text)
    .replace(/INR (?=\[)/g, 'INR&nbsp;')            // keep "INR" attached to its amount
    .replace(/\[([A-Z0-9_]+)\]/g, (match, key) => {
      if (!Object.prototype.hasOwnProperty.call(data, key)) return match
      const v = data[key]
      return v == null || String(v).trim() === '' ? BLANK : esc(v)
    })
    .replace(/\n/g, '<br>')
}

const inrPlain = (n) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })

function tableHtml(rows, data, cls = '') {
  const body = rows.map(([label, value]) =>
    `<tr><td>${fillTemplate(label, data)}</td><td>${fillTemplate(value, data)}</td></tr>`).join('')
  return `<table class="edv-t ${cls}"><tbody>${body}</tbody></table>`
}

function signHtml(data) {
  return tableHtml([
    ['Employee Signature', 'Authorized Signatory'],
    ['[EMPLOYEE_NAME]', '[AUTHORIZED_SIGNATORY]'],
    ['Date: [EMPLOYEE_SIGN_DATE]', 'Date: [COMPANY_SIGN_DATE]'],
  ], data, 'edv-sign')
}

function incentiveHtml() {
  const rows = []
  for (let d = 0; d <= 10; d++) {
    rows.push(`<tr><td>${d}%</td><td>${incentiveRatePct(d).toFixed(2)}%</td></tr>`)
  }
  const ex = incentiveExample(100000, 5)
  return `
    <table class="edv-inc">
      <thead><tr><th>MRP Discount</th><th>Incentive on Net Sale</th></tr></thead>
      <tbody>${rows.join('')}</tbody>
    </table>
    <p class="edv-p">Formula: Incentive rate = max(0, 1.00% − 0.10 × discount percentage).
      Example: MRP INR ${inrPlain(ex.mrp)}, discount ${ex.discountPct}%, net sale INR ${inrPlain(ex.net)},
      incentive rate ${ex.ratePct.toFixed(2)}%, incentive INR ${inrPlain(ex.amount)}.</p>`
}

/** Inner markup of one A4 page (header + body + footer). */
export function buildDocMarkup(doc, data, pageNo = 1) {
  const company = String(data.COMPANY_NAME || '').trim() || COMPANY_DEFAULT
  const parts = []
  parts.push(`<h1 class="edv-title">${esc(doc.no)} ${esc(doc.title)}</h1>`)
  if (doc.meta !== false) {
    parts.push(`<div class="edv-meta">${fillTemplate('Document Issue Date: [ISSUE_DATE] | Employee ID: [EMPLOYEE_ID]', data)}</div>`)
  }
  for (const b of doc.blocks) {
    if (b.t === 'p')              parts.push(`<p class="edv-p">${fillTemplate(b.text, data)}</p>`)
    else if (b.t === 'h')         parts.push(`<h2 class="edv-h">${fillTemplate(b.text, data)}</h2>`)
    else if (b.t === 'table')     parts.push(tableHtml(b.rows, data))
    else if (b.t === 'sign')      parts.push(signHtml(data))
    else if (b.t === 'incentive') parts.push(incentiveHtml())
  }
  return `
    <div class="edv-head">${esc(company)}</div>
    <div class="edv-body">${parts.join('')}</div>
    <div class="edv-foot"><span>BDMTILES &nbsp;|&nbsp; EMPLOYEE DOCUMENT AUTOMATION MASTER</span><span>Page ${pageNo}</span></div>`
}

// ── Stylesheet (scoped to .edv-page so it can live inside the app) ───────────
export const DOC_CSS = `
.edv-page{box-sizing:border-box;width:794px;min-height:1120px;background:#fff;color:#333;
  font-family:'DejaVu Sans',Verdana,'Segoe UI',Arial,sans-serif;font-size:14px;line-height:1.6;
  display:flex;flex-direction:column;text-align:left;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.edv-page *{box-sizing:border-box}
.edv-head{height:64px;flex-shrink:0;background:#142D4B;color:#fff;font-weight:700;font-size:13px;
  letter-spacing:.2px;display:flex;align-items:center;padding:0 72px}
.edv-body{flex:1;padding:40px 46px 24px 83px}
.edv-title{margin:0 0 12px;font-size:24px;line-height:1.25;font-weight:800;color:#123250;text-transform:uppercase}
.edv-meta{font-size:10.5px;line-height:1.4;color:#6B7280;margin:0 0 18px}
.edv-p{margin:0 0 12px;color:#333}
.edv-h{margin:18px 0 4px;font-size:15px;line-height:1.4;font-weight:700;color:#123250}
table.edv-t{width:100%;border-collapse:collapse;margin:12px 0 8px}
.edv-t td{padding:9px 12px;border-bottom:1px solid #E6EEF5;font-size:12.5px;line-height:1.35;color:#111;vertical-align:top}
.edv-t td:first-child{width:35%}
.edv-t tr:nth-child(even) td{background:#EEF5FB}
.edv-t.edv-sign{margin-top:30px;break-inside:avoid;page-break-inside:avoid}
table.edv-inc{width:100%;border-collapse:collapse;margin:12px 0 12px}
.edv-inc th{background:#1E344D;color:#fff;text-align:left;font-size:12.5px;font-weight:600;padding:8px 12px}
.edv-inc td{padding:6px 12px;font-size:12.5px;color:#111;border-bottom:1px solid #D9E3EE}
.edv-inc tbody tr:nth-child(even) td{background:#F0F5FA}
.edv-inc th:first-child,.edv-inc td:first-child{width:50%}
.edv-foot{flex-shrink:0;margin:0 72px 34px;border-top:1px solid #D5DEE8;padding-top:10px;
  display:flex;justify-content:space-between;font-size:10.5px;line-height:1.4;color:#6B7280}
.edv-blank{display:inline-block;min-width:110px;height:1em;border-bottom:1px solid #9CA3AF;vertical-align:baseline}
`

const PAGE_CSS = `
@page{size:A4;margin:0}
html,body{margin:0;padding:0}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
@media screen{body{background:#E5E9F0;padding:16px 0}.edv-page{margin:0 auto;box-shadow:0 2px 14px rgba(0,0,0,.18)}}
@media print{body{background:#fff}.edv-page{box-shadow:none;margin:0}}
`

const PORTAL_CSS = `
.edv-portal-bar{position:sticky;top:0;z-index:5;margin:-16px 0 16px;padding:11px 20px;background:#142D4B;color:#fff;
  font:600 13px/1.3 'Segoe UI',Arial,sans-serif;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.edv-portal-bar span{opacity:.75;font-weight:400}
.edv-portal-bar button{margin-left:auto;border:0;border-radius:7px;padding:7px 16px;background:#F26522;color:#fff;font-weight:700;cursor:pointer}
@media print{.edv-portal-bar{display:none}}
`

/** Complete standalone HTML page for one document (preview, print, portal). */
export function buildDocHtml(doc, data, { title = doc.title, portal = false } = {}) {
  const bar = portal
    ? `<div class="edv-portal-bar">Employee Portal · Read-only view <span>${esc(data.EMPLOYEE_NAME || '')} — ${esc(doc.no)} ${esc(doc.title)}</span><button onclick="window.print()">Print</button></div>`
    : ''
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>${DOC_CSS}${PAGE_CSS}${portal ? PORTAL_CSS : ''}</style></head>
<body>${bar}<div class="edv-page">${buildDocMarkup(doc, data)}</div></body></html>`
}
