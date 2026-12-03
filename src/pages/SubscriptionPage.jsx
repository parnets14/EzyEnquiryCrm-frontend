/**
 * SubscriptionPage — one route (/system/subscription) with two audiences:
 *   - Super Admin  → platform subscription management (all companies, plans, pricing, limits)
 *   - Company user → their own plan, usage, upgrade / downgrade
 * Keeps the platform admin completely separate from company subscription restrictions.
 */
import { useAuth } from '../context/AuthContext'
import SubscriptionSystem from './SubscriptionSystem'
import AdminSubscriptionManagement from './AdminSubscriptionManagement'

export default function SubscriptionPage() {
  const { user } = useAuth()
  return user?.role === 'Super Admin' ? <AdminSubscriptionManagement /> : <SubscriptionSystem />
}
