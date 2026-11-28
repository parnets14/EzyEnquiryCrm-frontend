import { useEffect, useState, useCallback } from 'react'
import { useAuth } from '../context/AuthContext'
import {
  canPerform as checkPermission, onPermissionsChange,
  hasFeature as checkFeature, planAllowsModule, planLimit,
} from '../config/permissions'

/**
 * Reactive action-level permission helper for page controls and handlers.
 * `canPerform` already reflects the company's subscription plan (the backend narrows
 * the permission map to the plan). `hasFeature` / `inPlan` / `limitOf` expose the plan itself
 * for sub-module switches (export, bulk import, advanced tools) and usage limits.
 */
export default function usePermissions() {
  const { user } = useAuth()
  const [, refresh] = useState(0)

  useEffect(() => onPermissionsChange(() => refresh(value => value + 1)), [])

  const canPerform = useCallback(
    (moduleKey, actionKey = 'view') => checkPermission(user?.role, moduleKey, actionKey),
    [user?.role]
  )
  const hasFeature = useCallback(feature => checkFeature(user?.role, feature), [user?.role])
  const inPlan = useCallback(moduleKey => planAllowsModule(user?.role, moduleKey), [user?.role])

  return { canPerform, hasFeature, inPlan, limitOf: planLimit, role: user?.role || '' }
}
