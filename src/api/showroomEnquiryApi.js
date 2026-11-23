import api from './index'

export const showroomEnquiryApi = {
  list: (params = {}) => api.get('/showroom-enquiries', { params }).then(r => r.data),
  create: data => api.post('/showroom-enquiries', data).then(r => r.data),
  update: (id, data) => api.put(`/showroom-enquiries/${id}`, data).then(r => r.data),
  updateStatus: (id, status) => api.patch(`/showroom-enquiries/${id}/status`, { status }).then(r => r.data),
}
