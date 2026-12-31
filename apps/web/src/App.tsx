import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { RequireAuth, RequireRole } from './components/RequireAuth'
import MainLayout from './components/layout/MainLayout'
import { PageLoader } from './components/ui'
import { Login } from './pages/auth/Login'
import { Register } from './pages/auth/Register'
import { ConfirmEmail } from './pages/auth/ConfirmEmail'
import { ForgotPassword } from './pages/auth/ForgotPassword'
import { ResetPassword } from './pages/auth/ResetPassword'
import { Dashboard } from './pages/Dashboard'
import { Engineering } from './pages/Engineering'
import { Laboratories } from './pages/Laboratories'
import { LabDetail } from './pages/LabDetail'
import { Projects } from './pages/Projects'
import { ProjectDetail } from './pages/ProjectDetail'
import { Classes } from './pages/Classes'
import { ClassDetail } from './pages/ClassDetail'
import { Materials } from './pages/Materials'
import { Activities } from './pages/Activities'
import { ActivityDetail } from './pages/ActivityDetail'
import { Reports } from './pages/Reports'
import { Administration } from './pages/Administration'
import { Institutions } from './pages/Institutions'
import { PlatformUsers } from './pages/PlatformUsers'
import { Settings } from './pages/Settings'
import { SearchPage } from './pages/SearchPage'
import { NotFound } from './pages/NotFound'

const Simulator = lazy(() => import('./pages/Simulator'))

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Área pública */}
        <Route path="/login" element={<Login />} />
        <Route path="/registo" element={<Register />} />
        <Route path="/confirmar-email" element={<ConfirmEmail />} />
        <Route path="/recuperar-password" element={<ForgotPassword />} />
        <Route path="/redefinir-password" element={<ResetPassword />} />

        {/* Área autenticada */}
        <Route element={<RequireAuth />}>
          <Route element={<MainLayout />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/engenharias" element={<Engineering />} />
            <Route path="/laboratorios" element={<Laboratories />} />
            <Route path="/laboratorios/:labId" element={<LabDetail />} />
            <Route
              path="/laboratorios/:labId/simulador"
              element={
                <Suspense fallback={<PageLoader label="A preparar o simulador…" />}>
                  <Simulator />
                </Suspense>
              }
            />
            <Route path="/projectos" element={<Projects />} />
            <Route path="/projectos/:id" element={<ProjectDetail />} />
            <Route path="/turmas" element={<Classes />} />
            <Route path="/turmas/:id" element={<ClassDetail />} />
            <Route path="/estudantes" element={<Navigate to="/turmas" replace />} />
            <Route path="/materiais" element={<Materials />} />
            <Route path="/actividades" element={<Activities />} />
            <Route path="/actividades/:id" element={<ActivityDetail />} />
            <Route
              path="/relatorios"
              element={
                <RequireRole roles={['teacher', 'admin']}>
                  <Reports />
                </RequireRole>
              }
            />
            <Route
              path="/administracao"
              element={
                <RequireRole roles={['admin']}>
                  <Administration />
                </RequireRole>
              }
            />
            <Route
              path="/instituicoes"
              element={
                <RequireRole roles={['superadmin']}>
                  <Institutions />
                </RequireRole>
              }
            />
            <Route
              path="/utilizadores"
              element={
                <RequireRole roles={['superadmin']}>
                  <PlatformUsers />
                </RequireRole>
              }
            />
            <Route path="/configuracoes" element={<Settings />} />
            <Route path="/pesquisa" element={<SearchPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

export default App
