'use client'

import { useState, useEffect } from 'react'
import {
  User,
  FolderTree,
  Users,
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
} from 'lucide-react'
import { apiUrl } from '@/lib/base-path'
import { dispatchStartOnboardingTour } from '@/components/OnboardingTour'

interface CategoryItem {
  id: string
  name: string
  slug: string
}

interface TeamUser {
  id: string
  name: string | null
  username: string | null
  email: string | null
  role: string
}

export default function ConfiguracoesPage() {
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [categories, setCategories] = useState<CategoryItem[]>([])
  const [newCatName, setNewCatName] = useState('')
  const [users, setUsers] = useState<TeamUser[]>([])
  const [newUserName, setNewUserName] = useState('')
  const [newUserUsername, setNewUserUsername] = useState('')
  const [newUserEmail, setNewUserEmail] = useState('')
  const [newUserPass, setNewUserPass] = useState('')
  const [newUserRole, setNewUserRole] = useState<'EDITOR' | 'ADMIN'>('EDITOR')
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null)
  const [savingProfile, setSavingProfile] = useState(false)

  const loadAll = async () => {
    const [meRes, catRes, userRes] = await Promise.all([
      fetch(apiUrl('/api/auth/me'), { cache: 'no-store' }),
      fetch(apiUrl('/api/categories'), { cache: 'no-store' }),
      fetch(apiUrl('/api/users'), { cache: 'no-store' }),
    ])
    if (meRes.ok) {
      const md = await meRes.json()
      setName(md.user?.name || '')
      setUsername(md.user?.username || '')
      setEmail(md.user?.email || '')
    }
    if (catRes.ok) {
      const cd = await catRes.json()
      setCategories(cd.categories || [])
    }
    if (userRes.ok) {
      const ud = await userRes.json()
      setUsers(ud.users || [])
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingProfile(true)
    setFeedback(null)
    try {
      const res = await fetch(apiUrl('/api/auth/me'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          username,
          email,
          ...(newPassword ? { currentPassword, newPassword } : {}),
        }),
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Erro ao atualizar perfil.')
      setUsername(d.user?.username || '')
      setEmail(d.user?.email || '')
      setCurrentPassword('')
      setNewPassword('')
      setFeedback({ type: 'ok', msg: 'Perfil atualizado.' })
      window.dispatchEvent(new Event('central-shell-refresh'))
      loadAll()
    } catch (err: any) {
      setFeedback({ type: 'err', msg: err?.message || 'Erro ao atualizar.' })
    } finally {
      setSavingProfile(false)
    }
  }

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newCatName.trim()) return
    const res = await fetch(apiUrl('/api/categories'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newCatName.trim() }),
    })
    if (res.ok) {
      setNewCatName('')
      loadAll()
    }
  }

  const handleDeleteCategory = async (id: string) => {
    const res = await fetch(apiUrl(`/api/categories/${id}`), { method: 'DELETE' })
    if (res.ok) loadAll()
  }

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault()
    setFeedback(null)
    const res = await fetch(apiUrl('/api/users'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newUserName,
        username: newUserUsername,
        email: newUserEmail,
        password: newUserPass,
        role: newUserRole,
      }),
    })
    const d = await res.json()
    if (!res.ok) {
      setFeedback({ type: 'err', msg: d.error || 'Erro ao criar usuário.' })
      return
    }
    setNewUserName('')
    setNewUserUsername('')
    setNewUserEmail('')
    setNewUserPass('')
    setNewUserRole('EDITOR')
    setFeedback({ type: 'ok', msg: 'Usuário adicionado com sucesso.' })
    loadAll()
  }

  const handleDeleteUser = async (id: string) => {
    if (!confirm('Remover usuário da equipe?')) return
    const res = await fetch(apiUrl(`/api/users/${id}`), { method: 'DELETE' })
    if (res.ok) loadAll()
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-bold text-ink tracking-tight">Configurações</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Gerencie seu perfil de acesso, editorias centrais, equipe e guia de uso.
        </p>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'ok' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
          <span>{feedback.msg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Profile */}
        <form
          onSubmit={handleSaveProfile}
          className="bg-white rounded-lg border border-border p-4 space-y-3"
        >
          <div className="flex items-center gap-2 border-b border-border pb-2">
            <User size={15} className="text-primary" />
            <h2 className="text-sm font-bold text-ink">Meu Perfil & Senha</h2>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nome</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Login de acesso
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="ex: shirlei"
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                E-mail <span className="font-normal text-slate-400">(opcional)</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Deixe vazio se preferir"
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Senha atual
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Somente p/ trocar"
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nova senha
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => dispatchStartOnboardingTour()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
            >
              <HelpCircle size={13} />
              <span>Reabrir guia rápido de primeiro acesso</span>
            </button>
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-primary text-white text-xs font-semibold"
            >
              <Save size={13} />
              <span>{savingProfile ? 'Salvando...' : 'Salvar Perfil'}</span>
            </button>
          </div>
        </form>

        {/* Central Categories */}
        <div className="bg-white rounded-lg border border-border p-4 space-y-3">
          <div className="flex items-center gap-2 border-b border-border pb-2">
            <FolderTree size={15} className="text-primary" />
            <h2 className="text-sm font-bold text-ink">Editorias Padrão da Central</h2>
          </div>

          <form onSubmit={handleAddCategory} className="flex gap-2">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Nova editoria (ex: Agronegócio)"
              className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-ink text-white text-xs font-semibold"
            >
              <Plus size={13} /> Adicionar
            </button>
          </form>

          <div className="max-h-56 overflow-y-auto divide-y divide-border border border-border rounded">
            {categories.map((c) => (
              <div
                key={c.id}
                className="px-3 py-2 flex items-center justify-between text-xs"
              >
                <div>
                  <span className="font-medium text-ink">{c.name}</span>
                  <span className="text-[11px] text-slate-400 font-mono ml-2">
                    {c.slug}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteCategory(c.id)}
                  className="text-slate-400 hover:text-rose-600"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Team Users */}
      <div className="bg-white rounded-lg border border-border p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
          <div className="flex items-center gap-2">
            <Users size={15} className="text-primary" />
            <h2 className="text-sm font-bold text-ink">Equipe / Acessos ao Painel</h2>
          </div>
          <span className="text-[11px] text-slate-500">
            Crie acessos apenas com login e senha — o e-mail é opcional.
          </span>
        </div>

        <form
          onSubmit={handleCreateUser}
          className="grid sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end"
        >
          <div className="lg:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Login *
            </label>
            <input
              type="text"
              required
              placeholder="ex: maria.redacao"
              value={newUserUsername}
              onChange={(e) => setNewUserUsername(e.target.value)}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Senha inicial *
            </label>
            <input
              type="password"
              required
              minLength={6}
              placeholder="Mín. 6 caracteres"
              value={newUserPass}
              onChange={(e) => setNewUserPass(e.target.value)}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Nome <span className="font-normal text-slate-400">(opcional)</span>
            </label>
            <input
              type="text"
              placeholder="Ex: Maria"
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              E-mail <span className="font-normal text-slate-400">(opcional)</span>
            </label>
            <input
              type="email"
              placeholder="Opcional"
              value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="lg:col-span-1">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Perfil
            </label>
            <select
              value={newUserRole}
              onChange={(e) => setNewUserRole(e.target.value === 'ADMIN' ? 'ADMIN' : 'EDITOR')}
              className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs bg-white"
            >
              <option value="EDITOR">Editor</option>
              <option value="ADMIN">Admin</option>
            </select>
          </div>
          <div className="lg:col-span-2">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1 rounded bg-primary hover:bg-primary-dark text-white text-xs font-semibold px-3 py-1.5 transition-colors"
            >
              <Plus size={13} /> Criar Acesso
            </button>
          </div>
        </form>

        <div className="divide-y divide-border border border-border rounded">
          {users.map((u) => (
            <div
              key={u.id}
              className="px-3 py-2 flex items-center justify-between text-xs gap-3"
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="font-semibold text-ink">
                  {u.name || u.username || 'Usuário'}
                </span>
                {u.username && (
                  <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                    @{u.username}
                  </span>
                )}
                {u.email && <span className="text-slate-500 truncate">{u.email}</span>}
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-medium">
                  {u.role}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteUser(u.id)}
                className="text-slate-400 hover:text-rose-600 shrink-0"
                title="Remover usuário"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
