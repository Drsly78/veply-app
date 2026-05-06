'use client'

import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'

type ActivePage = 'dashboard' | 'employees' | 'rewards' | 'setup'

export default function DashboardSidebar({
  activePage,
}: {
  activePage: ActivePage
}) {
  const router = useRouter()
  const supabase = createClient()

  async function logout() {
    await supabase.auth.signOut()
    router.push('/auth')
  }

  return (
    <aside className="hidden lg:block">
      <div className="sticky top-24 rounded-[30px] border border-[#dce9e1] bg-white/85 p-3 shadow-[0_18px_40px_rgba(17,23,21,0.05)] backdrop-blur-xl">
        <div className="mb-3 rounded-2xl bg-gradient-to-r from-[#effaf3] to-[#f7fbf8] px-4 py-3">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6a776f]">
            Navigation
          </div>
        </div>

        <nav className="space-y-1.5">
          <MenuButton
            active={activePage === 'dashboard'}
            label="Vue d’ensemble"
            onClick={() => router.push('/dashboard')}
          />

          <MenuButton
            active={activePage === 'employees'}
            label="Employés & QR"
            onClick={() => router.push('/dashboard/employees')}
          />

          <MenuButton
            active={activePage === 'rewards'}
            label="Récompenses"
            onClick={() => router.push('/dashboard/rewards')}
          />

          <MenuButton
            active={activePage === 'setup'}
            label="Établissement"
            onClick={() => router.push('/dashboard/setup')}
          />
        </nav>

        <div className="mt-3 border-t border-[#edf3ef] pt-3">
          <button
            type="button"
            onClick={logout}
            className="flex h-[46px] w-full items-center justify-center rounded-2xl border border-red-100 bg-red-50 px-4 text-sm font-bold text-red-500 transition hover:border-red-200 hover:bg-red-100 hover:text-red-600"
          >
            Déconnexion
          </button>
        </div>
      </div>
    </aside>
  )
}

function MenuButton({
  label,
  active = false,
  onClick,
}: {
  label: string
  active?: boolean
  onClick?: () => void
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full rounded-2xl px-4 py-3 text-left text-sm font-semibold transition ${
        active
          ? 'border border-[#17211d] bg-gradient-to-r from-[#111715] to-[#1e2b26] text-white shadow-[0_10px_24px_rgba(17,23,21,0.15)]'
          : 'border border-transparent text-[#55635c] hover:border-[#dce9e1] hover:bg-[#f7fbf8] hover:text-[#111715]'
      }`}
    >
      {label}
    </button>
  )
}