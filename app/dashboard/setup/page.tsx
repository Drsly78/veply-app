'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import DashboardHeader from '@/components/DashboardHeader'
import DashboardSidebar from '@/components/DashboardSidebar'

type Establishment = {
  id: string
  owner_id: string
  name: string
  google_maps_url: string | null
  google_rating: number | null
  google_reviews: number | null
  google_place_id: string | null
  created_at?: string
}

export default function SetupPage() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [syncingGoogle, setSyncingGoogle] = useState(false)

  const [establishment, setEstablishment] = useState<Establishment | null>(null)

  const [name, setName] = useState('')
  const [googleMapsUrl, setGoogleMapsUrl] = useState('')
  const [googlePlaceId, setGooglePlaceId] = useState('')

  const [googleRating, setGoogleRating] = useState<number | null>(null)
  const [googleReviews, setGoogleReviews] = useState<number | null>(null)

  const [googleSyncMessage, setGoogleSyncMessage] = useState('')

  const router = useRouter()
  const supabase = createClient()

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function load() {
    setLoading(true)

    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      router.push('/auth')
      return
    }

    const { data: estab, error } = await supabase
      .from('establishments')
      .select('*')
      .eq('owner_id', user.id)
      .maybeSingle()

    if (error) {
      alert(error.message)
      setLoading(false)
      return
    }

    if (estab) {
      const current = estab as Establishment

      setEstablishment(current)
      setName(current.name || '')
      setGoogleMapsUrl(current.google_maps_url || '')
      setGooglePlaceId(current.google_place_id || '')
      setGoogleRating(current.google_rating ?? null)
      setGoogleReviews(current.google_reviews ?? null)
    }

    setLoading(false)
  }

  async function saveEstablishment(e: React.FormEvent) {
    e.preventDefault()

    if (!name.trim()) {
      alert('Le nom de l’établissement est obligatoire.')
      return
    }

    setSaving(true)

    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      router.push('/auth')
      return
    }

    if (establishment) {
      const { error } = await supabase
        .from('establishments')
        .update({
          name: name.trim(),
          google_maps_url: googleMapsUrl.trim() || null,
        })
        .eq('id', establishment.id)

      if (error) {
        alert(error.message)
        setSaving(false)
        return
      }
    } else {
      const { data, error } = await supabase
        .from('establishments')
        .insert({
          owner_id: user.id,
          name: name.trim(),
          google_maps_url: googleMapsUrl.trim() || null,
        })
        .select('*')
        .single()

      if (error) {
        alert(error.message)
        setSaving(false)
        return
      }

      setEstablishment(data as Establishment)
    }

    await load()
    setSaving(false)
  }

  async function syncGoogleData() {
    if (!name.trim()) {
      alert('Renseigne d’abord le nom de l’établissement.')
      return
    }

    if (!establishment) {
      alert('Enregistre d’abord ton établissement avant de synchroniser Google.')
      return
    }

    setSyncingGoogle(true)
    setGoogleSyncMessage('Recherche de votre fiche Google...')

    try {
      const response = await fetch('/api/google-place-sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: name.trim(),
        }),
      })

      const text = await response.text()

      let result: any = null

      try {
        result = text ? JSON.parse(text) : null
      } catch {
        alert('La route Google n’a pas renvoyé une réponse JSON valide. Vérifie le terminal.')
        setGoogleSyncMessage('')
        setSyncingGoogle(false)
        return
      }

      if (!response.ok) {
        setGoogleSyncMessage('')
        alert(result?.error || 'Impossible de récupérer les données Google.')
        setSyncingGoogle(false)
        return
      }

      const placeId = result.place?.id || null
      const rating = result.place?.rating ?? null
      const reviews = result.place?.reviews ?? null

      const googlePlaceChanged =
        Boolean(establishment.google_place_id) &&
        Boolean(placeId) &&
        establishment.google_place_id !== placeId

      if (googlePlaceChanged) {
        const { error: deleteSnapshotsError } = await supabase
          .from('google_snapshots')
          .delete()
          .eq('establishment_id', establishment.id)

        if (deleteSnapshotsError) {
          alert(deleteSnapshotsError.message)
          setGoogleSyncMessage('')
          setSyncingGoogle(false)
          return
        }
      }

      const { error: updateError } = await supabase
        .from('establishments')
        .update({
          google_place_id: placeId,
          google_rating: rating,
          google_reviews: reviews,
        })
        .eq('id', establishment.id)

      if (updateError) {
        alert(updateError.message)
        setGoogleSyncMessage('')
        setSyncingGoogle(false)
        return
      }

      const { error: snapshotError } = await supabase
        .from('google_snapshots')
        .insert({
          establishment_id: establishment.id,
          google_rating: rating,
          google_reviews: reviews,
        })

      if (snapshotError) {
        alert(snapshotError.message)
        setGoogleSyncMessage('')
        setSyncingGoogle(false)
        return
      }

      await load()

      const placeName = result.place?.name || 'Fiche Google trouvée'
      const displayRating = rating ?? '—'
      const displayReviews = reviews ?? '—'

      setGoogleSyncMessage(`${placeName} : ${displayRating}/5 avec ${displayReviews} avis.`)
    } catch (error) {
      alert(
        error instanceof Error
          ? error.message
          : 'Erreur pendant la synchronisation Google.'
      )
      setGoogleSyncMessage('')
    }

    setSyncingGoogle(false)
  }

  const displayName = name.trim() || 'Votre établissement'
  const hasGoogleLink = Boolean(googleMapsUrl.trim())
  const hasPlaceId = Boolean(googlePlaceId.trim())
  const hasGoogleData = googleRating !== null || googleReviews !== null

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

      <DashboardHeader
        businessName={displayName}
        activePage="setup"
      />

      <div className="relative z-10 mx-auto grid max-w-7xl gap-5 px-3 py-4 sm:gap-6 sm:px-6 sm:py-5 lg:grid-cols-[230px_minmax(0,1fr)]">
        <DashboardSidebar activePage="setup" />

        <section className="min-w-0 space-y-5">
          <section className="relative overflow-hidden rounded-[26px] border border-[#dce9e1] bg-white/90 p-4 shadow-[0_18px_50px_rgba(17,23,21,0.05)] backdrop-blur-xl sm:rounded-[32px] sm:p-7">
            <div className="absolute right-[-40px] top-[-50px] h-40 w-40 rounded-full bg-[#93e9ba]/18 blur-3xl" />

            <div className="relative flex min-w-0 flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
              <div className="min-w-0">
                <div className="mb-3 inline-flex rounded-full border border-[#dce9e1] bg-[#f0faf4] px-3 py-1 text-xs font-semibold text-[#2a7a52]">
                  Paramètres établissement
                </div>

                <h1 className="max-w-3xl text-[clamp(2rem,8vw,2.6rem)] font-bold leading-[0.98] tracking-[-0.055em]">
                  Configurez les informations de votre établissement.
                </h1>

                <p className="mt-3 max-w-2xl text-sm font-medium leading-6 text-[#647268]">
                  Ces données alimentent votre dashboard, votre page QR et le suivi de votre fiche Google.
                </p>
              </div>

              <button
                onClick={() => router.push('/dashboard')}
                className="h-[48px] w-full rounded-2xl border border-[#dce9e1] bg-white px-5 text-sm font-bold text-[#55635c] shadow-sm transition hover:border-[#b8d7c6] hover:bg-[#f7fbf8] hover:text-[#111715] sm:w-auto"
              >
                Retour dashboard
              </button>
            </div>
          </section>

          <section className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
            <form
              onSubmit={saveEstablishment}
              className="min-w-0 rounded-[26px] border border-[#dce9e1] bg-white/92 p-4 shadow-[0_18px_50px_rgba(17,23,21,0.05)] sm:rounded-[30px] sm:p-6"
            >
              <div className="mb-6">
                <h2 className="text-lg font-bold tracking-[-0.03em]">
                  Informations principales
                </h2>
                <p className="mt-1 text-sm font-medium text-[#647268]">
                  Modifiez les informations utilisées par vos pages et vos statistiques.
                </p>
              </div>

              <div className="space-y-5">
                <div>
                  <label className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#738078]">
                    Nom de l’établissement
                  </label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    placeholder="Ex : Restaurant du centre"
                    className="h-[54px] w-full min-w-0 rounded-2xl border border-[#dce9e1] bg-[#f7fbf8] px-4 text-sm font-medium outline-none transition placeholder:text-black/30 focus:border-[#9dceb4] focus:bg-white focus:ring-4 focus:ring-[#22b573]/10"
                  />
                  <p className="mt-2 text-xs font-medium leading-5 text-[#738078]">
                    Pour une meilleure détection Google, ajoutez la ville si plusieurs établissements ont un nom proche.
                  </p>
                </div>

                <div>
                  <label className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#738078]">
                    Lien Google Maps / avis
                  </label>
                  <input
                    value={googleMapsUrl}
                    onChange={(e) => setGoogleMapsUrl(e.target.value)}
                    placeholder="https://g.page/r/.../review"
                    className="h-[54px] w-full min-w-0 rounded-2xl border border-[#dce9e1] bg-[#f7fbf8] px-4 text-sm font-medium outline-none transition placeholder:text-black/30 focus:border-[#9dceb4] focus:bg-white focus:ring-4 focus:ring-[#22b573]/10"
                  />
                  <p className="mt-2 text-xs font-medium leading-5 text-[#738078]">
                    Ce lien sera utilisé quand un client clique sur le bouton Google après la roulette.
                  </p>
                </div>

                <div className="rounded-[24px] border border-[#dce9e1] bg-[#f8fcfa] p-4">
                  <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div>
                      <h3 className="text-sm font-bold">Données Google automatiques</h3>
                      <p className="mt-1 text-xs font-medium leading-5 text-[#738078]">
                        Récupère automatiquement la note et le nombre d’avis depuis Google.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={syncGoogleData}
                      disabled={syncingGoogle || saving}
                      className="h-[44px] w-full rounded-2xl bg-white px-4 text-xs font-bold text-[#111715] shadow-sm ring-1 ring-[#dce9e1] transition hover:bg-[#f1faf5] disabled:cursor-not-allowed disabled:opacity-60 md:w-auto"
                    >
                      {syncingGoogle ? 'Actualisation...' : 'Actualiser Google'}
                    </button>
                  </div>

                  {googleSyncMessage && (
                    <div className="mt-3 rounded-2xl border border-[#cce8d6] bg-[#f2fbf6] px-4 py-3 text-sm font-semibold text-[#21734c]">
                      {googleSyncMessage}
                    </div>
                  )}

                  {hasPlaceId && (
                    <div className="mt-3 rounded-2xl border border-[#dce9e1] bg-white px-4 py-3">
                      <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#738078]">
                        Place ID détecté
                      </div>
                      <div className="mt-1 break-all text-xs font-semibold text-[#5f6b64]">
                        {googlePlaceId}
                      </div>
                    </div>
                  )}

                  {hasGoogleData && (
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <div className="rounded-2xl border border-[#dce9e1] bg-white p-3 text-center">
                        <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#738078]">
                          Note
                        </div>
                        <div className="mt-1 text-xl font-bold tracking-[-0.05em]">
                          {googleRating !== null ? `${String(googleRating).replace('.', ',')}/5` : '—'}
                        </div>
                      </div>

                      <div className="rounded-2xl border border-[#dce9e1] bg-white p-3 text-center">
                        <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#738078]">
                          Avis
                        </div>
                        <div className="mt-1 text-xl font-bold tracking-[-0.05em]">
                          {googleReviews !== null ? googleReviews : '—'}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="h-[54px] w-full rounded-2xl bg-gradient-to-r from-[#111715] to-[#22322c] px-5 text-sm font-bold text-white shadow-[0_14px_28px_rgba(17,23,21,0.16)] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? 'Enregistrement...' : 'Enregistrer les modifications'}
                </button>
              </div>
            </form>

            <aside className="min-w-0 space-y-5">
              <div className="rounded-[26px] border border-[#dce9e1] bg-[#111715] p-5 text-white shadow-[0_18px_50px_rgba(17,23,21,0.12)] sm:rounded-[30px] sm:p-6">
                <div className="text-xs font-bold uppercase tracking-[0.14em] text-white/45">
                  Aperçu public
                </div>

                <h2 className="mt-4 break-words text-2xl font-bold leading-tight tracking-[-0.05em]">
                  {displayName}
                </h2>

                <p className="mt-3 text-sm font-medium leading-6 text-white/60">
                  Ce nom sera affiché sur la page publique de la roulette.
                </p>
              </div>

              <div className="rounded-[26px] border border-[#dce9e1] bg-white/92 p-5 shadow-[0_18px_50px_rgba(17,23,21,0.05)] sm:rounded-[30px] sm:p-6">
                <div className="mb-4">
                  <h2 className="text-lg font-bold tracking-[-0.03em]">
                    État Google
                  </h2>
                  <p className="mt-1 text-sm font-medium text-[#647268]">
                    Vérifiez que votre lien et vos données Google sont bien configurés.
                  </p>
                </div>

                <div
                  className={`rounded-[24px] border p-4 ${
                    hasGoogleLink
                      ? 'border-[#cce8d6] bg-[#f2fbf6]'
                      : 'border-amber-200 bg-amber-50'
                  }`}
                >
                  <div
                    className={`text-sm font-bold ${
                      hasGoogleLink ? 'text-[#21734c]' : 'text-amber-700'
                    }`}
                  >
                    {hasGoogleLink ? 'Lien Google configuré' : 'Lien Google manquant'}
                  </div>

                  <p
                    className={`mt-1 text-sm font-medium leading-6 ${
                      hasGoogleLink ? 'text-[#5f6f66]' : 'text-amber-700'
                    }`}
                  >
                    {hasGoogleLink
                      ? 'Les clients pourront être redirigés vers votre fiche Google.'
                      : 'Ajoutez le lien pour mesurer les clics vers Google.'}
                  </p>
                </div>

                <div
                  className={`mt-3 rounded-[24px] border p-4 ${
                    hasPlaceId
                      ? 'border-[#cce8d6] bg-[#f2fbf6]'
                      : 'border-[#dce9e1] bg-[#f8fcfa]'
                  }`}
                >
                  <div
                    className={`text-sm font-bold ${
                      hasPlaceId ? 'text-[#21734c]' : 'text-[#5f6b64]'
                    }`}
                  >
                    {hasPlaceId ? 'Fiche Google détectée' : 'Fiche Google non synchronisée'}
                  </div>

                  <p className="mt-1 text-sm font-medium leading-6 text-[#5f6f66]">
                    {hasPlaceId
                      ? 'La note et le nombre d’avis peuvent être suivis dans le temps.'
                      : 'Cliquez sur Actualiser Google pour trouver la fiche et enregistrer un premier relevé.'}
                  </p>
                </div>
              </div>
            </aside>
          </section>
        </section>
      </div>
    </main>
  )
}