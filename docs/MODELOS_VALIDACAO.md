# EngiLab — Modelos de Validação

> Este documento descreve os modelos de validação (Zod schemas) usados pela API e os modelos de simulação de cada laboratório.

## 1. Validação de entrada (Zod schemas)

Os schemas estão definidos em `apps/api/src/validation.ts`:

### 1.1. Email (`emailSchema`)

```ts
z.string()
  .trim()
  .min(1, 'Informe o endereço de e-mail.')
  .transform((v) => v.toLowerCase())
  .refine((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Endereço de e-mail inválido.')
```

- Trim + lowercase automático
- Validação regex básica de e-mail
- Usado em: register, login, forgot/reset, change-email, POST /api/users (convite), POST /api/classes/:id/students

### 1.2. Palavra-passe (`passwordSchema`)

```ts
z.string()
  .min(8, 'A palavra-passe deve ter pelo menos 8 caracteres.')
  .max(72, 'A palavra-passe é demasiado longa.')
```

- Mínimo 8 caracteres, máximo 72 (limite bcrypt/scrypt comum)
- Usado em: register, change-password, reset-password, POST /api/institutions (`adminPassword`), PATCH /api/users/:id (reposição opcional)

### 1.3. Nome (`nameSchema`)

```ts
z.string()
  .trim()
  .min(2, 'O nome deve ter pelo menos 2 caracteres.')
  .max(120, 'O nome é demasiado longo.')
```

### 1.4. Textos obrigatórios/opcionais

- **`nonEmptyText(label, max=200)`**: string trimmed, min 1, max configurável; mensagens com o nome do campo
- **`optionalText(max=5000)`**: string trimmed, opcional (default `''`), max configurável

### 1.5. Datas (`isoDateSchema` e `licenseDateSchema`)

```ts
// isoDateSchema
z.string().trim().refine((v) => !Number.isNaN(Date.parse(v)), 'Data inválida.')

// licenseDateSchema (validade da licença institucional)
z.string().trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida. Use o formato AAAA-MM-DD.')
  .refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, 'Data inválida.')
```

- `isoDateSchema`: aceita qualquer string parseável por `Date.parse()` (ISO 8601 ou equivalente)
- `licenseDateSchema`: aceita apenas datas de calendário reais no formato `AAAA-MM-DD`; usada em `licensedUntil` (`POST /api/institutions`, `PATCH /api/institutions/:id`). Datas no passado são rejeitadas com `400` quando a licença fica activa.

### 1.6. Enums

| Schema | Valores |
|--------|---------|
| `roleSchema` | `'superadmin'`, `'admin'`, `'teacher'`, `'student'` |
| `manageableRoleSchema` | `'admin'`, `'teacher'`, `'student'` (exportado; as rotas de convite validam apenas `'teacher'`/`'admin'` e rejeitam `'student'`/`'superadmin'` com `400`) |
| `licenseStatus` (inline) | `'active'`, `'inactive'` |
| `planSchema` | `'free'`, `'premium'`, `'institutional'` |
| `areaSchema` | `'electronica'`, `'informatica'`, `'mecanica'` |
| `materialTypeSchema` | `'article'`, `'video'`, `'pdf'`, `'sheet'`, `'reference'`, `'slides'` |
| `materialAreaSchema` | `'electronica'`, `'informatica'`, `'mecanica'`, `'geral'` |

### 1.7. Payloads específicos notáveis

