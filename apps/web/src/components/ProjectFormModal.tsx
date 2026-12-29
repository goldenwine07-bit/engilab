import { useState } from 'react'
import type { ProjectSummary } from '@engilab/shared'
import { api, errorMessage } from '../lib/api'
import { useToast } from '../contexts/ToastContext'
import { Alert, Button, Field, Input, Modal, Textarea } from './ui'

export function ProjectFormModal({
  project,
  onClose,
  onSaved,
}: {
  project?: ProjectSummary | null
  onClose: () => void
  onSaved: (project: ProjectSummary) => void
}) {
  const toast = useToast()
  const editing = Boolean(project)
  const [title, setTitle] = useState(project?.title ?? '')
  const [description, setDescription] = useState(project?.description ?? '')
  const [isShared, setIsShared] = useState(project?.isShared ?? false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (title.trim().length < 2) {
      setError('Indique um título com pelo menos 2 caracteres.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const saved = project
        ? await api<ProjectSummary>(`/api/projects/${project.id}`, {
            method: 'PATCH',
            body: { title: title.trim(), description: description.trim(), isShared },
          })
        : await api<ProjectSummary>('/api/projects', {
            method: 'POST',
            body: { title: title.trim(), description: description.trim(), isShared },
          })
      toast.success(editing ? 'Projecto actualizado.' : 'Projecto criado com sucesso.')
      onSaved(saved)
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível guardar o projecto.'))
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
      title={editing ? 'Editar projecto' : 'Novo projecto'}
      description={
        editing
          ? 'Actualize o título, a descrição ou a visibilidade do projecto.'
          : 'Crie um espaço para organizar experiências e resultados dos laboratórios.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            {editing ? 'Guardar alterações' : 'Criar projecto'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Título" htmlFor="project-title" required>
          <Input
            id="project-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={160}
            placeholder="Ex.: Projecto de Electrónica — Trabalho 1"
            autoFocus
          />
        </Field>
        <Field label="Descrição" htmlFor="project-description" hint="Objectivo do projecto, âmbito ou notas gerais (opcional).">
          <Textarea
            id="project-description"
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={2000}
            placeholder="Descreva brevemente o âmbito do projecto…"
          />
        </Field>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <input
            type="checkbox"
            checked={isShared}
            onChange={(event) => setIsShared(event.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
          />
          <span>
            <span className="block text-sm font-semibold text-slate-800">Partilhar com a instituição</span>
            <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">
              Os docentes da instituição poderão consultar este projecto e as suas experiências. Estudantes continuam a
              ver apenas os seus próprios projectos.
            </span>
          </span>
        </label>
      </div>
    </Modal>
  )
}
