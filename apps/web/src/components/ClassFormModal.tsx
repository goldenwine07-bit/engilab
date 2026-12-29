import { useState } from 'react'
import type { ClassRoom, Course } from '@engilab/shared'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { api, errorMessage } from '../lib/api'
import { Alert, Button, Field, Input, Modal, Select, Textarea } from './ui'

function defaultAcademicYear(): string {
  const year = new Date().getFullYear()
  return `${year}/${year + 1}`
}

export function ClassFormModal({
  room,
  courses,
  teachers,
  defaultCourseId,
  onClose,
  onSaved,
}: {
  room?: ClassRoom | null
  courses: Course[]
  teachers?: { id: string; name: string }[]
  defaultCourseId?: string
  onClose: () => void
  onSaved: (room: ClassRoom) => void
}) {
  const { user } = useAuth()
  const toast = useToast()
  const editing = Boolean(room)
  const [name, setName] = useState(room?.name ?? '')
  const [courseId, setCourseId] = useState(room?.courseId ?? defaultCourseId ?? courses[0]?.id ?? '')
  const [academicYear, setAcademicYear] = useState(room?.academicYear ?? defaultAcademicYear())
  const [semester, setSemester] = useState(room?.semester ?? '')
  const [description, setDescription] = useState(room?.description ?? '')
  const [teacherId, setTeacherId] = useState(room?.teacherId ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canChooseTeacher = user?.role === 'admin' && teachers !== undefined

  const submit = async () => {
    if (name.trim().length < 2) {
      setError('Indique o nome da turma.')
      return
    }
    if (!courseId) {
      setError('Seleccione um curso.')
      return
    }
    if (academicYear.trim().length < 4) {
      setError('Indique o ano académico (ex.: 2025/2026).')
      return
    }
    setSaving(true)
    setError(null)
    const body: Record<string, unknown> = {
      name: name.trim(),
      courseId,
      academicYear: academicYear.trim(),
      semester: semester.trim(),
      description: description.trim(),
    }
    if (canChooseTeacher && teacherId) body.teacherId = teacherId
    try {
      const saved = room
        ? await api<ClassRoom>(`/api/classes/${room.id}`, { method: 'PATCH', body })
        : await api<ClassRoom>('/api/classes', { method: 'POST', body })
      toast.success(editing ? 'Turma actualizada.' : 'Turma criada com sucesso.')
      onSaved(saved)
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível guardar a turma.'))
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
      title={editing ? 'Editar turma' : 'Nova turma'}
      description={
        editing
          ? 'Actualize os dados da turma. As inscrições e actividades existentes são mantidas.'
          : 'Crie uma turma associada a um curso para inscrever estudantes e publicar actividades.'
      }
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            {editing ? 'Guardar alterações' : 'Criar turma'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome da turma" htmlFor="class-name" required className="sm:col-span-2">
            <Input
              id="class-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={140}
              placeholder="Ex.: Laboratório de Electrónica — Turma A"
              autoFocus
            />
          </Field>
          <Field label="Curso" htmlFor="class-course" required>
            <Select id="class-course" value={courseId} onChange={(event) => setCourseId(event.target.value)}>
              {courses.length === 0 && <option value="">Sem cursos disponíveis</option>}
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.code} — {course.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Ano académico" htmlFor="class-year" required>
            <Input
              id="class-year"
              value={academicYear}
              onChange={(event) => setAcademicYear(event.target.value)}
              placeholder="2025/2026"
              maxLength={20}
            />
          </Field>
          <Field label="Semestre / período" htmlFor="class-semester" hint="Opcional (ex.: 1.º Semestre).">
            <Input
              id="class-semester"
              value={semester}
              onChange={(event) => setSemester(event.target.value)}
              placeholder="1.º Semestre"
              maxLength={40}
            />
          </Field>
          {canChooseTeacher && (
            <Field label="Docente titular" htmlFor="class-teacher" hint="Por omissão, a turma fica associada a si.">
              <Select id="class-teacher" value={teacherId} onChange={(event) => setTeacherId(event.target.value)}>
                <option value="">Eu (administração)</option>
                {(teachers ?? []).map((teacher) => (
                  <option key={teacher.id} value={teacher.id}>
                    {teacher.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Descrição" htmlFor="class-description" className="sm:col-span-2">
            <Textarea
              id="class-description"
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={1000}
              placeholder="Objectivos, horário ou observações sobre a turma…"
            />
          </Field>
        </div>
        {courses.length === 0 && (
          <Alert tone="warning">
            Ainda não existem cursos na instituição. Peça à administração para criar um curso antes de criar turmas.
          </Alert>
        )}
      </div>
    </Modal>
  )
}
