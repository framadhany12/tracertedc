import type { UserRole } from '@tracer/shared';
import { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { ButtonLink, Loading, PageHeader } from './components/ui';
import { homePathFor, useAuth } from './lib/auth';
import { AlumniPage } from './pages/admin/AlumniPage';
import { AlumniCareerPage, AlumniCvRedirectPage } from './pages/admin/AlumniCareerPage';
import { CompaniesPage } from './pages/admin/CompaniesPage';
import { ProgramJobsPage, ProgramSeminarsPage } from './pages/admin/ProgramJobsSeminarsPages';
import { JobReviewsPage } from './pages/admin/JobReviewsPage';
import { ImportPage } from './pages/admin/ImportPage';
import { MonitoringPage } from './pages/admin/MonitoringPage';
import { PeriodsPage } from './pages/admin/PeriodsPage';
import { StatisticsPage } from './pages/admin/StatisticsPage';
import { QuestionnaireEditorPage, QuestionnairesPage } from './pages/admin/QuestionnairesPage';
import { ExportsPage, FinalReportPage, MessageReportsPage } from './pages/admin/ReportsExportsPages';
import { LoginAsPage } from './pages/admin/LoginAsPage';
import { ApplicationsPage } from './pages/alumni/ApplicationsPage';
import { CareerPage } from './pages/alumni/CareerPage';
import { HomePage } from './pages/alumni/HomePage';
import { InvitationsPage } from './pages/alumni/InvitationsPage';
import { JobDetailPage } from './pages/alumni/JobDetailPage';
import { JobsPage } from './pages/alumni/JobsPage';
import { PrivacyPage } from './pages/alumni/PrivacyPage';
import { AlumniSeminarsPage } from './pages/alumni/SeminarsPage';
import { ProfilePage } from './pages/alumni/ProfilePage';
import { TracerPage } from './pages/alumni/TracerPage';
import { ActivationPage, ForgotPage, ResetPage, VerifyEmailPage } from './pages/auth/AccountPages';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterEmployerPage } from './pages/auth/RegisterEmployerPage';
import { ChatPage } from './pages/ChatPage';
import { ContactsPage } from './pages/ContactsPage';
import { SiteInfoPage } from './pages/super/SiteInfoPage';
import { ApplicantsPage } from './pages/employer/ApplicantsPage';
import { ApplicationDetailPage } from './pages/employer/ApplicationDetailPage';
import { CompanyPage } from './pages/employer/CompanyPage';
import { CooperationPage } from './pages/employer/CooperationPage';
import { EmployerSeminarsPage } from './pages/employer/SeminarsPage';
import { CooperationAdminPage } from './pages/admin/CooperationAdminPage';
import { JobFormPage } from './pages/employer/JobFormPage';
import { RecruitmentPage } from './pages/employer/RecruitmentPage';
import { TalentsPage } from './pages/employer/TalentsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { LandingPage } from './pages/public/LandingPage';
import { PublicJobsPage } from './pages/public/PublicJobsPage';
import { PublicSeminarsPage } from './pages/public/PublicSeminarsPage';
import { PublicStatsPage } from './pages/public/PublicStatsPage';
import { SeminarsAdminPage } from './pages/admin/SeminarsAdminPage';
import { JobsAdminPage } from './pages/super/JobsAdminPage';
import { SecurityPage } from './pages/SecurityPage';
import { JurusanPage } from './pages/super/JurusanPage';
import { AdminsPage, AuditPage, ExportMappingsPage, MasterDataPage, SettingsPage, SuperDashboardPage } from './pages/super/SuperAdminPages';

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <Loading what="sesi" />;
  if (!user) return <Navigate to="/masuk" replace state={{ from: location.pathname }} />;
  // Super admin tanpa 2FA: API menolak semua selain /auth, jadi arahkan langsung ke pengaturan keamanan.
  if (user.twoFactorSetupRequired && location.pathname !== '/keamanan') return <Navigate to="/keamanan" replace />;
  // Sandi sementara dari admin: API menolak semua selain /auth sampai sandi diganti.
  if (user.mustChangePassword && location.pathname !== '/keamanan') return <Navigate to="/keamanan" replace />;
  return <>{children}</>;
}

/** Hanya menyembunyikan halaman; hak akses sebenarnya dicek ulang oleh guard API. */
function RoleRoute({ roles, universityOnly, children }: { roles: UserRole[]; universityOnly?: boolean; children: ReactNode }) {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role)) return <NotFound />;
  if (universityOnly && user.adminScope !== 'universitas') return <NotFound />;
  return <>{children}</>;
}

function NotFound() {
  const { user } = useAuth();
  return (
    <div className="max-w-prose">
      <PageHeader title="Halaman tidak ditemukan">Alamat ini tidak ada atau bukan untuk peran akun Anda.</PageHeader>
      <ButtonLink to={user ? homePathFor(user) : '/masuk'}>Ke halaman utama</ButtonLink>
    </div>
  );
}

const ALUMNI: UserRole[] = ['alumni'];
const EMPLOYER: UserRole[] = ['employer'];
const CHAT: UserRole[] = ['alumni', 'employer'];
const ADMIN: UserRole[] = ['admin_tracer', 'super_admin'];
const SUPER: UserRole[] = ['super_admin'];

const r = (roles: UserRole[], el: ReactNode, universityOnly = false) => (
  <RoleRoute roles={roles} universityOnly={universityOnly}>
    {el}
  </RoleRoute>
);

