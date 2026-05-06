'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import DashboardHeader from '@/components/DashboardHeader'
import DashboardSidebar from '@/components/DashboardSidebar'
import { usePlan } from '@/lib/usePlan'

type Establishment = {
  id: string
  name: string
  public_display_name?: string | null
  google_maps_url: string | null
  google_rating: number | null
  google_reviews: number | null
  google_place_id?: string | null
}

type Employee = {
  id: string
  establishment_id: string
  name: string
  slug: string
  created_at: string
}

type Reward = {
  id: string
  establishment_id: string
  name: string
  probability: number
  active: boolean
  created_at: string
}

type Scan = {
  id: string
  employee_id: string | null
  establishment_id: string
  reward_won: string | null
  review_clicked: boolean
  created_at: string
}

type GoogleSnapshot = {
  id: string
  establishment_id: string
  google_rating: number | null
  google_reviews: number | null
  created_at: string
}

type EmployeeStat = {
  id: string
  name: string
  scans: number
  googleClicks: number
  lastScan: string | null
}

type RewardStat = {
  name: string
  count: number
}

export default function DashboardPage() {
  const [loading, setLoading] = useState(true)
  const [syncingGoogle, setSyncingGoogle] = useState(false)

  const [establishment, setEstablishment] = useState<Establishment | null>(null)
  const [employees, setEmployees] = useState<Employee[]>([])
  const [rewards, setRewards] = useState<Reward[]>([])
  const [scans, setScans] = useState<Scan[]>([])
  const [googleSnapshots, setGoogleSnapshots] = useState<GoogleSnapshot[]>([])

  const router = useRouter()
  const supabase = createClient()
  const { plan, limits } = usePlan()

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function load() {
    setLoading(true)

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { router.push('/auth'); return }

    const { data: estab } = await supabase
      .from('establishments')
      .select('*')
      .eq('owner_id', user.id)
      .maybeSingle()

    if (!estab) { router.push('/dashboard/setup'); return }

    const currentEstablishment = estab as Establishment
    setEstablishment(currentEstablishment)

    const [{ data: employeeRows }, { data: rewardRows }, { data: scanRows }, { data: snapshotRows }] =
      await Promise.all([
        supabase.from('employees').select('*').eq('establishment_id', currentEstablishment.id).order('created_at', { ascending: false }),
        supabase.from('rewards').select('*').eq('establishment_id', currentEstablishment.id).order('created_at', { ascending: false }),
        supabase.from('scans').select('*').eq('establishment_id', currentEstablishment.id).order('created_at', { ascending: false }),
        supabase.from('google_snapshots').select('*').eq('establishment_id', currentEstablishment.id).order('created_at', { ascending: true }),
      ])

    setEmployees((employeeRows || []) as Employee[])
    setRewards((rewardRows || []) as Reward[])
    setScans((scanRows || []) as Scan[])
    setGoogleSnapshots((snapshotRows || []) as GoogleSnapshot[])
    setLoading(false)
  }

  async function syncGoogle() {
    if (!establishment) return
    const searchName = establishment.name?.trim()
    if (!searchName) { alert('Nom d\'établissement manquant.'); return }

    setSyncingGoogle(true)

    try {
      const response = await fetch('/api/google-place-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: searchName }),
      })

      const text = await response.text()
      let result: any = null
      try { result = text ? JSON.parse(text) : null } catch { alert('Réponse invalide.'); setSyncingGoogle(false); return }

      if (!response.ok) { alert(result?.error || 'Impossible de récupérer les données Google.'); setSyncingGoogle(false); return }

      const placeId = result.place?.id || null
      const rating = result.place?.rating ?? null
      const reviews = result.place?.reviews ?? null

      const googlePlaceChanged = Boolean(establishment.google_place_id) && Boolean(placeId) && establishment.google_place_id !== placeId

      if (googlePlaceChanged) {
        const { error } = await supabase.from('google_snapshots').delete().eq('establishment_id', establishment.id)
        if (error) { alert(error.message); setSyncingGoogle(false); return }
      }

      const { error: updateError } = await supabase.from('establishments').update({ google_place_id: placeId, google_rating: rating, google_reviews: reviews }).eq('id', establishment.id)
      if (updateError) { alert(updateError.message); setSyncingGoogle(false); return }

      const { error: snapshotError } = await supabase.from('google_snapshots').insert({ establishment_id: establishment.id, google_rating: rating, google_reviews: reviews })
      if (snapshotError) { alert(snapshotError.message); setSyncingGoogle(false); return }

      await load()
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Erreur pendant l\'actualisation Google.')
    }

    setSyncingGoogle(false)
  }

  const totalScans = scans.length
  const totalGoogleClicks = scans.filter((s) => s.review_clicked).length
  const totalRewardsWon = scans.filter((s) => s.reward_won).length
  const clickRate = totalScans > 0 ? Math.round((totalGoogleClicks / totalScans) * 100) : 0
  const lastScan = scans[0] || null
  const recentScans = scans.slice(0, 6)

  const displayBusinessName =
    establishment?.public_display_name?.trim() ||
    establishment?.name?.trim() ||
    'Votre établissement'

  const employeeStats = useMemo<EmployeeStat[]>(() => {
    return employees.map((employee) => {
      const employeeScans = scans.filter((s) => s.employee_id === employee.id)
      return {
        id: employee.id,
        name: employee.name,
        scans: employeeScans.length,
        googleClicks: employeeScans.filter((s) => s.review_clicked).length,
        lastScan: employeeScans[0]?.created_at || null,
      }
    }).sort((a, b) => b.scans - a.scans)
  }, [employees, scans])

  const rewardStats = useMemo<RewardStat[]>(() => {
    const map = new Map<string, number>()
    scans.forEach((s) => { if (!s.reward_won) return; map.set(s.reward_won, (map.get(s.reward_won) || 0) + 1) })
    return Array.from(map.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count)
  }, [scans])

  const firstGoogleSnapshot = googleSnapshots[0] || null
  const lastGoogleSnapshot = googleSnapshots[googleSnapshots.length - 1] || null
  const googleReviewsCurrent = lastGoogleSnapshot?.google_reviews ?? establishment?.google_reviews ?? null
  const googleRatingCurrent = lastGoogleSnapshot?.google_rating ?? establishment?.google_rating ?? null
  const googleReviewsInitial = firstGoogleSnapshot?.google_reviews ?? googleReviewsCurrent ?? null
  const googleReviewsProgress = googleReviewsInitial !== null && googleReviewsCurrent !== null ? googleReviewsCurrent - googleReviewsInitial : null

  function formatDate(date: string | null) {
    if (!date) return 'Aucune activité'
    const value = new Date(date)
    const now = new Date()
    const isToday = value.toDateString() === now.toDateString()
    const yesterday = new Date()
    yesterday.setDate(now.getDate() - 1)
    const isYesterday = value.toDateString() === yesterday.toDateString()
    const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(value)
    if (isToday) return `Aujourd'hui à ${time}`
    if (isYesterday) return `Hier à ${time}`
    const day = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(value)
    return `${day} à ${time}`
  }

  function formatShortDate(date: string) {
    return new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short' }).format(new Date(date))
  }

  function employeeName(employeeId: string | null) {
    if (!employeeId) return 'Employé inconnu'
    return employees.find((e) => e.id === employeeId)?.name || 'Employé inconnu'
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f4f8f5]">
        <div className="flex items-center gap-3 rounded-full border border-[#d8e7dd] bg-white px-5 py-3 shadow-sm">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#111715] border-t-transparent" />
          <span className="text-sm font-medium text-[#5f6d65]">Chargement...</span>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen overflow-x-hidden bg-[#f4f8f5] text-[#111715]">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute left-[-140px] top-[-120px] h-[320px] w-[320px] rounded-full bg-[#7ee2ae]/18 blur-3xl" />
        <div className="absolute right-[-120px] top-[140px] h-[300px] w-[300px] rounded-full bg-[#b6f0d0]/25 blur-3xl" />
      </div>

      <DashboardHeader businessName={displayBusinessName} activePage="dashboard" />

      <div className="relative z-10 mx-auto grid max-w-7xl gap-5 px-3 py-4 sm:gap-6 sm:px-6 sm:py-5 lg:grid-cols-[230px_minmax(0,1fr)]">
        <DashboardSidebar activePage="dashboard" />

        <section className="min-w-0 space-y-5">

          {/* Banner plan */}
          {plan === 'starter' && (
            <div className="rounded-[24px] border border-amber-200 bg-amber-50 px-5 py-4 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-bold text-amber-800">Plan Starter</div>
                <p className="mt-0.5 text-xs font-medium text-amber-700">
                  Passez au plan Pro pour débloquer les alertes, l'analyse IA et la veille concurrentielle.
                </p>
              </div>
              <button className="shrink-0 rounded-2xl bg-amber-500 px-4 py-2 text-xs font-bold text-white hover:bg-amber-600 transition">
                Passer au Pro
              </button>
            </div>
          )}

          <section className="relative overflow-hidden rounded-[26px] border border-[#dce9e1] bg-white/90 p-4 shadow-[0_18px_50px_rgba(17,23,21,0.05)] backdrop-blur-xl sm:rounded-[32px] sm:p-7">
            <div className="absolute right-[-40px] top-[-50px] h-40 w-40 rounded-full bg-[#93e9ba]/18 blur-3xl" />
            <div className="relative flex min-w-0 flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
              <div className="min-w-0">
                <div className="mb-3 inline-flex rounded-full border border-[#dce9e1] bg-[#f0faf4] px-3 py-1 text-xs font-semibold text-[#2a7a52]">Vue d'ensemble</div>
                <h1 className="max-w-2xl text-[clamp(2rem,8vw,2.6rem)] font-bold leading-[0.98] tracking-[-0.055em]">
                  Suivez la performance de vos QR codes.
                </h1>
                <p className="mt-3 max-w-2xl text-sm font-medium leading-6 text-[#647268]">
                  Retrouvez les scans, clics Google, récompenses gagnées et performances de votre équipe.
                </p>
              </div>
              <button
                onClick={() => router.push('/dashboard/employees')}
                className="h-[48px] w-full rounded-2xl bg-gradient-to-r from-[#111715] to-[#22322c] px-5 text-sm font-bold text-white shadow-[0_14px_28px_rgba(17,23,21,0.16)] transition hover:-translate-y-0.5 sm:w-auto"
              >
                Gérer les QR codes
              </button>
            </div>
          </section>

          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <BigStat label="Scans" value={String(totalScans)} />
            <BigStat label="Clics Google" value={String(totalGoogleClicks)} />
            <BigStat label="Taux de clic" value={`${clickRate}%`} />
            <BigStat label="Lots gagnés" value={String(totalRewardsWon)} />
          </section>

          {/* Features Pro verrouillées pour Starter */}
          {!limits.alerts && (
            <div className="grid gap-5 md:grid-cols-3">
              <LockedFeature
                icon="🔔"
                title="Alertes avis négatifs"
                description="Recevez un email ou SMS dès qu'un avis 1 ou 2 étoiles apparaît sur votre fiche Google."
                plan="Pro"
              />
              <LockedFeature
                icon="🤖"
                title="Analyse IA des avis"
                description="Claude analyse vos nouveaux avis Google et vous propose une réponse personnalisée."
                plan="Pro"
              />
              <LockedFeature
                icon="📊"
                title="Veille concurrentielle"
                description="Comparez votre note et vélocité avec vos concurrents directs en temps réel."
                plan="Pro"
              />
            </div>
          )}

          <section className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
            <div className="min-w-0 space-y-5">
              <GoogleEvolutionCard
                snapshots={googleSnapshots}
                initialReviews={googleReviewsInitial}
                currentReviews={googleReviewsCurrent}
                newReviews={googleReviewsProgress}
                currentRating={googleRatingCurrent}
                lastSnapshotDate={lastGoogleSnapshot?.created_at || null}
                syncingGoogle={syncingGoogle}
                onSyncGoogle={syncGoogle}
                formatDate={formatDate}
                formatShortDate={formatShortDate}
              />

              <div className="rounded-[26px] border border-[#dce9e1] bg-white/92 p-4 shadow-[0_18px_50px_rgba(17,23,21,0.05)] sm:rounded-[30px] sm:p-6">
                <div className="mb-5">
                  <h2 className="text-lg font-bold tracking-[-0.03em]">Performance par employé</h2>
                  <p className="mt-1 text-sm font-medium text-[#647268]">Nombre de scans et clics Google par membre de l'équipe.</p>
                </div>
                {employeeStats.length === 0 ? (
                  <EmptyState text="Aucun employé configuré pour le moment." />
                ) : (
                  <div className="space-y-3">
                    {employeeStats.map((employee) => (
                      <article key={employee.id} className="rounded-[24px] border border-[#dce9e1] bg-white p-4 shadow-[0_12px_30px_rgba(17,23,21,0.035)]">
                        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_120px_120px] md:items-center">
                          <div className="min-w-0">
                            <h3 className="truncate text-base font-bold tracking-[-0.02em]">{employee.name}</h3>
                            <p className="mt-1 text-sm font-medium leading-5 text-[#6f7b74]">Dernier scan : {formatDate(employee.lastScan)}</p>
                          </div>
                          <MiniStat label="Scans" value={String(employee.scans)} />
                          <MiniStat label="Clics Google" value={String(employee.googleClicks)} />
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-[26px] border border-[#dce9e1] bg-white/92 p-4 shadow-[0_18px_50px_rgba(17,23,21,0.05)] sm:rounded-[30px] sm:p-6">
                <div className="mb-5">
                  <h2 className="text-lg font-bold tracking-[-0.03em]">Récompenses gagnées</h2>
                  <p className="mt-1 text-sm font-medium text-[#647268]">Les lots les plus gagnés sur la roulette.</p>
                </div>
                {rewardStats.length === 0 ? (
                  <EmptyState text="Aucune récompense gagnée pour le moment." />
                ) : (
                  <div className="space-y-3">
                    {rewardStats.map((reward) => (
                      <article key={reward.name} className="flex items-center justify-between gap-4 rounded-[22px] border border-[#dce9e1] bg-white px-4 py-4">
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-bold text-[#111715]">{reward.name}</h3>
                          <p className="mt-1 text-xs font-semibold text-[#738078]">Récompense gagnée</p>
                        </div>
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#edf8f2] text-lg font-bold text-[#21734c]">{reward.count}</div>
                      </article>
                    ))}
                  </div>
                )}
              </div>

              {/* Export CSV — Pro only */}
              {limits.export ? (
                <div className="rounded-[26px] border border-[#dce9e1] bg-white/92 p-4 shadow-[0_18px_50px_rgba(17,23,21,0.05)] sm:rounded-[30px] sm:p-6">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-bold tracking-[-0.03em]">Export des données</h2>
                      <p className="mt-1 text-sm font-medium text-[#647268]">Téléchargez vos scans et stats au format CSV.</p>
                    </div>
                    <button
                      onClick={() => {
                        const csv = [
                          ['Date', 'Employé', 'Récompense', 'Clic Google'],
                          ...scans.map((s) => [
                            new Date(s.created_at).toLocaleDateString('fr-FR'),
                            employeeName(s.employee_id),
                            s.reward_won || '—',
                            s.review_clicked ? 'Oui' : 'Non',
                          ])
                        ].map((row) => row.join(';')).join('\n')
                        const blob = new Blob([csv], { type: 'text/csv' })
                        const url = URL.createObjectURL(blob)
                        const a = document.createElement('a')
                        a.href = url
                        a.download = `veply-export-${new Date().toISOString().split('T')[0]}.csv`
                        a.click()
                        URL.revokeObjectURL(url)
                      }}
                      className="shrink-0 h-[44px] rounded-2xl bg-gradient-to-r from-[#111715] to-[#22322c] px-5 text-sm font-bold text-white shadow-[0_10px_22px_rgba(17,23,21,0.16)] transition hover:-translate-y-0.5"
                    >
                      Exporter CSV
                    </button>
                  </div>
                </div>
              ) : (
                <LockedFeature
                  icon="📥"
                  title="Export CSV"
                  description="Exportez tous vos scans et statistiques au format CSV pour les analyser dans Excel."
                  plan="Pro"
                />
              )}
            </div>

            <aside className="min-w-0 space-y-5">
              <div className="rounded-[26px] border border-[#dce9e1] bg-white/92 p-4 shadow-[0_18px_50px_rgba(17,23,21,0.05)] sm:rounded-[30px] sm:p-6">
                <div className="text-xs font-bold uppercase tracking-[0.14em] text-[#738078]">Dernière activité</div>
                <div className="mt-3 text-2xl font-bold tracking-[-0.05em]">{formatDate(lastScan?.created_at || null)}</div>
                <p className="mt-2 text-sm font-medium leading-6 text-[#647268]">
                  {lastScan ? `Dernier scan par ${employeeName(lastScan.employee_id)}.` : 'Aucun scan enregistré pour le moment.'}
                </p>
              </div>

              <div className="rounded-[26px] border border-[#dce9e1] bg-white/92 p-4 shadow-[0_18px_50px_rgba(17,23,21,0.05)] sm:rounded-[30px] sm:p-6">
                <div className="mb-5">
                  <h2 className="text-lg font-bold tracking-[-0.03em]">Activité récente</h2>
                  <p className="mt-1 text-sm font-medium text-[#647268]">Les derniers scans enregistrés.</p>
                </div>
                {recentScans.length === 0 ? (
                  <EmptyState text="Aucune activité récente." />
                ) : (
                  <div className="space-y-3">
                    {recentScans.map((scan) => (
                      <article key={scan.id} className="rounded-[22px] border border-[#dce9e1] bg-[#f8fcfa] p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-bold">{employeeName(scan.employee_id)}</h3>
                            <p className="mt-1 text-xs font-semibold text-[#738078]">{formatDate(scan.created_at)}</p>
                          </div>
                          <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${scan.review_clicked ? 'bg-[#edf8f2] text-[#21734c]' : 'bg-[#f1f4f2] text-[#738078]'}`}>
                            {scan.review_clicked ? 'Google' : 'Scan'}
                          </span>
                        </div>
                        {scan.reward_won && (
                          <div className="mt-3 rounded-2xl bg-white px-3 py-2 text-xs font-semibold text-[#5f6b64]">Lot : {scan.reward_won}</div>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </div>

              {/* Veille concurrentielle — Pro only */}
              {limits.competitive ? (
                <div className="rounded-[26px] border border-[#dce9e1] bg-white/92 p-4 shadow-[0_18px_50px_rgba(17,23,21,0.05)] sm:rounded-[30px] sm:p-6">
                  <div className="mb-4">
                    <div className="mb-2 inline-flex rounded-full border border-[#dce9e1] bg-[#f0faf4] px-3 py-1 text-xs font-semibold text-[#2a7a52]">Veille concurrentielle</div>
                    <h2 className="text-lg font-bold tracking-[-0.03em]">Vos concurrents</h2>
                    <p className="mt-1 text-sm font-medium text-[#647268]">Comparaison de votre note avec vos concurrents directs.</p>
                  </div>
                  <div className="rounded-[22px] border border-dashed border-[#d8e5dd] bg-[#f8fcfa] px-4 py-8 text-center">
                    <div className="text-sm font-bold text-[#111715]">Bientôt disponible</div>
                    <p className="mt-1 text-xs font-medium text-[#647268]">Configurez vos concurrents depuis les paramètres de l'établissement.</p>
                  </div>
                </div>
              ) : (
                <LockedFeature
                  icon="🏆"
                  title="Veille concurrentielle"
                  description="Comparez votre note avec vos concurrents et sachez combien d'avis vous séparent."
                  plan="Pro"
                />
              )}
            </aside>
          </section>
        </section>
      </div>
    </main>
  )
}

function LockedFeature({ icon, title, description, plan }: { icon: string; title: string; description: string; plan: string }) {
  return (
    <div className="relative overflow-hidden rounded-[26px] border border-[#dce9e1] bg-white/60 p-5 backdrop-blur-sm flex flex-col">
      <div className="absolute inset-0 bg-white/40 backdrop-blur-[2px]" />
      <div className="relative flex flex-col flex-1">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-2xl">{icon}</span>
          <span className="rounded-full bg-[#f0faf4] border border-[#dce9e1] px-3 py-1 text-xs font-bold text-[#2a7a52]">
            🔒 Plan {plan}
          </span>
        </div>
        <h3 className="text-base font-bold tracking-[-0.02em] text-[#111715]">{title}</h3>
        <p className="mt-2 text-sm font-medium leading-6 text-[#647268] flex-1">{description}</p>
        <button className="mt-4 h-[40px] w-full rounded-2xl bg-gradient-to-r from-[#111715] to-[#22322c] text-xs font-bold text-white transition hover:-translate-y-0.5">
          Débloquer avec le plan {plan} →
        </button>
      </div>
    </div>
  )
}

function GoogleEvolutionCard({ snapshots, initialReviews, currentReviews, newReviews, currentRating, lastSnapshotDate, syncingGoogle, onSyncGoogle, formatDate, formatShortDate }: {
  snapshots: GoogleSnapshot[]
  initialReviews: number | null
  currentReviews: number | null
  newReviews: number | null
  currentRating: number | null
  lastSnapshotDate: string | null
  syncingGoogle: boolean
  onSyncGoogle: () => void
  formatDate: (date: string | null) => string
  formatShortDate: (date: string) => string
}) {
  const points = snapshots.filter((s) => s.google_reviews !== null).map((s) => ({ date: s.created_at, value: Number(s.google_reviews) }))
  const width = 640, height = 210, paddingX = 36, paddingTop = 28, paddingBottom = 38
  const minValue = points.length > 0 ? Math.min(...points.map((p) => p.value)) : 0
  const maxValue = points.length > 0 ? Math.max(...points.map((p) => p.value)) : 0
  const valueRange = Math.max(maxValue - minValue, 1)

  const chartPoints = points.map((point, index) => {
    const x = points.length === 1 ? width / 2 : paddingX + (index / (points.length - 1)) * (width - paddingX * 2)
    const y = height - paddingBottom - ((point.value - minValue) / valueRange) * (height - paddingTop - paddingBottom)
    return { ...point, x, y }
  })

  const path = chartPoints.length > 0 ? chartPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') : ''
  const areaPath = chartPoints.length > 1 ? `${path} L ${chartPoints[chartPoints.length - 1].x} ${height - paddingBottom} L ${chartPoints[0].x} ${height - paddingBottom} Z` : ''

  return (
    <div className="rounded-[26px] border border-[#dce9e1] bg-white/92 p-4 shadow-[0_18px_50px_rgba(17,23,21,0.05)] sm:rounded-[30px] sm:p-6">
      <div className="mb-5 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <div className="mb-3 inline-flex rounded-full border border-[#dce9e1] bg-[#f0faf4] px-3 py-1 text-xs font-semibold text-[#2a7a52]">Évolution Google</div>
          <h2 className="text-xl font-bold tracking-[-0.04em]">Suivi de votre fiche Google.</h2>
          <p className="mt-2 text-sm font-medium leading-6 text-[#647268]">Ces données suivent l'évolution de votre fiche Google depuis votre arrivée sur Veply.</p>
        </div>
        <button onClick={onSyncGoogle} disabled={syncingGoogle} className="h-[44px] w-full rounded-2xl border border-[#dce9e1] bg-white px-5 text-sm font-bold text-[#55635c] shadow-sm transition hover:border-[#b8d7c6] hover:bg-[#f7fbf8] hover:text-[#111715] disabled:cursor-not-allowed disabled:opacity-60 md:w-auto">
          {syncingGoogle ? 'Actualisation...' : 'Actualisation'}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <GoogleStat label="Avis initial" value={initialReviews !== null ? String(initialReviews) : '—'} />
        <GoogleStat label="Nouveaux avis" value={newReviews !== null ? `${newReviews >= 0 ? '+' : ''}${newReviews}` : '—'} />
        <GoogleStat label="Avis actuels" value={currentReviews !== null ? String(currentReviews) : '—'} />
        <GoogleStat label="Note actuelle" value={currentRating !== null ? `${String(currentRating).replace('.', ',')}/5` : '—'} />
      </div>

      <div className="mt-5 rounded-[24px] border border-[#dce9e1] bg-gradient-to-br from-[#f8fcfa] to-[#f1faf5] p-4 sm:rounded-[26px]">
        <div className="mb-4 flex flex-col gap-1 md:flex-row md:items-end md:justify-between">
          <div>
            <h3 className="text-sm font-bold">Évolution des avis Google</h3>
            <p className="text-xs font-medium text-[#647268]">Comparaison entre le nombre d'avis initial et les relevés suivants.</p>
          </div>
          <div className="text-xs font-semibold text-[#738078]">Dernier relevé : {formatDate(lastSnapshotDate)}</div>
        </div>

        {chartPoints.length < 2 ? (
          <div className="flex min-h-[180px] flex-col items-center justify-center rounded-[22px] border border-dashed border-[#d8e5dd] bg-white/70 text-center">
            <div className="text-sm font-bold text-[#111715]">Pas encore assez de données.</div>
            <p className="mt-2 max-w-md px-3 text-sm font-medium leading-6 text-[#647268]">Faites au moins deux actualisations Google à des moments différents pour afficher une courbe.</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-[22px] border border-[#dce9e1] bg-white p-3">
            <svg viewBox={`0 0 ${width} ${height}`} className="h-[220px] w-full">
              <defs>
                <linearGradient id="googleAreaGradient" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#22c55e" stopOpacity="0.2" />
                  <stop offset="100%" stopColor="#22c55e" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              {[0, 1, 2].map((line) => (
                <line key={line} x1={paddingX} y1={paddingTop + (line / 2) * (height - paddingTop - paddingBottom)} x2={width - paddingX} y2={paddingTop + (line / 2) * (height - paddingTop - paddingBottom)} stroke="#e4eee8" strokeWidth="1" />
              ))}
              {areaPath && <path d={areaPath} fill="url(#googleAreaGradient)" />}
              <path d={path} fill="none" stroke="#16a34a" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
              {chartPoints.map((point) => (
                <g key={`${point.date}-${point.value}`}>
                  <circle cx={point.x} cy={point.y} r="7" fill="white" stroke="#16a34a" strokeWidth="4" />
                  <text x={point.x} y={height - 10} textAnchor="middle" fill="#738078" fontSize="11" fontWeight="700">{formatShortDate(point.date)}</text>
                </g>
              ))}
              <text x={paddingX} y={paddingTop - 8} fill="#738078" fontSize="12" fontWeight="700">{maxValue} avis</text>
              <text x={paddingX} y={height - paddingBottom + 18} fill="#738078" fontSize="12" fontWeight="700">{minValue} avis</text>
            </svg>
          </div>
        )}
      </div>
    </div>
  )
}

function GoogleStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-h-[104px] flex-col items-center justify-center rounded-[22px] border border-[#dce9e1] bg-white p-3 text-center shadow-sm">
      <div className="text-2xl font-bold tracking-[-0.05em]">{value}</div>
      <div className="mt-2 text-[9px] font-bold uppercase tracking-[0.14em] text-[#738078] sm:text-[10px]">{label}</div>
    </div>
  )
}

function BigStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-h-[104px] flex-col justify-center rounded-[24px] border border-[#dce9e1] bg-white/92 p-4 shadow-[0_14px_34px_rgba(17,23,21,0.045)] sm:min-h-[112px] sm:rounded-[26px] sm:p-5">
      <div className="text-2xl font-bold tracking-[-0.06em] sm:text-3xl">{value}</div>
      <div className="mt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#738078]">{label}</div>
    </div>
  )
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-h-[92px] flex-col items-center justify-center rounded-2xl border border-[#e0ece4] bg-[#f8fcfa] p-3 text-center">
      <div className="text-xl font-bold tracking-[-0.04em]">{value}</div>
      <div className="mt-1 text-[9px] font-bold uppercase tracking-[0.14em] text-[#738078]">{label}</div>
    </div>
  )
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-[24px] border border-dashed border-[#d8e5dd] bg-gradient-to-br from-[#fbfcfb] to-[#f5faf7] px-5 py-10 text-center">
      <div className="text-sm font-semibold text-[#4b5952]">{text}</div>
    </div>
  )
}