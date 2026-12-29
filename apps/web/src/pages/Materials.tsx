import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  BookMarked,
  BookOpen,
  ClipboardList,
  Download,
  ExternalLink,
  FileText,
  Pencil,
  Plus,
  Presentation,
  Search,
  Trash2,
  Video,
  X,
  type LucideIcon,
} from 'lucide-react'
import {
  AREAS,
  AREA_MAP,
  LABS,
  MATERIAL_TYPES,
  MATERIAL_TYPE_LABELS,
  formatDate,
  isStaff,
  type AreaId,
  type Material,
  type MaterialType,
} from '@engilab/shared'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { api, buildQuery, errorMessage } from '../lib/api'
import { useApi } from '../lib/useApi'
import { areaTheme } from '../lib/areaTheme'
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  PageLoader,
  Select,
  Textarea,
  type Tone,
} from '../components/ui'

const TYPE_ICONS: Record<MaterialType, LucideIcon> = {
  article: FileText,
  video: Video,
  pdf: FileText,
  sheet: ClipboardList,
  reference: BookMarked,
  slides: Presentation,
}

const TYPE_TONES: Record<MaterialType, Tone> = {
  article: 'blue',
  video: 'rose',
  pdf: 'orange',
  sheet: 'emerald',
  reference: 'slate',
  slides: 'cyan',
}

const TYPE_ICON_STYLES: Record<MaterialType, string> = {
  article: 'bg-blue-50 text-blue-600',
  video: 'bg-rose-50 text-rose-600',
  pdf: 'bg-orange-50 text-orange-600',
  sheet: 'bg-emerald-50 text-emerald-600',
  reference: 'bg-slate-100 text-slate-600',
  slides: 'bg-cyan-50 text-cyan-600',
}

