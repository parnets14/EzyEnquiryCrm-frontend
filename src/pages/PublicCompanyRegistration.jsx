/**
 * PublicCompanyRegistration — self-service company sign-up, reachable from the
 * login page without an account (route: /company-management/company-registration
 * while logged out).
 *
 * Flow: company details → documents → choose plan (facilities shown) →
 *   [paid plans only] dummy QR "Payment Done" → mobile OTP → account is active.
 * No admin approval is needed. The dummy QR is a TEST simulation only; it is stored as
 * 'Test Paid (Simulated)' and is never treated as a verified payment.
 */
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, Upload, CheckCircle, Eye, EyeOff, ArrowLeft, Crown, Check, ShieldCheck } from 'lucide-react'
import logoImg from '/logo.png'
import { companyApi } from '../api/companyApi'
import { authApi } from '../api/authApi'

// Fallback shown only if GET /auth/plans cannot be reached; the live list (prices, facilities)
// is managed by the Super Admin under Subscription.
const FALLBACK_PLANS = [
  { key: 'Free',     name: 'Free',     price: 0,    facilities: ['Basic Dashboard', 'Company Profile', 'Limited Products & Customers', 'Enquiries & Follow-ups', 'Basic Reports', '1 user'] },
  { key: 'Silver',   name: 'Silver',   price: 1499, facilities: ['Standard Dashboard', 'Quotations & Sales', 'Basic Inventory', 'Standard Reports', 'Up to 3 users'] },
  { key: 'Gold',     name: 'Gold',     price: 2999, facilities: ['Advanced Dashboard', 'Purchase, Orders & Employees', 'Advanced Inventory', 'Advanced Reports', 'Excel / PDF Export', 'Up to 10 users'] },
  { key: 'Platinum', name: 'Platinum', price: 5999, facilities: ['Every CRM module', 'Multi-Branch', 'Advanced Roles & Permissions', 'Integrations', 'Priority Support', 'Unlimited users'] },
]

const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
  'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka',
  'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram',
  'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
  'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Andaman and Nicobar Islands', 'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir',
  'Ladakh', 'Lakshadweep', 'Puducherry',
]

const DOCS = [
  { key: 'gst',     name: 'GST Certificate',      required: false, hint: 'PDF or image, max 5 MB' },
  { key: 'pan',     name: 'PAN Card',             required: true,  hint: 'Clear scan, PDF or JPG' },
  { key: 'address', name: 'Address Proof',        required: true,  hint: 'Electricity bill / Rent agreement / Aadhaar' },
  { key: 'biz',     name: 'Business Registration', required: false, hint: 'Certificate of Incorporation / Trade Licence' },
]

const lettersOnly = (v) => v.replace(/[^A-Za-z\s.&'-]/g, '')

const BLANK_FORM = {
  name: '', bizType: 'Wholesaler', plan: 'Free', owner: '', mobile: '', email: '',
  password: '', confirmPassword: '',
  city: '', state: '', pin: '', gst: '', pan: '', address: '',
}

// Not a scannable code: a decorative placeholder so testers can see the payment step.
function DummyQr({ size = 176 }) {
  const n = 25
  const cells = []
  let seed = 7
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }
  const inFinder = (x, y) => (x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!inFinder(x, y) && rnd() > 0.52) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />)
  }
  const finder = (x, y) => (
    <g key={`f${x}${y}`}>
      <rect x={x} y={y} width="7" height="7" />
      <rect x={x + 1} y={y + 1} width="5" height="5" fill="#fff" />
      <rect x={x + 2} y={y + 2} width="3" height="3" />
    </g>
  )
  return (
    <svg width={size} height={size} viewBox={`-1 -1 ${n + 2} ${n + 2}`} role="img" aria-label="Dummy test QR code" style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 8 }}>
      <g fill="#111827">{cells}{finder(0, 0)}{finder(n - 7, 0)}{finder(0, n - 7)}</g>
    </svg>
  )
}

