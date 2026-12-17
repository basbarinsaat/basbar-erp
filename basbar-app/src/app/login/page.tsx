'use client'

import { useState } from 'react'
import { createClient } from '../../lib/supabase/client'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      const supabase = createClient()

      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error) {
        setError('Giriş başarısız. Bilgilerinizi kontrol ediniz.')
      } else {
        const invites = await supabase.rpc('personal_portal',{op:'list'})
        window.location.href = Array.isArray(invites.data) && invites.data.length ? '/family/personal' : '/'
      }
    } catch {
      setError('Bağlantı hatası. Tekrar deneyiniz.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="grid min-h-dvh grid-rows-[auto_1fr_auto] bg-[#f4f5f5] text-slate-900">
      <header className="flex items-center gap-3 border-b-2 border-[#bd985e] bg-[#132537] px-6 py-4 text-white md:px-10">
        <span className="font-serif text-2xl font-semibold tracking-wide text-[#efd7a8]">BAŞBAR</span>
        <span className="border-l border-white/30 pl-3 text-[10px] font-bold tracking-[.15em]">DİJİTAL YAZILIM</span>
      </header>
      <section className="m-auto w-full max-w-[440px] px-5 py-10">
        <div className="border-t-[3px] border-[#b38d54] bg-white px-6 py-8 shadow-sm sm:px-9">
          <h1 className="mb-7 text-2xl font-semibold tracking-tight">Oturum aç</h1>
        <form onSubmit={handleLogin} className="space-y-5">
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium">E-posta adresi</label>
            <input
              id="email" type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2.5 focus:border-slate-600 focus:outline-2 focus:outline-amber-600"
              required
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium">Şifre</label>
            <input
              id="password" type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2.5 focus:border-slate-600 focus:outline-2 focus:outline-amber-600"
              required
            />
          </div>

          {error && (
            <p role="alert" className="text-red-600 text-sm">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-[#183046] px-4 py-3 text-sm font-semibold text-white hover:bg-[#24465e] focus-visible:outline-2 focus-visible:outline-amber-600 disabled:opacity-50"
          >
            {loading ? 'Giriş yapılıyor...' : 'Sisteme Giriş Yap'}
          </button>
        </form>

        </div>
      </section>
      <footer className="px-6 pb-5 text-center text-xs text-slate-500">BAŞBAR DİJİTAL YAZILIM</footer>
    </main>
  )
}
