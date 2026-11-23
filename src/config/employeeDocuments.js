/**
 * BDMTILES HRMS — Employee Document Vault (EDV)
 * Master templates for the 16 employee documents, taken from the
 * "BDMTILES | EMPLOYEE DOCUMENT AUTOMATION MASTER" PDF.
 *
 * Templates are plain data. Every [PLACEHOLDER] is replaced from the
 * employee record (see buildDocData). Placeholders that are not in the data
 * map are left as literal text (e.g. "[FIELD_NAME]" in document 16).
 *
 * Block types:
 *   { t:'p',     text }            paragraph ("\n" = line break)
 *   { t:'h',     text }            section heading
 *   { t:'table', rows:[[label,value],...] }
 *   { t:'sign' }                   Employee / Authorized Signatory block
 *   { t:'incentive' }              0–10 % incentive slab table + worked example (doc 14)
 */

export const COMPANY_DEFAULT    = 'BDM GRANIMARMO PRIVATE LIMITED'
export const AUTHORIZED_DEFAULT = 'BDM BISHNOI, Director'

// ── Sales incentive rule (document 14) ───────────────────────────────────────
// Incentive rate (in %) = max(0, 1.00 − 0.10 × discount %). Done in integer
// hundredths so 0.1 × 3 never produces floating-point noise.
export const incentiveRatePct = (discountPct) => Math.max(0, 100 - 10 * discountPct) / 100

export const incentiveExample = (mrp, discountPct) => {
  const net      = mrp * (100 - discountPct) / 100
  const ratePct  = incentiveRatePct(discountPct)
  const amount   = Math.round(net * ratePct) / 100       // net × (rate % ÷ 100)
  return { mrp, discountPct, net, ratePct, amount }
}

// ── Shared row sets ──────────────────────────────────────────────────────────
const TERMS_ROWS = [
  ['Employee',            '[EMPLOYEE_NAME]'],
  ['Designation',         '[DESIGNATION]'],
  ['Joining Date',        '[JOINING_DATE]'],
  ['Department / Branch', '[DEPARTMENT] / [BRANCH]'],
  ['Monthly Salary',      'INR [MONTHLY_SALARY] ([SALARY_BASIS])'],
  ['Probation',           '[PROBATION_MONTHS] months'],
  ['Training',            '[TRAINING_DAYS] days'],
  ['Notice Period',       '[NOTICE_DAYS] days'],
]

const SIGN = { t: 'sign' }

