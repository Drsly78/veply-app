'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useParams } from 'next/navigation'

type Employee = {
  id: string
  establishment_id: string
  name: string
  slug: string
  post_spin_title: string | null
  post_spin_message: string | null
  post_spin_button_text: string | null
  post_spin_image_url: string | null
}

type Establishment = {
  id: string
  name: string
  public_display_name: string | null
  google_maps_url: string | null
}

type Reward = {
  id: string
  establishment_id: string
  name: string
  probability: number
  active: boolean
}

type Scan = {
  id: string
  employee_id: string | null
  establishment_id: string
  reward_won: string | null
  review_clicked: boolean
  created_at: string
}

type VisualSegment = {
  reward: Reward
  index: number
  startAngle: number
  endAngle: number
  midAngle: number
  color: string
}

const DEFAULT_TITLE = 'Merci pour votre visite'
const DEFAULT_MESSAGE = 'Votre récompense est prête. Vous pouvez ensuite partager votre expérience sur Google.'
const DEFAULT_BUTTON = 'Laisser un avis Google'

const WHEEL_COLORS = [
  '#f58d8d', '#f5dc7d', '#9be7b0', '#8fd7ef',
  '#c7a6ef', '#f3a6d7', '#a7e5c1', '#f7b6d2',
]

const WHEEL_SIZE = 300
const WHEEL_CENTER = WHEEL_SIZE / 2
const WHEEL_RADIUS = 145
const LABEL_RADIUS = 90

function polarToCartesian(centerX: number, centerY: number, radius: number, angleInDegrees: number) {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180
  return {
    x: centerX + radius * Math.cos(angleInRadians),
    y: centerY + radius * Math.sin(angleInRadians),
  }
}

function createSegmentPath(startAngle: number, endAngle: number) {
  const start = polarToCartesian(WHEEL_CENTER, WHEEL_CENTER, WHEEL_RADIUS, endAngle)
  const end = polarToCartesian(WHEEL_CENTER, WHEEL_CENTER, WHEEL_RADIUS, startAngle)
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1'
  return [
    `M ${WHEEL_CENTER} ${WHEEL_CENTER}`,
    `L ${start.x} ${start.y}`,
    `A ${WHEEL_RADIUS} ${WHEEL_RADIUS} 0 ${largeArcFlag} 0 ${end.x} ${end.y}`,
    'Z',
  ].join(' ')
}

