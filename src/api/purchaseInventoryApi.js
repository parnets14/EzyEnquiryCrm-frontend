
import api from './index'

// ── Purchase Requisition ──────────────────────────────────────
export const purchaseRequisitionApi = {
  list: (params = {}) => api.get('/purchase-requisitions', { params }).then(r => r.data),
  get:  (id)          => api.get(`/purchase-requisitions/${id}`).then(r => r.data),
  create: (data)      => api.post('/purchase-requisitions', data).then(r => r.data),
  update: (id, data)  => api.put(`/purchase-requisitions/${id}`, data).then(r => r.data),
  updateStatus: (id, status, remarks = '') =>
    api.patch(`/purchase-requisitions/${id}/status`, { status, remarks }).then(r => r.data),
  delete: (id)        => api.delete(`/purchase-requisitions/${id}`).then(r => r.data),
  convertToPO: (id)   => api.post(`/purchase-requisitions/${id}/convert-to-po`).then(r => r.data),
}

// ── Purchase Orders ───────────────────────────────────────────
export const purchaseOrderApi = {
  list: (params = {}) => api.get('/purchase-orders', { params }).then(r => r.data),
  get:  (id)          => api.get(`/purchase-orders/${id}`).then(r => r.data),
  create: (data)      => api.post('/purchase-orders', data).then(r => r.data),
  update: (id, data)  => api.put(`/purchase-orders/${id}`, data).then(r => r.data),
  updateStatus: (id, status, remarks = '') =>
    api.patch(`/purchase-orders/${id}/status`, { status, remarks }).then(r => r.data),
  delete: (id)        => api.delete(`/purchase-orders/${id}`).then(r => r.data),
  // Mark a PO as sent to supplier
  send: (id)          => api.patch(`/purchase-orders/${id}/send`).then(r => r.data),
}

// ── GRN / Goods Receipt Note ──────────────────────────────────
// ── Marketplace Purchase Orders (buyer company -> seller company) ──
// Prices, GST and totals are always worked out by the server.
export const marketplacePOApi = {
  list:    (params = {}) => api.get('/purchase-orders/marketplace', { params }).then(r => r.data),
  get:     (id)          => api.get(`/purchase-orders/marketplace/${id}`).then(r => r.data),
  preview: (data)        => api.post('/purchase-orders/marketplace/preview', data).then(r => r.data),
  create:  (data)        => api.post('/purchase-orders/marketplace', data).then(r => r.data),
  update:  (id, data)    => api.put(`/purchase-orders/marketplace/${id}`, data).then(r => r.data),
  sendToSeller: (id, remarks = '') => api.patch(`/purchase-orders/marketplace/${id}/send-to-seller`, { remarks }).then(r => r.data),
  reject:  (id, reason)  => api.patch(`/purchase-orders/marketplace/${id}/reject`, { reason }).then(r => r.data),
  cancel:  (id, reason = '') => api.patch(`/purchase-orders/marketplace/${id}/cancel`, { reason }).then(r => r.data),
  // Seller side
  incoming:    (params = {}) => api.get('/purchase-orders/incoming', { params }).then(r => r.data),
  incomingGet: (id)          => api.get(`/purchase-orders/incoming/${id}`).then(r => r.data),
  decide:      (id, data)    => api.patch(`/purchase-orders/incoming/${id}/decision`, data).then(r => r.data),
}

export const grnApi = {
  list: (params = {}) => api.get('/grns', { params }).then(r => r.data),
  get:  (id)          => api.get(`/grns/${id}`).then(r => r.data),
  create: (data)      => api.post('/grns', data).then(r => r.data),
  update: (id, data)  => api.put(`/grns/${id}`, data).then(r => r.data),
  // Approve GRN → triggers stock increase in inventory
  approve: (id, remarks = '') =>
    api.patch(`/grns/${id}/approve`, { remarks }).then(r => r.data),
  cancel: (id, reason = '') =>
    api.patch(`/grns/${id}/cancel`, { reason }).then(r => r.data),
  delete: (id)        => api.delete(`/grns/${id}`).then(r => r.data),
}

// ── Quality Inspection ────────────────────────────────────────
export const qualityInspectionApi = {
  list: (params = {}) => api.get('/quality-inspections', { params }).then(r => r.data),
  get:  (id)          => api.get(`/quality-inspections/${id}`).then(r => r.data),
  create: (data)      => api.post('/quality-inspections', data).then(r => r.data),
  update: (id, data)  => api.put(`/quality-inspections/${id}`, data).then(r => r.data),
  // Approve QC → updates stock quality breakdown
  approve: (id, data) => api.patch(`/quality-inspections/${id}/approve`, data).then(r => r.data),
  reject:  (id, reason) =>
    api.patch(`/quality-inspections/${id}/reject`, { reason }).then(r => r.data),
  delete: (id)        => api.delete(`/quality-inspections/${id}`).then(r => r.data),
}

