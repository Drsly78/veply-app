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
  public_display_name: string | null
}

type Reward = {
  id: string
  establishment_id: string
  name: string
  probability: number
  active: boolean
  created_at: string
}

export default function RewardsPage() {
  const [loading, setLoading] = useState(true)
  const [establishment, setEstablishment] = useState<Establishment | null>(null)
  const [rewards, setRewards] = useState<Reward[]>([])
  const [publicDisplayName, setPublicDisplayName] = useState('')
  const [savingDisplayName, setSavingDisplayName] = useState(false)
  const [name, setName] = useState('')
  const [probability, setProbability] = useState('')
  const [adding, setAdding] = useState(false)
  const [editingRewardId, setEditingRewardId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editProbability, setEditProbability] = useState('')
  const [savingRewardId, setSavingRewardId] = useState<string | null>(null)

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
    setPublicDisplayName(currentEstablishment.public_display_name || currentEstablishment.name || '')

    const { data } = await supabase
      .from('rewards')
      .select('*')
      .eq('establishment_id', currentEstablishment.id)
      .order('created_at', { ascending: false })

    setRewards((data || []) as Reward[])
    setLoading(false)
  }

  const activeRewards = rewards.filter((reward) => reward.active)

  const totalProbability = useMemo(() => {
    return activeRewards.reduce((sum, reward) => sum + Number(reward.probability || 0), 0)
  }, [activeRewards])

  const probabilityStatus = useMemo(() => {
    if (totalProbability === 100) return { label: 'Roulette prête', tone: 'success', message: 'Le total des probabilités actives est bien de 100%.' }
    if (totalProbability < 100) return { label: 'Total incomplet', tone: 'warning', message: `Il manque ${100 - totalProbability}% pour atteindre 100%.` }
    return { label: 'Total trop élevé', tone: 'danger', message: `Le total dépasse 100% de ${totalProbability - 100}%.` }
  }, [totalProbability])

  const displayBusinessName = establishment?.public_display_name?.trim() || establishment?.name?.trim() || 'Votre établissement'

  const atRewardLimit = limits.maxRewards !== Infinity && rewards.length >= limits.maxRewards

  async function savePublicDisplayName() {
    if (!establishment) return
    setSavingDisplayName(true)
    const { error } = await supabase.from('establishments').update({ public_display_name: publicDisplayName.trim() || null }).eq('id', establishment.id)
    if (error) { alert(error.message); setSavingDisplayName(false); return }
    await load()
    setSavingDisplayName(false)
  }

  async function addReward(e: React.FormEvent) {
    e.preventDefault()
    if (!establishment || !name.trim()) return

    if (atRewardLimit) {
      alert(`Le plan Starter est limité à ${limits.maxRewards} récompenses. Passez au plan Pro pour en ajouter plus.`)
      return
    }

    const cleanProbability = Number(probability)
    if (Number.isNaN(cleanProbability) || cleanProbability < 0 || cleanProbability > 100) {
      alert('La probabilité doit être comprise entre 0 et 100.')
      return
    }

    setAdding(true)
    const { error } = await supabase.from('rewards').insert({
      establishment_id: establishment.id,
      name: name.trim(),
      probability: cleanProbability,
      active: true,
    })

    if (error) { alert(error.message); setAdding(false); return }
    setName('')
    setProbability('')
    await load()
    setAdding(false)
  }

  function startEdit(reward: Reward) {
    setEditingRewardId(reward.id)
    setEditName(reward.name)
    setEditProbability(String(reward.probability))
  }

  function cancelEdit() {
    setEditingRewardId(null)
    setEditName('')
    setEditProbability('')
  }

  async function saveReward(reward: Reward) {
    const cleanProbability = Number(editProbability)
    if (!editName.trim()) { alert('Le nom de la récompense est obligatoire.'); return }
    if (Number.isNaN(cleanProbability) || cleanProbability < 0 || cleanProbability > 100) { alert('La probabilité doit être comprise entre 0 et 100.'); return }

    setSavingRewardId(reward.id)
    const { error } = await supabase.from('rewards').update({ name: editName.trim(), probability: cleanProbability }).eq('id', reward.id)
    if (error) { alert(error.message); setSavingRewardId(null); return }
    await load()
    setSavingRewardId(null)
    cancelEdit()
  }

  async function toggleReward(reward: Reward) {
    const { error } = await supabase.from('rewards').update({ active: !reward.active }).eq('id', reward.id)
    if (error) { alert(error.message); return }
    await load()
  }

  async function deleteReward(reward: Reward) {
    const confirmed = window.confirm(`Supprimer la récompense "${reward.name}" ?`)
    if (!confirmed) return
    const { error } = await supabase.from('rewards').delete().eq('id', reward.id)
    if (error) { alert(error.message); return }
    await load()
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

      <DashboardHeader businessName={displayBusinessName} activePage="rewards" />

      <div className="relative z-10 mx-auto grid max-w-7xl gap-5 px-3 py-4 sm:gap-6 sm:px-6 sm:py-5 lg:grid-cols-[230px_minmax(0,1fr)]">
        <DashboardSidebar activePage="rewards" />

        <section className="min-w-0 space-y-5">

          {/* Banner plan Starter */}
          {plan === 'starter' && (
            <div className="rounded-[24px] border border-amber-200 bg-amber-50 px-5 py-4 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-bold text-amber-800">Plan Starter</div>
                <p className="mt-0.5 text-xs font-medium text-amber-700">
                  {rewards.length}/{limits.maxRewards} récompenses utilisées. Passez au plan Pro pour des récompenses illimitées.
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
                <div className="mb-3 inline-flex rounded-full border border-[#dce9e1] bg-[#f0faf4] px-3 py-1 text-xs font-semibold text-[#2a7a52]">
                  Roulette & récompenses
                </div>
                <h1 className="max-w-2xl text-[clamp(2rem,8vw,2.6rem)] font-bold leading-[0.98] tracking-[-0.055em]">
                  Configurez les récompenses de votre roulette.
                </h1>
                <p className="mt-3 max-w-2xl text-sm font-medium leading-6 text-[#647268]">
                  Ajoutez les lots, choisissez leurs probabilités et activez uniquement les récompenses disponibles.
                </p>
              </div>
              <div className="grid w-full min-w-0 grid-cols-3 gap-2 sm:w-auto sm:min-w-[330px] sm:gap-3">
                <SmallStat label="Lots" value={String(rewards.length)} />
                <SmallStat label="Actives" value={String(activeRewards.length)} />
                <SmallStat label="Total" value={`${totalProbability}%`} />
              </div>
            </div>
          </section>

          <section className="rounded-[26px] border border-[#dce9e1] bg-white/92 p-4 shadow-[0_18px_50px_rgba(17,23,21,0.05)] sm:rounded-[30px] sm:p-6">
            <div className="flex min-w-0 flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
              <div className="min-w-0 flex-1">
                <div className="mb-3 inline-flex rounded-full border border-[#dce9e1] bg-[#f0faf4] px-3 py-1 text-xs font-semibold text-[#2a7a52]">
                  Configuration roulette
                </div>
                <h2 className="text-xl font-bold leading-tight tracking-[-0.04em]">Nom affiché sur la page publique.</h2>
                <p className="mt-2 max-w-2xl text-sm font-medium leading-6 text-[#647268]">
                  Ce nom sera visible par les clients sur la roulette.
                </p>
              </div>
              <div className="grid w-full min-w-0 gap-3 xl:w-[420px]">
                <label className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#738078]">Nom affiché</label>
                <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
                  <input
                    value={publicDisplayName}
                    onChange={(e) => setPublicDisplayName(e.target.value)}
                    placeholder={establishment?.name || 'Nom affiché'}
                    className="h-[50px] min-w-0 rounded-2xl border border-[#dce9e1] bg-[#f7fbf8] px-4 text-sm font-medium outline-none transition placeholder:text-black/30 focus:border-[#9dceb4] focus:bg-white focus:ring-4 focus:ring-[#22b573]/10"
                  />
                  <button
                    type="button"
                    onClick={savePublicDisplayName}
                    disabled={savingDisplayName}
                    className="h-[50px] rounded-2xl bg-gradient-to-r from-[#111715] to-[#22322c] px-5 text-sm font-bold text-white shadow-[0_12px_24px_rgba(17,23,21,0.14)] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60 md:min-w-[140px]"
                  >
                    {savingDisplayName ? 'Enregistrement...' : 'Enregistrer'}
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section className="grid min-w-0 gap-5 2xl:grid-cols-[340px_minmax(0,1fr)]">
            <div className="min-w-0 space-y-5">
              <div className="rounded-[26px] border border-[#dce9e1] bg-white/92 p-4 shadow-[0_18px_50px_rgba(17,23,21,0.05)] sm:rounded-[30px] sm:p-6">
                <h2 className="text-lg font-bold tracking-[-0.03em]">Ajouter une récompense</h2>
                <p className="mt-2 text-sm font-medium leading-6 text-[#647268]">
                  La probabilité correspond aux chances de gagner cette récompense.
                </p>

                {atRewardLimit ? (
                  <div className="mt-5 rounded-[22px] border border-amber-200 bg-amber-50 p-4 text-center">
                    <div className="text-sm font-bold text-amber-800">Limite atteinte</div>
                    <p className="mt-1 text-xs font-medium text-amber-700">
                      Le plan Starter est limité à {limits.maxRewards} récompenses.
                    </p>
                    <button className="mt-3 rounded-2xl bg-amber-500 px-4 py-2 text-xs font-bold text-white hover:bg-amber-600 transition">
                      Passer au plan Pro →
                    </button>
                  </div>
                ) : (
                  <form onSubmit={addReward} className="mt-5 space-y-4">
                    <div>
                      <label className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#738078]">
                        Nom de la récompense
                      </label>
                      <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                        placeholder="Ex : Boisson offerte"
                        className="h-[52px] w-full min-w-0 rounded-2xl border border-[#dce9e1] bg-[#f7fbf8] px-4 text-sm font-medium outline-none transition placeholder:text-black/30 focus:border-[#9dceb4] focus:bg-white focus:ring-4 focus:ring-[#22b573]/10"
                      />
                    </div>
                    <div>
                      <label className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#738078]">
                        Probabilité
                      </label>
                      <div className="relative">
                        <input
                          value={probability}
                          onChange={(e) => setProbability(e.target.value)}
                          required
                          inputMode="numeric"
                          placeholder="Ex : 20"
                          className="h-[52px] w-full min-w-0 rounded-2xl border border-[#dce9e1] bg-[#f7fbf8] px-4 pr-12 text-sm font-medium outline-none transition placeholder:text-black/30 focus:border-[#9dceb4] focus:bg-white focus:ring-4 focus:ring-[#22b573]/10"
                        />
                        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-bold text-[#738078]">%</span>
                      </div>
                    </div>
                    <Button type="submit" full disabled={adding}>
                      {adding ? 'Création...' : '+ Ajouter la récompense'}
                    </Button>
                  </form>
                )}
              </div>

              <div className={`rounded-[26px] border p-4 shadow-[0_18px_50px_rgba(17,23,21,0.05)] sm:rounded-[30px] sm:p-5 ${
                probabilityStatus.tone === 'success' ? 'border-[#cce8d6] bg-[#f2fbf6]'
                : probabilityStatus.tone === 'warning' ? 'border-[#eadfbf] bg-[#fffaf0]'
                : 'border-red-200 bg-red-50'
              }`}>
                <div className="text-xs font-bold uppercase tracking-[0.14em] text-[#738078]">État de la roulette</div>
                <div className="mt-3 text-3xl font-bold tracking-[-0.06em]">{totalProbability}%</div>
                <div className="mt-2 text-sm font-bold">{probabilityStatus.label}</div>
                <p className="mt-1 text-sm font-medium leading-6 text-[#647268]">{probabilityStatus.message}</p>
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-black/8">
                  <div
                    className={`h-full rounded-full ${totalProbability === 100 ? 'bg-[#23b574]' : totalProbability > 100 ? 'bg-red-500' : 'bg-[#d7a642]'}`}
                    style={{ width: `${Math.min(totalProbability, 100)}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="min-w-0 rounded-[26px] border border-[#dce9e1] bg-white/92 p-4 shadow-[0_18px_50px_rgba(17,23,21,0.05)] sm:rounded-[30px] sm:p-6">
              <div className="mb-5">
                <h2 className="text-lg font-bold tracking-[-0.03em]">Récompenses</h2>
                <p className="mt-1 text-sm font-medium text-[#647268]">
                  {rewards.length === 0 ? 'Aucune récompense configurée.' : `${rewards.length} récompense${rewards.length > 1 ? 's' : ''} configurée${rewards.length > 1 ? 's' : ''}.`}
                </p>
              </div>

              {rewards.length === 0 ? (
                <div className="rounded-[24px] border border-dashed border-[#d8e5dd] bg-gradient-to-br from-[#fbfcfb] to-[#f5faf7] px-5 py-12 text-center">
                  <div className="text-sm font-semibold text-[#4b5952]">Aucune récompense pour le moment.</div>
                  <div className="mt-1 text-sm font-medium text-[#7a8780]">Ajoutez votre première récompense pour configurer la roulette.</div>
                </div>
              ) : (
                <div className="space-y-3">
                  {rewards.map((reward) => {
                    const isEditing = editingRewardId === reward.id
                    return (
                      <article key={reward.id} className={`min-w-0 overflow-hidden rounded-[22px] border p-4 shadow-[0_12px_30px_rgba(17,23,21,0.035)] sm:rounded-[24px] ${reward.active ? 'border-[#dce9e1] bg-white' : 'border-red-200 bg-red-50/45'}`}>
                        {isEditing ? (
                          <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1fr)_120px_auto] xl:items-center">
                            <input value={editName} onChange={(e) => setEditName(e.target.value)} className="h-[46px] min-w-0 rounded-2xl border border-[#dce9e1] bg-[#f7fbf8] px-4 text-sm font-medium outline-none transition focus:border-[#9dceb4] focus:bg-white focus:ring-4 focus:ring-[#22b573]/10" />
                            <div className="relative">
                              <input value={editProbability} onChange={(e) => setEditProbability(e.target.value)} inputMode="numeric" className="h-[46px] w-full min-w-0 rounded-2xl border border-[#dce9e1] bg-[#f7fbf8] px-4 pr-10 text-sm font-medium outline-none transition focus:border-[#9dceb4] focus:bg-white focus:ring-4 focus:ring-[#22b573]/10" />
                              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-bold text-[#738078]">%</span>
                            </div>
                            <div className="grid gap-2 sm:grid-cols-2 xl:flex">
                              <Button size="sm" full disabled={savingRewardId === reward.id} onClick={() => saveReward(reward)}>
                                {savingRewardId === reward.id ? '...' : 'Enregistrer'}
                              </Button>
                              <Button size="sm" variant="secondary" full onClick={cancelEdit}>Annuler</Button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex flex-col gap-4 md:hidden">
                              <div className="min-w-0">
                                <h3 className="break-words text-[1.05rem] font-bold leading-snug tracking-[-0.02em] text-[#111715]">{reward.name}</h3>
                                <p className="mt-1 text-sm font-semibold text-[#7a8780]">{reward.active ? 'Active dans la roulette' : 'Désactivée'}</p>
                              </div>
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3">
                                  <div className="flex h-[62px] w-[62px] shrink-0 items-center justify-center rounded-full border border-[#dce9e1] bg-[#edf8f2] text-lg font-bold text-[#24784f] shadow-sm">{reward.probability}%</div>
                                  <button type="button" onClick={() => toggleReward(reward)} className={`relative h-[34px] w-[54px] shrink-0 rounded-full border transition ${reward.active ? 'border-[#22b573]/30 bg-[#22b573]' : 'border-red-200 bg-red-100'}`} aria-label={reward.active ? 'Désactiver' : 'Activer'}>
                                    <span className={`absolute top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-white shadow-sm transition ${reward.active ? 'right-1' : 'left-1'}`} />
                                  </button>
                                </div>
                                <div className="flex w-[138px] flex-col gap-2">
                                  <button type="button" onClick={() => startEdit(reward)} className="h-[42px] rounded-2xl border border-[#dce9e1] bg-white px-4 text-sm font-semibold text-[#55635c] transition hover:border-[#b8d7c6] hover:bg-[#f7fbf8] hover:text-[#111715]">Modifier</button>
                                  <button type="button" onClick={() => deleteReward(reward)} className="h-[42px] rounded-2xl border border-red-100 bg-red-50 px-4 text-sm font-semibold text-red-500 transition hover:border-red-200 hover:bg-red-100 hover:text-red-600">Suppr.</button>
                                </div>
                              </div>
                            </div>
                            <div className="hidden md:flex md:items-center md:justify-between md:gap-4">
                              <div className="min-w-0 flex-1">
                                <h3 className="truncate text-base font-bold leading-snug tracking-[-0.02em] text-[#111715]">{reward.name}</h3>
                                <p className="mt-1 text-xs font-semibold text-[#7a8780]">{reward.active ? 'Active dans la roulette' : 'Désactivée'}</p>
                              </div>
                              <div className="flex shrink-0 items-center gap-3">
                                <div className="flex h-[72px] w-[72px] items-center justify-center rounded-full border border-[#dce9e1] bg-[#edf8f2] text-xl font-bold text-[#24784f] shadow-sm">{reward.probability}%</div>
                                <button type="button" onClick={() => toggleReward(reward)} className={`relative h-[38px] w-[60px] shrink-0 rounded-full border transition ${reward.active ? 'border-[#22b573]/30 bg-[#22b573]' : 'border-red-200 bg-red-100'}`} aria-label={reward.active ? 'Désactiver' : 'Activer'}>
                                  <span className={`absolute top-1/2 h-7 w-7 -translate-y-1/2 rounded-full bg-white shadow-sm transition ${reward.active ? 'right-1' : 'left-1'}`} />
                                </button>
                                <button type="button" onClick={() => startEdit(reward)} className="h-[42px] min-w-[110px] rounded-2xl border border-[#dce9e1] bg-white px-4 text-sm font-semibold text-[#55635c] transition hover:border-[#b8d7c6] hover:bg-[#f7fbf8] hover:text-[#111715]">Modifier</button>
                                <button type="button" onClick={() => deleteReward(reward)} className="h-[42px] min-w-[100px] rounded-2xl border border-red-100 bg-red-50 px-4 text-sm font-semibold text-red-500 transition hover:border-red-200 hover:bg-red-100 hover:text-red-600">Suppr.</button>
                              </div>
                            </div>
                          </>
                        )}
                      </article>
                    )
                  })}
                </div>
              )}
            </div>
          </section>
        </section>
      </div>
    </main>
  )
}

function SmallStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-h-[82px] min-w-0 flex-col items-center justify-center rounded-2xl border border-[#dce9e1] bg-gradient-to-br from-[#f8fcfa] to-[#f0faf4] px-1.5 py-3 text-center shadow-sm sm:min-h-[112px] sm:min-w-[104px] sm:px-4">
      <div className="text-[clamp(1.25rem,6vw,1.65rem)] font-bold tracking-[-0.06em]">{value}</div>
      <div className="mt-1 max-w-full truncate text-[8px] font-bold uppercase tracking-[0.11em] text-[#738078] sm:text-[10px] sm:tracking-[0.14em]">{label}</div>
    </div>
  )
}

function Button({ children, onClick, type = 'button', variant = 'primary', size = 'md', full = false, disabled = false, className = '' }: {
  children: React.ReactNode
  onClick?: () => void
  type?: 'button' | 'submit'
  variant?: 'primary' | 'secondary' | 'danger'
  size?: 'sm' | 'md'
  full?: boolean
  disabled?: boolean
  className?: string
}) {
  const base = 'inline-flex items-center justify-center rounded-2xl font-semibold transition disabled:cursor-not-allowed disabled:opacity-60'
  const sizes = { sm: 'h-[40px] px-3 text-xs', md: 'h-[52px] px-5 text-sm' }
  const variants = {
    primary: 'bg-gradient-to-r from-[#111715] to-[#22322c] text-white shadow-[0_10px_22px_rgba(17,23,21,0.16)] hover:translate-y-[-1px]',
    secondary: 'border border-[#dce9e1] bg-white text-[#55635c] hover:border-[#b8d7c6] hover:bg-[#f7fbf8] hover:text-[#111715]',
    danger: 'border border-red-100 bg-red-50 text-red-500 hover:border-red-200 hover:bg-red-100 hover:text-red-600',
  }
  return (
    <button type={type} onClick={onClick} disabled={disabled} className={`${base} ${sizes[size]} ${variants[variant]} ${full ? 'w-full' : ''} ${className}`}>
      {children}
    </button>
  )
}