export default function PublicCompanyRegistration() {
  const navigate = useNavigate()
  // 1 details · 2 documents · 3 plan · 4 payment (paid plans) · 5 OTP · 6 done
  const [step, setStep] = useState(1)
  const [form, setForm] = useState({ ...BLANK_FORM })
  const [docs, setDocs] = useState({ gst: null, pan: null, address: null, biz: null })
  const [errors, setErrors] = useState({})
  const [showPwd, setShowPwd] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [plans, setPlans] = useState(FALLBACK_PLANS)
  const [registration, setRegistration] = useState(null)   // { companyId, requires_payment }
  const [paymentDone, setPaymentDone] = useState(false)
  const [otp, setOtp] = useState('')
  const [demoOtp, setDemoOtp] = useState('')

  const set = (key, value) => setForm(prev => ({ ...prev, [key]: value }))

  // Live plan list (prices + facilities) managed by the Super Admin.
  useEffect(() => {
    authApi.plans()
      .then(res => {
        const list = (res?.data || res)?.plans
        if (Array.isArray(list) && list.length) setPlans(list)
      })
      .catch(() => { /* keep fallback list */ })
  }, [])

  const selectedPlan = plans.find(p => p.key === form.plan) || plans[0]
  const isPaidPlan = Number(selectedPlan?.price) > 0

  const validateStep1 = () => {
    const errs = {}
    if (!form.name.trim())  errs.name = 'Company name required'
    if (!form.owner.trim()) errs.owner = 'Owner name required'
    if (!/^\d{10}$/.test(form.mobile)) errs.mobile = 'Valid 10-digit mobile required'
    if (!/\S+@\S+\.\S+/.test(form.email)) errs.email = 'Valid email required'
    if (form.password.length < 8) errs.password = 'Password must be at least 8 characters'
    if (form.confirmPassword !== form.password) errs.confirmPassword = 'Passwords do not match'
    if (!form.pan.trim()) errs.pan = 'PAN required'
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const validateStep2 = () => {
    const errs = {}
    if (!docs.pan) errs.pan = 'PAN card upload required'
    if (!docs.address) errs.address = 'Address proof upload required'
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleDoc = (key, file) => {
    if (!file) return
    const extension = file.name.split('.').pop()?.toLowerCase()
    if (!['pdf', 'jpg', 'jpeg', 'png'].includes(extension)) {
      setErrors(prev => ({ ...prev, [key]: 'Choose a PDF, JPG or PNG file.' }))
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrors(prev => ({ ...prev, [key]: 'Each document must be 5 MB or smaller.' }))
      return
    }
    setDocs(prev => ({ ...prev, [key]: file }))
    setErrors(prev => ({ ...prev, [key]: undefined }))
  }

  // Step 3 → creates the (inactive) registration with the chosen plan, then goes to
  // payment (paid plans) or straight to OTP (Free).
  const submit = async () => {
    setSubmitting(true)
    setSubmitError('')
    try {
      const res = await companyApi.publicRegister({
        name: form.name.trim(),
        owner_name: form.owner.trim(),
        biz_type: form.bizType,
        subscription_plan: form.plan,
        mobile: form.mobile,
        email: form.email.trim(),
        password: form.password,
        gst_number: form.gst.trim(),
        pan_number: form.pan.trim(),
        address: form.address.trim(),
        city: form.city.trim(),
        state: form.state,
        pin_code: form.pin,
      }, docs)
      const data = res?.data || res
      setRegistration(data)
      setPaymentDone(false)
      if (data?.requires_payment) setStep(4)
      else await goToOtp(data.companyId)
    } catch (err) {
      setSubmitError(err?.response?.data?.message || 'Failed to register the company. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  // Sends the mobile OTP and shows the OTP step.
  const goToOtp = async (companyId = registration?.companyId) => {
    setSubmitError('')
    setOtp('')
    try {
      const res = await authApi.registrationSendOtp(companyId)
      setDemoOtp((res?.data || res)?.demo_otp || '')
      setStep(5)
    } catch (err) {
      setSubmitError(err?.response?.data?.message || 'Could not send the OTP. Please try again.')
    }
  }

  const activate = async () => {
    if (!/^\d{4,8}$/.test(otp.trim())) { setSubmitError('Enter the OTP sent to your mobile.'); return }
    setSubmitting(true)
    setSubmitError('')
    try {
      await authApi.registrationComplete(registration.companyId, otp.trim(), paymentDone)
      setStep(6)
    } catch (err) {
      setSubmitError(err?.response?.data?.message || 'OTP verification failed. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  // Payment step is skipped for the Free plan.
  const stepLabels = [
    { id: 1, label: 'Company Details' },
    { id: 2, label: 'Documents' },
    { id: 3, label: 'Choose Plan' },
    ...(isPaidPlan ? [{ id: 4, label: 'Payment' }] : []),
    { id: 5, label: 'Verify OTP' },
    { id: 6, label: 'Done' },
  ]
  const stepIndex = stepLabels.findIndex(s => s.id === step)

  return (
    <div style={{
      minHeight: '100vh', background: '#F4F6F9', padding: '24px 16px',
      display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
      fontFamily: "'Inter', system-ui, sans-serif",
    }}>
      <div className="modal" style={{ maxWidth: 720, width: '100%', margin: '0 auto' }}>
        <div className="modal-header">
          <span className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img src={logoImg} alt="EzyEnquiry" style={{ width: 26, height: 26, objectFit: 'contain' }} />
            <Building2 style={{ width: 15 }} /> Create a Company
          </span>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/login')}>
            <ArrowLeft style={{ width: 13 }} /> Back to Login
          </button>
        </div>

        {/* Step indicator */}
        <div style={{ padding: '20px 24px 0', display: 'flex' }}>
          {stepLabels.map((s, i) => (
            <div key={s.id} style={{ flex: i < stepLabels.length - 1 ? 1 : 'none', display: 'flex', alignItems: 'center' }}>
              <div style={{
                width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
                background: stepIndex > i ? 'var(--success)' : stepIndex === i ? 'var(--primary)' : 'var(--border)',
                color: stepIndex >= i ? '#fff' : 'var(--text-muted)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700,
              }}>
                {stepIndex > i ? <CheckCircle style={{ width: 14 }} /> : i + 1}
              </div>
              <div style={{ fontSize: 11, fontWeight: 600, marginLeft: 8, whiteSpace: 'nowrap', color: stepIndex === i ? 'var(--primary)' : 'var(--text-muted)' }}>{s.label}</div>
              {i < stepLabels.length - 1 && <div style={{ flex: 1, height: 2, margin: '0 10px', background: stepIndex > i ? 'var(--success)' : 'var(--border)' }} />}
            </div>
          ))}
        </div>
        {/* Step 1 — company + login details */}
        {step === 1 && (
          <>
            <div className="modal-body">
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Company Name *</label>
                  <input className="form-control" placeholder="e.g. Tiles World Pvt Ltd" value={form.name} onChange={e => set('name', lettersOnly(e.target.value))} />
                  {errors.name && <div className="form-error">{errors.name}</div>}
                </div>
                <div className="form-group">
                  <label className="form-label">Company Type *</label>
                  <select className="form-control" value={form.bizType} onChange={e => set('bizType', e.target.value)}>
                    <option value="Wholesaler">Wholesaler</option>
                    <option value="Retailer">Retailer</option>
                  </select>
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Owner / Contact Name *</label>
                  <input className="form-control" placeholder="Full name" value={form.owner} onChange={e => set('owner', lettersOnly(e.target.value))} />
                  {errors.owner && <div className="form-error">{errors.owner}</div>}
                </div>
                <div className="form-group">
                  <label className="form-label">Mobile Number *</label>
                  <input className="form-control" placeholder="10-digit mobile" type="tel" inputMode="numeric" maxLength={10} value={form.mobile} onChange={e => set('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))} />
                  {errors.mobile && <div className="form-error">{errors.mobile}</div>}
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Email Address * <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>(used to log in)</span></label>
                <input className="form-control" placeholder="email@company.com" type="email" autoComplete="email" value={form.email} onChange={e => set('email', e.target.value)} />
                {errors.email && <div className="form-error">{errors.email}</div>}
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Password *</label>
                  <div style={{ position: 'relative' }}>
                    <input className="form-control" style={{ paddingRight: 36 }} placeholder="At least 8 characters" type={showPwd ? 'text' : 'password'} autoComplete="new-password" value={form.password} onChange={e => set('password', e.target.value)} />
                    <button type="button" onClick={() => setShowPwd(s => !s)} style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#9CA3AF', display: 'flex' }}>
                      {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  {errors.password && <div className="form-error">{errors.password}</div>}
                </div>
                <div className="form-group">
                  <label className="form-label">Confirm Password *</label>
                  <input className="form-control" placeholder="Re-enter password" type={showPwd ? 'text' : 'password'} autoComplete="new-password" value={form.confirmPassword} onChange={e => set('confirmPassword', e.target.value)} />
                  {errors.confirmPassword && <div className="form-error">{errors.confirmPassword}</div>}
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">City</label>
                  <input className="form-control" placeholder="City" value={form.city} onChange={e => set('city', lettersOnly(e.target.value))} />
                </div>
                <div className="form-group">
                  <label className="form-label">State</label>
                  <select className="form-control" value={form.state} onChange={e => set('state', e.target.value)}>
                    <option value="">Select State</option>
                    {INDIAN_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">PIN Code</label>
                  <input className="form-control" placeholder="6-digit PIN" inputMode="numeric" maxLength={6} value={form.pin} onChange={e => set('pin', e.target.value.replace(/\D/g, '').slice(0, 6))} />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Address</label>
                <input className="form-control" placeholder="Street, area" value={form.address} onChange={e => set('address', e.target.value)} />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">GST Number</label>
                  <input className="form-control" placeholder="15-character GST" style={{ fontFamily: 'monospace' }} value={form.gst} onChange={e => set('gst', e.target.value)} />
                  <div className="form-hint">Leave blank if not registered.</div>
                </div>
                <div className="form-group">
                  <label className="form-label">PAN Number *</label>
                  <input className="form-control" placeholder="10-character PAN" style={{ fontFamily: 'monospace' }} value={form.pan} onChange={e => set('pan', e.target.value)} />
                  {errors.pan && <div className="form-error">{errors.pan}</div>}
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-primary" onClick={() => { if (validateStep1()) setStep(2) }}>Next: Upload Documents →</button>
            </div>
          </>
        )}

        {/* Step 2 — documents */}
        {step === 2 && (
          <>
            <div className="modal-body">
              {DOCS.map(doc => (
                <div key={doc.key} style={{ marginBottom: 14 }}>
                  <label className="form-label">{doc.name} {doc.required && <span style={{ color: 'var(--danger)' }}>*</span>}</label>
                  <label style={{ cursor: 'pointer' }}>
                    <div style={{
                      border: `2px dashed ${docs[doc.key] ? 'var(--success)' : errors[doc.key] ? 'var(--danger)' : 'var(--border)'}`,
                      borderRadius: 8, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 12,
                      background: docs[doc.key] ? '#ECFDF5' : 'var(--bg)',
                    }}>
                      {docs[doc.key]
                        ? <><CheckCircle style={{ width: 20, color: 'var(--success)', flexShrink: 0 }} />
                            <div>
                              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--success)' }}>Selected: {docs[doc.key].name}</div>
                              <div className="form-hint">Click to replace</div>
                            </div></>
                        : <><Upload style={{ width: 20, color: 'var(--text-muted)', flexShrink: 0 }} />
                            <div>
                              <div style={{ fontSize: 13, fontWeight: 500 }}>Click to upload</div>
                              <div className="form-hint">{doc.hint}</div>
                            </div></>}
                    </div>
                    <input type="file" accept=".pdf,.jpg,.jpeg,.png" style={{ display: 'none' }} onChange={e => handleDoc(doc.key, e.target.files[0])} />
                  </label>
                  {errors[doc.key] && <div className="form-error">{errors[doc.key]}</div>}
                </div>
              ))}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setStep(1)}>← Back</button>
              <button className="btn btn-primary" onClick={() => { if (validateStep2()) setStep(3) }}>Next: Choose Plan →</button>
            </div>
          </>
        )}

        {/* Step 3 — choose plan (facilities shown for each plan) */}
        {step === 3 && (
          <>
            <div className="modal-body">
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
                Choose a plan. Free needs no payment. Your menu, dashboard and features will match the plan you pick, and you can upgrade later.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
                {plans.map(p => {
                  const active = form.plan === p.key
                  const price = Number(p.price) || 0
                  return (
                    <button
                      type="button" key={p.key} onClick={() => set('plan', p.key)}
                      aria-pressed={active}
                      style={{
                        textAlign: 'left', cursor: 'pointer', padding: 14, borderRadius: 12, background: active ? '#FFF7F2' : '#fff',
                        border: `2px solid ${active ? 'var(--primary)' : 'var(--border)'}`, display: 'flex', flexDirection: 'column', gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800, fontSize: 15 }}>
                        <Crown size={16} style={{ color: active ? 'var(--primary)' : '#94A3B8' }} /> {p.name}
                        {active && <CheckCircle size={14} style={{ marginLeft: 'auto', color: 'var(--primary)' }} />}
                      </div>
                      <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--primary)' }}>
                        {price === 0 ? 'Free' : `₹${price.toLocaleString('en-IN')}`}
                        {price > 0 && <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 500 }}> / {p.duration_days === 30 || !p.duration_days ? 'month' : `${p.duration_days} days`}</span>}
                      </div>
                      <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 5 }}>
                        {(p.facilities || []).map(item => (
                          <li key={item} style={{ display: 'flex', gap: 6, fontSize: 12, color: 'var(--text)' }}>
                            <Check size={13} style={{ color: 'var(--success)', flexShrink: 0, marginTop: 2 }} /> <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </button>
                  )
                })}
              </div>
              {submitError && <div className="form-error" style={{ textAlign: 'center', marginTop: 12 }}>{submitError}</div>}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" disabled={submitting} onClick={() => setStep(2)}>← Back</button>
              <button className="btn btn-primary" disabled={submitting} style={{ opacity: submitting ? 0.6 : 1 }} onClick={submit}>
                {submitting ? 'Please wait…' : isPaidPlan ? 'Continue to Payment →' : 'Continue with Free Plan →'}
              </button>
            </div>
          </>
        )}

        {/* Step 4 — dummy QR payment (paid plans only) */}
        {step === 4 && (
          <>
            <div className="modal-body" style={{ textAlign: 'center' }}>
              <div className="alert alert-info" style={{ marginBottom: 14, textAlign: 'left' }}>
                <ShieldCheck />
                <span><b>Test mode.</b> This QR code is a dummy for testing. No money is charged and the payment is recorded as a simulated test payment, not a verified one.</span>
              </div>
              <div style={{ fontSize: 14, marginBottom: 4 }}>
                <b>{selectedPlan?.name}</b> plan · <b>₹{Number(selectedPlan?.price || 0).toLocaleString('en-IN')}</b>
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', margin: '14px 0' }}>
                <DummyQr />
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>Dummy payment QR · for testing only</div>
              {submitError && <div className="form-error" style={{ textAlign: 'center', marginBottom: 8 }}>{submitError}</div>}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" disabled={submitting} onClick={() => navigate('/login')}>Cancel</button>
              <button className="btn btn-primary" disabled={submitting} onClick={() => { setPaymentDone(true); goToOtp() }}>
                Payment Done →
              </button>
            </div>
          </>
        )}

        {/* Step 5 — mobile OTP */}
        {step === 5 && (
          <>
            <div className="modal-body">
              <div style={{ fontSize: 14, marginBottom: 10 }}>
                Enter the OTP sent to <b>{form.mobile}</b> to activate your account.
              </div>
              {demoOtp && (
                <div className="alert alert-info" style={{ marginBottom: 12 }}>
                  <ShieldCheck />
                  <span>Demo OTP (SMS is not connected yet): <b style={{ letterSpacing: 2 }}>{demoOtp}</b></span>
                </div>
              )}
              <div className="form-group">
                <label className="form-label">OTP *</label>
                <input
                  className="form-control" inputMode="numeric" maxLength={8} placeholder="Enter OTP"
                  value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  onKeyDown={e => { if (e.key === 'Enter') activate() }}
                />
              </div>
              {submitError && <div className="form-error" style={{ textAlign: 'center' }}>{submitError}</div>}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" disabled={submitting} onClick={() => goToOtp()}>Resend OTP</button>
              <button className="btn btn-primary" disabled={submitting} style={{ opacity: submitting ? 0.6 : 1 }} onClick={activate}>
                {submitting ? 'Verifying…' : 'Verify & Activate →'}
              </button>
            </div>
          </>
        )}

        {/* Step 6 — done */}
        {step === 6 && (
          <div className="card-body" style={{ textAlign: 'center', padding: '48px 24px' }}>
            <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#ECFDF5', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <CheckCircle style={{ width: 32, color: 'var(--success)' }} />
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Your account is active!</div>
            <div style={{ fontSize: 14, color: 'var(--text-muted)', maxWidth: 420, margin: '0 auto 24px' }}>
              Your <b>{selectedPlan?.name}</b> plan is active. Log in with <b>{form.email}</b> and the password you set. You will see the modules included in your plan.
            </div>
            <button className="btn btn-primary" onClick={() => navigate('/login')}>Go to Login</button>
          </div>
        )}
      </div>
    </div>
  )
}
