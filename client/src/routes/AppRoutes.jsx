import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import AuthLayout from '../layouts/AuthLayout';
import DashboardLayout from '../layouts/DashboardLayout';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';
import { PageSkeleton, AppSplash } from '../components/ui';

// Route-level code splitting: each page becomes its own chunk, fetched only
// when its route is visited, instead of one large bundle shipped upfront.
const LoginPage = lazy(() => import('../pages/auth/LoginPage'));
const TenantSelectionPage = lazy(() => import('../pages/auth/TenantSelectionPage'));
const ForgotPasswordPage = lazy(() => import('../pages/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('../pages/auth/ResetPasswordPage'));
const OAuthCallbackPage = lazy(() => import('../pages/auth/OAuthCallbackPage'));
const DashboardPage = lazy(() => import('../pages/dashboard/DashboardPage'));
const OrganizationPage = lazy(() => import('../pages/organization/OrganizationPage'));
const DepartmentsPage = lazy(() => import('../pages/departments/DepartmentsPage'));
const DesignationsPage = lazy(() => import('../pages/designations/DesignationsPage'));
const EmployeesListPage = lazy(() => import('../pages/employees/EmployeesListPage'));
const EmployeeFormPage = lazy(() => import('../pages/employees/EmployeeFormPage'));
const EmployeeDetailPage = lazy(() => import('../pages/employees/EmployeeDetailPage'));
const AttendancePage = lazy(() => import('../pages/attendance/AttendancePage'));
const TeamAttendancePage = lazy(() => import('../pages/attendance/TeamAttendancePage'));

// Leave Module Pages (Matching Image 2)
const LeaveDashboardPage = lazy(() => import('../pages/leave/LeaveDashboardPage'));
const MyLeavesPage = lazy(() => import('../pages/leave/MyLeavesPage'));
const TeamCalendarPage = lazy(() => import('../pages/leave/TeamCalendarPage'));
const LeaveTypesPage = lazy(() => import('../pages/leave/LeaveTypesPage'));
const LeavePlansPage = lazy(() => import('../pages/leave/LeavePlansPage'));
const LeaveBalancesPage = lazy(() => import('../pages/leave/LeaveBalancesPage'));
const LeaveApprovalsPage = lazy(() => import('../pages/leave/LeaveApprovalsPage'));
const AccrualRulesPage = lazy(() => import('../pages/leave/AccrualRulesPage'));
const HolidayCalendarPage = lazy(() => import('../pages/leave/HolidayCalendarPage'));

const MyPayrollPage = lazy(() => import('../pages/payroll/MyPayrollPage'));
const PayrollManagementPage = lazy(() => import('../pages/payroll/PayrollManagementPage'));
const PayslipPage = lazy(() => import('../pages/payroll/PayslipPage'));
const ProfilePage = lazy(() => import('../pages/profile/ProfilePage'));
const AuditLogsPage = lazy(() => import('../pages/auditLogs/AuditLogsPage'));
const EducationDashboardPage = lazy(() => import('../pages/education/EducationDashboardPage'));
const EducationPeoplePage = lazy(() => import('../pages/education/EducationPeoplePage'));
const EducationSetupPage = lazy(() => import('../pages/education/EducationSetupPage'));
const EducationEnrollmentsPage = lazy(() => import('../pages/education/EducationEnrollmentsPage'));
const EducationAttendancePage = lazy(() => import('../pages/education/EducationAttendancePage'));
const EducationOperationsPage = lazy(() => import('../pages/education/EducationOperationsPage'));
const EducationServicesPage = lazy(() => import('../pages/education/EducationServicesPage'));
const EducationFacilitiesPage = lazy(() => import('../pages/education/EducationFacilitiesPage'));
const EducationFinancePage = lazy(() => import('../pages/education/EducationFinancePage'));
const EducationAnalyticsPage = lazy(() => import('../pages/education/EducationAnalyticsPage'));
const NotificationPreferencesPage = lazy(() => import('../pages/notifications/NotificationPreferencesPage'));
const NotFoundPage = lazy(() => import('../pages/NotFoundPage'));

const HR = ['HR_ADMIN', 'SUPER_ADMIN'];
const LEADS = ['HR_ADMIN', 'SUPER_ADMIN', 'MANAGER'];
const EDUCATION_ADMIN = ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'];
const EDUCATION_CURRICULUM = [...EDUCATION_ADMIN, 'HOD'];
const EDUCATION_ATTENDANCE = [...EDUCATION_ADMIN, 'HOD', 'FACULTY', 'CLASS_TEACHER', 'ATTENDANCE_OPERATOR', 'STUDENT'];
const EDUCATION_SERVICES = [...EDUCATION_ADMIN, 'HOD', 'FACULTY', 'STUDENT', 'PARENT'];
const EDUCATION_FINANCE = [...EDUCATION_ADMIN, 'HOD', 'STUDENT', 'PARENT'];
const EDUCATION_FACILITIES = [...EDUCATION_ADMIN, 'STUDENT', 'PARENT'];

export default function AppRoutes() {
  return (
    <Routes>
      <Route
        path="/select-tenant"
        element={
          <Suspense fallback={<AppSplash />}>
            <TenantSelectionPage />
          </Suspense>
        }
      />
      <Route
        path="/login"
        element={
          <Suspense fallback={null}>
            <LoginPage />
          </Suspense>
        }
      />

      <Route
        path="/auth/callback"
        element={
          <Suspense fallback={null}>
            <OAuthCallbackPage />
          </Suspense>
        }
      />

      <Route element={<AuthLayout />}>
        <Route
          path="/forgot-password"
          element={
            <Suspense fallback={null}>
              <ForgotPasswordPage />
            </Suspense>
          }
        />
        <Route
          path="/reset-password"
          element={
            <Suspense fallback={null}>
              <ResetPasswordPage />
            </Suspense>
          }
        />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          <Route element={<SuspendedOutlet />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route element={<RoleRoute allowed={EDUCATION_ADMIN} />}>
              <Route path="/education/students" element={<EducationPeoplePage kind="students" />} />
              <Route path="/education/enrollments" element={<EducationEnrollmentsPage />} />
              <Route path="/education/analytics" element={<EducationAnalyticsPage />} />
            </Route>
            <Route element={<RoleRoute allowed={EDUCATION_ATTENDANCE} />}>
              <Route path="/education/attendance" element={<EducationAttendancePage />} />
              <Route path="/education/operations" element={<EducationOperationsPage />} />
            </Route>
            <Route element={<RoleRoute allowed={EDUCATION_SERVICES} />}>
              <Route path="/education/services" element={<EducationServicesPage />} />
              <Route element={<RoleRoute allowed={EDUCATION_FACILITIES} />}>
                <Route path="/education/facilities" element={<EducationFacilitiesPage />} />
              </Route>
              <Route element={<RoleRoute allowed={EDUCATION_FINANCE} />}>
                <Route path="/education/finance" element={<EducationFinancePage />} />
              </Route>
            </Route>
            <Route element={<RoleRoute allowed={EDUCATION_ADMIN} />}>
              <Route path="/education/faculty" element={<EducationPeoplePage kind="faculty" />} />
            </Route>
            <Route element={<RoleRoute allowed={EDUCATION_CURRICULUM} />}>
              <Route path="/education/setup" element={<EducationSetupPage />} />
            </Route>
            <Route path="/departments" element={<DepartmentsPage />} />
            <Route path="/designations" element={<DesignationsPage />} />
            <Route path="/employees" element={<EmployeesListPage />} />
            <Route path="/employees/:id" element={<EmployeeDetailPage />} />
            <Route path="/attendance" element={<AttendancePage />} />

            {/* Leave Module Routes */}
            <Route path="/leaves" element={<MyLeavesPage />} />
            <Route path="/leaves/my-leaves" element={<MyLeavesPage />} />
            <Route path="/leaves/dashboard" element={<LeaveDashboardPage />} />
            <Route path="/leaves/team-calendar" element={<TeamCalendarPage />} />
            <Route path="/leaves/holidays" element={<HolidayCalendarPage />} />

            <Route path="/payroll" element={<MyPayrollPage />} />
            <Route path="/payroll/:id" element={<PayslipPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/notification-preferences" element={<NotificationPreferencesPage />} />

            <Route element={<RoleRoute allowed={LEADS} />}>
              <Route path="/attendance/team" element={<TeamAttendancePage />} />
              <Route path="/leaves/approvals" element={<LeaveApprovalsPage />} />
              <Route path="/leaves/balances" element={<LeaveBalancesPage />} />
            </Route>

            <Route element={<RoleRoute allowed={HR} />}>
              <Route path="/leaves/types" element={<LeaveTypesPage />} />
              <Route path="/leaves/plans" element={<LeavePlansPage />} />
              <Route path="/leaves/accrual-rules" element={<AccrualRulesPage />} />
              <Route path="/payroll/manage" element={<PayrollManagementPage />} />
              <Route path="/audit-logs" element={<AuditLogsPage />} />
              <Route path="/employees/new" element={<EmployeeFormPage />} />
              <Route path="/employees/:id/edit" element={<EmployeeFormPage />} />
              <Route path="/organization" element={<OrganizationPage />} />
            </Route>
          </Route>
        </Route>
      </Route>

      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route
        path="*"
        element={
          <Suspense fallback={<AppSplash />}>
            <NotFoundPage />
          </Suspense>
        }
      />
    </Routes>
  );
}

// Suspense boundary *inside* the layout so lazy page chunks show a page
// skeleton in the content area while the sidebar/header stay put.
function SuspendedOutlet() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Outlet />
    </Suspense>
  );
}