export function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/statistik" element={<PublicStatsPage />} />
      <Route path="/loker" element={<PublicJobsPage />} />
      <Route path="/seminar" element={<PublicSeminarsPage />} />
      <Route path="/masuk" element={<LoginPage />} />
      <Route path="/daftar-perusahaan" element={<RegisterEmployerPage />} />
      <Route path="/aktivasi/:token" element={<ActivationPage />} />
      <Route path="/lupa-sandi" element={<ForgotPage />} />
      <Route path="/reset-sandi/:token" element={<ResetPage />} />
      <Route path="/verifikasi-email/:token" element={<VerifyEmailPage />} />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route path="/beranda" element={r(ALUMNI, <HomePage />)} />
        <Route path="/tracer" element={r(ALUMNI, <TracerPage />)} />
        <Route path="/lowongan" element={r(ALUMNI, <JobsPage />)} />
        <Route path="/lowongan/:id" element={r(ALUMNI, <JobDetailPage />)} />
        <Route path="/undangan" element={r(ALUMNI, <InvitationsPage />)} />
        <Route path="/lamaran" element={r(ALUMNI, <ApplicationsPage />)} />
        <Route path="/seminar-alumni" element={r(ALUMNI, <AlumniSeminarsPage />)} />
        <Route path="/karier" element={r(ALUMNI, <CareerPage />)} />
        <Route path="/profil" element={r(ALUMNI, <ProfilePage />)} />
        <Route path="/privasi" element={r(ALUMNI, <PrivacyPage />)} />
        <Route path="/pesan" element={r(CHAT, <ChatPage />)} />
        <Route path="/kontak" element={r(CHAT, <ContactsPage />)} />
        <Route path="/pesan/:id" element={r(CHAT, <ChatPage />)} />

        <Route path="/perusahaan" element={r(EMPLOYER, <CompanyPage />)} />
        <Route path="/perusahaan/kerja-sama" element={r(EMPLOYER, <CooperationPage />)} />
        <Route path="/perusahaan/seminar" element={r(EMPLOYER, <EmployerSeminarsPage />)} />
        <Route path="/rekrutmen" element={r(EMPLOYER, <RecruitmentPage />)} />
        <Route path="/rekrutmen/talenta" element={r(EMPLOYER, <TalentsPage />)} />
        <Route path="/rekrutmen/lowongan-baru" element={r(EMPLOYER, <JobFormPage />)} />
        <Route path="/rekrutmen/lowongan/:id" element={r(EMPLOYER, <ApplicantsPage />)} />
        <Route path="/rekrutmen/lowongan/:id/ubah" element={r(EMPLOYER, <JobFormPage />)} />
        <Route path="/rekrutmen/lamaran/:id" element={r(EMPLOYER, <ApplicationDetailPage />)} />

        <Route path="/admin/statistik" element={r(ADMIN, <StatisticsPage />)} />
        <Route path="/admin/monitoring" element={r(ADMIN, <MonitoringPage />)} />
        <Route path="/admin/alumni" element={r(ADMIN, <AlumniPage />, true)} />
        <Route path="/admin/karier-alumni" element={r(ADMIN, <AlumniCareerPage />)} />
        <Route path="/admin/karier-alumni/:id/cv" element={r(ADMIN, <AlumniCvRedirectPage />)} />
        <Route path="/admin/lowongan-prodi" element={r(ADMIN, <ProgramJobsPage />)} />
        <Route path="/admin/info-seminar" element={r(ADMIN, <ProgramSeminarsPage />)} />
        <Route path="/admin/impor" element={r(ADMIN, <ImportPage />, true)} />
        <Route path="/admin/ekspor" element={r(ADMIN, <ExportsPage />)} />
        <Route path="/admin/laporan-akhir" element={r(ADMIN, <FinalReportPage />)} />
        <Route path="/admin/login-as" element={r(ADMIN, <LoginAsPage />, true)} />
        <Route path="/admin/periode" element={r(ADMIN, <PeriodsPage />, true)} />
        <Route path="/admin/kuesioner" element={r(ADMIN, <QuestionnairesPage />, true)} />
        <Route path="/admin/kuesioner/:id" element={r(ADMIN, <QuestionnaireEditorPage />, true)} />
        <Route path="/admin/perusahaan" element={r(ADMIN, <CompaniesPage />, true)} />
        <Route path="/admin/lowongan" element={r(ADMIN, <JobReviewsPage />, true)} />
        <Route path="/admin/kerja-sama" element={r(ADMIN, <CooperationAdminPage />, true)} />
        <Route path="/admin/seminar" element={r(ADMIN, <SeminarsAdminPage />, true)} />
        <Route path="/admin/laporan-pesan" element={r(ADMIN, <MessageReportsPage />, true)} />

        <Route path="/super/dasbor" element={r(SUPER, <SuperDashboardPage />)} />
        <Route path="/super/jurusan" element={r(SUPER, <JurusanPage />)} />
        <Route path="/super/loker" element={r(SUPER, <JobsAdminPage />)} />
        <Route path="/super/loker/baru" element={r(SUPER, <JobFormPage admin />)} />
        <Route path="/super/loker/:id/ubah" element={r(SUPER, <JobFormPage admin />)} />
        <Route path="/super/master" element={r(SUPER, <MasterDataPage />)} />
        <Route path="/super/admin" element={r(SUPER, <AdminsPage />)} />
        <Route path="/super/pengaturan" element={r(SUPER, <SettingsPage />)} />
        <Route path="/super/kontak" element={r(SUPER, <SiteInfoPage />)} />
        <Route path="/super/pemetaan-ekspor" element={r(SUPER, <ExportMappingsPage />)} />
        <Route path="/super/audit" element={r(SUPER, <AuditPage />)} />

        <Route path="/keamanan" element={<SecurityPage />} />
        <Route path="/notifikasi" element={<NotificationsPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
