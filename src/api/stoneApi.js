/**
 * stoneApi.js - Stone Calculator sheets (Purchase Sheet / Sales Sheet).
 *
 * Sheets are stored on the server (GET/POST/PUT/DELETE /stone-sheets) and shared with the
 * mobile app. The server numbers the sheets (PS-0001 / SS-0001), keeps the sold-slab locks
 * and refuses a change made on an out-of-date copy (409), so the web and the phone can be
 * used at the same time.
 *
 * To keep the Stone Calculator screens simple, the sheets are held in memory after load():
 *   list() / get(id) / soldSet(id)      synchronous reads of the loaded data
 *   load(force)                         fetch from the server (call when a screen opens)
 *   create / update / remove            async, change the server first, then the memory copy
 *
 * Older versions kept sheets in this browser (localStorage). That data is never deleted by the app:
 * legacy.pending() shows what has not been imported yet and legacy.importAll() sends it to the
 * server (idempotent), then only marks it as imported.
 */
import api from './index'

const KEY = 'ezy-stone-sheets'               // legacy, per user
const PAY_KEY = 'ezy-purchase-ledger-payments'
const DONE_KEY = 'ezy-stone-import-done'

let sheets = []
let sold = {}
let loaded = false
let inflight = null

/** Turn an axios error into an Error carrying the server's message, status and code. */
export function apiError(e, fallback = 'Something went wrong. Please try again.') {
  const err = new Error(e?.response?.data?.message || e?.message || fallback)
  err.status = e?.response?.status
  err.code = e?.response?.data?.errors?.code
  err.current = e?.response?.data?.errors?.current
  return err
}

function currentUserId() {
  try {
    const u = JSON.parse(localStorage.getItem('user') || '{}')
    return u?.id || u?._id || u?.email || 'guest'
  } catch { return 'guest' }
}
const readJson = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback } }

const LOCAL_ONLY = ['id', '_id', 'createdAt', 'updatedAt', 'version', 'sheetNo', 'clientId']
const strip = (data = {}) => Object.fromEntries(Object.entries(data).filter(([k]) => !LOCAL_ONLY.includes(k)))
const put = (sheet) => {
  const i = sheets.findIndex(s => s.id === sheet.id)
  if (i >= 0) sheets[i] = sheet; else sheets.unshift(sheet)
  return sheet
}

export const stoneApi = {
  /** All loaded sheets, newest first. */
  list() { return [...sheets] },
  get(id) { return sheets.find(s => s.id === id) || null },
  /** Set of sold slab indexes of a purchase sheet (from the last load). */
  soldSet(id) { return new Set(sold[id] || []) },
  isLoaded() { return loaded },

  /** Fetch the sheets and sold slabs from the server. Concurrent calls share one request. */
  load(force = false) {
    if (loaded && !force) return Promise.resolve(sheets)
    if (inflight) return inflight
    inflight = api.get('/stone-sheets')
      .then(r => {
        const d = r.data?.data || {}
        sheets = d.sheets || []
        sold = d.sold || {}
        loaded = true
        return sheets
      })
      .catch(e => { throw apiError(e, 'Could not load the stone sheets.') })
      .finally(() => { inflight = null })
    return inflight
  },

  /** Create a sheet; the server assigns the sheet number. Returns the saved sheet. */
  async create(data) {
    try {
      const r = await api.post('/stone-sheets', strip(data))
      const saved = put(r.data.data)
      await stoneApi.load(true).catch(() => {})           // pick up the sold slabs this sheet took
      return saved
    } catch (e) { throw apiError(e, 'Could not save the sheet.') }
  },

  /** Update a sheet using the version that was loaded. 409 = changed by someone else (err.code, err.current). */
  async update(id, data) {
    const known = sheets.find(s => s.id === id)
    try {
      const r = await api.put(`/stone-sheets/${id}`, { ...strip(data), version: known ? known.version : undefined })
      const saved = put(r.data.data)
      await stoneApi.load(true).catch(() => {})
      return saved
    } catch (e) {
      if (e?.response?.status === 404) return null
      throw apiError(e, 'Could not save the sheet.')
    }
  },

  async remove(id) {
    try {
      await api.delete(`/stone-sheets/${id}`)
      sheets = sheets.filter(s => s.id !== id)
      await stoneApi.load(true).catch(() => {})           // the slabs of a deleted sale are available again
      return true
    } catch (e) { throw apiError(e, 'Could not delete the sheet.') }
  },

  /** Data that older versions kept only in this browser. Nothing here deletes it. */
  legacy: {
    sheets() { return (readJson(KEY, {})[currentUserId()] || []).filter(s => s && s.id) },
    payments() { return (readJson(PAY_KEY, {})[currentUserId()] || []).filter(p => p && p.id) },
    imported() {
      const mine = readJson(DONE_KEY, {})[currentUserId()] || {}
      return { sheets: new Set(mine.sheets || []), payments: new Set(mine.payments || []) }
    },
    pending() {
      const done = stoneApi.legacy.imported()
      const s = stoneApi.legacy.sheets().filter(x => !done.sheets.has(x.id))
      const p = stoneApi.legacy.payments().filter(x => !done.payments.has(x.id))
      return { sheets: s, payments: p }
    },
    markImported({ sheetIds = [], paymentIds = [] }) {
      const all = readJson(DONE_KEY, {})
      const me = currentUserId()
      const mine = all[me] || { sheets: [], payments: [] }
      all[me] = { sheets: [...new Set([...(mine.sheets || []), ...sheetIds])], payments: [...new Set([...(mine.payments || []), ...paymentIds])] }
      localStorage.setItem(DONE_KEY, JSON.stringify(all))
    },
    /** Send what is only in this browser to the server (purchase sheets first), then mark it as imported. */
    async importAll() {
      const { sheets: ls, payments: lp } = stoneApi.legacy.pending()
      const ordered = [...ls.filter(s => s.sheetType !== 'sales'), ...ls.filter(s => s.sheetType === 'sales')]
      const out = { sheets: { created: 0, existing: 0, failed: [] }, payments: { created: 0, existing: 0, failed: [] }, warnings: [] }
      const okSheets = []
      try {
        for (let i = 0; i < ordered.length; i += 100) {
          const d = (await api.post('/stone-sheets/import', { sheets: ordered.slice(i, i + 100) })).data.data
          out.sheets.created += d.created.length; out.sheets.existing += d.existing.length
          out.sheets.failed.push(...d.failed); out.warnings.push(...d.warnings)
          okSheets.push(...d.created.map(x => x.id), ...d.existing.map(x => x.id))
        }
        for (let i = 0; i < lp.length; i += 500) {
          const d = (await api.post('/purchase-ledger/payments/import', { payments: lp.slice(i, i + 500) })).data.data
          out.payments.created += d.created; out.payments.existing += d.existing; out.payments.failed.push(...d.failed)
        }
      } catch (e) { throw apiError(e, 'Import failed. Nothing was removed from this browser.') }
      const failedPay = new Set(out.payments.failed.map(f => f.id))
      stoneApi.legacy.markImported({ sheetIds: okSheets, paymentIds: lp.map(p => p.id).filter(id => !failedPay.has(id)) })
      await stoneApi.load(true).catch(() => {})
      return out
    },
  },
}
