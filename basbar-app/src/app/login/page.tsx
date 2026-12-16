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
    <main className="min-h-screen flex items-center justify-center bg-slate-950 p-6">
      <div className="w-full max-w-md rounded-2xl bg-white p-10 shadow-xl text-slate-900">
        <h1 className="text-4xl font-bold text-center">
          BAŞBAR
        </h1>

        <p className="text-center text-slate-500 mt-2">
          DİJİTAL YAZILIM
        </p>

        <p className="text-center text-sm text-slate-400 mb-8">
          Kurumsal Yönetim Sistemi
        </p>

        <form onSubmit={handleLogin} className="space-y-5">
          <div>
            <label className="block mb-2">E-posta adresi</label>
            <input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full border rounded-lg p-3"
              required
            />
          </div>

          <div>
            <label className="block mb-2">Şifre</label>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full border rounded-lg p-3"
              required
            />
          </div>

          {error && (
            <p role="alert" className="text-red-600 text-sm">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-slate-900 text-white rounded-lg p-3 font-semibold disabled:opacity-50"
          >
            {loading ? 'Giriş yapılıyor...' : 'Sisteme Giriş Yap'}
          </button>
        </form>

        <p className="text-center text-xs text-slate-400 mt-8">
          BAŞBAR DİJİTAL YAZILIM © 2026
        </p>
      </div>
    </main>
  )
}