- **`POST /api/auth/register`**: `name`, `email`, `password` (sem `institutionId` nem `role` — vêm do convite pendente para o e-mail; sem convite → `403`)
- **`POST /api/auth/change-email`**: `newEmail` (`emailSchema`), `currentPassword` (string, obrigatório) — confirmação da palavra-passe actual; o e-mail é normalizado para minúsculas
- **`POST /api/users`** (convite de docente/director): `name`, `email`, `role` (string; apenas `'teacher'` ou `'admin'`; `'student'` → `400` com indicação para adicionar na turma)
- **`POST /api/classes/:id/students`**: `email`, `name` (opcional; obrigatório quando o e-mail ainda não tem conta, para criar o convite de estudante)
- **`PATCH /api/users/:id`**: `name?`, `status?` (`active|suspended`), `password?`; `role` diferente do actual → `400`
- **`POST /api/activities`**: `classId` (nonEmpty), `title` (nonEmpty, max 180), `description` (optional, max 5000), `labId` (optional), `maxGrade` (number 0.1–100, default 20), `dueDate` (isoDate | null), `status` (`draft|published|closed`, default `published`)
- **`PATCH /api/submissions/:id/grade`**: `status` (`graded|returned`), `grade` (number), `feedback` (string, optional)
- **`POST /api/experiments`**: `projectId` (nullable/optional), `labId` (nonEmpty, max 80), `title` (nonEmpty, max 160), `parameters` (record string → string|number|boolean), `results` (unknown), `summary` (array of `{label, value, unit?, highlight?}`), `notes` (optionalText 4000)
- **`POST /api/courses`**: `name` (nonEmpty, max 160), `code` (trim, min 2, max 12, uppercase)
- **`POST /api/classes`**: `name` (nonEmpty, max 140), `courseId` (min 1), `academicYear` (nonEmpty, max 20), `semester` (optional, max 40), `description` (optional, max 1000), `teacherId` (optional)
- **`POST /api/institutions`**: `name`, `slug` (lowercase, hyphens only, regex `^[a-z0-9]+(?:-[a-z0-9]+)*$`, length 2–40), `plan` (default `free`), `licensedUntil` (`licenseDateSchema | null`, opcional; null/omitido = licença sem prazo), `adminName`, `adminEmail`, `adminPassword`
- **`PATCH /api/institutions/:id`**: `name?`, `plan?`, `status?` (`active|suspended`), `licenseStatus?` (`active|inactive`), `licensedUntil?` (`licenseDateSchema | null`)

---

## 2. Modelos dos simuladores

Cada simulador tem um `LabMetadata` (id, area, mode, difficulty, durationMinutes, title, summary, objectives, theory, procedure, formulas, references, parameters) e um par `compute*(params)` + `summarize*(result)`.

### 2.1. Electrónica

| Lab | Parâmetros | Modelo | Validação de intervalo |
|-----|-----------|--------|------------------------|
| `lei-ohm-associacoes` | `topology` (serie/paralelo/mista), `vs` (V), `r1`, `r2`, `r3` (Ω) | `V=RI`, `P=VI=RI²`; série `Req=R1+R2+R3`; paralelo `1/Req=Σ1/Ri`; mista `Req=R1+(R2·R3)/(R2+R3)` | vs 1–24, Ri 10–1000 |
| `circuito-rc` | `mode` (carga/descarga), `vs` (V), `r` (Ω), `c` (µF), `v0` (V) | `τ=RC`, `Vc(t)=V∞+(V0−V∞)e^(−t/τ)`, `i(t)=((V∞−V0)/R)e^(−t/τ)`, `W=½CV²` | vs 1–24, r 100–10000, c 1–1000, v0 0–24 |
| `divisor-wheatstone` | `mode` (divisor/ponte), `vs` (V), `r1..r4` (Ω) | `Vout=Vs·R2/(R1+R2)`, `Va=Vs·R2/(R1+R2)`, `Vb=Vs·R4/(R3+R4)`, `ΔV=Va−Vb`, equilíbrio `R1/R2=R3/R4`, `RTh=(R1∥R2)+(R3∥R4)` | vs 1–24, Ri 10–1000 |
| `filtro-rc` | `r` (Ω), `c` (µF), `f` (Hz), `vin` (V) | `fc=1/(2πRC)`, `|H(f)|=1/√(1+(f/fc)²)`, `dB=20log10|H|`, `φ=−arctan(f/fc)`, `Vout=Vin|H|` | r 100–100000, c 0.01–100, f 1–100000, vin 0.1–20 |

### 2.2. Informática

