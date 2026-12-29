import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import Splash from './components/Splash';
import CookieBanner from './components/CookieBanner';
import AppLayout from './layouts/AppLayout';
import { useAuth } from './context/AuthContext';
import { OrganizationProvider } from './context/OrganizationContext';
import type { Role } from './types';
import { isAcademicDepartmentUser } from './services/teacherOversightService';

const Login = lazy(() => import('./pages/Login'));
const KirishHavola = lazy(() => import('./pages/KirishHavola'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const LeaderDashboard = lazy(() => import('./pages/LeaderDashboard'));
const Groups = lazy(() => import('./pages/Groups'));
const Students = lazy(() => import('./pages/Students'));
const Attendance = lazy(() => import('./pages/Attendance'));
const QuickAttendance = lazy(() => import('./pages/QuickAttendance'));
const FaceKiosk = lazy(() => import('./pages/FaceKiosk'));
const Warnings = lazy(() => import('./pages/Warnings'));
const Reports = lazy(() => import('./pages/Reports'));
const Users = lazy(() => import('./pages/Users'));
const Assistant = lazy(() => import('./pages/Assistant'));
const Settings = lazy(() => import('./pages/Settings'));
const Chat = lazy(() => import('./pages/Chat'));
const ParentPage = lazy(() => import('./pages/ParentPage'));
const DutySchedule = lazy(() => import('./pages/DutySchedule'));
const LessonSchedule = lazy(() => import('./pages/LessonSchedule'));
const AcademicDepartment = lazy(() => import('./pages/AcademicDepartment'));
const Statistika = lazy(() => import('./pages/Statistika'));
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'));
const TermsOfUse = lazy(() => import('./pages/TermsOfUse'));

function warmPages() {
  void import('./pages/AdminDashboard');
  void import('./pages/LeaderDashboard');
  void import('./pages/Groups');
  void import('./pages/Students');
  void import('./pages/Attendance');
  void import('./pages/QuickAttendance');
  void import('./pages/Warnings');
  void import('./pages/Reports');
  void import('./pages/Users');
  void import('./pages/DutySchedule');
  void import('./pages/Settings');
}
const idleCb = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
if (idleCb) idleCb(warmPages, { timeout: 5000 });
else setTimeout(() => { if (document.visibilityState === 'visible') warmPages(); }, 7000);

const HOME: Record<Role, string> = {
  admin: '/admin',
  manaviyatchi: '/admin',
  direktor: '/admin',
  group_leader: '/guruh-rahbari',
  navbatchi: '/navbatchi',
  davomatchi: '/davomat-belgilash',
  davomatchi_plus: '/dars-jadvali',
  teacher: '/dars-jadvali'
};

function AcademicDepartmentRoute({ children }: { children: JSX.Element }) {
  const { user, loading } = useAuth();
  if (loading) return <Splash />;
  if (!user) return <Navigate to="/login" replace />;
  if (!isAcademicDepartmentUser(user)) return <Navigate to="/" replace />;
  return children;
}

function Home() {
  const { user, loading } = useAuth();
  if (loading) return <Splash />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={HOME[user.role] ?? '/guruh-rahbari'} replace />;
}

export default function App() {
  return (
    <OrganizationProvider>
      <>
      <Suspense fallback={<Splash />}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/kirish-havola" element={<KirishHavola />} />
          <Route path="/ota-ona" element={<ParentPage />} />
          <Route path="/maxfiylik-siyosati" element={<PrivacyPolicy />} />
          <Route path="/foydalanish-shartlari" element={<TermsOfUse />} />
          <Route path="/" element={<Home />} />
          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              <Route path="/guruhlar" element={<Groups />} />
              <Route path="/oquvchilar" element={<Students />} />
              <Route path="/davomat" element={<Attendance />} />
              <Route path="/ogohlantirishlar" element={<Warnings />} />
              <Route path="/hisobotlar" element={<Reports />} />
              <Route path="/sozlamalar" element={<Settings />} />
              <Route path="/chat" element={<Chat />} />
              <Route path="/dars-jadvali" element={<LessonSchedule />} />
              <Route path="/oquv-bolimi" element={<AcademicDepartmentRoute><AcademicDepartment /></AcademicDepartmentRoute>} />
              <Route element={<ProtectedRoute roles={['admin', 'navbatchi', 'davomatchi', 'davomatchi_plus', 'teacher']} />}>
                <Route path="/davomat-belgilash" element={<QuickAttendance />} />
                <Route path="/kiosk" element={<FaceKiosk />} />
              </Route>
              <Route element={<ProtectedRoute roles={['admin', 'manaviyatchi', 'direktor']} />}>
                <Route path="/admin" element={<AdminDashboard />} />
                <Route path="/navbatchilar" element={<DutySchedule />} />
                <Route path="/statistika" element={<Statistika />} />
              </Route>
              <Route element={<ProtectedRoute roles={['admin']} />}>
                <Route path="/foydalanuvchilar" element={<Users />} />
              </Route>
              <Route element={<ProtectedRoute roles={['admin', 'direktor']} />}>
                <Route path="/ai-yordamchi" element={<Assistant />} />
              </Route>
              <Route element={<ProtectedRoute roles={['group_leader']} />}>
                <Route path="/guruh-rahbari" element={<LeaderDashboard />} />
              </Route>
              <Route element={<ProtectedRoute roles={['navbatchi']} />}>
                <Route path="/navbatchi" element={<DutySchedule />} />
              </Route>
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <CookieBanner />
      </>
    </OrganizationProvider>
  );
}
