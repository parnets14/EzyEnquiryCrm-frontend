/**
 * ForcePasswordChange — full-screen step shown right after the very first Super Admin login.
 * The initial password comes from the server environment, so it must be replaced before the
 * CRM can be used. The backend also blocks every other API until the password is changed.
 */
import { useState } from 'react'
import { Lock, AlertCircle } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { authApi } from '../api/authApi'

const MIN_LENGTH = 12
const STRONG = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/

export default function ForcePasswordChange() {
  const { updateCurrentUser, logout } = useAuth()
  const [form, setForm] = useState({ current: '', next: '', confirm: '' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const set = (key) => (e) => { setForm(f => ({ ...f, [key]: e.target.value })); setError('') }

  const submit = async (e) => {
    e.preventDefault()
    if (form.next.length < MIN_LENGTH || !STRONG.test(form.next)) {
      return setError(`New password must be at least ${MIN_LENGTH} characters with uppercase, lowercase, a number and a special character.`)
    }
    if (form.next !== form.confirm) return setError('New passwords do not match.')
    if (form.next === form.current) return setError('New password must be different from the current password.')
    setSaving(true)
    try {
      await authApi.changePassword(form.current, form.next)
      updateCurrentUser({ must_change_password: false })
      // Reload so permissions and CRM data (blocked until now) load cleanly.
      window.location.assign('/dashboard')
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not change the password. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: '#F4F6F9', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <form onSubmit={submit} className="modal" style={{ maxWidth: 440, width: '100%' }} autoComplete="off">
        <div className="modal-header">
          <span className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Lock size={16} /> Set a new password</span>
        </div>
        <div className="modal-body">
          <p style={{ marginTop: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            This is your first sign-in. Replace the initial password with one only you know before continuing.
          </p>
          <div className="form-group">
            <label className="form-label">Current (initial) password</label>
            <input className="form-control" type="password" autoComplete="current-password" value={form.current} onChange={set('current')} />
          </div>
          <div className="form-group">
            <label className="form-label">New password</label>
            <input className="form-control" type="password" autoComplete="new-password" value={form.next} onChange={set('next')} />
          </div>
          <div className="form-group">
            <label className="form-label">Confirm new password</label>
            <input className="form-control" type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />
          </div>
          {error && (
            <div className="form-error" style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
              <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 1 }} /> {error}
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" disabled={saving} onClick={logout}>Log out</button>
          <button type="submit" className="btn btn-primary" disabled={saving || !form.current || !form.next || !form.confirm}>
            {saving ? 'Saving…' : 'Change password'}
          </button>
        </div>
      </form>
    </div>
  )
}