// ── The 16 documents ─────────────────────────────────────────────────────────
export const DOCUMENTS = [
  {
    no: '01', code: 'DOC_OFFER_LTR', title: 'OFFER LETTER',
    blocks: [
      { t: 'p', text: 'To: [EMPLOYEE_NAME]\nSubject: Offer of employment for [DESIGNATION]. We are pleased to offer you employment with [COMPANY_NAME] under BDMTILES, subject to the terms below.' },
      { t: 'table', rows: TERMS_ROWS },
      { t: 'h', text: 'Employment conditions' },
      { t: 'p', text: 'Your duties, reporting, location, attendance, statutory benefits and any approved reimbursements will be governed by the appointment letter and applicable policies.' },
      { t: 'h', text: 'Acceptance' },
      { t: 'p', text: 'This offer is subject to verification of information and completion of joining formalities. Please sign to accept.' },
      SIGN,
    ],
  },
  {
    no: '02', code: 'DOC_APPT_LTR', title: 'APPOINTMENT LETTER',
    blocks: [
      { t: 'p', text: 'This letter confirms the appointment of [EMPLOYEE_NAME] as [DESIGNATION], effective [JOINING_DATE].' },
      { t: 'table', rows: TERMS_ROWS },
      { t: 'h', text: 'Duties and conduct' },
      { t: 'p', text: 'Perform assigned sales/customer duties, maintain accurate records, follow approved pricing, protect company information and comply with policies.' },
      { t: 'h', text: 'Working arrangements' },
      { t: 'p', text: 'Reporting manager: [REPORTING_MANAGER]. Shift: [SHIFT]. Weekly off: [WEEKLY_OFF]. Monthly leave entitlement: [MONTHLY_LEAVE_DAYS] day(s), subject to policy and law.' },
      { t: 'h', text: 'Termination and notice' },
      { t: 'p', text: 'Notice: [NOTICE_DAYS] days, subject to applicable law, contractual terms, and any lawful waiver or payment in lieu.' },
      { t: 'h', text: 'Compensation and compliance' },
      { t: 'p', text: 'Payroll breakup and statutory deductions/benefits shall be applied as legally required. No clause waives mandatory statutory entitlements.' },
      SIGN,
    ],
  },
  {
    no: '03', code: 'DOC_JOIN_REP', title: 'EMPLOYEE JOINING REPORT',
    blocks: [
      { t: 'p', text: 'I, [EMPLOYEE_NAME], report for duty at BDMTILES on [JOINING_DATE].' },
      { t: 'table', rows: [
        ['Employee Name',       '[EMPLOYEE_NAME]'],
        ['Employee ID',         '[EMPLOYEE_ID]'],
        ['Department / Branch', '[DEPARTMENT] / [BRANCH]'],
        ['Designation',         '[DESIGNATION]'],
        ['Reporting Manager',   '[REPORTING_MANAGER]'],
        ['Joining Time',        '[JOINING_TIME]'],
        ['Contact',             '[PHONE] / [EMAIL]'],
      ] },
      { t: 'h', text: 'HR verification' },
      { t: 'p', text: 'Identity and onboarding documents received: [DOCUMENTS_STATUS]. Induction scheduled/completed: [INDUCTION_STATUS].' },
      SIGN,
    ],
  },
  {
    no: '04', code: 'DOC_DECL', title: 'EMPLOYEE DECLARATION',
    blocks: [
      { t: 'p', text: 'I, [EMPLOYEE_NAME], declare that the information and documents submitted to the company are true and complete.' },
      { t: 'h', text: 'Employee commitments' },
      { t: 'p', text: 'I will follow lawful company instructions, attendance and reporting rules, customer service standards, approved discounts, and confidentiality obligations.' },
      { t: 'h', text: 'Conflicts and assets' },
      { t: 'p', text: 'I will disclose relevant conflicts of interest and return company property and data upon request or separation.' },
      { t: 'h', text: 'Acknowledgement' },
      { t: 'p', text: 'I understand that disciplinary action will follow a fair process and applicable law.' },
      SIGN,
    ],
  },
  {
    no: '05', code: 'DOC_NDA', title: 'NDA / CONFIDENTIALITY AGREEMENT',
    blocks: [
      { t: 'p', text: 'This agreement applies to [EMPLOYEE_NAME] from [JOINING_DATE] and covers company information accessed during employment.' },
      { t: 'h', text: 'Confidential information' },
      { t: 'p', text: 'Customer and dealer data, supplier terms, prices, margins, quotations, credentials, business plans, financial records and internal software information.' },
      { t: 'h', text: 'Permitted use' },
      { t: 'p', text: 'Use information only for authorized company work. Do not disclose, copy or transfer it to personal accounts or unauthorized persons.' },
      { t: 'h', text: 'Return and continuing duty' },
      { t: 'p', text: 'On separation, return devices, records and access credentials and cease unauthorized use. Confidentiality obligations survive to the extent enforceable under applicable law.' },
      { t: 'h', text: 'Exceptions' },
      { t: 'p', text: 'Information lawfully public, independently obtained, or required to be disclosed by law is excluded to the extent applicable.' },
      SIGN,
    ],
  },
  {
    no: '06', code: 'DOC_POLICY_ACK', title: 'HR POLICY ACKNOWLEDGEMENT',
    blocks: [
      { t: 'p', text: 'I acknowledge receipt/access to HR Policy version [HR_POLICY_VERSION] dated [HR_POLICY_DATE].' },
      { t: 'h', text: 'Key rules' },
      { t: 'p', text: 'Attendance punching, uniform, mobile use, 45-minute lunch, assigned shift, daily reports, leave approval, workplace conduct and company property rules.' },
      { t: 'h', text: 'Probation and training' },
      { t: 'p', text: 'Probation: [PROBATION_MONTHS] months; training: [TRAINING_DAYS] days. Confirmation requires written approval and any statutory obligations continue to apply.' },
      { t: 'h', text: 'Acknowledgement' },
      { t: 'p', text: 'I have had the opportunity to read the policy and raise questions. Any changes will be communicated through the approved process.' },
      SIGN,
    ],
  },
  {
    no: '07', code: 'DOC_JD_SOP', title: 'SALES & MARKETING SOP ACKNOWLEDGEMENT',
    blocks: [
      { t: 'p', text: 'Employee: [EMPLOYEE_NAME] | Designation: [DESIGNATION]' },
      { t: 'h', text: 'Customer and sales process' },
      { t: 'p', text: 'Attend enquiries, understand requirements, provide accurate product details, prepare correct quotations, obtain approvals for discounts, and record leads/follow-ups.' },
      { t: 'h', text: 'Delivery and payments' },
      { t: 'p', text: 'Update official sales channels with confirmed delivery instructions, pending payment and relevant remarks. Do not make unauthorized commitments.' },
      { t: 'h', text: 'Reporting' },
      { t: 'p', text: 'Maintain daily sales, dealer visits, customer follow-up and collection records; submit reports by [REPORT_DEADLINE].' },
      { t: 'h', text: 'Customer experience' },
      { t: 'p', text: 'Handle complaints promptly and courteously; never pressure customers to leave a particular review rating.' },
      SIGN,
    ],
  },
  {
    no: '08', code: 'DOC_PROB_TERMS', title: 'SALARY & PROBATION TERMS',
    blocks: [
      { t: 'p', text: 'The following terms apply to [EMPLOYEE_NAME], subject to payroll and statutory requirements.' },
      { t: 'table', rows: [
        ['Monthly Salary',               'INR [MONTHLY_SALARY]'],
        ['Salary Basis',                 '[SALARY_BASIS]'],
        ['Probation Start / End',        '[PROBATION_START] / [PROBATION_END]'],
        ['Training Period',              '[TRAINING_START] to [TRAINING_END]'],
        ['Confirmation Effective Date',  '[CONFIRMATION_EFFECTIVE_DATE]'],
        ['Monthly Leave',                '[MONTHLY_LEAVE_DAYS] day(s) as per policy'],
      ] },
      { t: 'h', text: 'Payroll' },
      { t: 'p', text: 'Salary components, statutory deductions and benefits are documented in [PAYROLL_ANNEXURE_ID].' },
      { t: 'h', text: 'Incentive' },
      { t: 'p', text: 'Sales incentive, if applicable, is governed by the separately approved Sales Incentive Annexure.' },
      SIGN,
    ],
  },
  {
    no: '09', code: 'DOC_EXIT_UNDT', title: 'NOTICE, EXIT & HANDOVER UNDERTAKING',
    blocks: [
      { t: 'p', text: 'I, [EMPLOYEE_NAME], understand the company separation and handover requirements.' },
      { t: 'h', text: 'Notice' },
      { t: 'p', text: '[NOTICE_DAYS] days written notice, subject to applicable law and agreed terms.' },
      { t: 'h', text: 'Handover' },
      { t: 'p', text: 'Return company SIM, devices, documents, customer/dealer records, cash/collections and access credentials; complete pending work status.' },
      { t: 'h', text: 'Final settlement' },
      { t: 'p', text: 'Earned wages and statutory dues will be processed within applicable legal timelines. Any lawful recoveries must be documented and cannot be arbitrary.' },
      { t: 'h', text: 'Confidentiality' },
      { t: 'p', text: 'Confidentiality obligations continue as provided in the NDA.' },
      SIGN,
    ],
  },
  {
    no: '10', code: 'DOC_CHECKLIST', title: 'EMPLOYEE DOCUMENTS CHECKLIST',
    blocks: [
      { t: 'p', text: 'HR to verify originals and securely record copies for [EMPLOYEE_NAME].' },
      { t: 'table', rows: [
        ['Identity',               'Aadhaar: [AADHAAR_STATUS]; PAN: [PAN_STATUS]'],
        ['Photographs',            '[PHOTO_STATUS]'],
        ['Bank details',           '[BANK_STATUS]'],
        ['Education',              '[EDUCATION_STATUS]'],
        ['Experience / relieving', '[EXPERIENCE_STATUS]'],
        ['Emergency contact',      '[EMERGENCY_CONTACT_STATUS]'],
        ['Address proof',          '[ADDRESS_STATUS]'],
        ['Other pending',          '[PENDING_DOCUMENTS]'],
      ] },
      { t: 'h', text: 'Verification' },
      { t: 'p', text: 'Verified by: [HR_NAME] | Date: [VERIFICATION_DATE]' },
      SIGN,
    ],
  },
  {
    no: '11', code: 'DOC_ASSET_HO', title: 'COMPANY ASSETS / SIM HANDOVER',
    blocks: [
      { t: 'p', text: 'Record each company asset issued to [EMPLOYEE_NAME].' },
      { t: 'table', rows: [
        ['Asset type',          '[ASSET_TYPE]'],
        ['Make / Model',        '[ASSET_MODEL]'],
        ['Serial / IMEI',       '[ASSET_SERIAL]'],
        ['SIM / Mobile number', '[SIM_NUMBER]'],
        ['Condition',           '[ASSET_CONDITION]'],
        ['Issue Date',          '[ASSET_ISSUE_DATE]'],
        ['Accessories',         '[ACCESSORIES]'],
      ] },
      { t: 'h', text: 'Employee responsibility' },
      { t: 'p', text: 'Use assets for authorized work, protect credentials, report loss promptly, and return items at handover or separation.' },
      SIGN,
    ],
  },
  {
    no: '12', code: 'DOC_JOIN_SIGNOFF', title: 'JOINING DAY SIGN-OFF',
    blocks: [
      { t: 'p', text: 'Final joining verification for [EMPLOYEE_NAME].' },
      { t: 'table', rows: [
        ['Offer / Appointment signed',   '[OFFER_STATUS] / [APPOINTMENT_STATUS]'],
        ['Joining report',               '[JOINING_REPORT_STATUS]'],
        ['NDA / Declaration',            '[NDA_STATUS] / [DECLARATION_STATUS]'],
        ['Policy / SOP acknowledgement', '[POLICY_STATUS] / [SOP_STATUS]'],
        ['Documents verified',           '[DOCUMENTS_STATUS]'],
        ['Assets issued',                '[ASSETS_STATUS]'],
        ['HR Representative',            '[HR_NAME]'],
        ['Management Approval',          '[APPROVAL_NAME]'],
      ] },
      { t: 'h', text: 'Remarks' },
      { t: 'p', text: '[JOINING_REMARKS]' },
      SIGN,
    ],
  },
  {
    no: '13', code: 'DOC_PROB_CONF', title: 'PROBATION ASSESSMENT & CONFIRMATION',
    blocks: [
      { t: 'p', text: 'Probation review for [EMPLOYEE_NAME] following the probation period.' },
      { t: 'table', rows: [
        ['Joining Date',           '[JOINING_DATE]'],
        ['Probation End Date',     '[PROBATION_END]'],
        ['Review Date',            '[REVIEW_DATE]'],
        ['Attendance / Conduct',   '[ATTENDANCE_REMARKS]'],
        ['Sales / Performance',    '[PERFORMANCE_REMARKS]'],
        ['Training Status',       '[TRAINING_STATUS]'],
        ['Manager Recommendation', '[MANAGER_RECOMMENDATION]'],
        ['Management Decision',    '[CONFIRMATION_DECISION]'],
      ] },
      { t: 'h', text: 'Confirmation letter' },
      { t: 'p', text: 'Where approved, the employee is confirmed as [DESIGNATION] effective [CONFIRMATION_EFFECTIVE_DATE]. This letter is issued on [ISSUE_DATE]; issue date must not be backdated.' },
      SIGN,
    ],
  },
  {
    // Master page 15 has no "Document Issue Date" meta line — kept as in the master.
    no: '14', code: 'DOC_SALES_INC_ANX', title: 'SALES TARGET & INCENTIVE ANNEXURE', meta: false,
    blocks: [
      { t: 'p', text: 'Employee: [EMPLOYEE_NAME] | Effective Date: [INCENTIVE_EFFECTIVE_DATE] | Monthly Sales Target: INR [MONTHLY_TARGET]' },
      { t: 'p', text: 'For each eligible sale, incentive is calculated on net sale value after approved discount (excluding GST, returns, cancellations and other exclusions as defined by management). Discounts above the approval limit require written authorization.' },
      { t: 'incentive' },
      { t: 'p', text: 'Target measurement: approved net sales with discounts up to 10% count toward monthly target even if incentive rate is zero. Eligibility, payment realization, returns, refunds and payout date must be defined in the approved policy.' },
      SIGN,
    ],
  },
  {
    no: '15', code: 'DOC_FEEDBACK_SOP', title: 'CUSTOMER FEEDBACK SOP',
    blocks: [
      { t: 'p', text: 'Customer feedback and service quality are monitored independently of the customer’s chosen star rating.' },
      { t: 'h', text: 'Neutral feedback request' },
      { t: 'p', text: 'Staff may invite customers to leave honest, voluntary reviews without directing them to give five stars or conditioning benefits on rating.' },
      { t: 'h', text: 'No rating-linked rewards' },
      { t: 'p', text: 'Do not pay or penalize staff based on the number of five-star reviews or on customers leaving low-star reviews. No fake, coerced or selectively solicited reviews.' },
      { t: 'h', text: 'Service KPI' },
      { t: 'p', text: 'Track legitimate requests for feedback, timely complaint resolution, documented follow-up and customer satisfaction improvement.' },
      { t: 'h', text: 'Complaint escalation' },
      { t: 'p', text: 'Record negative feedback and escalate it promptly for fair investigation and corrective action; do not suppress legitimate criticism.' },
      SIGN,
    ],
  },
  {
    no: '16', code: 'DOC_IMPL_RULES', title: 'SOFTWARE IMPLEMENTATION RULES',
    blocks: [
      { t: 'p', text: 'This is the printable master layout to reproduce in BDMTILES software; field placeholders are data bindings, not literal text for final output.' },
      { t: 'table', rows: [
        ['Output',            'A4 portrait PDF; consistent navy company header, pale-blue alternating table rows, footer and page numbers'],
        ['Data source',       'Employee master record + payroll + HR approval + policy version + signed status'],
        ['Template engine',   'Replace [FIELD_NAME] tokens with escaped, validated employee data'],
        ['Formatting',        'Preserve fonts, line spacing, margins, table widths and signature areas'],
        ['Document metadata', 'Unique document ID, generation timestamp, issue date, version, employee ID'],
        ['Privacy',           'Role-based access; secure storage of Aadhaar/PAN/bank details; audit trail'],
        ['Signatures',        'Print-and-sign or approved electronic signature workflow'],
        ['Dates',             'Never auto-backdate issue dates; separate issue date from effective date'],
      ] },
      { t: 'h', text: 'Developer acceptance test' },
      { t: 'p', text: 'Generate the same document for multiple employees; compare page layout, line wrapping, tables, footer, and signatures against this master. Check long names and addresses.' },
    ],
  },
]

