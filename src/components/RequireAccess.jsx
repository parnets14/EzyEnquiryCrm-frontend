/**
 * RequireAccess — route-level guard
 * ---------------------------------
 * Wrap any protected route element with this. Two independent checks run:
 *
 *   1. Subscription plan: does the company's plan include `module`
 *      (and the optional `feature`)? If not, the user sees the Upgrade screen,
 *      even if they type the URL directly. Backend APIs enforce the same rule.
 *   2. Role permission: can the logged-in user's role open the module?
 *
 * Usage:
 *   <Route path="finance/sales-management"
 *     element={<RequireAccess module={MODULES.SALES}><SalesManagement /></RequireAccess>} />
 *   <Route path="reports/dashboard-analytics"
 *     element={<RequireAccess module={MODULES.DASHBOARD_ANALYTICS} feature="reports_advanced">...</RequireAccess>} />
 */
import { useEffect, useState } from 'react'
import { ShieldAlert } from 'lucide-react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { canAccess, onPermissionsChange, planAllows, isSubscriptionReady } from '../config/permissions'
import UpgradeRequired from './UpgradeRequired'

// `planOnly`: only the subscription is checked (used for self-service pages with no role permission).
export default function RequireAccess({ module, feature, planOnly = false, superAdminOnly = false, children }) {
  const { user } = useAuth()
  const role = user?.role || ''

  // Re-evaluate when live permissions / the subscription load or change.
  const [, tick] = useState(0)
  useEffect(() => onPermissionsChange(() => tick(t => t + 1)), [])

  // Do not flash content (or a wrong "denied" screen) before the plan has loaded.
  if (!isSubscriptionReady(role)) {
    return <div style={{ padding: 48, textAlign: 'center', color: '#64748B', fontSize: 14 }}>Loading your plan…</div>
  }

  // Platform-only pages: company logins are sent to their dashboard.
  if (superAdminOnly && role !== 'Super Admin') return <Navigate to="/dashboard" replace />

  if (!planAllows(role, module, feature)) return <UpgradeRequired />

  if (planOnly || canAccess(role, module)) return children

  return <AccessDenied role={role} />
}

function AccessDenied({ role }) {
  return (
    <div
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        textAlign: 'center', padding: '64px 24px', minHeight: '60vh', gap: 14,
      }}
    >
      <div
        style={{
          width: 72, height: 72, borderRadius: '50%',
          background: 'rgba(242,101,34,0.12)', color: '#F26522',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <ShieldAlert size={34} />
      </div>
      <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#1E2D4A' }}>
        Access Denied
      </h2>
      <p style={{ margin: 0, fontSize: 14, color: '#64748B', maxWidth: 420, lineHeight: 1.5 }}>
        Your role{role ? ` (${role})` : ''} does not have permission to view this
        module. Please contact your administrator if you believe this is a mistake.
      </p>
    </div>
  )
}
