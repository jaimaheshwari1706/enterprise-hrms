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
const EmployeeDashboardPage = lazy(() => import('../pages/employees/EmployeeDashboardPage'));
const OnJobEmployeesPage = lazy(() => import('../pages/employees/OnJobEmployeesPage'));
const AddEmployeeSinglePage = lazy(() => import('../pages/employees/AddEmployeeSinglePage'));
const OnboardingPage = lazy(() => import('../pages/employees/OnboardingPage'));
const OffboardedPage = lazy(() => import('../pages/employees/OffboardedPage'));
const LifecyclePage = lazy(() => import('../pages/employees/LifecyclePage'));
const EmployeeDocumentsPage = lazy(() => import('../pages/employees/EmployeeDocumentsPage'));
const EmployeeReportsPage = lazy(() => import('../pages/employees/EmployeeReportsPage'));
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
const SelfServiceAttendancePage = lazy(() => import('../pages/selfService/SelfServicePages').then((m) => ({ default: m.SelfServiceAttendancePage })));
const SelfServiceLeavesPage = lazy(() => import('../pages/selfService/SelfServicePages').then((m) => ({ default: m.SelfServiceLeavesPage })));
const SelfServicePayslipsPage = lazy(() => import('../pages/selfService/SelfServicePages').then((m) => ({ default: m.SelfServicePayslipsPage })));
const SelfServiceDocumentsPage = lazy(() => import('../pages/selfService/SelfServicePages').then((m) => ({ default: m.SelfServiceDocumentsPage })));
const SelfServiceExpensesPage = lazy(() => import('../pages/selfService/SelfServicePages').then((m) => ({ default: m.SelfServiceExpensesPage })));
const SelfServicePerformancePage = lazy(() => import('../pages/selfService/SelfServicePages').then((m) => ({ default: m.SelfServicePerformancePage })));
const SelfServiceAssetsExitPage = lazy(() => import('../pages/selfService/SelfServicePages').then((m) => ({ default: m.SelfServiceAssetsExitPage })));
const SelfServiceApprovalsPage = lazy(() => import('../pages/selfService/SelfServicePages').then((m) => ({ default: m.SelfServiceApprovalsPage })));
const AuditLogsPage = lazy(() => import('../pages/auditLogs/AuditLogsPage'));
const NotFoundPage = lazy(() => import('../pages/NotFoundPage'));

const HR = ['HR_ADMIN', 'SUPER_ADMIN'];
const LEADS = ['HR_ADMIN', 'SUPER_ADMIN', 'MANAGER'];

export default function AppRoutes() {
  return (
    <Routes>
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
            <Route path="/departments" element={<DepartmentsPage />} />
            <Route path="/designations" element={<DesignationsPage />} />
            <Route path="/employees" element={<OnJobEmployeesPage />} />
            <Route path="/employees/:id" element={<AddEmployeeSinglePage mode="view" />} />
            <Route path="/attendance" element={<AttendancePage />} />

            {/* Employee Module Routes matching Image 1, 2, 3 */}
            <Route path="/employee" element={<Navigate to="/employee/dashboard" replace />} />
            <Route path="/employee/dashboard" element={<EmployeeDashboardPage />} />
            <Route path="/employee/on-job" element={<OnJobEmployeesPage />} />
            <Route path="/employee/employees" element={<OnJobEmployeesPage />} />
            <Route path="/employee/add" element={<AddEmployeeSinglePage />} />
            <Route path="/employee/onboarding" element={<OnboardingPage />} />
            <Route path="/employee/offboarded" element={<OffboardedPage />} />
            <Route path="/employee/lifecycle" element={<LifecyclePage />} />
            <Route path="/employee/documents" element={<EmployeeDocumentsPage />} />
            <Route path="/employee/reports" element={<EmployeeReportsPage />} />

            {/* Leave Module Routes */}
            <Route path="/leaves" element={<MyLeavesPage />} />
            <Route path="/leaves/my-leaves" element={<MyLeavesPage />} />
            <Route path="/leaves/dashboard" element={<LeaveDashboardPage />} />
            <Route path="/leaves/team-calendar" element={<TeamCalendarPage />} />
            <Route path="/leaves/holidays" element={<HolidayCalendarPage />} />

            <Route path="/payroll" element={<MyPayrollPage />} />
            <Route path="/payroll/:id" element={<PayslipPage />} />
            <Route path="/profile" element={<ProfilePage />} />

            {/* Self Service Module Routes (Home removed — lands on My Profile) */}
            <Route path="/self-service" element={<Navigate to="/profile" replace />} />
            <Route path="/self-service/attendance" element={<SelfServiceAttendancePage />} />
            <Route path="/self-service/leaves" element={<SelfServiceLeavesPage />} />
            <Route path="/self-service/payslips" element={<SelfServicePayslipsPage />} />
            <Route path="/self-service/documents" element={<SelfServiceDocumentsPage />} />
            <Route path="/self-service/expenses" element={<SelfServiceExpensesPage />} />
            <Route path="/self-service/performance" element={<SelfServicePerformancePage />} />
            <Route path="/self-service/assets-exit" element={<SelfServiceAssetsExitPage />} />
            <Route path="/self-service/approvals" element={<SelfServiceApprovalsPage />} />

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
              <Route path="/employees/new" element={<AddEmployeeSinglePage />} />
              <Route path="/employees/:id/edit" element={<AddEmployeeSinglePage mode="edit" />} />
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
