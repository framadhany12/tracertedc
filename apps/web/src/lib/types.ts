import type { ApplicationStatus, CompanyStatus, JobStatus, TracerStatus } from '@tracer/shared';

// BigInt dari API selalu datang sebagai string.
export type Id = string;

export type QuestionType = 'short_text' | 'long_text' | 'number' | 'date' | 'single_choice' | 'multiple_choice' | 'scale' | 'dropdown';
export type AnswerValue = string | number | string[] | null;

export interface QuestionCondition {
  dependsOnQuestionId: Id;
  operator: 'equals' | 'not_equals' | 'in' | 'not_in' | 'answered';
  value: unknown;
  groupNo: number;
}

export interface Question {
  id: Id;
  sectionId: Id;
  code: string | null;
  type: QuestionType;
  text: string;
  helpText: string | null;
  isRequired: boolean;
  mapsTo: string | null;
  validation: { min?: number; max?: number; region?: 'country' | 'province' | 'regency' } | null;
  options: { id: Id; label: string; value: string }[];
  conditions: QuestionCondition[];
}

export interface Section {
  id: Id;
  title: string;
  description: string | null;
  questions: Question[];
}

export interface TracerCurrent {
  period: { id: Id; name: string; endsAt: string; isMandatory: boolean } | null;
  response: {
    id: Id;
    status: TracerStatus;
    lastSavedAt: string | null;
    submittedAt: string | null;
    reopenedAt: string | null;
    reopenReason: string | null;
    writable: boolean;
    /** Sedang memperbarui jawaban yang sudah terkirim (draf terpisah). */
    revising: boolean;
    revisionStartedAt: string | null;
    lastRevisedAt: string | null;
    /** Jumlah pengisian yang sudah dikirim (riwayat). */
    revisionCount: number;
    canRevise: boolean;
  } | null;
  questionnaire: { id: Id; title: string; sections: Section[] } | null;
  answers: { questionId: Id; value: AnswerValue }[];
  prefill: { questionId: Id; value: AnswerValue }[];
  portalOpen: boolean;
}

export interface StudyProgramRef {
  id: Id;
  name: string;
  level: string;
  /** Ada pada /master/study-programs; dipakai untuk menyaring keahlian sejurusan. */
  departmentId?: Id | null;
}

export interface Job {
  id: Id;
  title: string;
  description: string;
  requirements: string | null;
  employmentType: string;
  workMode: string;
  city: string | null;
  province: string | null;
  salaryMin: string | null;
  salaryMax: string | null;
  showSalary: boolean;
  minGpa: string | null;
  allStudyPrograms: boolean;
  quota: number | null;
  deadline: string;
  status: JobStatus;
  closedReason: string | null;
  publishedAt: string | null;
  /** Verifikasi admin sebelum tayang. */
  submittedAt?: string | null;
  reviewNote?: string | null;
  reviewedAt?: string | null;
  company: { id: Id; name: string; industry: string | null; city: string | null; province: string | null; website: string | null; description: string | null };
  studyPrograms: { studyProgramId: Id; studyProgram: StudyProgramRef }[];
  skills: { skillId: Id; skill: { id: Id; name: string } }[];
}

export interface Fit {
  programOk: boolean;
  gpaOk: boolean;
  matches: boolean;
}

export interface AlumniJob extends Job {
  fit: Fit;
  applicationStatus: ApplicationStatus | null;
}

export interface Interview {
  id: Id;
  scheduledAt: string;
  durationMinutes: number;
  mode: 'online' | 'offline';
  location: string | null;
  notes: string | null;
  status: 'proposed' | 'confirmed' | 'reschedule_requested' | 'declined' | 'cancelled' | 'done';
  alumniResponseNote: string | null;
}

export interface AlumniApplication {
  id: Id;
  status: ApplicationStatus;
  rejectionReason: string | null;
  meetsRequirements: boolean;
  createdAt: string;
  statusChangedAt: string | null;
  jobPosting: { id: Id; title: string; city: string | null; workMode: string; company: { name: string } };
  histories: { toStatus: ApplicationStatus; createdAt: string; note: string | null }[];
  interviews: Interview[];
  careerEntries: { id: Id }[];
  /** Sisa kesempatan alumni mengaktifkan kembali lamaran yang ditarik (maks 1). */
  reactivationsLeft: number;
  reactivationCount: number;
  jobOpen: boolean;
}

export interface CareerEntry {
  id: Id;
  activityType: string;
  employmentType: string | null;
  organizationName: string | null;
  position: string | null;
  fieldRelevance: string | null;
  province: string | null;
  startDate: string;
  endDate: string | null;
  isCurrent: boolean;
  source: 'manual' | 'questionnaire' | 'hired';
  salaryAmount: string | null;
  salaryRange: { label: string } | null;
}

