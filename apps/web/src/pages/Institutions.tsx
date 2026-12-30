import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Building2,
  Calendar,
  FlaskConical,
  FolderKanban,
  Globe2,
  KeyRound,
  Pencil,
  Plus,
  ShieldCheck,
  Users,
} from 'lucide-react'
import {
  PLANS,
  PLAN_LABELS,
  formatDate,
  formatDateOnly,
  type InstitutionInfo,
  type Plan,
} from '@engilab/shared'
import { useToast } from '../contexts/ToastContext'
import { api, errorMessage } from '../lib/api'
import { useApi } from '../lib/useApi'
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  PageLoader,
  Select,
  type Tone,
} from '../components/ui'

const PLAN_TONES: Record<Plan, Tone> = {
  free: 'slate',
  premium: 'blue',
  institutional: 'violet',
}

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

function NewInstitutionModal({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: (institution: InstitutionInfo) => void
}) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)
  const [plan, setPlan] = useState<Plan>('free')
  const [licensedUntil, setLicensedUntil] = useState('')
  const [adminName, setAdminName] = useState('')
  const [adminEmail, setAdminEmail] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const today = new Date().toISOString().slice(0, 10)

  const submit = async () => {
    if (name.trim().length < 2) {
      setError('Indique o nome da instituição.')
      return
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug.trim())) {
      setError('O identificador deve usar apenas letras minúsculas, números e hífenes.')
      return
    }
    if (licensedUntil && licensedUntil < today) {
      setError('A validade da licença tem de ser hoje ou uma data futura.')
      return
    }
    if (adminName.trim().length < 2) {
      setError('Indique o nome do director institucional.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail.trim())) {
      setError('Informe um e-mail válido para o director institucional.')
      return
    }
    if (adminPassword.length < 8) {
      setError('A palavra-passe do director institucional deve ter pelo menos 8 caracteres.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const created = await api<InstitutionInfo>('/api/institutions', {
        method: 'POST',
        body: {
          name: name.trim(),
          slug: slug.trim(),
          plan,
          licensedUntil: licensedUntil || null,
          adminName: adminName.trim(),
          adminEmail: adminEmail.trim(),
          adminPassword,
        },
      })
      toast.success('Instituição criada com licença activa e conta de director institucional.')
      onCreated(created)
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível criar a instituição.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={() => {
        if (!saving) onClose()
      }}
      title="Nova instituição"
      description="Registe uma nova instituição na plataforma. É concedida uma licença activa e criada a primeira conta de director institucional. Sem licença activa a instituição não pode ter contas."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            Criar instituição
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone={error.includes('Já existe') ? 'warning' : 'error'}>{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome da instituição" htmlFor="inst-name" required>
            <Input
              id="inst-name"
              value={name}
              onChange={(event) => {
                const next = event.target.value
                setName(next)
                if (!slugTouched) setSlug(slugify(next))
              }}
              maxLength={120}
              placeholder="Ex.: Instituto Superior de Tecnologias"
              autoFocus
            />
          </Field>
          <Field
            label="Identificador (slug)"
            htmlFor="inst-slug"
            required
            hint="Usado em endereços e comunicações. Apenas minúsculas, números e hífenes."
          >
            <Input
              id="inst-slug"
              value={slug}
              onChange={(event) => {
                setSlugTouched(true)
                setSlug(slugify(event.target.value))
              }}
              maxLength={40}
              placeholder="ex.: ist-maputo"
            />
          </Field>
          <Field label="Plano" htmlFor="inst-plan" required>
            <Select id="inst-plan" value={plan} onChange={(event) => setPlan(event.target.value as Plan)}>
              {PLANS.map((item) => (
                <option key={item} value={item}>
                  {PLAN_LABELS[item]}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Licença válida até"
            htmlFor="inst-licensed-until"
            hint="Opcional. Deixe em branco para licença sem prazo."
            className="sm:col-span-2"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id="inst-licensed-until"
                type="date"
                min={today}
                value={licensedUntil}
                onChange={(event) => setLicensedUntil(event.target.value)}
                className="sm:max-w-52"
              />
              {licensedUntil ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => setLicensedUntil('')}>
                  Sem prazo
                </Button>
              ) : (
                <span className="text-xs font-medium text-emerald-700">Licença activa sem prazo</span>
              )}
            </div>
          </Field>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <p className="text-sm font-bold text-slate-900">Director institucional</p>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
            Esta conta poderá gerir convites de docentes, utilizadores, cursos, turmas e a identidade da instituição.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Nome completo" htmlFor="inst-admin-name" required className="sm:col-span-2">
              <Input
                id="inst-admin-name"
                value={adminName}
                onChange={(event) => setAdminName(event.target.value)}
                maxLength={120}
                placeholder="Ex.: Prof. Doutor João Machava"
                autoComplete="off"
              />
            </Field>
            <Field label="E-mail" htmlFor="inst-admin-email" required>
              <Input
                id="inst-admin-email"
                type="email"
                value={adminEmail}
                onChange={(event) => setAdminEmail(event.target.value)}
                placeholder="director@instituicao.ac.mz"
                autoComplete="off"
              />
            </Field>
            <Field label="Palavra-passe inicial" htmlFor="inst-admin-password" required hint="Mínimo 8 caracteres.">
              <Input
                id="inst-admin-password"
                type="text"
                value={adminPassword}
                onChange={(event) => setAdminPassword(event.target.value)}
                placeholder="Ex.: EngiLab#2026"
                autoComplete="off"
                maxLength={72}
              />
            </Field>
          </div>
        </div>
      </div>
    </Modal>
  )
}

function EditInstitutionModal({
  institution,
  onClose,
  onSaved,
}: {
  institution: InstitutionInfo
  onClose: () => void
  onSaved: (institution: InstitutionInfo) => void
}) {
  const toast = useToast()
  const [name, setName] = useState(institution.name)
  const [plan, setPlan] = useState<Plan>(institution.plan)
  const [status, setStatus] = useState(institution.status)
  const [licenseStatus, setLicenseStatus] = useState(institution.licenseStatus)
  const [licensedUntil, setLicensedUntil] = useState(institution.licensedUntil ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const today = new Date().toISOString().slice(0, 10)

  const submit = async () => {
    if (name.trim().length < 2) {
      setError('O nome deve ter pelo menos 2 caracteres.')
      return
    }
    if (licenseStatus === 'active' && licensedUntil && licensedUntil < today) {
      setError('A validade da licença tem de ser hoje ou uma data futura.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const saved = await api<InstitutionInfo>(`/api/institutions/${institution.id}`, {
        method: 'PATCH',
        body: {
          name: name.trim(),
          plan,
          status,
          licenseStatus,
          licensedUntil: licensedUntil || null,
        },
      })
      toast.success(
        saved.licenseActive
          ? 'Instituição actualizada e licença activa.'
          : 'Instituição actualizada. Sem licença activa os utilizadores não conseguem aceder.',
      )
      onSaved(saved)
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível actualizar a instituição.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={() => {
        if (!saving) onClose()
      }}
      title="Editar instituição e licença"
      description={institution.slug}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            Guardar alterações
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Nome da instituição" htmlFor="edit-inst-name" required>
          <Input
            id="edit-inst-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={120}
            autoFocus
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Plano" htmlFor="edit-inst-plan">
            <Select id="edit-inst-plan" value={plan} onChange={(event) => setPlan(event.target.value as Plan)}>
              {PLANS.map((item) => (
                <option key={item} value={item}>
                  {PLAN_LABELS[item]}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Estado"
            htmlFor="edit-inst-status"
            hint="Instituições suspensas impedem o acesso de todos os seus utilizadores."
          >
            <Select
              id="edit-inst-status"
              value={status}
              onChange={(event) => setStatus(event.target.value as InstitutionInfo['status'])}
            >
              <option value="active">Activa</option>
              <option value="suspended">Suspensa</option>
            </Select>
          </Field>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <p className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <KeyRound size={15} className="text-emerald-600" aria-hidden="true" /> Licença institucional
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
            Sem licença activa, todos os utilizadores da instituição ficam impedidos de iniciar sessão ou usar a API e
            não é possível criar contas nem convites.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Estado da licença" htmlFor="edit-inst-license">
              <Select
                id="edit-inst-license"
                value={licenseStatus}
                onChange={(event) => setLicenseStatus(event.target.value as InstitutionInfo['licenseStatus'])}
              >
                <option value="active">Concedida (activa)</option>
                <option value="inactive">Sem licença (bloqueada)</option>
              </Select>
            </Field>
            <Field
              label="Licença válida até"
              htmlFor="edit-inst-licensed-until"
              hint="Deixe em branco para licença sem prazo."
            >
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id="edit-inst-licensed-until"
                  type="date"
                  min={today}
                  value={licensedUntil}
                  onChange={(event) => setLicensedUntil(event.target.value)}
                  disabled={licenseStatus !== 'active'}
                  className="sm:max-w-48"
                />
                {licensedUntil && licenseStatus === 'active' && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setLicensedUntil('')}>
                    Sem prazo
                  </Button>
                )}
              </div>
            </Field>
          </div>
          {institution.licenseStatus === 'active' && !institution.licenseActive && (
            <Alert tone="warning" className="mt-3">
              A licença expirou em {formatDateOnly(institution.licensedUntil)}. Conceda uma nova validade (ou deixe sem
              prazo) para reactivar o acesso.
            </Alert>
          )}
        </div>
      </div>
    </Modal>
  )
}

export function Institutions() {
  const toast = useToast()
  const { data, loading, error, reload, setData } = useApi<InstitutionInfo[]>('/api/institutions')
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<InstitutionInfo | null>(null)
  const [licenseBusyId, setLicenseBusyId] = useState<string | null>(null)

  if (loading && !data) return <PageLoader label="A carregar instituições…" />
  if (error && !data) return <ErrorState message={error} onRetry={reload} />
  if (!data) return null

  const institutions = data
  const active = institutions.filter((item) => item.status === 'active').length
  const licensed = institutions.filter((item) => item.licenseActive).length
  const totalUsers = institutions.reduce((sum, item) => sum + (item.stats?.users ?? 0), 0)
  const totalExperiments = institutions.reduce((sum, item) => sum + (item.stats?.experiments ?? 0), 0)

  const upsert = (saved: InstitutionInfo) => {
    setData((previous) => {
      const list = previous ?? []
      const exists = list.some((item) => item.id === saved.id)
      return exists ? list.map((item) => (item.id === saved.id ? saved : item)) : [saved, ...list]
    })
  }

  const toggleLicense = async (institution: InstitutionInfo) => {
    setLicenseBusyId(institution.id)
    try {
      const body = institution.licenseActive
        ? { licenseStatus: 'inactive' }
        : { licenseStatus: 'active', licensedUntil: null }
      const saved = await api<InstitutionInfo>(`/api/institutions/${institution.id}`, { method: 'PATCH', body })
      upsert(saved)
      toast.success(
        institution.licenseActive
          ? 'Licença revogada. Os utilizadores da instituição deixam de conseguir aceder.'
          : 'Licença concedida sem prazo. A instituição pode voltar a ter contas e acesso.',
      )
    } catch (err) {
      toast.error(errorMessage(err, 'Não foi possível actualizar a licença.'))
    } finally {
      setLicenseBusyId(null)
    }
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Superadministração da plataforma"
        title="Instituições"
        subtitle="Gestão das instituições de ensino registadas no EngiLab: licenças, planos, estado de acesso, contas e utilização da plataforma. Uma instituição sem licença activa não pode ter contas nem aceder."
        actions={
          <Button onClick={() => setCreateOpen(true)} icon={<Plus size={16} />}>
            Nova instituição
          </Button>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Instituições</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{institutions.length}</p>
          <p className="mt-1 text-xs text-slate-400">{active} activas</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Contas totais</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{totalUsers}</p>
          <p className="mt-1 text-xs text-slate-400">Em todas as instituições</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Instituições licenciadas</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-emerald-700">{licensed}</p>
          <p className="mt-1 text-xs text-slate-400">
            {institutions.length - licensed} sem licença activa · {institutions.length - active} suspensas
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Experiências guardadas</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{totalExperiments}</p>
          <p className="mt-1 text-xs text-slate-400">Simulações em projectos</p>
        </div>
      </div>

      {institutions.length === 0 ? (
        <EmptyState
          icon={<Building2 size={22} />}
          title="Ainda não existem instituições"
          description="Registe a primeira instituição e a respectiva conta de director institucional. A licença é concedida automaticamente."
          action={
            <Button onClick={() => setCreateOpen(true)} icon={<Plus size={16} />}>
              Nova instituição
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {institutions.map((institution) => (
            <Card key={institution.id} className="p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                      institution.status === 'active'
                        ? 'bg-emerald-50 text-emerald-600'
                        : 'bg-slate-100 text-slate-400'
                    }`}
                  >
                    <Building2 size={21} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-slate-900">{institution.name}</h2>
                      <Badge tone={PLAN_TONES[institution.plan]}>{PLAN_LABELS[institution.plan]}</Badge>
                      <Badge tone={institution.status === 'active' ? 'emerald' : 'rose'}>
                        {institution.status === 'active' ? 'Activa' : 'Suspensa'}
                      </Badge>
                      <Badge
                        tone={
                          institution.licenseActive
                            ? 'emerald'
                            : institution.licenseStatus === 'active'
                              ? 'amber'
                              : 'rose'
                        }
                      >
                        {institution.licenseActive
                          ? 'Licença activa'
                          : institution.licenseStatus === 'active'
                            ? 'Licença expirada'
                            : 'Sem licença'}
                      </Badge>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        <Globe2 size={13} aria-hidden="true" /> {institution.slug}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar size={13} aria-hidden="true" /> Registada em {formatDate(institution.createdAt)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <KeyRound size={13} aria-hidden="true" />
                        {institution.licenseActive
                          ? institution.licensedUntil
                            ? `Licença válida até ${formatDateOnly(institution.licensedUntil)}`
                            : 'Licença activa sem prazo'
                          : institution.licenseStatus === 'active'
                            ? `Licença expirada em ${formatDateOnly(institution.licensedUntil)}`
                            : 'Sem licença concedida'}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button
                    variant={institution.licenseActive ? 'dangerSoft' : 'primary'}
                    size="sm"
                    loading={licenseBusyId === institution.id}
                    onClick={() => void toggleLicense(institution)}
                    icon={<KeyRound size={14} />}
                  >
                    {institution.licenseActive ? 'Revogar licença' : 'Conceder licença'}
                  </Button>
                  <Link
                    to={`/utilizadores?instituicao=${institution.id}`}
                    className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400"
                  >
                    <Users size={14} aria-hidden="true" /> Utilizadores
                  </Link>
                  <Button variant="secondary" size="sm" onClick={() => setEditing(institution)} icon={<Pencil size={14} />}>
                    Editar
                  </Button>
                </div>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4">
                <div className="flex items-center gap-2.5">
                  <Users size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
                  <div>
                    <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Contas</dt>
                    <dd className="text-sm font-bold tabular-nums text-slate-800">{institution.stats?.users ?? 0}</dd>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <ShieldCheck size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
                  <div>
                    <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Turmas</dt>
                    <dd className="text-sm font-bold tabular-nums text-slate-800">{institution.stats?.classes ?? 0}</dd>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <FolderKanban size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
                  <div>
                    <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Projectos</dt>
                    <dd className="text-sm font-bold tabular-nums text-slate-800">{institution.stats?.projects ?? 0}</dd>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <FlaskConical size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
                  <div>
                    <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Experiências</dt>
                    <dd className="text-sm font-bold tabular-nums text-slate-800">{institution.stats?.experiments ?? 0}</dd>
                  </div>
                </div>
              </dl>
            </Card>
          ))}
        </div>
      )}

      {createOpen && (
        <NewInstitutionModal
          onClose={() => setCreateOpen(false)}
          onCreated={upsert}
        />
      )}
      {editing && (
        <EditInstitutionModal
          key={editing.id}
          institution={editing}
          onClose={() => setEditing(null)}
          onSaved={upsert}
        />
      )}
    </div>
  )
}

export default Institutions
