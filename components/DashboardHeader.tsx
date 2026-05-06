'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'

type ActivePage = 'dashboard' | 'employees' | 'rewards' | 'setup'

export default function DashboardHeader({
  businessName,
  activePage,
}: {
  businessName: string
  activePage: ActivePage
}) {
  const [menuOpen, setMenuOpen] = useState(false)

  const router = useRouter()
  const supabase = createClient()

  function goTo(path: string) {
    setMenuOpen(false)
    router.push(path)
  }

  async function logout() {
    await supabase.auth.signOut()
    router.push('/auth')
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#dbe7df] bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#d8e7dd] bg-white text-[#111715] shadow-sm lg:hidden"
              aria-label="Ouvrir le menu"
            >
              <span className="text-xl leading-none">☰</span>
            </button>

            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#111715] to-[#23342d] text-sm font-bold text-white shadow-[0_10px_20px_rgba(17,23,21,0.18)]">
              ✓
            </div>

            <div className="min-w-0">
              <div className="text-sm font-bold">Veply</div>
              <div className="truncate text-xs font-medium text-[#6b776f]">
                {businessName}
              </div>
            </div>
          </div>
        </div>
      </header>

      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 bg-black/35"
            aria-label="Fermer le menu"
          />

          <aside className="absolute left-0 top-0 flex h-full w-[84%] max-w-[320px] flex-col border-r border-[#dbe7df] bg-[#f9fcfa] p-5 shadow-2xl">
            <div className="mb-6 flex items-center justify-between">
              <div>
                <div className="text-sm font-bold">Veply</div>
                <div className="truncate text-xs font-medium text-[#6c776f]">
                  {businessName}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-lg shadow-sm"
                aria-label="Fermer"
              >
                ×
              </button>
            </div>

            <nav className="space-y-2">
              <MenuButton
                active={activePage === 'dashboard'}
                label="Vue d’ensemble"
                onClick={() => goTo('/dashboard')}
              />
              <MenuButton
                active={activePage === 'employees'}
                label="Employés & QR"
                onClick={() => goTo('/dashboard/employees')}
              />
              <MenuButton
                active={activePage === 'rewards'}
                label="Récompenses"
                onClick={() => goTo('/dashboard/rewards')}
              />
              <MenuButton
                active={activePage === 'setup'}
                label="Établissement"
                onClick={() => goTo('/dashboard/setup')}
              />
            </nav>

            <div className="mt-auto pt-5">
              <button
                type="button"
                onClick={logout}
                className="flex h-[48px] w-full items-center justify-center rounded-2xl border border-red-100 bg-red-50 px-4 text-sm font-bold text-red-500 transition hover:border-red-200 hover:bg-red-100 hover:text-red-600"
              >
                Déconnexion
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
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