export interface Skill {
  id: Id;
  /** Selalu UPPERCASE. */
  name: string;
  /** Prodi tempat keahlian dipakai (alumni prodi tsb. / loker yang menargetkannya). */
  studyProgramIds?: Id[];
}

export interface ProfileCheck {
  key: 'headline' | 'summary' | 'domicile' | 'email' | 'phone' | 'skills' | 'cv';
  label: string;
  done: boolean;
}

/** Status akses portal alumni: profil lengkap + kuesioner tracer terkirim. */
export interface AccessGate {
  open: boolean;
  profile: { complete: boolean; missing: string[] };
  tracer: { completed: boolean; periodId: string | null };
}

/** Satu pengiriman kuesioner dalam riwayat pengisian. */
export interface TracerRevision {
  revisionNo: number;
  submittedAt: string;
  isInitial: boolean;
  changedCount: number;
  items: { questionId: Id; code: string | null; section: string; question: string; answer: string; changed: boolean }[];
}

export interface AlumniProfile {
  id: Id;
  nim: string;
  name: string;
  email: string | null;
  phone: string | null;
  gpa: string | null;
  graduationDate: string;
  headline: string | null;
  summary: string | null;
  province: string | null;
  city: string | null;
  openToWork: boolean;
  talentVisible: boolean;
  profileCompleteness: number;
  checklist: ProfileCheck[];
  profileComplete: boolean;
  emailLocked: boolean;
  phoneLocked: boolean;
  studyProgram: StudyProgramRef;
  skills: { skillId: Id; skill: Skill }[];
  documents: { id: Id; type: string; title: string }[];
}

export interface Company {
  id: Id;
  name: string;
  industry: string | null;
  nib: string | null;
  npwp: string | null;
  address: string | null;
  city: string | null;
  province: string | null;
  website: string | null;
  description: string | null;
  contactName: string | null;
  contactPosition: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  studyPrograms: { studyProgramId: Id; studyProgram: StudyProgramRef }[];
  status: CompanyStatus;
  rejectionReason: string | null;
  verifiedAt: string | null;
}

export type CooperationType = 'rekrutmen' | 'magang' | 'penelitian' | 'pelatihan' | 'praktisi_mengajar' | 'lainnya';
export type CooperationStatus = 'submitted' | 'in_review' | 'accepted' | 'rejected' | 'cancelled';

export interface CooperationRequest {
  id: Id;
  /** Satu pengajuan bisa mencakup beberapa jenis kerja sama. */
  types: { type: CooperationType }[];
  title: string;
  description: string;
  proposedStartDate: string | null;
  status: CooperationStatus;
  responseNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  studyPrograms: { studyProgramId: Id; studyProgram: StudyProgramRef }[];
  submittedBy: { name: string; email: string | null };
  reviewedBy: { name: string } | null;
}

export interface CooperationMine {
  canSubmit: boolean;
  companyStatus: CompanyStatus;
  requests: CooperationRequest[];
}

export interface AdminCooperationRequest extends CooperationRequest {
  company: {
    id: Id;
    name: string;
    industry: string | null;
    city: string | null;
    province: string | null;
    status: CompanyStatus;
    contactName: string | null;
    contactPosition: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
  };
}

export interface CompanyMine {
  company: Company;
  memberRole: 'owner' | 'recruiter';
  logs: { id: Id; fromStatus: string | null; toStatus: CompanyStatus; reason: string | null; createdAt: string }[];
  documents: { id: Id; type: 'nib' | 'akta' | 'npwp' | 'siup' | 'other'; createdAt: string }[];
  missingForSubmit: string[];
}

export interface EmployerJob extends Omit<Job, 'company' | 'studyPrograms' | 'skills'> {
  applicationCounts: Partial<Record<ApplicationStatus, number>>;
}

export interface Applicant {
  id: Id;
  status: ApplicationStatus;
  meetsRequirements: boolean;
  createdAt: string;
  statusChangedAt: string | null;
  alumni: { name: string; phone: string | null; graduationYear: number; gpa: string | null; headline: string | null; studyProgram: { name: string; level: string } };
}