export default function PublicQrPage() {
  const params = useParams()
  const slug = String(params.slug || '')
  const supabase = createClient()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [spinning, setSpinning] = useState(false)
  const [finished, setFinished] = useState(false)

  const [employee, setEmployee] = useState<Employee | null>(null)
  const [establishment, setEstablishment] = useState<Establishment | null>(null)
  const [rewards, setRewards] = useState<Reward[]>([])
  const [scan, setScan] = useState<Scan | null>(null)
  const [wonReward, setWonReward] = useState<Reward | null>(null)
  const [wheelRotation, setWheelRotation] = useState(0)

  const scanCreatedRef = useRef(false)

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug])

  async function load() {
    setLoading(true)
    setError('')
    setFinished(false)
    setSpinning(false)
    setWonReward(null)
    setWheelRotation(0)
    scanCreatedRef.current = false

    if (!slug) {
      setError('QR code invalide.')
      setLoading(false)
      return
    }

    const { data: employeeRow, error: employeeError } = await supabase
      .from('employees')
      .select('*')
      .eq('slug', slug)
      .maybeSingle()

    if (employeeError) { setError(employeeError.message); setLoading(false); return }
    if (!employeeRow) { setError('Ce QR code est introuvable.'); setLoading(false); return }

    const currentEmployee = employeeRow as Employee
    setEmployee(currentEmployee)

    const [{ data: establishmentRow }, { data: rewardsRows }] = await Promise.all([
      supabase.from('establishments').select('*').eq('id', currentEmployee.establishment_id).maybeSingle(),
      supabase.from('rewards').select('*').eq('establishment_id', currentEmployee.establishment_id).eq('active', true),
    ])

    if (!establishmentRow) { setError('Établissement introuvable.'); setLoading(false); return }

    setEstablishment(establishmentRow as Establishment)
    setRewards((rewardsRows || []) as Reward[])

    if (!scanCreatedRef.current) {
      scanCreatedRef.current = true
      const { data: scanRow } = await supabase
        .from('scans')
        .insert({
          employee_id: currentEmployee.id,
          establishment_id: currentEmployee.establishment_id,
          reward_won: null,
          review_clicked: false,
        })
        .select('*')
        .single()

      if (scanRow) setScan(scanRow as Scan)
    }

    setLoading(false)
  }

  const rouletteReady = rewards.length > 0

  const displayBusinessName =
    establishment?.public_display_name?.trim() ||
    establishment?.name?.trim() ||
    'Votre établissement'

  const segments = useMemo<VisualSegment[]>(() => {
    if (rewards.length === 0) return []
    const anglePerSegment = 360 / rewards.length
    return rewards.map((reward, index) => {
      const startAngle = index * anglePerSegment
      const endAngle = startAngle + anglePerSegment
      const midAngle = startAngle + anglePerSegment / 2
      return { reward, index, startAngle, endAngle, midAngle, color: WHEEL_COLORS[index % WHEEL_COLORS.length] }
    })
  }, [rewards])

  function pickWeightedReward() {
    if (rewards.length === 0) return null
    const total = rewards.reduce((sum, r) => sum + Number(r.probability || 0), 0)
    if (total <= 0) return rewards[Math.floor(Math.random() * rewards.length)] || null
    const random = Math.random() * total
    let cumulative = 0
    for (const reward of rewards) {
      cumulative += Number(reward.probability || 0)
      if (random <= cumulative) return reward
    }
    return rewards[rewards.length - 1] || null
  }

  async function spinWheel() {
    if (!rouletteReady || spinning || finished) return
    const selectedReward = pickWeightedReward()
    if (!selectedReward) return
    const selectedSegment = segments.find((s) => s.reward.id === selectedReward.id)
    if (!selectedSegment) return

    setSpinning(true)
    const currentNormalized = ((wheelRotation % 360) + 360) % 360
    const targetNormalized = (360 - selectedSegment.midAngle) % 360
    const delta = (targetNormalized - currentNormalized + 360) % 360
    const finalRotation = wheelRotation + 2160 + delta
    setWheelRotation(finalRotation)

    setTimeout(async () => {
      setWonReward(selectedReward)
      setFinished(true)
      setSpinning(false)
      if (scan) {
        await supabase.from('scans').update({ reward_won: selectedReward.name }).eq('id', scan.id)
        setScan({ ...scan, reward_won: selectedReward.name })
      }
    }, 4200)
  }

  async function clickGoogle() {
    if (scan) {
      await supabase.from('scans').update({ review_clicked: true }).eq('id', scan.id)
    }
    if (establishment?.google_maps_url) {
      window.location.href = establishment.google_maps_url
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f6f7f5] px-4">
        <div className="flex items-center gap-3 rounded-full bg-white px-5 py-3 shadow-sm">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#111715] border-t-transparent" />
          <span className="text-sm font-medium text-[#66736b]">Chargement...</span>
        </div>
      </main>
    )
  }

  if (error || !employee || !establishment) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f6f7f5] px-4">
        <div className="w-full max-w-md rounded-[32px] bg-white p-6 text-center shadow-[0_20px_60px_rgba(17,23,21,0.08)]">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-500">!</div>
          <h1 className="text-2xl font-bold text-[#111715]">QR indisponible</h1>
          <p className="mt-3 text-sm font-medium leading-6 text-[#66736b]">{error || 'Impossible de charger cette page.'}</p>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#f6f7f5] px-4 py-5 text-[#111715] sm:px-6">
      <section className="mx-auto max-w-2xl">
        <div className="rounded-[34px] border border-[#dbe6df] bg-white p-5 shadow-[0_24px_70px_rgba(17,23,21,0.06)] sm:p-7">
          <div className="relative mb-6 text-center">
            <div className="absolute right-0 top-0 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#111715] to-[#25352e] text-sm font-bold text-white shadow-[0_12px_30px_rgba(17,23,21,0.16)]">
              ✓
            </div>
            <div className="inline-flex rounded-full border border-[#dce9e1] bg-[#eef8f1] px-3 py-1 text-xs font-semibold text-[#2d7b53]">
              Veply
            </div>
            <h1 className="mx-auto mt-4 max-w-xl text-center text-3xl font-bold leading-[0.98] tracking-[-0.05em] text-[#111715] sm:text-5xl">
              {displayBusinessName}
            </h1>
          </div>

          {!finished ? (
            <div className="rounded-[30px] border border-[#dce9e1] bg-[#f7fbf8] p-4 text-center sm:p-6">
              <div className="relative mx-auto mb-8 flex h-[320px] w-[320px] items-center justify-center sm:h-[430px] sm:w-[430px]">
                <div className="absolute left-1/2 top-[2px] z-40 h-7 w-8 -translate-x-1/2 bg-[#111715] shadow-[0_4px_10px_rgba(0,0,0,0.22)] [clip-path:polygon(0_0,100%_0,50%_100%)]" />

                <div className="relative h-[300px] w-[300px] rounded-full border-[10px] border-white shadow-[0_20px_50px_rgba(17,23,21,0.16)] sm:h-[400px] sm:w-[400px] sm:border-[12px]">
                  <svg
                    viewBox={`0 0 ${WHEEL_SIZE} ${WHEEL_SIZE}`}
                    className="absolute inset-0 h-full w-full overflow-visible rounded-full"
                    style={{
                      transform: `rotate(${wheelRotation}deg)`,
                      transition: spinning ? 'transform 4.2s cubic-bezier(0.18, 0.88, 0.2, 1)' : 'none',
                    }}
                  >
                    {segments.map((segment) => (
                      <path
                        key={segment.reward.id}
                        d={createSegmentPath(segment.startAngle, segment.endAngle)}
                        fill={segment.color}
                        stroke="rgba(255,255,255,0.55)"
                        strokeWidth="1"
                      />
                    ))}
                    <circle cx={WHEEL_CENTER} cy={WHEEL_CENTER} r="132" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="1" />
                  </svg>

                  {segments.map((segment) => (
                    <div
                      key={segment.reward.id}
                      className="pointer-events-none absolute left-1/2 top-1/2 z-20 flex w-[86px] items-center justify-center text-center sm:w-[112px]"
                      style={{
                        transform: `rotate(${segment.midAngle + wheelRotation}deg) translateY(-${LABEL_RADIUS}px) rotate(-${segment.midAngle + wheelRotation}deg) translate(-50%, -50%)`,
                        transition: spinning ? 'transform 4.2s cubic-bezier(0.18, 0.88, 0.2, 1)' : 'none',
                      }}
                    >
                      <span className="line-clamp-2 text-[10px] font-bold leading-[1.1] text-[#23352d] sm:text-[12px]">
                        {segment.reward.name}
                      </span>
                    </div>
                  ))}

                  <div className="absolute left-1/2 top-1/2 z-30 flex h-[92px] w-[92px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[8px] border-white bg-[#f9fffc] shadow-[0_10px_20px_rgba(17,23,21,0.12)] sm:h-[116px] sm:w-[116px] sm:border-[10px]">
                    <button
                      onClick={spinWheel}
                      disabled={spinning || !rouletteReady}
                      className="flex h-[68px] w-[68px] items-center justify-center rounded-full bg-[#b5ecf4] text-sm font-bold tracking-[0.08em] text-[#46545a] transition hover:scale-[1.03] disabled:cursor-not-allowed disabled:opacity-60 sm:h-[84px] sm:w-[84px]"
                    >
                      START
                    </button>
                  </div>
                </div>
              </div>

              <h2 className="text-2xl font-bold tracking-[-0.04em] text-[#111715] sm:text-3xl">Tentez votre chance</h2>
              <p className="mx-auto mt-3 max-w-md text-sm font-medium leading-6 text-[#6b776f] sm:text-base">
                Lancez la roulette pour découvrir votre récompense.
              </p>

              {!rouletteReady && (
                <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-700">
                  La roulette n'est pas encore configurée.
                </div>
              )}

              <button
                onClick={spinWheel}
                disabled={spinning || !rouletteReady}
                className="mt-8 h-[56px] w-full rounded-2xl bg-gradient-to-r from-[#111715] to-[#22322c] px-5 text-base font-semibold text-white shadow-[0_14px_28px_rgba(17,23,21,0.16)] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {spinning ? 'La roulette tourne...' : 'Lancer la roulette'}
              </button>
            </div>
          ) : (
            <div className="rounded-[30px] border border-[#dce9e1] bg-[#f7fbf8] p-5 text-center sm:p-6">
              {employee.post_spin_image_url && (
                <div className="mb-5 overflow-hidden rounded-[24px] border border-[#dce9e1] bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={employee.post_spin_image_url} alt="" className="h-52 w-full object-cover" />
                </div>
              )}

              <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#eef8f1] text-2xl">🎉</div>

              <h2 className="text-2xl font-bold tracking-[-0.04em] text-[#111715] sm:text-3xl">
                {employee.post_spin_title || DEFAULT_TITLE}
              </h2>

              {wonReward && (
                <div className="mt-5 rounded-[24px] border border-[#d7e7dd] bg-white p-5 shadow-sm">
                  <div className="text-xs font-bold uppercase tracking-[0.14em] text-[#738078]">Récompense gagnée</div>
                  <div className="mt-2 text-2xl font-bold tracking-[-0.04em] text-[#1f6f49]">{wonReward.name}</div>
                </div>
              )}

              <p className="mx-auto mt-5 max-w-md text-sm font-medium leading-6 text-[#6b776f] sm:text-base">
                {employee.post_spin_message || DEFAULT_MESSAGE}
              </p>

              {establishment.google_maps_url ? (
                <button
                  onClick={clickGoogle}
                  className="mt-7 h-[56px] w-full rounded-2xl bg-gradient-to-r from-[#111715] to-[#22322c] px-5 text-base font-semibold text-white shadow-[0_14px_28px_rgba(17,23,21,0.16)] transition hover:-translate-y-0.5"
                >
                  {employee.post_spin_button_text || DEFAULT_BUTTON}
                </button>
              ) : (
                <div className="mt-7 rounded-2xl border border-[#dce9e1] bg-white px-4 py-3 text-sm font-medium text-[#6b776f]">
                  Le lien Google Maps n'est pas encore configuré.
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </main>
  )
}