import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'

export type Plan = 'starter' | 'pro' | 'multi'

export const PLAN_LIMITS = {
  starter: {
    maxEmployees: 3,
    maxRewards: 5,
    multiSite: false,
    alerts: false,
    ai: false,
    competitive: false,
    export: false,
  },
  pro: {
    maxEmployees: Infinity,
    maxRewards: Infinity,
    multiSite: false,
    alerts: true,
    ai: true,
    competitive: true,
    export: true,
  },
  multi: {
    maxEmployees: Infinity,
    maxRewards: Infinity,
    multiSite: true,
    alerts: true,
    ai: true,
    competitive: true,
    export: true,
  },
}

export function usePlan() {
  const [plan, setPlan] = useState<Plan>('starter')
  const [loading, setLoading] = useState(true)
  const supabase = createClient()

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      console.log('usePlan - user:', user?.id)

      if (!user) { setLoading(false); return }

      const { data, error } = await supabase
        .from('profiles')
        .select('plan')
        .eq('id', user.id)
        .single()

      console.log('usePlan - data:', data, 'error:', error)

      if (data?.plan) setPlan(data.plan as Plan)
      setLoading(false)
    }
    load()
  }, [])

  const limits = PLAN_LIMITS[plan]

  return { plan, limits, loading }
}