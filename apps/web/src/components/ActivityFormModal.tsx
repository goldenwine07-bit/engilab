import { useState } from 'react'
import {
  ACTIVITY_STATUS_LABELS,
  LABS,
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
  type Activity,
  type ActivityStatus,
  type ClassRoom,
} from '@engilab/shared'
import { useToast } from '../contexts/ToastContext'
import { api, errorMessage } from '../lib/api'
import { Alert, Button, Field, Input, Modal, Select, Textarea } from './ui'

export function ActivityFormModal({
  activity,
  classes,
  defaultClassId,
  onClose,
  onSaved,
}: {
  activity?: Activity | null
  classes: ClassRoom[]
  defaultClassId?: string
  onClose: () => void
  onSaved: (saved: Activity) => void
}) {
  const toast = useToast()
  const editing = Boolean(activity)
  const [classId, setClassId] = useState(activity?.classId ?? defaultClassId ?? classes[0]?.id ?? '')
  const [title, setTitle] = useState(activity?.title ?? '')
  const [description, setDescription] = useState(activity?.description ?? '')
  const [labId, setLabId] = useState(activity?.labId ?? '')
  const [maxGrade, setMaxGrade] = useState(String(activity?.maxGrade ?? 20))
  const [dueDate, setDueDate] = useState(toDateTimeLocalValue(activity?.dueDate))
  const [status, setStatus] = useState<ActivityStatus>(activity?.status ?? 'published')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (title.trim().length < 2) {
      setError('Indique um título com pelo menos 2 caracteres.')
      return
    }
    if (!editing && !classId) {
      setError('Seleccione a turma à qual a actividade pertence.')
      return
    }
    const grade = Number(maxGrade)
    if (!Number.isFinite(grade) || grade <= 0 || grade > 100) {
      setError('A nota máxima deve ser um número entre 0,1 e 100.')
      return
    }
    setSaving(true)
    setError(null)
    const base = {
      title: title.trim(),
      description: description.trim(),
      labId: labId || null,
      maxGrade: grade,
      dueDate: fromDateTimeLocalValue(dueDate),
      status,
    }
    try {
      const saved = editing && activity
        ? await api<Activity>(`/api/activities/${activity.id}`, { method: 'PATCH', body: base })
        : await api<Activity>('/api/activities', {
            method: 'POST',
            body: { ...base, classId },
          })
      toast.success(
        editing
          ? 'Actividade actualizada.'
          : status === 'published'
            ? 'Actividade publicada. Os estudantes da turma foram notificados.'
            : 'Rascunho de actividade criado.',
      )
      onSaved(saved)
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível guardar a actividade.'))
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
      title={editing ? 'Editar actividade' : 'Nova actividade'}
      description={
        editing
          ? 'Actualize os dados da actividade. A turma associada não pode ser alterada.'
          : 'Crie uma actividade para uma turma, opcionalmente associada a um laboratório. Pode guardá-la como rascunho ou publicá-la de imediato.'
      }
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            {editing ? 'Guardar alterações' : status === 'published' ? 'Publicar actividade' : 'Guardar rascunho'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Turma" htmlFor="activity-class" required className="sm:col-span-2">
            {editing && activity ? (
              <Input id="activity-class" value={activity.className} disabled readOnly />
            ) : (
              <Select
                id="activity-class"
                value={classId}
                onChange={(event) => setClassId(event.target.value)}
                disabled={classes.length === 0}
              >
                {classes.length === 0 && <option value="">Sem turmas disponíveis</option>}
                {classes.map((room) => (
                  <option key={room.id} value={room.id}>
                    {room.name} · {room.courseCode} · {room.academicYear}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Título" htmlFor="activity-title" required className="sm:col-span-2">
            <Input
              id="activity-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={180}
              placeholder="Ex.: Relatório do laboratório de circuitos RC"
              autoFocus
            />
          </Field>
          <Field label="Descrição e instruções" htmlFor="activity-description" className="sm:col-span-2">
            <Textarea
              id="activity-description"
              rows={4}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={5000}
              placeholder="Objectivos, procedimento, critérios de avaliação…"
            />
          </Field>
          <Field
            label="Laboratório associado"
            htmlFor="activity-lab"
            hint="Opcional. Os estudantes poderão abrir directamente o simulador indicado."
            className="sm:col-span-2"
          >
            <Select id="activity-lab" value={labId} onChange={(event) => setLabId(event.target.value)}>
              <option value="">Sem laboratório associado</option>
              {LABS.map((lab) => (
                <option key={lab.id} value={lab.id}>
                  {lab.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Nota máxima" htmlFor="activity-grade" required>
            <Input
              id="activity-grade"
              type="number"
              min={0.1}
              max={100}
              step={0.5}
              value={maxGrade}
              onChange={(event) => setMaxGrade(event.target.value)}
            />
          </Field>
          <Field label="Data-limite de submissão" htmlFor="activity-due" hint="Opcional. Deixe em branco para sem prazo.">
            <Input
              id="activity-due"
              type="datetime-local"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />
          </Field>
          <Field
            label="Estado"
            htmlFor="activity-status"
            hint={
              status === 'draft'
                ? 'Rascunhos só são visíveis para docentes e administração.'
                : status === 'published'
                  ? 'Estudantes inscritos podem ver e submeter a actividade.'
                  : 'Actividades encerradas ficam visíveis mas não aceitam novas submissões.'
            }
            className="sm:col-span-2"
          >
            <Select id="activity-status" value={status} onChange={(event) => setStatus(event.target.value as ActivityStatus)}>
              {(['draft', 'published', 'closed'] as const).map((item) => (
                <option key={item} value={item}>
                  {ACTIVITY_STATUS_LABELS[item]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {classes.length === 0 && (
          <Alert tone="warning">
            Ainda não existem turmas disponíveis. Crie primeiro uma turma em «Turmas» para poder publicar actividades.
          </Alert>
        )}
      </div>
    </Modal>
  )
}
