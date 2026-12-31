import type { Db } from './db.js'
import { get, newId, run, transaction } from './db.js'
import { hashPassword } from './security.js'
import {
  computeOhm,
  summarizeOhm,
  computeFilter,
  summarizeFilter,
  computeSubnetting,
  summarizeSubnetting,
  type OhmParams,
  type FilterParams,
  type SubnetParams,
} from '@engilab/shared'

export const DEMO_PASSWORD = 'EngiLab#2026'

export const DEMO_CREDENTIALS = [
  { role: 'Superadministrador', email: 'superadmin@engilab.app' },
  { role: 'Director institucional (UEM)', email: 'admin@uem.ac.mz' },
  { role: 'Professor (UEM)', email: 'docente@uem.ac.mz' },
  { role: 'Estudante (UEM)', email: 'estudante@uem.ac.mz' },
  { role: 'Director institucional (ISPT)', email: 'admin@ispt.ac.mz' },
] as const

/** Insere os dados de demonstração (duas instituições, utilizadores, turmas, projectos, etc.). */
export async function seedDemoData(db: Db): Promise<boolean> {
  const existing = await get<{ count: number }>(db, 'SELECT COUNT(*) AS "count" FROM users')
  if (existing && Number(existing.count) > 0) {
    return false
  }

  const base = Date.now()
  const iso = (days: number, hours = 0): string =>
    new Date(base + days * 86400000 + hours * 3600000).toISOString()

  const passwordHash = hashPassword(DEMO_PASSWORD)

  const insertUser = async (
    id: string,
    institutionId: string | null,
    role: 'superadmin' | 'admin' | 'teacher' | 'student',
    name: string,
    email: string,
    createdAt: string,
  ): Promise<void> => {
    await run(
      db,
      `INSERT INTO users (id, institution_id, role, name, email, password_hash, status, created_at, email_verified_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      id,
      institutionId,
      role,
      name,
      email,
      passwordHash,
      createdAt,
      createdAt,
    )
  }

  await transaction(db, async () => {
    // Instituições (ambas com licença institucional activa e sem prazo, concedida pelo superadmin)
    await run(
      db,
      `INSERT INTO institutions (id, name, slug, plan, status, license_status, licensed_until, licensed_at, created_at)
       VALUES (?, ?, ?, ?, ?, 'active', NULL, ?, ?)`,
      'inst-uem',
      'Universidade Agostinho Neto',
      'uem',
      'institutional',
      'active',
      iso(-120),
      iso(-120),
    )
    await run(
      db,
      `INSERT INTO institutions (id, name, slug, plan, status, license_status, licensed_until, licensed_at, created_at)
       VALUES (?, ?, ?, ?, ?, 'active', NULL, ?, ?)`,
      'inst-ispt',
      'Instituto Superior Politécnico de Katangoji',
      'ispt',
      'premium',
      'active',
      iso(-60),
      iso(-60),
    )

    // Cursos
    const courses = [
      ['course-uem-lee', 'inst-uem', 'Licenciatura em Engenharia Electrónica', 'LEE'],
      ['course-uem-lei', 'inst-uem', 'Licenciatura em Engenharia Informática', 'LEI'],
      ['course-uem-lem', 'inst-uem', 'Licenciatura em Engenharia Mecânica', 'LEM'],
      ['course-ispt-lrs', 'inst-ispt', 'Licenciatura em Redes e Sistemas', 'LRS'],
    ] as const
    for (const [id, institutionId, name, code] of courses) {
      await run(
        db,
        'INSERT INTO courses (id, institution_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)',
        id,
        institutionId,
        name,
        code,
        iso(-100),
      )
    }

    // Utilizadores
    await insertUser('usr-super', null, 'superadmin', 'Superadministrador EngiLab', 'superadmin@engilab.app', iso(-120))
    await insertUser('usr-admin-uem', 'inst-uem', 'admin', 'Marta Sitoe', 'admin@uem.ac.mz', iso(-110))
    await insertUser('usr-teacher-uem', 'inst-uem', 'teacher', 'Eng.ª Ana Mucavele', 'docente@uem.ac.mz', iso(-100))
    await insertUser('usr-teacher2-uem', 'inst-uem', 'teacher', 'Prof. Jorge Nhantumbo', 'docente2@uem.ac.mz', iso(-95))
    await insertUser('usr-student-uem', 'inst-uem', 'student', 'Carlos Mabunda', 'estudante@uem.ac.mz', iso(-80))
    await insertUser('usr-student-uem-2', 'inst-uem', 'student', 'Dina Cossa', 'dina@uem.ac.mz', iso(-79))
    await insertUser('usr-student-uem-3', 'inst-uem', 'student', 'Eduardo Tembe', 'eduardo@uem.ac.mz', iso(-70))
    await insertUser('usr-admin-ispt', 'inst-ispt', 'admin', 'Rui Chongo', 'admin@ispt.ac.mz', iso(-58))
    await insertUser('usr-teacher-ispt', 'inst-ispt', 'teacher', 'Eng.ª Sofia Langa', 'docente@ispt.ac.mz', iso(-55))
    await insertUser('usr-student-ispt', 'inst-ispt', 'student', 'Hélio Muianga', 'estudante@ispt.ac.mz', iso(-50))

    // Turmas
    const classes = [
      [
        'class-uem-circuitos',
        'inst-uem',
        'course-uem-lee',
        'usr-teacher-uem',
        'Circuitos Eléctricos I',
        '2026/2027',
        '1.º Semestre',
        'Turma prática de circuitos de corrente contínua e alternada, com ênfase em montagens e medições virtuais.',
        iso(-40),
      ],
      [
        'class-uem-prog',
        'inst-uem',
        'course-uem-lei',
        'usr-teacher-uem',
        'Laboratórios de Programação',
        '2026/2027',
        '1.º Semestre',
        'Algoritmos, lógica digital e fundamentos de redes de computadores.',
        iso(-38),
      ],
      [
        'class-uem-mecanica',
        'inst-uem',
        'course-uem-lem',
        'usr-teacher2-uem',
        'Mecânica Aplicada',
        '2026/2027',
        '1.º Semestre',
        'Estática, dinâmica e transferência de calor com apoio de laboratórios virtuais.',
        iso(-35),
      ],
      [
        'class-ispt-redes',
        'inst-ispt',
        'course-ispt-lrs',
        'usr-teacher-ispt',
        'Redes e Sub-redes IP',
        '2026/2027',
        '1.º Semestre',
        'Endereçamento IPv4, sub-redes e serviços de rede.',
        iso(-30),
      ],
    ] as const
    for (const [id, institutionId, courseId, teacherId, name, year, semester, description, createdAt] of classes) {
      await run(
        db,
        `INSERT INTO classes (id, institution_id, course_id, teacher_id, name, academic_year, semester, description, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        institutionId,
        courseId,
        teacherId,
        name,
        year,
        semester,
        description,
        createdAt,
      )
    }

    // Matrículas
    const enrollments = [
      ['class-uem-circuitos', 'usr-student-uem', iso(-30)],
      ['class-uem-circuitos', 'usr-student-uem-2', iso(-30)],
      ['class-uem-circuitos', 'usr-student-uem-3', iso(-28)],
      ['class-uem-prog', 'usr-student-uem', iso(-29)],
      ['class-uem-prog', 'usr-student-uem-2', iso(-29)],
      ['class-uem-prog', 'usr-student-uem-3', iso(-27)],
      ['class-uem-mecanica', 'usr-student-uem-3', iso(-26)],
      ['class-ispt-redes', 'usr-student-ispt', iso(-25)],
    ] as const
    for (const [classId, studentId, enrolledAt] of enrollments) {
      await run(
        db,
        'INSERT INTO class_enrollments (class_id, student_id, enrolled_at) VALUES (?, ?, ?)',
        classId,
        studentId,
        enrolledAt,
      )
    }

    // Projectos
    const projects = [
      [
        'proj-carlos-ohm',
        'inst-uem',
        'usr-student-uem',
        'Estudo da Lei de Ohm',
        'Comparação entre associações em série e em paralelo de resistências, com registo dos ensaios realizados no laboratório virtual.',
        0,
        iso(-8),
        iso(-2),
      ],
      [
        'proj-dina-filtro',
        'inst-uem',
        'usr-student-uem-2',
        'Análise de Filtro RC Passa-Baixo',
        'Resposta em frequência de um filtro RC com R = 1 kΩ e C = 1 µF. Projecto partilhado com a turma.',
        1,
        iso(-6),
        iso(-1),
      ],
      [
        'proj-ispt-subredes',
        'inst-ispt',
        'usr-student-ispt',
        'Plano de Sub-redes — Campus',
        'Divisão da rede 10.0.0.0/8 em sub-redes departamentais /10.',
        0,
        iso(-5),
        iso(-1, -4),
      ],
    ] as const
    for (const [id, institutionId, ownerId, title, description, isShared, createdAt, updatedAt] of projects) {
      await run(
        db,
        `INSERT INTO projects (id, institution_id, owner_id, title, description, is_shared, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        institutionId,
        ownerId,
        title,
        description,
        isShared,
        createdAt,
        updatedAt,
      )
    }

    // Experiências (resultados calculados pelos próprios modelos)
    const ohmSeries: OhmParams = { topology: 'serie', vs: 12, r1: 100, r2: 220, r3: 330 }
    const ohmSeriesResult = computeOhm(ohmSeries)
    const ohmParallel: OhmParams = { topology: 'paralelo', vs: 12, r1: 100, r2: 220, r3: 330 }
    const ohmParallelResult = computeOhm(ohmParallel)
    const filterParams: FilterParams = { r: 1000, c: 1, f: 1000, vin: 10 }
    const filterResult = computeFilter(filterParams)
    const subnetParams: SubnetParams = { o1: 10, o2: 0, o3: 0, o4: 5, prefix: 8, newPrefix: 10 }
    const subnetResult = computeSubnetting(subnetParams)

    const experiments = [
      {
        id: 'exp-ohm-serie',
        institutionId: 'inst-uem',
        userId: 'usr-student-uem',
        projectId: 'proj-carlos-ohm',
        labId: 'lei-ohm-associacoes',
        title: 'Ensaio 1 — Associação em série',
        parameters: ohmSeries,
        results: ohmSeriesResult,
        summary: summarizeOhm(ohmSeriesResult),
        notes: 'Três resistências em série: a corrente é comum e a soma das quedas de tensão iguala 12 V.',
        createdAt: iso(-7),
      },
      {
        id: 'exp-ohm-paralelo',
        institutionId: 'inst-uem',
        userId: 'usr-student-uem',
        projectId: 'proj-carlos-ohm',
        labId: 'lei-ohm-associacoes',
        title: 'Ensaio 2 — Associação em paralelo',
        parameters: ohmParallel,
        results: ohmParallelResult,
        summary: summarizeOhm(ohmParallelResult),
        notes: 'Em paralelo, a resistência equivalente é inferior à menor das resistências e a tensão é comum.',
        createdAt: iso(-2),
      },
      {
        id: 'exp-filtro-dina',
        institutionId: 'inst-uem',
        userId: 'usr-student-uem-2',
        projectId: 'proj-dina-filtro',
        labId: 'filtro-rc',
        title: 'Varrimento em frequência — 1 kHz',
        parameters: filterParams,
        results: filterResult,
        summary: summarizeFilter(filterResult),
        notes: 'A 1 kHz o sinal já se encontra atenuado cerca de 16 dB em relação à entrada.',
        createdAt: iso(-1),
      },
      {
        id: 'exp-subredes-ispt',
        institutionId: 'inst-ispt',
        userId: 'usr-student-ispt',
        projectId: 'proj-ispt-subredes',
        labId: 'subnetting-ipv4',
        title: 'Divisão de 10.0.0.0/8 em sub-redes /10',
        parameters: subnetParams,
        results: subnetResult,
        summary: summarizeSubnetting(subnetResult),
        notes: 'Quatro sub-redes /10 com 4 194 302 hosts utilizáveis cada.',
        createdAt: iso(-1, -4),
      },
    ]
    for (const experiment of experiments) {
      await run(
        db,
        `INSERT INTO experiments (id, institution_id, user_id, project_id, lab_id, title, parameters_json, results_json, summary_json, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        experiment.id,
        experiment.institutionId,
        experiment.userId,
        experiment.projectId,
        experiment.labId,
        experiment.title,
        JSON.stringify(experiment.parameters),
        JSON.stringify(experiment.results),
        JSON.stringify(experiment.summary),
        experiment.notes,
        experiment.createdAt,
      )
    }

    // Materiais de estudo
    const materials = [
      {
        id: 'mat-formulario-circuitos',
        institutionId: 'inst-uem',
        authorId: 'usr-teacher-uem',
        title: 'Formulário de Circuitos Eléctricos',
        description: 'Resumo das principais fórmulas de corrente contínua e alternada.',
        type: 'reference',
        area: 'electronica',
        labId: null,
        url: null,
        content:
          'Lei de Ohm: V = R·I. Potência: P = V·I = R·I². Associação em série: Req = R1 + R2 + … Associação em paralelo: 1/Req = 1/R1 + 1/R2 + … Constante de tempo RC: τ = R·C. Frequência de corte do filtro RC: fc = 1/(2πRC).',
        createdAt: iso(-20),
        updatedAt: iso(-20),
      },
      {
        id: 'mat-kirchhoff',
        institutionId: 'inst-uem',
        authorId: 'usr-teacher-uem',
        title: 'Apontamentos — Leis de Kirchhoff',
        description: 'Lei dos nós e lei das malhas com exemplos resolvidos.',
        type: 'article',
        area: 'electronica',
        labId: 'lei-ohm-associacoes',
        url: null,
        content:
          'Lei dos nós (KCL): a soma algébrica das correntes que entram num nó é igual à soma das que saem. Lei das malhas (KVL): a soma algébrica das diferenças de potencial ao longo de qualquer malha fechada é nula. Para circuitos com associações mistas, simplifique primeiro os grupos em paralelo e aplique depois a Lei de Ohm e a KVL.',
        createdAt: iso(-18),
        updatedAt: iso(-18),
      },
      {
        id: 'mat-filtros-rc',
        institutionId: 'inst-uem',
        authorId: 'usr-teacher-uem',
        title: 'Ficha Prática — Filtros RC e Diagramas de Bode',
        description: 'Exercícios de cálculo da frequência de corte, ganho e fase.',
        type: 'sheet',
        area: 'electronica',
        labId: 'filtro-rc',
        url: null,
        content:
          '1. Calcule fc para R = 1 kΩ e C = 100 nF. 2. Determine o ganho em dB a f = fc, 10·fc e 0,1·fc. 3. Explique porque a fase tende para −90° quando f ≫ fc. 4. Use o simulador para confirmar os resultados e registe as experiências num projecto.',
        createdAt: iso(-15),
        updatedAt: iso(-15),
      },
      {
        id: 'mat-subnetting-guia',
        institutionId: 'inst-uem',
        authorId: 'usr-teacher-uem',
        title: 'Guia — Subnetting IPv4 passo a passo',
        description: 'Método prático para calcular rede, broadcast e sub-redes.',
        type: 'article',
        area: 'informatica',
        labId: 'subnetting-ipv4',
        url: null,
        content:
          'Passo 1: converter o prefixo /n numa máscara de 32 bits. Passo 2: aplicar AND entre o IP e a máscara para obter o endereço de rede. Passo 3: definir todos os bits de host a 1 para obter o broadcast. Passo 4: o primeiro endereço utilizável é rede + 1 e o último é broadcast − 1. Passo 5: para sub-redes, emprestar b bits ao campo de host: 2^b sub-redes e 2^(h−b) − 2 hosts por sub-rede.',
        createdAt: iso(-14),
        updatedAt: iso(-14),
      },
      {
        id: 'mat-rfc950',
        institutionId: 'inst-uem',
        authorId: 'usr-teacher-uem',
        title: 'RFC 950 — Internet Standard Subnetting Procedure',
        description: 'Referência original da IETF sobre procedimentos de sub-redes.',
        type: 'reference',
        area: 'informatica',
        labId: 'subnetting-ipv4',
        url: 'https://www.rfc-editor.org/rfc/rfc950',
        content: 'Documento normativo da IETF que estabelece o procedimento padrão de sub-redes IPv4.',
        createdAt: iso(-13),
        updatedAt: iso(-13),
      },
      {
        id: 'mat-complexidades',
        institutionId: 'inst-uem',
        authorId: 'usr-teacher-uem',
        title: 'Tabela de Complexidades — Algoritmos de Ordenação',
        description: 'Comparação entre Bubble, Insertion, Selection e Quick Sort.',
        type: 'sheet',
        area: 'informatica',
        labId: 'ordenacao',
        url: null,
        content:
          'Bubble Sort: O(n²) no pior caso, O(n) no melhor caso com paragem antecipada, estável, O(1) de memória auxiliar. Insertion Sort: O(n²) no pior caso, O(n) no melhor caso, estável, O(1). Selection Sort: O(n²) em todos os casos, não estável, O(1). Quick Sort: O(n log n) em média, O(n²) no pior caso, não estável, O(log n) de pilha de recursão.',
        createdAt: iso(-12),
        updatedAt: iso(-12),
      },
      {
        id: 'mat-newton-plano',
        institutionId: 'inst-uem',
        authorId: 'usr-teacher2-uem',
        title: 'Resumo — Leis de Newton e Plano Inclinado',
        description: 'Decomposição de forças e condição de deslizamento com atrito.',
        type: 'article',
        area: 'mecanica',
        labId: 'plano-inclinado',
        url: null,
        content:
          'Num plano inclinado de ângulo θ, o peso decompõe-se em mg·sinθ (paralela ao plano) e mg·cosθ (perpendicular). A normal é N = mg·cosθ. O bloco inicia o movimento quando tanθ > μs. Em movimento, a = g·(sinθ − μk·cosθ). O trabalho resultante é igual à variação da energia cinética.',
        createdAt: iso(-11),
        updatedAt: iso(-11),
      },
      {
        id: 'mat-vigas',
        institutionId: 'inst-uem',
        authorId: 'usr-teacher2-uem',
        title: 'Apresentação — Vigas e Diagramas de Esforços',
        description: 'Reacções de apoio, esforço transverso e momento flector.',
        type: 'slides',
        area: 'mecanica',
        labId: 'viga-biapoiada',
        url: null,
        content:
          'Slides de apoio à aula: 1) Equilíbrio global e reacções; 2) Relações diferenciais dM/dx = V e dV/dx = −q; 3) Traçado de diagramas de esforço transverso e momento flector; 4) Identificação da secção crítica onde V = 0.',
        createdAt: iso(-10),
        updatedAt: iso(-10),
      },
      {
        id: 'mat-ispt-guia-ip',
        institutionId: 'inst-ispt',
        authorId: 'usr-teacher-ispt',
        title: 'Guia de Endereçamento IP — ISPT',
        description: 'Noções básicas de endereçamento e sub-redes para a turma de Redes.',
        type: 'article',
        area: 'informatica',
        labId: 'subnetting-ipv4',
        url: null,
        content:
          'Um endereço IPv4 tem 32 bits. A máscara separa a parte de rede da parte de host. Use o simulador de subnetting para praticar com redes /8 a /30 antes da avaliação.',
        createdAt: iso(-9),
        updatedAt: iso(-9),
      },
    ] as const
    for (const material of materials) {
      await run(
        db,
        `INSERT INTO materials (id, institution_id, author_id, title, description, type, area, lab_id, url, content, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        material.id,
        material.institutionId,
        material.authorId,
        material.title,
        material.description,
        material.type,
        material.area,
        material.labId,
        material.url,
        material.content,
        material.createdAt,
        material.updatedAt,
      )
    }

    // Actividades de avaliação
    const activities = [
      [
        'act-uem-ohm',
        'inst-uem',
        'class-uem-circuitos',
        'usr-teacher-uem',
        'Relatório — Lei de Ohm e Associações',
        'Monte no simulador uma associação em série e uma associação em paralelo com os valores indicados na aula. Registe as experiências num projecto, compare a resistência equivalente calculada com a medida e explique as diferenças entre as duas montagens. Submeta um resumo com os resultados e conclusões.',
        'lei-ohm-associacoes',
        20,
        iso(7),
        'published',
        iso(-3),
      ],
      [
        'act-uem-subnet',
        'inst-uem',
        'class-uem-prog',
        'usr-teacher-uem',
        'Ficha Prática — Subnetting IPv4',
        'Divida a rede 192.168.10.0/24 em quatro sub-redes iguais usando o simulador de subnetting. Apresente a máscara, o endereço de rede e de broadcast de cada sub-rede, o intervalo de hosts utilizáveis e justifique o número de bits emprestados.',
        'subnetting-ipv4',
        20,
        iso(10),
        'published',
        iso(-2),
      ],
      [
        'act-uem-sorting',
        'inst-uem',
        'class-uem-prog',
        'usr-teacher-uem',
        'Análise de Algoritmos de Ordenação',
        'Execute o visualizador de ordenação com os quatro algoritmos para o mesmo conjunto de dados e compare o número de comparações e trocas. Relacione os resultados com a complexidade teórica de cada algoritmo.',
        'ordenacao',
        20,
        iso(14),
        'draft',
        iso(-1),
      ],
      [
        'act-ispt-redes',
        'inst-ispt',
        'class-ispt-redes',
        'usr-teacher-ispt',
        'Plano de Sub-redes IPv4',
        'A partir da rede 172.16.0.0/16, planifique sub-redes /20 para quatro departamentos. Submeta o plano com endereços de rede, broadcast e primeiros/últimos hosts de cada sub-rede.',
        'subnetting-ipv4',
        20,
        iso(9),
        'published',
        iso(-2),
      ],
    ] as const
    for (const [
      id,
      institutionId,
      classId,
      authorId,
      title,
      description,
      labId,
      maxGrade,
      dueDate,
      status,
      createdAt,
    ] of activities) {
      await run(
        db,
        `INSERT INTO activities (id, institution_id, class_id, author_id, title, description, lab_id, max_grade, due_date, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        institutionId,
        classId,
        authorId,
        title,
        description,
        labId,
        maxGrade,
        dueDate,
        status,
        createdAt,
        createdAt,
      )
    }

    // Submissões
    await run(
      db,
      `INSERT INTO submissions (id, institution_id, activity_id, student_id, content, project_id, status, grade, feedback, submitted_at, graded_at, graded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      'sub-uem-ohm-carlos',
      'inst-uem',
      'act-uem-ohm',
      'usr-student-uem',
      'Realizei os dois ensaios no laboratório virtual e registei-os no projecto «Estudo da Lei de Ohm». Em série obtive Req = 650 Ω e I = 18,46 mA; em paralelo a resistência equivalente desceu para cerca de 56,7 Ω e a corrente total subiu para 211,6 mA. A soma das tensões em série iguala a tensão da fonte e a soma das potências coincide com a potência total em ambos os casos.',
      'proj-carlos-ohm',
      'graded',
      17.5,
      'Excelente trabalho, Carlos! Os cálculos estão correctos e a comparação entre as montagens é clara. Para melhorar, apresente as fórmulas usadas e discuta o efeito da resistência interna da fonte.',
      iso(-2),
      iso(-1),
      'usr-teacher-uem',
    )
    await run(
      db,
      `INSERT INTO submissions (id, institution_id, activity_id, student_id, content, project_id, status, grade, feedback, submitted_at, graded_at, graded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      'sub-uem-ohm-dina',
      'inst-uem',
      'act-uem-ohm',
      'usr-student-uem-2',
      'Submeto o relatório com os ensaios em série e em paralelo. A resistência equivalente em paralelo é sempre menor do que a menor resistência da associação. Em anexo seguem os valores registados no simulador.',
      null,
      'submitted',
      null,
      null,
      iso(-1),
      null,
      null,
    )
    await run(
      db,
      `INSERT INTO submissions (id, institution_id, activity_id, student_id, content, project_id, status, grade, feedback, submitted_at, graded_at, graded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      'sub-ispt-redes-helio',
      'inst-ispt',
      'act-ispt-redes',
      'usr-student-ispt',
      'Plano de sub-redes /20 para quatro departamentos a partir de 172.16.0.0/16, com os intervalos de hosts utilizáveis e a justificação dos 4 bits emprestados.',
      'proj-ispt-subredes',
      'submitted',
      null,
      null,
      iso(-1, -3),
      null,
      null,
    )

    // Notificações
    const notifications = [
      [
        'notif-carlos-grade',
        'inst-uem',
        'usr-student-uem',
        'Actividade avaliada',
        'A sua submissão em «Relatório — Lei de Ohm e Associações» foi avaliada com 17,5/20.',
        'grade',
        '/actividades/act-uem-ohm',
        null,
        iso(0, -20),
      ],
      [
        'notif-dina-new',
        'inst-uem',
        'usr-student-uem-2',
        'Nova actividade publicada',
        'Foi publicada a actividade «Ficha Prática — Subnetting IPv4» na turma Laboratórios de Programação.',
        'activity',
        '/actividades/act-uem-subnet',
        null,
        iso(-2),
      ],
      [
        'notif-ana-submission',
        'inst-uem',
        'usr-teacher-uem',
        'Nova submissão',
        'Dina Cossa submeteu «Relatório — Lei de Ohm e Associações» e aguarda avaliação.',
        'submission',
        '/actividades/act-uem-ohm',
        null,
        iso(-1),
      ],
      [
        'notif-admin-resumo',
        'inst-uem',
        'usr-admin-uem',
        'Resumo semanal',
        'A instituição tem 3 turmas activas, 2 actividades publicadas e 3 projectos registados.',
        'info',
        '/relatorios',
        null,
        iso(0, -12),
      ],
      [
        'notif-helio-new',
        'inst-ispt',
        'usr-student-ispt',
        'Nova actividade publicada',
        'Foi publicada a actividade «Plano de Sub-redes IPv4» na turma Redes e Sub-redes IP.',
        'activity',
        '/actividades/act-ispt-redes',
        null,
        iso(-2),
      ],
    ] as const
    for (const [id, institutionId, userId, title, body, type, link, readAt, createdAt] of notifications) {
      await run(
        db,
        `INSERT INTO notifications (id, institution_id, user_id, title, body, type, link, read_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        institutionId,
        userId,
        title,
        body,
        type,
        link,
        readAt,
        createdAt,
      )
    }
  })

  return true
}

/** Gera um identificador único para uso genérico em scripts. */
export function seedId(): string {
  return newId()
}