| Lab | Parâmetros | Modelo | Validação de intervalo |
|-----|-----------|--------|------------------------|
| `portas-logicas` | `circuit` (meio-somador/somador-completo/mux2), `a`, `b`, `cin`, `sel` (bits 0/1) | `S=A⊕B`, `Cout=A·B`; somador completo `S=A⊕B⊕Cin`, `Cout=A·B+Cin(A⊕B)`; mux `Y=A·S̄+B·S` | bits 0/1, selector de circuito |
| `subnetting-ipv4` | `o1..o4` (octetos 0–255), `prefix` (0–32), `newPrefix` (0–32) | `Rede = IP AND Máscara`, `Broadcast = Rede OR (NOT Máscara)`, `Hosts = 2^h − 2`, `Sub-redes = 2^(novo prefixo − prefixo)` | octetos 0–255, prefix 0–32 |
| `ordenacao` | `algorithm` (bubble/insertion/selection/quick), `size` (5–20), `seed` (1–999) | Bubble/Insertion/Selection O(n²), Quick O(n log n) médio; Bubble comparações máx `n(n−1)/2` | size 5–20, seed 1–999 |
| `representacao-inteiros` | `value` (inteiro), `width` (8/16/32), `signed` (bool) | Sem sinal `0…2^w−1`; com sinal `−2^(w−1)…2^(w−1)−1`; complemento para dois `NOT(bits)+1` | width de bits pré-definido, overflow validado |

### 2.3. Mecânica

| Lab | Parâmetros | Modelo | Validação de intervalo |
|-----|-----------|--------|------------------------|
| `plano-inclinado` | `mass` (kg), `angle` (°), `muS`, `muK`, `length` (m) | `N=mg cosθ`, `F_atrito,máx=μs N`, desliza se `tanθ>μs`, `a=g(sinθ−μk cosθ)`, `t=√(2L/a)`, `v=a t` | mass 0.5–50, angle 0–60, μ 0–1, length 1–10 |
| `movimento-projectil` | `v0` (m/s), `angle` (°), `h0` (m), `g` (m/s²), `drag`, `k` | Sem ar: `x=v0cosθ·t`, `y=h0+v0sinθ·t−½gt²`, `t_voo`, `R=v0cosθ·t_voo`, `H=h0+(v0sinθ)²/(2g)`; com arrasto: `a=−gŷ−k|v|v` (RK4) | v0 1–120, angle 5–85, h0 0–50, g 1.62–24.79 |
| `sistema-massa-mola` | `m` (kg), `k` (N/m), `c` (N·s/m), `x0` (m), `v0` (m/s) | `ω0=√(k/m)`, `ζ=c/(2√(km))`, `ωd=ω0√(1−ζ²)`, `T=2π/ωd`, `mx″+cx′+kx=0`, `E=½kx²+½mv²` | m 0.1–20, k 1–500, c 0–50, x0 0.05–2, v0 −2–2 |
| `viga-biapoiada` | `length` (m), `p1` (kN), `x1` (fracção), `p2` (kN), `x2` (fracção), `q` (kN/m) | `Rb=P1x1+P2x2+qL/2`, `Ra=P1+P2+qL−Rb`, `V(x)`, `M(x)=Rax−ΣPi(x−xiL)−qx²/2` | length 1–20, p 0–100, x 0–1, q 0–50 |
| `conducao-calor` | `tHot`, `tCold` (°C), `area` (m²), `k1,k2,k3` (W/m·K), `l1,l2,l3` (m) | `Ri=Li/(ki A)`, `Rtotal=ΣRi`, `q=ΔT/Rtotal`, `q″=q/A`, `U=1/(ARtotal)`, `T1=Thot−qR1`, `T2=T1−qR2` | tHot 0–500, tCold −50–100, area 0.1–100, k 0.01–400, l 0.01–1 |

### 2.4. Testes de referência

- **Electrónica**: `packages/electronics/test/electronics.test.ts` — Lei de Ohm (série, paralelo, mista), RC (carga/descarga), Wheatstone (equilíbrio/desequilíbrio), Filtro RC (fc, ganho, fase)
- **Informática**: `packages/informatics/test/informatics.test.ts` — Portas lógicas, subnetting /24→/26 e /8→/10, ordenação (todos algoritmos), representação inteiros (complemento/overflow)
- **Mecânica**: `packages/mechanics/test/mechanics.test.ts` — Plano inclinado (deslizamento/repouso), projétil (analítico vs RK4), oscilador (regimes/energia), viga biapoiada, condução calor
- **API**: `apps/api/test/api.test.ts` — 8 grupos (saúde, auth por convite, permissões, isolamento UEM/ISPT, fluxo académico completo com pré-registo, projectos/experiências/materiais/pesquisa, administração institucional com convites, licenças institucionais)

> **Nota**: Todos os testes correm via `npm test` (26/26 pass em 29/dez/2026).
