export default function Home() {
  return (
    <main className="min-h-screen bg-[#f6fbf8] text-[#07110d]">
      <div className="mx-auto flex min-h-screen max-w-5xl flex-col items-center justify-center px-6 text-center">
        <div className="mb-6 inline-flex rounded-full bg-emerald-100 px-4 py-2 text-sm font-semibold text-emerald-700">
          Veply app
        </div>

        <h1 className="max-w-3xl text-5xl font-extrabold tracking-tight md:text-7xl">
          Nouvelle application client Veply.
        </h1>

        <p className="mt-6 max-w-2xl text-lg leading-8 text-black/55">
          On repart sur une base propre pour construire le dashboard, les QR codes,
          la roulette et le suivi des avis Google.
        </p>
      </div>
    </main>
  )
}