// ── Fields that are NOT stored on the employee record ────────────────────────
// Shown in the "Additional document fields" panel. Values are saved per
// employee in the browser. Anything left empty prints as a blank line to be
// filled by hand (print-and-sign workflow).
export const EXTRA_GROUPS = [
  { title: 'Employment terms', fields: [
    ['COMPANY_NAME', 'Company name'],
    ['AUTHORIZED_SIGNATORY', 'Authorized signatory'],
    ['REPORTING_MANAGER', 'Reporting manager'],
    ['SALARY_BASIS', 'Salary basis'],
    ['PROBATION_MONTHS', 'Probation (months)'],
    ['TRAINING_DAYS', 'Training (days)'],
    ['NOTICE_DAYS', 'Notice period (days)'],
    ['SHIFT', 'Shift'],
    ['WEEKLY_OFF', 'Weekly off'],
    ['MONTHLY_LEAVE_DAYS', 'Monthly leave (days)'],
    ['JOINING_TIME', 'Joining time'],
    ['INCENTIVE_EFFECTIVE_DATE', 'Incentive effective date'],
  ] },
  { title: 'HR & policy', fields: [
    ['HR_POLICY_VERSION', 'HR policy version'],
    ['HR_POLICY_DATE', 'HR policy date'],
    ['REPORT_DEADLINE', 'Daily report deadline'],
    ['HR_NAME', 'HR representative'],
    ['APPROVAL_NAME', 'Management approval'],
    ['PAYROLL_ANNEXURE_ID', 'Payroll annexure ID'],
    ['VERIFICATION_DATE', 'Verification date'],
  ] },
  { title: 'Document verification', fields: [
    ['DOCUMENTS_STATUS', 'Documents received'],
    ['INDUCTION_STATUS', 'Induction'],
    ['AADHAAR_STATUS', 'Aadhaar'],
    ['PAN_STATUS', 'PAN'],
    ['PHOTO_STATUS', 'Photographs'],
    ['BANK_STATUS', 'Bank details'],
    ['EDUCATION_STATUS', 'Education'],
    ['EXPERIENCE_STATUS', 'Experience / relieving'],
    ['EMERGENCY_CONTACT_STATUS', 'Emergency contact'],
    ['ADDRESS_STATUS', 'Address proof'],
    ['PENDING_DOCUMENTS', 'Other pending'],
  ] },
  { title: 'Joining sign-off', fields: [
    ['OFFER_STATUS', 'Offer signed'],
    ['APPOINTMENT_STATUS', 'Appointment signed'],
    ['JOINING_REPORT_STATUS', 'Joining report'],
    ['NDA_STATUS', 'NDA'],
    ['DECLARATION_STATUS', 'Declaration'],
    ['POLICY_STATUS', 'Policy acknowledgement'],
    ['SOP_STATUS', 'SOP acknowledgement'],
    ['ASSETS_STATUS', 'Assets issued'],
    ['JOINING_REMARKS', 'Remarks'],
  ] },
  { title: 'Assets issued', fields: [
    ['ASSET_TYPE', 'Asset type'],
    ['ASSET_MODEL', 'Make / model'],
    ['ASSET_SERIAL', 'Serial / IMEI'],
    ['SIM_NUMBER', 'SIM / mobile number'],
    ['ASSET_CONDITION', 'Condition'],
    ['ASSET_ISSUE_DATE', 'Issue date'],
    ['ACCESSORIES', 'Accessories'],
  ] },
  { title: 'Probation review', fields: [
    ['ATTENDANCE_REMARKS', 'Attendance / conduct'],
    ['PERFORMANCE_REMARKS', 'Sales / performance'],
    ['TRAINING_STATUS', 'Training status'],
    ['MANAGER_RECOMMENDATION', 'Manager recommendation'],
    ['CONFIRMATION_DECISION', 'Management decision'],
  ] },
  { title: 'Signing dates', fields: [
    ['EMPLOYEE_SIGN_DATE', 'Employee sign date'],
    ['COMPANY_SIGN_DATE', 'Company sign date'],
  ] },
]