// ── Purchase Invoices (stored as purchase bill records) ─────────
export const purchaseInvoiceApi = {
  list: (params = {}) => api.get('/purchase-invoices', { params }).then(r => r.data),
  recordPayment: (billCode, data) =>
    api.patch(`/purchase-invoices/${encodeURIComponent(billCode)}/payment`, data).then(r => r.data),
}

// ── Purchase Return ───────────────────────────────────────────
export const purchaseReturnApi = {
  list: (params = {}) => api.get('/purchase-returns', { params }).then(r => r.data),
  get:  (id)          => api.get(`/purchase-returns/${id}`).then(r => r.data),
  create: (data)      => api.post('/purchase-returns', data).then(r => r.data),
  update: (id, data)  => api.put(`/purchase-returns/${id}`, data).then(r => r.data),
  updateStatus: (id, status, remarks = '') =>
    api.patch(`/purchase-returns/${id}/status`, { status, remarks }).then(r => r.data),
  delete: (id)        => api.delete(`/purchase-returns/${id}`).then(r => r.data),
}







// ── Sample Management (/inventory/samples) ──────────────────
// Issue takes stock out; return puts it back; damage only records.
// Supplier samples: record -> approve/reject -> recover cost (no stock change).
export const sampleApi = {
  list:   (params = {}) => api.get('/inventory/samples', { params }).then(r => r.data),
  stats:  ()            => api.get('/inventory/samples/stats').then(r => r.data),
  get:    (id)          => api.get(`/inventory/samples/${id}`).then(r => r.data),
  // Printed bill (same layout as the Tax Invoice)
  bill:   (id)          => api.get(`/inventory/samples/${id}/bill`).then(r => r.data),
  issue:  (data)        => api.post('/inventory/samples', data).then(r => r.data),
  returnItems: (id, data) => api.post(`/inventory/samples/${id}/return`, data).then(r => r.data),
  damage: (id, data)    => api.post(`/inventory/samples/${id}/damage`, data).then(r => r.data),
  recordSupplier: (data) => api.post('/inventory/samples/supplier', data).then(r => r.data),
  approve: (id, remarks = '') => api.post(`/inventory/samples/${id}/approve`, { remarks }).then(r => r.data),
  reject:  (id, remarks = '') => api.post(`/inventory/samples/${id}/reject`, { remarks }).then(r => r.data),
  recover: (id, note = '')    => api.post(`/inventory/samples/${id}/recover`, { note }).then(r => r.data),
}

// ── Damage / Breakage ─────────────────────────────────────────
export const damageApi = {
  list: (params = {}) => api.get('/inventory/damages', { params }).then(r => r.data),
  get:  (id)          => api.get(`/inventory/damages/${id}`).then(r => r.data),
  create: (data)      => api.post('/inventory/damages', data).then(r => r.data),
  update: (id, data)  => api.put(`/inventory/damages/${id}`, data).then(r => r.data),
  // Approve → moves stock from saleable to damaged
  approve: (id, remarks = '') =>
    api.patch(`/inventory/damages/${id}/approve`, { remarks }).then(r => r.data),
  delete: (id)        => api.delete(`/inventory/damages/${id}`).then(r => r.data),
}


// ── Purchase Reports ──────────────────────────────────────────
export const purchaseReportApi = {
  // params: { from_date, to_date, supplier_id, product_id, warehouse_id, status }
  purchaseRegister: (params = {}) =>
    api.get('/purchase-reports/register', { params }).then(r => r.data),
  supplierWise: (params = {}) =>
    api.get('/purchase-reports/supplier-wise', { params }).then(r => r.data),
  productWise: (params = {}) =>
    api.get('/purchase-reports/product-wise', { params }).then(r => r.data),
  pendingPOs: (params = {}) =>
    api.get('/purchase-reports/pending-pos', { params }).then(r => r.data),
  grnReport: (params = {}) =>
    api.get('/purchase-reports/grn', { params }).then(r => r.data),
  returnReport: (params = {}) =>
    api.get('/purchase-reports/returns', { params }).then(r => r.data),
  supplierOutstanding: (params = {}) =>
    api.get('/purchase-reports/outstanding', { params }).then(r => r.data),
}