function MaterialFormModal({
  material,
  defaultLabId,
  onClose,
  onSaved,
}: {
  material?: Material | null
  defaultLabId?: string
  onClose: () => void
  onSaved: (material: Material) => void
}) {
  const toast = useToast()
  const editing = Boolean(material)
  const [title, setTitle] = useState(material?.title ?? '')
  const [description, setDescription] = useState(material?.description ?? '')
  const [type, setType] = useState<MaterialType>(material?.type ?? 'article')
  const [area, setArea] = useState<AreaId | 'geral'>(material?.area ?? 'geral')
  const [labId, setLabId] = useState(material?.labId ?? defaultLabId ?? '')
  const [url, setUrl] = useState(material?.url ?? '')
  const [content, setContent] = useState(material?.content ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (title.trim().length < 2) {
      setError('Indique um título com pelo menos 2 caracteres.')
      return
    }
    const trimmedUrl = url.trim()
    if (trimmedUrl && !/^https?:\/\//i.test(trimmedUrl)) {
      setError('O endereço deve começar por http:// ou https://.')
      return
    }
    setSaving(true)
    setError(null)
    const body = {
      title: title.trim(),
      description: description.trim(),
      type,
      area,
      labId: labId || null,
      url: trimmedUrl || null,
      content: content.trim(),
    }
    try {
      const saved = material
        ? await api<Material>(`/api/materials/${material.id}`, { method: 'PATCH', body })
        : await api<Material>('/api/materials', { method: 'POST', body })
      toast.success(editing ? 'Material actualizado.' : 'Material adicionado à biblioteca.')
      onSaved(saved)
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível guardar o material.'))
    } finally {
      setSaving(false)
    }
  }

  const labOptions = area === 'geral' ? LABS : LABS.filter((lab) => lab.area === area)

  return (
    <Modal
      open
      onClose={() => {
        if (!saving) onClose()
      }}
      title={editing ? 'Editar material' : 'Novo material'}
      description="Partilhe apontadores, documentos de apoio, fichas de exercícios ou referências com os estudantes."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            {editing ? 'Guardar alterações' : 'Adicionar material'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Título" htmlFor="material-title" required className="sm:col-span-2">
            <Input
              id="material-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={180}
              placeholder="Ex.: Apontamentos sobre associação de resistências"
              autoFocus
            />
          </Field>
          <Field label="Tipo de material" htmlFor="material-type" required>
            <Select id="material-type" value={type} onChange={(event) => setType(event.target.value as MaterialType)}>
              {MATERIAL_TYPES.map((item) => (
                <option key={item} value={item}>
                  {MATERIAL_TYPE_LABELS[item]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Área científica" htmlFor="material-area" required>
            <Select
              id="material-area"
              value={area}
              onChange={(event) => {
                const next = event.target.value as AreaId | 'geral'
                setArea(next)
                if (next !== 'geral' && labId) {
                  const lab = LABS.find((item) => item.id === labId)
                  if (lab && lab.area !== next) setLabId('')
                }
              }}
            >
              <option value="geral">Geral (transversal)</option>
              {AREAS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Laboratório associado"
            htmlFor="material-lab"
            hint="Opcional. Facilita a descoberta do material na página do laboratório."
            className="sm:col-span-2"
          >
            <Select id="material-lab" value={labId} onChange={(event) => setLabId(event.target.value)}>
              <option value="">Sem laboratório específico</option>
              {labOptions.map((lab) => (
                <option key={lab.id} value={lab.id}>
                  {lab.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Endereço (URL)"
            htmlFor="material-url"
            hint="Ligação para um vídeo, documento ou página externa (http/https)."
            className="sm:col-span-2"
          >
            <Input
              id="material-url"
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://…"
            />
          </Field>
          <Field
            label="Conteúdo textual"
            htmlFor="material-content"
            hint="Resumo, apontamentos ou corpo da referência. Obrigatório para referências sem URL."
            className="sm:col-span-2"
          >
            <Textarea
              id="material-content"
              rows={5}
              value={content}
              onChange={(event) => setContent(event.target.value)}
              maxLength={20000}
              placeholder="Escreva ou cole aqui o conteúdo do material…"
            />
          </Field>
          <Field label="Descrição curta" htmlFor="material-description" hint="Aparece na listagem (opcional)." className="sm:col-span-2">
            <Textarea
              id="material-description"
              rows={2}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={1000}
              placeholder="Breve descrição do conteúdo…"
            />
          </Field>
        </div>
      </div>
    </Modal>
  )
}

function MaterialViewer({
  material,
  onClose,
  canEdit,
  onEdit,
}: {
  material: Material
  onClose: () => void
  canEdit: boolean
  onEdit: () => void
}) {
  const lab = material.labId ? LABS.find((item) => item.id === material.labId) : undefined
  return (
    <Modal
      open
      onClose={onClose}
      title={material.title}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone={TYPE_TONES[material.type]}>{MATERIAL_TYPE_LABELS[material.type]}</Badge>
          <Badge tone="slate">{material.area === 'geral' ? 'Geral' : AREA_MAP[material.area].label}</Badge>
          <span>
            {material.authorName} · {formatDate(material.createdAt)}
          </span>
        </span>
      }
      size="lg"
      footer={
        <>
          {canEdit && (
            <Button variant="secondary" onClick={onEdit} icon={<Pencil size={15} />}>
              Editar material
            </Button>
          )}
          {material.url && (
            <a
              href={material.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
            >
              <ExternalLink size={15} aria-hidden="true" /> Abrir ligação externa
            </a>
          )}
        </>
      }
    >
      <div className="space-y-4">
        {material.description && <p className="text-sm leading-relaxed text-slate-600">{material.description}</p>}
        {material.content && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{material.content}</p>
          </div>
        )}
        {!material.content && !material.description && (
          <p className="text-sm italic text-slate-400">Este material não tem descrição nem conteúdo textual.</p>
        )}
        {material.url && (
          <p className="break-all rounded-xl bg-blue-50 px-3 py-2 text-xs text-blue-800">
            <span className="font-semibold">URL:</span> {material.url}
          </p>
        )}
        {lab && (
          <Link
            to={`/laboratorios/${lab.id}`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
          >
            <BookOpen size={15} aria-hidden="true" /> Laboratório: {lab.title}
          </Link>
        )}
      </div>
    </Modal>
  )
}

export function Materials() {
  const { user } = useAuth()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const area = searchParams.get('area') ?? ''
  const type = searchParams.get('type') ?? ''
  const q = searchParams.get('q') ?? ''
  const labId = searchParams.get('labId') ?? ''
  const path = `/api/materials${buildQuery({
    area: area || undefined,
    type: type || undefined,
    q: q || undefined,
    labId: labId || undefined,
  })}`
  const { data, loading, error, reload, setData } = useApi<Material[]>(path)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Material | null>(null)
  const [viewing, setViewing] = useState<Material | null>(null)
  const [deleting, setDeleting] = useState<Material | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const staff = user ? isStaff(user.role) : false
  const hasFilters = Boolean(area || type || q || labId)
  const setParam = (key: string, value: string) => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )
  }
  const clearFilters = () => setSearchParams({}, { replace: true })

  const canEdit = (material: Material) =>
    Boolean(user && (user.role === 'admin' || (user.role === 'teacher' && material.authorId === user.id)))

  const upsert = (saved: Material) => {
    setData((previous) => {
      const list = previous ?? []
      const exists = list.some((item) => item.id === saved.id)
      return exists ? list.map((item) => (item.id === saved.id ? saved : item)) : [saved, ...list]
    })
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      await api<{ message: string }>(`/api/materials/${deleting.id}`, { method: 'DELETE' })
      setData((previous) => (previous ?? []).filter((item) => item.id !== deleting.id))
      toast.success('Material eliminado.')
      setDeleting(null)
    } catch (err) {
      toast.error(errorMessage(err, 'Não foi possível eliminar o material.'))
    } finally {
      setDeleteBusy(false)
    }
  }

  const materials = data ?? []

  return (
    <div className="animate-fade-in">
      <PageHeader
        eyebrow="Biblioteca de estudo"
        title="Materiais de estudo"
        subtitle="Artigos, vídeos, fichas de exercícios, apresentações e referências partilhadas pela instituição para apoiar o estudo dos laboratórios."
        actions={
          staff ? (
            <Button onClick={() => setFormOpen(true)} icon={<Plus size={16} />}>
              Novo material
            </Button>
          ) : undefined
        }
      />

      <Card className="mb-5 p-4">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_190px_210px]">
          <form
            onSubmit={(event) => {
              event.preventDefault()
              const formData = new FormData(event.currentTarget)
              setParam('q', String(formData.get('q') ?? '').trim())
            }}
            className="flex gap-2"
          >
            <div className="relative flex-1">
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <Input
                key={q}
                name="q"
                defaultValue={q}
                placeholder="Pesquisar materiais…"
                className="pl-10"
                aria-label="Pesquisar materiais"
              />
            </div>
            <Button type="submit" variant="secondary" icon={<Search size={15} />}>
              Pesquisar
            </Button>
          </form>
          <Select value={type} onChange={(event) => setParam('type', event.target.value)} aria-label="Filtrar por tipo">
            <option value="">Todos os tipos</option>
            {MATERIAL_TYPES.map((item) => (
              <option key={item} value={item}>
                {MATERIAL_TYPE_LABELS[item]}
              </option>
            ))}
          </Select>
          <Select value={area} onChange={(event) => setParam('area', event.target.value)} aria-label="Filtrar por área">
            <option value="">Todas as áreas</option>
            <option value="geral">Geral</option>
            {AREAS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </Select>
        </div>
        {hasFilters && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>
              {materials.length} {materials.length === 1 ? 'resultado' : 'resultados'} com os filtros actuais
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 font-semibold text-slate-600 transition hover:bg-slate-200"
            >
              <X size={12} aria-hidden="true" /> Limpar filtros
            </button>
          </div>
        )}
      </Card>

      {loading && !data ? (
        <PageLoader label="A carregar materiais…" />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : materials.length === 0 ? (
        <EmptyState
          icon={hasFilters ? <Search size={22} /> : <BookOpen size={22} />}
          title={hasFilters ? 'Nenhum material encontrado' : 'A biblioteca ainda está vazia'}
          description={
            hasFilters
              ? 'Não há materiais que correspondam aos filtros seleccionados. Experimente termos mais gerais ou limpe os filtros.'
              : staff
                ? 'Adicione o primeiro material para disponibilizar apontamentos, vídeos ou fichas aos estudantes.'
                : 'Ainda não foram partilhados materiais de estudo nesta instituição.'
          }
          action={
            hasFilters ? (
              <Button variant="secondary" onClick={clearFilters}>
                Limpar filtros
              </Button>
            ) : staff ? (
              <Button onClick={() => setFormOpen(true)} icon={<Plus size={16} />}>
                Adicionar material
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {materials.map((material) => {
            const Icon = TYPE_ICONS[material.type]
            const theme = areaTheme(material.area === 'geral' ? null : material.area)
            const lab = material.labId ? LABS.find((item) => item.id === material.labId) : undefined
            const editable = canEdit(material)
            return (
              <Card key={material.id} className="flex flex-col p-5 transition hover:border-slate-300 hover:shadow-md">
                <div className="flex items-start gap-3">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TYPE_ICON_STYLES[material.type]}`}>
                    <Icon size={19} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={TYPE_TONES[material.type]}>{MATERIAL_TYPE_LABELS[material.type]}</Badge>
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${theme.badge}`}>
                        {material.area === 'geral' ? 'Geral' : AREA_MAP[material.area].shortLabel}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setViewing(material)}
                      className="mt-2 block text-left text-base font-bold leading-snug text-slate-900 transition hover:text-emerald-700"
                    >
                      {material.title}
                    </button>
                  </div>
                </div>
                <p className="mt-2 line-clamp-3 flex-1 text-sm leading-relaxed text-slate-500">
                  {material.description || material.content || 'Sem descrição.'}
                </p>
                {lab && (
                  <Link
                    to={`/laboratorios/${lab.id}`}
                    className="mt-2 inline-flex items-center gap-1 truncate text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                  >
                    <BookOpen size={12} aria-hidden="true" /> {lab.title}
                  </Link>
                )}
                <p className="mt-2 text-xs text-slate-400">
                  {material.authorName} · {formatDate(material.createdAt)}
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setViewing(material)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 text-xs font-semibold text-white transition hover:bg-slate-800"
                    >
                      <Download size={13} aria-hidden="true" /> Consultar
                    </button>
                    {material.url && (
                      <a
                        href={material.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                      >
                        <ExternalLink size={13} aria-hidden="true" /> Abrir
                      </a>
                    )}
                  </div>
                  {editable && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditing(material)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                        aria-label={`Editar material ${material.title}`}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleting(material)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                        aria-label={`Eliminar material ${material.title}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  )}
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {error && data && (
        <Alert tone="warning" className="mt-4">
          Não foi possível actualizar a lista: {error}
        </Alert>
      )}

      {formOpen && (
        <MaterialFormModal
          defaultLabId={labId || undefined}
          onClose={() => setFormOpen(false)}
          onSaved={upsert}
        />
      )}
      {editing && (
        <MaterialFormModal material={editing} onClose={() => setEditing(null)} onSaved={upsert} />
      )}
      {viewing && !editing && (
        <MaterialViewer
          material={viewing}
          canEdit={canEdit(viewing)}
          onClose={() => setViewing(null)}
          onEdit={() => {
            const target = viewing
            setViewing(null)
            setEditing(target)
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Eliminar material"
        description={
          <>
            Tem a certeza de que pretende eliminar <strong>{deleting?.title}</strong> da biblioteca? Esta acção não pode
            ser revertida.
          </>
        }
        confirmLabel="Eliminar material"
        loading={deleteBusy}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />
    </div>
  )
}

export default Materials
