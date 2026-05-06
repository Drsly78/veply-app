'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

export default function AuthPage() {
  const [mode, setMode] = useState<'login' | 'signup'>('signup')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const router = useRouter()
  const supabase = createClient()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')

    if (mode === 'signup') {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
      })

      if (error) {
        setError(error.message)
        setLoading(false)
        return
      }

      if (data.user) {
        await supabase.from('profiles').insert({
          id: data.user.id,
          email,
          full_name: fullName,
        })
      }

      router.push('/dashboard')
      return
    }

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (error) {
      setError(error.message)
      setLoading(false)
      return
    }

    router.push('/dashboard')
  }

  return (
    <main className="min-h-screen bg-[#f2f4f3] text-[#111715]">
      <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-10">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#111715] text-white shadow-[0_10px_30px_rgba(0,0,0,0.10)]">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none">
              <path
                d="M7 12.5l3.5 3.5 6.5-7"
                stroke="white"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          <h1 className="text-[34px] font-bold tracking-[-0.04em]">
            {mode === 'signup' ? 'Créer votre compte' : 'Connexion'}
          </h1>

          <p className="mt-2 text-sm font-medium text-black/50">
            {mode === 'signup'
              ? 'Créez votre espace commerçant Veply.'
              : 'Accédez à votre dashboard Veply.'}
          </p>
        </div>

        <section className="rounded-[28px] border border-black/6 bg-white p-6 shadow-[0_24px_80px_rgba(17,23,21,0.06)]">
          <div className="mb-6 grid grid-cols-2 rounded-2xl bg-[#f3f5f4] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('signup')
                setError('')
              }}
              className={`rounded-xl px-4 py-3 text-sm font-semibold transition ${
                mode === 'signup'
                  ? 'bg-white text-[#111715] shadow-sm'
                  : 'text-black/45 hover:text-black/75'
              }`}
            >
              Inscription
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('login')
                setError('')
              }}
              className={`rounded-xl px-4 py-3 text-sm font-semibold transition ${
                mode === 'login'
                  ? 'bg-white text-[#111715] shadow-sm'
                  : 'text-black/45 hover:text-black/75'
              }`}
            >
              Connexion
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.16em] text-black/42">
                  Nom complet
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                  placeholder="Ex : Xavier Dupont"
                  className="h-[54px] w-full rounded-2xl border border-black/10 bg-[#f7f8f8] px-4 text-sm font-medium text-[#111715] outline-none transition placeholder:text-black/28 focus:border-[#1f8f63]/35 focus:bg-white focus:ring-4 focus:ring-[#1f8f63]/8"
                />
              </div>
            )}

            <div>
              <label className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.16em] text-black/42">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="vous@email.com"
                className="h-[54px] w-full rounded-2xl border border-black/10 bg-[#f7f8f8] px-4 text-sm font-medium text-[#111715] outline-none transition placeholder:text-black/28 focus:border-[#1f8f63]/35 focus:bg-white focus:ring-4 focus:ring-[#1f8f63]/8"
              />
            </div>

            <div>
              <label className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.16em] text-black/42">
                Mot de passe
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                placeholder="Minimum 6 caractères"
                className="h-[54px] w-full rounded-2xl border border-black/10 bg-[#f7f8f8] px-4 text-sm font-medium text-[#111715] outline-none transition placeholder:text-black/28 focus:border-[#1f8f63]/35 focus:bg-white focus:ring-4 focus:ring-[#1f8f63]/8"
              />
            </div>

            {error && (
              <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-600">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-2 h-[54px] w-full rounded-2xl bg-[#111715] text-sm font-semibold text-white shadow-[0_10px_24px_rgba(17,23,21,0.14)] transition hover:bg-[#1b2421] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading
                ? 'Chargement...'
                : mode === 'signup'
                  ? 'Créer mon compte'
                  : 'Me connecter'}
            </button>
          </form>
        </section>
      </div>
    </main>
  )
}