// ── Helpers ──────────────────────────────────────────────────────────────────
const toDate = (v) => {
  if (!v) return null
  const d = v instanceof Date ? v : new Date(v)
  return isNaN(d) ? null : d
}

export const fmtDate = (v) => {
  const d = toDate(v)
  return d ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : ''
}

const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const addMonths = (d, n) => {
  const x = new Date(d)
  const day = x.getDate()
  x.setMonth(x.getMonth() + n)
  if (x.getDate() !== day) x.setDate(0)        // clamp to month end (31 Jan + 1 month)
  return x
}

// 25,000  ·  12,34,567.50  (always 2 decimals when there is a fraction)
const inr = (n) => {
  const v = Number(n)
  return v.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
    maximumFractionDigits: 2,
  })
}

export const employeeCodeOf = (e = {}) => {
  if (e.emp_code) return String(e.emp_code)
  const id = e._id || e.id
  return id ? `EMP-${String(id).slice(-6).toUpperCase()}` : ''
}

/** Default values for the fields that are not on the employee record. */
export function defaultExtras(emp = {}) {
  return {
    COMPANY_NAME: COMPANY_DEFAULT,
    AUTHORIZED_SIGNATORY: AUTHORIZED_DEFAULT,
    REPORTING_MANAGER: '',
    SALARY_BASIS: 'Gross monthly',
    PROBATION_MONTHS: '6',
    TRAINING_DAYS: '7',
    NOTICE_DAYS: '30',
    SHIFT: '',
    WEEKLY_OFF: 'Sunday',
    MONTHLY_LEAVE_DAYS: '1',
    JOINING_TIME: '',
    INCENTIVE_EFFECTIVE_DATE: fmtDate(emp.join_date),

    HR_POLICY_VERSION: '1.0',
    HR_POLICY_DATE: '',
    REPORT_DEADLINE: '',
    HR_NAME: '',
    APPROVAL_NAME: AUTHORIZED_DEFAULT,
    PAYROLL_ANNEXURE_ID: employeeCodeOf(emp) ? `SAL-${employeeCodeOf(emp)}` : '',
    VERIFICATION_DATE: '',

    DOCUMENTS_STATUS: 'Pending verification',
    INDUCTION_STATUS: 'Pending',
    AADHAAR_STATUS: 'Pending',
    PAN_STATUS: emp.pan ? 'Received' : 'Pending',
    PHOTO_STATUS: 'Pending',
    BANK_STATUS: 'Pending',
    EDUCATION_STATUS: 'Pending',
    EXPERIENCE_STATUS: 'Pending',
    EMERGENCY_CONTACT_STATUS: 'Pending',
    ADDRESS_STATUS: emp.address ? 'Received' : 'Pending',
    PENDING_DOCUMENTS: 'None',

    OFFER_STATUS: 'Pending',
    APPOINTMENT_STATUS: 'Pending',
    JOINING_REPORT_STATUS: 'Pending',
    NDA_STATUS: 'Pending',
    DECLARATION_STATUS: 'Pending',
    POLICY_STATUS: 'Pending',
    SOP_STATUS: 'Pending',
    ASSETS_STATUS: 'Pending',
    JOINING_REMARKS: '',

    ASSET_TYPE: '', ASSET_MODEL: '', ASSET_SERIAL: '', SIM_NUMBER: '',
    ASSET_CONDITION: '', ASSET_ISSUE_DATE: '', ACCESSORIES: '',

    ATTENDANCE_REMARKS: '', PERFORMANCE_REMARKS: '', TRAINING_STATUS: '',
    MANAGER_RECOMMENDATION: '', CONFIRMATION_DECISION: '',

    EMPLOYEE_SIGN_DATE: '', COMPANY_SIGN_DATE: '',
  }
}

