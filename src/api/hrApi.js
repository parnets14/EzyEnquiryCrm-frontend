/**
 * hrApi.js — Employees · Attendance · Salary
 *
 * Employee:   GET|POST /employees  •  GET|PUT|DELETE /employees/:id
 * Attendance: GET /employees/attendance/list  •  GET /employees/attendance/summary
 *             GET /employees/attendance/monthly  •  POST /employees/attendance/mark
 * Salary:     GET|POST /employees/salary/records
 *             PATCH /employees/salary/records/:id/pay
 */
import api from './index'

export const hrApi = {
  // ── Employees ─────────────────────────────────────────────
  // params: { department, branch, is_active, page, limit }
  listEmployees: (params = {}) =>
    api.get('/employees', { params }).then(r => r.data),

  // Super Admin — all staff across every company, joined with company biz_type.
  listAllEmployees: (params = {}) =>
    api.get('/employees/admin/all', { params }).then(r => r.data),

  // Returns employee + last 30 attendance records
  getEmployee: (id) =>
    api.get(`/employees/${id}`).then(r => r.data),

  createEmployee: (data) =>
    api.post('/employees', data).then(r => r.data),

  updateEmployee: (id, data) =>
    api.put(`/employees/${id}`, data).then(r => r.data),

  deleteEmployee: (id) =>
    api.delete(`/employees/${id}`).then(r => r.data),

  // ── Attendance ────────────────────────────────────────────
  // params: { employee_id, date, month, year, department, branch, status, page, limit }
  listAttendance: (params = {}) =>
    api.get('/employees/attendance/list', { params }).then(r => r.data),

  // params: { date }  → returns { total, present, absent, late, halfDay, onLeave, holiday }
  getAttendanceSummary: (params = {}) =>
    api.get('/employees/attendance/summary', { params }).then(r => r.data),

  // params: { employee_id?, month, year } → per-employee monthly rollup
  // returns { month, year, report: [{ employee_id, present, absent, late, half_day, on_leave, holiday, payable_days, work_hours }] }
  getMonthlyAttendance: (params = {}) =>
    api.get('/employees/attendance/monthly', { params }).then(r => r.data),

  // Body: { employee_id, date, status, check_in?, check_out?, notes? }
  markAttendance: (data) =>
    api.post('/employees/attendance/mark', data).then(r => r.data),

  // ── Salary ────────────────────────────────────────────────
  // params: { employee_id, month, year, page, limit }
  listSalary: (params = {}) =>
    api.get('/employees/salary/records', { params }).then(r => r.data),

  // Full salary record body (all breakdown fields)
  createSalary: (data) =>
    api.post('/employees/salary/records', data).then(r => r.data),

  // Body: { payment_date, payment_mode, payment_reference? }
  paySalary: (id, data) =>
    api.patch(`/employees/salary/records/${id}/pay`, data).then(r => r.data),

  // Body: { month, year, employee_ids? } — server computes PF/ESI/PT/LOP from attendance.
  generateSalaries: (data) =>
    api.post('/employees/salary/records/generate', data).then(r => r.data),

  // Body: { bonus?, tds_deduction?, other_deductions? } — recomputes net pay; blocked once Paid.
  adjustSalary: (id, data) =>
    api.patch(`/employees/salary/records/${id}/adjust`, data).then(r => r.data),

  // ── HR & Payroll Settings ───────────────────────────────────
  getHrSettings: () => api.get('/employees/hr-settings').then(r => r.data),
  updateHrSettings: (data) => api.put('/employees/hr-settings', data).then(r => r.data),

  // ── HR Dashboard ────────────────────────────────────────────
  getHrDashboard: () => api.get('/employees/hr-dashboard').then(r => r.data),

  // ── Leave Management ────────────────────────────────────────
  listLeaveTypes: () => api.get('/employees/leave/types').then(r => r.data),
  createLeaveType: (data) => api.post('/employees/leave/types', data).then(r => r.data),
  updateLeaveType: (id, data) => api.put(`/employees/leave/types/${id}`, data).then(r => r.data),
  deleteLeaveType: (id) => api.delete(`/employees/leave/types/${id}`).then(r => r.data),

  // params: { employee_id?, year? } — without employee_id, returns every employee's balance table.
  listLeaveBalances: (params = {}) => api.get('/employees/leave/balances', { params }).then(r => r.data),

  // params: { employee_id?, status?, year?, page, limit }
  listLeaves: (params = {}) => api.get('/employees/leave', { params }).then(r => r.data),
  // Body: { employee_id, leave_type_id, from_date, to_date, half_day?, reason? }
  applyLeave: (data) => api.post('/employees/leave', data).then(r => r.data),
  // Body: { decision: 'Approved' | 'Rejected', note? }
  decideLeave: (id, data) => api.patch(`/employees/leave/${id}/decision`, data).then(r => r.data),
  cancelLeave: (id) => api.patch(`/employees/leave/${id}/cancel`).then(r => r.data),

  // ── Onboarding ──────────────────────────────────────────────
  listOnboarding: () => api.get('/employees/onboarding').then(r => r.data),
  getOnboarding: (employeeId) => api.get(`/employees/onboarding/${employeeId}`).then(r => r.data),
  startOnboarding: (employeeId) => api.post('/employees/onboarding', { employee_id: employeeId }).then(r => r.data),
  // Body: { status: 'Pending'|'Issued'|'Signed'|'Waived', note? }
  updateOnboardingItem: (employeeId, docCode, data) =>
    api.patch(`/employees/onboarding/${employeeId}/items/${docCode}`, data).then(r => r.data),
  deleteOnboarding: (employeeId) => api.delete(`/employees/onboarding/${employeeId}`).then(r => r.data),

  // ── Exit Management ─────────────────────────────────────────
  // params: { stage? }
  listExits: (params = {}) => api.get('/employees/exits', { params }).then(r => r.data),
  getExit: (id) => api.get(`/employees/exits/${id}`).then(r => r.data),
  // Body: { employee_id, type: 'Resignation'|'Termination', resignation_date, reason?, notice_days?, last_working_day? }
  initiateExit: (data) => api.post('/employees/exits', data).then(r => r.data),
  // Body: { reason?, exit_interview_notes?, notice_days?, last_working_day?, asset_return?, other_earnings?, other_recoveries?, leave_encashment_days? }
  updateExit: (id, data) => api.patch(`/employees/exits/${id}`, data).then(r => r.data),
  // Body: { payment_reference?, force? }
  settleExit: (id, data) => api.post(`/employees/exits/${id}/settle`, data).then(r => r.data),
  withdrawExit: (id) => api.delete(`/employees/exits/${id}`).then(r => r.data),
}

/**
 * Employee self-service ("My Space"). These hit /api/staff/my-* and are scoped
 * to the logged-in user's own HR record — no HR module permission required.
 */
export const myApi = {
  profile:    () => api.get('/staff/my-profile').then(r => r.data),
  attendance: (params = {}) => api.get('/staff/my-attendance', { params }).then(r => r.data),   // { month, year }
  salary:     (params = {}) => api.get('/staff/my-salary', { params }).then(r => r.data),       // { month?, year?, page?, limit? }
  leave:      (params = {}) => api.get('/staff/my-leave', { params }).then(r => r.data),        // { year? } → { balances, leaves }
  applyLeave: (data) => api.post('/staff/my-leave', data).then(r => r.data),                   // { leave_type_id, from_date, to_date, half_day?, reason? }
  cancelLeave:(id) => api.patch(`/staff/my-leave/${id}/cancel`).then(r => r.data),
}