export interface ApplicationDetail {
  id: Id;
  status: ApplicationStatus;
  coverLetter: string | null;
  meetsRequirements: boolean;
  rejectionReason: string | null;
  internalNotes: string | null;
  createdAt: string;
  jobPosting: { id: Id; title: string };
  alumni: {
    name: string;
    nim: string;
    email: string | null;
    phone: string | null;
    gpa: string | null;
    graduationYear: number;
    headline: string | null;
    summary: string | null;
    city: string | null;
    province: string | null;
    studyProgram: { name: string; level: string };
    skills: { skill: Skill }[];
    careerEntries: CareerEntry[];
    certifications: AlumniAchievement[];
  };
  histories: { id: Id; fromStatus: string | null; toStatus: ApplicationStatus; note: string | null; createdAt: string }[];
  interviews: Interview[];
  cvDocument: { id: Id; title: string } | null;
  conversation: { id: Id } | null;
}

export interface TracerPeriod {
  id: Id;
  name: string;
  status: 'draft' | 'active' | 'closed';
  startsAt: string;
  endsAt: string;
  graduationYearFrom: number;
  graduationYearTo: number;
  isMandatory: boolean;
  questionnaire: { id: Id; title: string; version: number };
}

export interface MonitoringRow {
  studyProgram: StudyProgramRef & { pddiktiCode: string };
  total: number;
  belumMengisi: number;
  sedangMengisi: number;
  selesai: number;
  contactMissing: number;
  iku1Count: number;
  avgWaitingMonths: number | null;
}

export interface ResponseRow {
  id: Id;
  status: TracerStatus;
  submittedAt: string | null;
  lastSavedAt: string | null;
  alumni: { id: Id; nim: string; name: string; email: string | null; phone: string | null; contactMissing: boolean; graduationYear: number; studyProgram: { name: string } };
}

export interface AdminCompany extends Company {
  updatedAt: string;
  documents: { id: Id; type: string; createdAt: string }[];
  members: { userId: Id; role: string; user: { name: string; email: string | null; phone: string | null; emailVerifiedAt: string | null; createdAt: string } }[];
  /** Isian yang belum lengkap untuk pengajuan mandiri; tidak menghalangi verifikasi manual. */
  missingForSubmit: string[];
  verificationLogs: { id: Id; fromStatus: string | null; toStatus: CompanyStatus; reason: string | null; createdAt: string; actor: { name: string } | null }[];
  _count: { jobPostings: number };
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string | null;
  data: { url?: string; prompt?: string; applicationId?: string; organizationName?: string; position?: string } | null;
  readAt: string | null;
  createdAt: string;
}

export interface StatsProgress {
  year: number | null; // null = semua tahun
  years: number[];
  total: number;
  selesai: number;
  sedang: number;
  belum: number;
  programs: { name: string; level: string; total: number; selesai: number; sedang: number; belum: number }[];
}

type Count = { key: string; count: number };

export interface StatsDashboard {
  scope: 'semua' | 'terbatas';
  /** Prodi yang sedang difilter (hanya admin seluruh kampus). */
  program: { id: string; level: string; name: string } | null;
  year: number | null;
  years: number[];
  totals: { alumni: number; respondents: number; responseRate: number | null; studyPrograms: number };
  outcomes: {
    workingRate: number | null;
    ikuRate: number | null;
    avgWaitingMonths: number | null;
    salaryAboveThresholdRate: number | null;
    activity: Count[];
    waiting: Count[];
    salary: { label: string; count: number }[];
  };
  companies: {
    registered: { approved: number; pending: number; rejected: number; suspended: number; draft: number } | null;
    topIndustries: { industry: string; count: number }[] | null;
    openJobs: number;
    withOpenJobs: number;
    withApplicants: number;
    hiring: number;
  };
  applications: { total: number; byStatus: Count[] };
  trend: { year: number; alumni: number; respondents: number }[];
  programs: {
    level: string;
    name: string;
    alumni: number;
    respondents: number;
    responseRate: number | null;
    workingRate: number | null;
    ikuRate: number | null;
    avgWaitingMonths: number | null;
  }[];
  progress: StatsProgress;
  questionnaire: StatsQuestionnaire;
}

type LabeledCount = { key: string; label: string; count: number };

/** Rekap isian kuesioner tracer (respons terkirim terbaru tiap alumni). */
export interface StatsQuestionnaire {
  relevance: LabeledCount[]; // F14
  educationLevel: LabeledCount[]; // F15
  competencies: { key: string; name: string; atGraduation: number | null; required: number | null; respondents: number; belowRequiredRate: number | null }[]; // F17
  employerType: LabeledCount[]; // F1101
  workScope: LabeledCount[]; // F5D
  jobSearch: { answered: number; items: LabeledCount[] }; // F4
  applications: { sent: number | null; responded: number | null; interviewed: number | null; respondents: number }; // F6, F7, F7A
  learning: { key: string; label: string; score: number | null; respondents: number }[]; // F21–F37
}

