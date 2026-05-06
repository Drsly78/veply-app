'use client'

import { useEffect, useMemo, useState } from 'react'
import { QRCodeCanvas } from 'qrcode.react'
import { createClient } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import DashboardHeader from '@/components/DashboardHeader'
import DashboardSidebar from '@/components/DashboardSidebar'
import { usePlan } from '@/lib/usePlan'

type Establishment = {
  id: string
  name: string
  public_display_name?: string | null
}

type Employee = {
  id: string
  establishment_id: string
  name: string
  slug: string
  post_spin_title: string | null
  post_spin_message: string | null
  post_spin_button_text: string | null
  post_spin_image_url: string | null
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

type EmployeeStats = {
  scans: number
  googleClicks: number
  lastScan: string | null
}

const DEFAULT_TITLE = 'Merci pour votre visite 🎁'
const DEFAULT_MESSAGE =
  'Votre récompense est prête. Vous pouvez aussi partager votre expérience sur Google.'
const DEFAULT_BUTTON = 'Partager mon expérience'

export default function EmployeesPage() {
  const [loading, setLoading] = useState(true)
  const [establishment, setEstablishment] = useState<Establishment | null>(null)
  const [employees, setEmployees] = useState<Employee[]>([])
  const [scans, setScans] = useState<Scan[]>([])
  const [name, setName] = useState('')
  const [adding, setAdding] = useState(false)
  const [selectedQrEmployee, setSelectedQrEmployee] = useState<Employee | null>(null)
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null)
  const [editTitle, setEditTitle] = useState(DEFAULT_TITLE)
  const [editMessage, setEditMessage] = useState(DEFAULT_MESSAGE)
  const [editButtonText, setEditButtonText] = useState(DEFAULT_BUTTON)
  const [editImageUrl, setEditImageUrl] = useState('')
  const [savingMessage, setSavingMessage] = useState(false)
  const [uploadingImage, setUploadingImage] = useState(false)

  const router = useRouter()
  const supabase = createClient()
  const { plan, limits } = usePlan()

  const baseUrl = typeof window !== 'undefined' ? window.location.origin : ''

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

    setEstablishment(estab as Establishment)

    const [{ data: employeeRows }, { data: scanRows }] = await Promise.all([
      supabase.from('employees').select('*').eq('establishment_id', estab.id).order('created_at', { ascending: false }),
      supabase.from('scans').select('*').eq('establishment_id', estab.id).order('created_at', { ascending: false }),
    ])

    setEmployees((employeeRows || []) as Employee[])
    setScans((scanRows || []) as Scan[])
    setLoading(false)
  }

  const employeeStats = useMemo(() => {
    const stats: Record<string, EmployeeStats> = {}
    employees.forEach((employee) => {
      stats[employee.id] = { scans: 0, googleClicks: 0, lastScan: null }
    })
    scans.forEach((scan) => {
      if (!scan.employee_id || !stats[scan.employee_id]) return
      stats[scan.employee_id].scans += 1
      if (scan.review_clicked) stats[scan.employee_id].googleClicks += 1
      if (!stats[scan.employee_id].lastScan || new Date(scan.created_at) > new Date(stats[scan.employee_id].lastScan as string)) {
        stats[scan.employee_id].lastScan = scan.created_at
      }
    })
    return stats
  }, [employees, scans])

  const totalScans = scans.length
  const totalGoogleClicks = scans.filter((scan) => scan.review_clicked).length

  const displayBusinessName =
    establishment?.public_display_name?.trim() ||
    establishment?.name?.trim() ||
    'Votre établissement'

  const atEmployeeLimit = limits.maxEmployees !== Infinity && employees.length >= limits.maxEmployees

  function slugify(value: string) {
    return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
  }

  function initials(value: string) {
    return value.split(' ').filter(Boolean).map((part) => part[0]).join('').toUpperCase().slice(0, 2)
  }

  function employeeUrl(employee: Employee) {
    return `${baseUrl}/r/${employee.slug}`
  }

  function formatDate(date: string | null) {
    if (!date) return 'Aucun scan'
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

  async function addEmployee(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim() || !establishment) return

    if (atEmployeeLimit) {
      alert(`Votre plan Starter est limité à ${limits.maxEmployees} employés. Passez au plan Pro pour en ajouter plus.`)
      return
    }

    setAdding(true)
    const cleanSlug = slugify(name)
    const { error } = await supabase.from('employees').insert({
      establishment_id: establishment.id,
      name: name.trim(),
      slug: `${cleanSlug}-${Date.now()}`,
      post_spin_title: DEFAULT_TITLE,
      post_spin_message: DEFAULT_MESSAGE,
      post_spin_button_text: DEFAULT_BUTTON,
    })

    if (error) { alert(error.message); setAdding(false); return }
    setName('')
    await load()
    setAdding(false)
  }

  async function deleteEmployee(employee: Employee) {
    const confirmed = window.confirm(`Supprimer ${employee.name} et son QR code ?`)
    if (!confirmed) return
    const { error } = await supabase.from('employees').delete().eq('id', employee.id)
    if (error) { alert(error.message); return }
    await load()
  }

  function downloadQr(employee: Employee, large = false) {
    const id = large ? `qr-large-${employee.id}` : `qr-${employee.id}`
    const canvas = document.getElementById(id) as HTMLCanvasElement | null
    if (!canvas) return
    const link = document.createElement('a')
    link.href = canvas.toDataURL('image/png')
    link.download = `qr-${slugify(employee.name)}.png`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  function openEdit(employee: Employee) {
    setEditingEmployee(employee)
    setEditTitle(employee.post_spin_title || DEFAULT_TITLE)
    setEditMessage(employee.post_spin_message || DEFAULT_MESSAGE)
    setEditButtonText(employee.post_spin_button_text || DEFAULT_BUTTON)
    setEditImageUrl(employee.post_spin_image_url || '')
  }

  async function uploadImage(file: File) {
    if (!editingEmployee || !establishment) return
    setUploadingImage(true)
    const extension = file.name.split('.').pop()
    const cleanName = slugify(editingEmployee.name)
    const filePath = `${establishment.id}/${editingEmployee.id}-${cleanName}-${Date.now()}.${extension}`
    const { error } = await supabase.storage.from('employee-post-spin-images').upload(filePath, file, { cacheControl: '3600', upsert: true })
    if (error) { alert(error.message); setUploadingImage(false); return }
    const { data } = supabase.storage.from('employee-post-spin-images').getPublicUrl(filePath)
    setEditImageUrl(data.publicUrl)
    setUploadingImage(false)
  }

  async function saveMessage(e: React.FormEvent) {
    e.preventDefault()
    if (!editingEmployee) return
    setSavingMessage(true)
    const { error } = await supabase.from('employees').update({
      post_spin_title: editTitle.trim(),
      post_spin_message: editMessage.trim(),
      post_spin_button_text: editButtonText.trim(),
      post_spin_image_url: editImageUrl || null,
    }).eq('id', editingEmployee.id)
    if (error) { alert(error.message); setSavingMessage(false); return }
    await load()
    setSavingMessage(false)
    setEditingEmployee(null)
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

      <DashboardHeader businessName={displayBusinessName} activePage="employees" />

      <div className="relative z-10 mx-auto grid max-w-7xl gap-5 px-3 py-4 sm:gap-6 sm:px-6 sm:py-5 lg:grid-cols-[230px_minmax(0,1fr)]">
        <DashboardSidebar activePage="employees" />

        <section className="min-w-0 space-y-5">

          {/* Banner plan Starter */}
          {plan === 'starter' && (
            <div className="rounded-[24px] border border-amber-200 bg-amber-50 px-5 py-4 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-bold text-amber-800">Plan Starter</div>
                <p className="mt-0.5 text-xs font-medium text-amber-700">
                  {employees.length}/{limits.maxEmployees} employés utilisés. Passez au plan Pro pour des employés illimités.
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
                  Employés & QR codes
                </div>
                <h1 className="max-w-2xl text-[clamp(2rem,8vw,2.6rem)] font-bold leading-[0.98] tracking-[-0.055em]">
                  Gérez les QR codes de votre équipe.
                </h1>
                <p className="mt-3 max-w-2xl text-sm font-medium leading-6 text-[#647268]">
                  Chaque employé dispose d'un QR code téléchargeable et d'un message affiché après la roulette.
                </p>
              </div>
              <div className="grid w-full min-w-0 grid-cols-3 gap-2 sm:w-auto sm:min-w-[330px] sm:gap-3">
                <SmallStat label="Employés" value={String(employees.length)} />
                <SmallStat label="Scans" value={String(totalScans)} />
                <SmallStat label="Google" value={String(totalGoogleClicks)} />
              </div>
            </div>
          </section>

          <section className="grid min-w-0 gap-5 2xl:grid-cols-[340px_minmax(0,1fr)]">
            <div className="min-w-0">
              <div className="rounded-[26px] border border-[#dce9e1] bg-white/92 p-4 shadow-[0_18px_50px_rgba(17,23,21,0.05)] sm:rounded-[30px] sm:p-6">
                <h2 className="text-lg font-bold tracking-[-0.03em]">Ajouter un employé</h2>
                <p className="mt-2 text-sm font-medium leading-6 text-[#647268]">
                  Entrez le nom de l'employé. Son QR code sera généré automatiquement.
                </p>

                {atEmployeeLimit ? (
                  <div className="mt-5 rounded-[22px] border border-amber-200 bg-amber-50 p-4 text-center">
                    <div className="text-sm font-bold text-amber-800">Limite atteinte</div>
                    <p className="mt-1 text-xs font-medium text-amber-700">
                      Le plan Starter est limité à {limits.maxEmployees} employés.
                    </p>
                    <button className="mt-3 rounded-2xl bg-amber-500 px-4 py-2 text-xs font-bold text-white hover:bg-amber-600 transition">
                      Passer au plan Pro →
                    </button>
                  </div>
                ) : (
                  <form onSubmit={addEmployee} className="mt-5 space-y-4">
                    <div>
                      <label className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#738078]">
                        Nom de l'employé
                      </label>
                      <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                        placeholder="Ex : Sarah"
                        className="h-[52px] w-full min-w-0 rounded-2xl border border-[#dce9e1] bg-[#f7fbf8] px-4 text-sm font-medium outline-none transition placeholder:text-black/30 focus:border-[#9dceb4] focus:bg-white focus:ring-4 focus:ring-[#22b573]/10"
                      />
                    </div>
                    <Button type="submit" full disabled={adding}>
                      {adding ? 'Création...' : '+ Ajouter l\'employé'}
                    </Button>
                  </form>
                )}
              </div>
            </div>

            <div className="min-w-0 rounded-[26px] border border-[#dce9e1] bg-white/92 p-4 shadow-[0_18px_50px_rgba(17,23,21,0.05)] sm:rounded-[30px] sm:p-6">
              <div className="mb-5">
                <h2 className="text-lg font-bold tracking-[-0.03em]">Équipe</h2>
                <p className="mt-1 text-sm font-medium text-[#647268]">
                  {employees.length === 0
                    ? 'Aucun employé configuré.'
                    : `${employees.length} employé${employees.length > 1 ? 's' : ''} configuré${employees.length > 1 ? 's' : ''}.`}
                </p>
              </div>

              {employees.length === 0 ? (
                <div className="rounded-[24px] border border-dashed border-[#d8e5dd] bg-gradient-to-br from-[#fbfcfb] to-[#f5faf7] px-5 py-12 text-center">
                  <div className="text-sm font-semibold text-[#4b5952]">Aucun employé pour le moment.</div>
                  <div className="mt-1 text-sm font-medium text-[#7a8780]">Ajoutez votre premier employé pour générer son QR code.</div>
                </div>
              ) : (
                <div className="space-y-4">
                  {employees.map((employee) => {
                    const stats = employeeStats[employee.id] || { scans: 0, googleClicks: 0, lastScan: null }
                    return (
                      <article key={employee.id} className="min-w-0 overflow-hidden rounded-[24px] border border-[#dce9e1] bg-white p-4 shadow-[0_14px_34px_rgba(17,23,21,0.04)]">
                        <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_150px]">
                          <div className="min-w-0">
                            <div className="flex items-start gap-3">
                              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#dce9e1] bg-gradient-to-br from-[#edf8f2] to-[#f8fcfa] text-sm font-bold text-[#24784f]">
                                {initials(employee.name)}
                              </div>
                              <div className="min-w-0">
                                <h3 className="truncate text-base font-bold tracking-[-0.02em]">{employee.name}</h3>
                                <p className="mt-1 truncate text-xs font-semibold text-[#7a8780]">QR individuel actif</p>
                              </div>
                            </div>
                            <div className="mt-4 grid gap-2 sm:grid-cols-3">
                              <Metric label="Scans" value={String(stats.scans)} />
                              <Metric label="Clics Google" value={String(stats.googleClicks)} />
                              <Metric label="Dernier scan" value={formatDate(stats.lastScan)} small />
                            </div>
                            <div className="mt-4 grid gap-2 sm:grid-cols-2">
                              <Button size="sm" full onClick={() => openEdit(employee)}>Modifier message</Button>
                              <Button size="sm" variant="danger" full onClick={() => deleteEmployee(employee)}>Supprimer</Button>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedQrEmployee(employee)}
                            className="flex min-h-[150px] flex-col items-center justify-center rounded-[24px] border border-[#dce9e1] bg-gradient-to-br from-[#fbfdfb] to-[#f4faf6] p-4 transition hover:border-[#a9d9bd] hover:shadow-[0_12px_30px_rgba(17,23,21,0.06)]"
                          >
                            <QRCodeCanvas id={`qr-${employee.id}`} value={employeeUrl(employee)} size={108} bgColor="#ffffff" fgColor="#111715" level="H" includeMargin />
                            <span className="mt-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#738078]">Ouvrir QR</span>
                          </button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </div>
          </section>
        </section>
      </div>

      {selectedQrEmployee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 backdrop-blur-sm sm:p-4">
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-[26px] bg-white p-5 shadow-2xl sm:rounded-[30px] sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-xl font-bold tracking-[-0.03em]">QR code de {selectedQrEmployee.name}</h2>
                <p className="mt-1 break-all text-sm font-medium text-[#647268]">{employeeUrl(selectedQrEmployee)}</p>
              </div>
              <button onClick={() => setSelectedQrEmployee(null)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f4f8f5] text-xl">×</button>
            </div>
            <div className="flex justify-center rounded-[24px] border border-[#dce9e1] bg-[#f7fbf8] p-4 sm:p-6">
              <QRCodeCanvas id={`qr-large-${selectedQrEmployee.id}`} value={employeeUrl(selectedQrEmployee)} size={240} bgColor="#ffffff" fgColor="#111715" level="H" includeMargin />
            </div>
            <Button full onClick={() => downloadQr(selectedQrEmployee, true)} className="mt-5">Télécharger en PNG</Button>
          </div>
        </div>
      )}

      {editingEmployee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 backdrop-blur-sm sm:p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-[26px] bg-white p-5 shadow-2xl sm:rounded-[30px] sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="mb-2 inline-flex rounded-full border border-[#dce9e1] bg-[#f0faf4] px-3 py-1 text-xs font-semibold text-[#2a7a52]">Message post-roulette</div>
                <h2 className="text-2xl font-bold tracking-[-0.04em]">{editingEmployee.name}</h2>
              </div>
              <button onClick={() => setEditingEmployee(null)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f4f8f5] text-xl">×</button>
            </div>
            <form onSubmit={saveMessage} className="space-y-4">
              <div>
                <label className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#738078]">Titre affiché</label>
                <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="h-[52px] w-full min-w-0 rounded-2xl border border-[#dce9e1] bg-[#f7fbf8] px-4 text-sm font-medium outline-none transition focus:border-[#9dceb4] focus:bg-white focus:ring-4 focus:ring-[#22b573]/10" />
              </div>
              <div>
                <label className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#738078]">Message affiché</label>
                <textarea value={editMessage} onChange={(e) => setEditMessage(e.target.value)} rows={5} className="w-full resize-none rounded-2xl border border-[#dce9e1] bg-[#f7fbf8] px-4 py-3 text-sm font-medium leading-6 outline-none transition focus:border-[#9dceb4] focus:bg-white focus:ring-4 focus:ring-[#22b573]/10" />
              </div>
              <div>
                <label className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#738078]">Texte du bouton Google</label>
                <input value={editButtonText} onChange={(e) => setEditButtonText(e.target.value)} className="h-[52px] w-full min-w-0 rounded-2xl border border-[#dce9e1] bg-[#f7fbf8] px-4 text-sm font-medium outline-none transition focus:border-[#9dceb4] focus:bg-white focus:ring-4 focus:ring-[#22b573]/10" />
              </div>
              <div>
                <label className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#738078]">Image affichée avec le message</label>
                <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_180px]">
                  <label className="flex min-h-[130px] cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[#cfe2d7] bg-[#f7fbf8] p-4 text-center transition hover:border-[#9dceb4] hover:bg-white">
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) uploadImage(file) }} />
                    <span className="text-sm font-semibold text-[#111715]">{uploadingImage ? 'Upload en cours...' : 'Importer une image'}</span>
                    <span className="mt-1 text-xs font-medium text-[#738078]">PNG, JPG ou WEBP</span>
                  </label>
                  <div className="flex min-h-[130px] items-center justify-center overflow-hidden rounded-2xl border border-[#dce9e1] bg-[#f7fbf8]">
                    {editImageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={editImageUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="px-4 text-center text-xs font-bold uppercase tracking-[0.14em] text-[#9aa79f]">Aucun aperçu</span>
                    )}
                  </div>
                </div>
                {editImageUrl && (
                  <button type="button" onClick={() => setEditImageUrl('')} className="mt-2 text-sm font-semibold text-red-500/70 hover:text-red-600">
                    Retirer l'image
                  </button>
                )}
              </div>
              <Button type="submit" full disabled={savingMessage || uploadingImage}>
                {savingMessage ? 'Sauvegarde...' : 'Enregistrer'}
              </Button>
            </form>
          </div>
        </div>
      )}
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

function Metric({ label, value, small = false }: { label: string; value: string; small?: boolean }) {
  return (
    <div className="flex min-h-[82px] flex-col items-center justify-center rounded-2xl border border-[#e0ece4] bg-gradient-to-br from-[#fbfdfb] to-[#f4faf6] p-3 text-center shadow-sm">
      <div className={`font-bold tracking-[-0.04em] ${small ? 'line-clamp-2 text-xs leading-4' : 'text-xl'}`}>{value}</div>
      <div className="mt-1 text-[9px] font-bold uppercase tracking-[0.13em] text-[#738078] sm:text-[10px]">{label}</div>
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
  const sizes = { sm: 'h-[42px] px-3 text-xs', md: 'h-[52px] px-5 text-sm' }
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