/**
 * Build the full placeholder map for one employee.
 * Values straight from the employee record win over everything; derived dates
 * are calculated from the joining date + probation / training settings.
 * The issue date is always "today" — it is never back-dated.
 */
export function buildDocData(emp, overrides = {}, issueDate = new Date()) {
  const e   = emp || {}
  const ex  = { ...defaultExtras(e), ...overrides }
  const join = toDate(e.join_date)
  const pm   = parseInt(ex.PROBATION_MONTHS, 10)
  const td   = parseInt(ex.TRAINING_DAYS, 10)

  const confirm  = join && pm > 0 ? addMonths(join, pm) : null
  const probEnd  = confirm ? addDays(confirm, -1) : null
  const trainEnd = join && td > 0 ? addDays(join, td - 1) : null

  const salary = Number(e.salary) || 0
  const target = Number(e.sales_target) || 0

  return {
    ...ex,
    ISSUE_DATE: fmtDate(issueDate),
    DOCUMENT_ISSUE_DATE: fmtDate(issueDate),

    EMPLOYEE_NAME: e.name || '',
    EMPLOYEE_ID: employeeCodeOf(e),
    DESIGNATION: e.designation || '',
    DEPARTMENT: e.department || '',
    BRANCH: e.branch || '',
    LOCATION: e.branch || e.address || '',
    PHONE: e.mobile || '',
    EMAIL: e.email || '',
    JOINING_DATE: fmtDate(join),

    MONTHLY_SALARY: salary ? inr(salary) : '',
    CTC: salary ? inr(salary * 12) : '',
    MONTHLY_TARGET: target ? inr(target) : '',
    MONTHLY_SALES_TARGET: target ? inr(target) : '',
    ANNUAL_SALES_TARGET: target ? inr(target * 12) : '',

    PROBATION_START: fmtDate(join),
    PROBATION_END: fmtDate(probEnd),
    REVIEW_DATE: fmtDate(probEnd),
    CONFIRMATION_EFFECTIVE_DATE: fmtDate(confirm),
    TRAINING_START: fmtDate(join),
    TRAINING_END: fmtDate(trainEnd),
  }
}

/** BDMTILES_{DOC_CODE}_{EMP_ID}_{YYYYMMDD}_V1.pdf */
export function docFileName(doc, data, date = new Date(), version = 1) {
  const pad = (n) => String(n).padStart(2, '0')
  const ymd = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
  const empId = String(data?.EMPLOYEE_ID || 'EMP').replace(/[^A-Za-z0-9-]/g, '')
  return `BDMTILES_${doc.code}_${empId}_${ymd}_V${version}.pdf`
}