export interface PublicStats {
  year: number | null;
  years: number[];
  alumni: number;
  respondents: number;
  responseRate: number | null;
  studyPrograms: number;
  partnerCompanies: number;
  progress: StatsProgress;
}

/** Peluang di halaman publik: lowongan dibuka (bisa per prodi) & seminar yang akan datang. */
export interface PublicOpportunities {
  openJobs: number;
  upcomingSeminars: number;
  /** Alumni berbeda yang pernah melamar lowongan di portal. */
  alumniApplied: number;
  /** Alumni berbeda yang pernah diundang melamar oleh perusahaan. */
  alumniInvited: number;
}

// ---------------------------------------------------------------- publik: loker & seminar

export interface PublicJob {
  id: Id;
  title: string;
  description: string;
  employmentType: string;
  workMode: string;
  city: string | null;
  province: string | null;
  showSalary: boolean;
  salaryMin: string | null;
  salaryMax: string | null;
  allStudyPrograms: boolean;
  deadline: string;
  publishedAt: string | null;
  studyPrograms: { studyProgram: StudyProgramRef }[];
}

export interface PublicJobGroup {
  company: {
    id: Id;
    name: string;
    industry: string | null;
    city: string | null;
    province: string | null;
    website: string | null;
    description: string | null;
    studyPrograms: { studyProgram: StudyProgramRef }[];
  };
  jobs: PublicJob[];
}

export type SeminarMode = 'offline' | 'online' | 'hybrid';
export type SeminarStatus = 'draft' | 'pending' | 'rejected' | 'published' | 'cancelled';
/** Diturunkan server dari status + jadwal; 'completed' = terlaksana. */
export type SeminarPhase = 'draft' | 'pending' | 'rejected' | 'cancelled' | 'upcoming' | 'ongoing' | 'completed';
export type SeminarParticipantType = 'alumni' | 'mahasiswa' | 'umum' | 'perusahaan';

export interface PublicSeminar {
  id: Id;
  title: string;
  description: string;
  speaker: string | null;
  startsAt: string;
  endsAt: string | null;
  mode: SeminarMode;
  location: string | null;
  quota: number | null;
  registrationDeadline: string | null;
  status: SeminarStatus;
  phase: SeminarPhase;
  /** Penyelenggara bila diusulkan perusahaan mitra; null = kampus. */
  company: { name: string } | null;
  registered: number;
  seatsLeft: number | null;
  registrationOpen: boolean;
  /** Gambar flyer; publik lewat /public/seminars/:id/flyer, admin lewat URL bertanda tangan. */
  flyerUrl: string | null;
}

export interface AlumniSeminar extends PublicSeminar {
  myRegistration: boolean;
  /** Hanya terisi bila alumni sudah terdaftar. */
  meetingUrl: string | null;
}

export interface AdminSeminar extends Omit<PublicSeminar, 'company'> {
  meetingUrl: string | null;
  companyId: Id | null;
  company: { id: Id; name: string; contactName: string | null; contactPhone: string | null; contactEmail: string | null } | null;
  /** Alasan penolakan / catatan admin untuk usulan perusahaan. */
  reviewNote: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  createdAt: string;
  createdBy?: { name: string };
}

export interface SeminarRegistrationResult {
  title: string;
  startsAt: string;
  endsAt: string | null;
  mode: SeminarMode;
  location: string | null;
  meetingUrl: string | null;
}

export interface SeminarRegistration {
  id: Id;
  name: string;
  email: string;
  phone: string | null;
  institution: string | null;
  participantType: SeminarParticipantType;
  createdAt: string;
}

export interface AdminJobRow extends Omit<Job, 'company' | 'studyPrograms' | 'skills'> {
  company: { id: Id; name: string; status: CompanyStatus };
  _count: { applications: number };
}

// ---------------------------------------------------------------- info situs (super admin)

export type ContactAudience = 'alumni' | 'employer';
export interface ContactPerson {
  name: string;
  position: string | null;
  phone: string | null;
  email: string | null;
  audience: ContactAudience[];
}
export interface Accreditation {
  url: string;
  label: string;
}

/** Entri menu "Sertifikasi & pengalaman" alumni. */
export type AchievementCategory = 'sertifikasi' | 'pelatihan' | 'seminar' | 'organisasi';
export interface AlumniAchievement {
  id: Id;
  category: AchievementCategory;
  name: string;
  issuer: string | null;
  role: string | null;
  issuedAt: string | null;
  expiresAt: string | null;
  credentialUrl: string | null;
}
