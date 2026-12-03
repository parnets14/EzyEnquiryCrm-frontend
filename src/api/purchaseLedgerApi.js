/**
 * purchaseLedgerApi.js - Purchase Ledger payments, stored on the server and shared with the
 * mobile app (GET/POST /purchase-ledger/payments, PUT/DELETE /purchase-ledger/payments/:id).
 * The ledger's purchases are the saved Purchase Sheets (stoneApi).
 */
import api from './index'
import { apiError } from './stoneApi'

export const purchaseLedgerApi = {
  async list(supplier) {
    try {
      const r = await api.get('/purchase-ledger/payments', { params: supplier ? { supplier } : {} })
      return r.data?.data?.payments || []
    } catch (e) { throw apiError(e, 'Could not load the payments.') }
  },
  /** `clientId` is made once per payment form so a double click / retry cannot record it twice. */
  async create({ supplier, date, amount, mode, reference, note, sheetId, clientId }) {
    try { return (await api.post('/purchase-ledger/payments', { supplier, date, amount, mode, reference, note, sheetId, clientId })).data.data }
    catch (e) { throw apiError(e, 'Could not save the payment.') }
  },
  async update(id, data) {
    try { return (await api.put(`/purchase-ledger/payments/${id}`, data)).data.data }
    catch (e) { throw apiError(e, 'Could not update the payment.') }
  },
  async remove(id) {
    try { await api.delete(`/purchase-ledger/payments/${id}`); return true }
    catch (e) { throw apiError(e, 'Could not delete the payment.') }
  },
}
