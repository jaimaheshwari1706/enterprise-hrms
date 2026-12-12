import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  Clock, Calendar, CheckCircle2, Users, ExternalLink, Heart, Send,
  Plus, ChevronLeft, ChevronRight, Cake, PartyPopper, UserPlus,
  FileText, Award, BarChart3, HelpCircle, ArrowRight, Check,
  Sparkles, MessageSquare, LogIn, LogOut, ChevronDown, ChevronUp, AlertCircle,
  Inbox, X, CalendarDays, CheckSquare
} from 'lucide-react';
import clsx from 'clsx';
import { selectCurrentUser } from '../../features/auth/authSlice';
import HRDashboard from './HRDashboard';
import ManagerDashboard from './ManagerDashboard';
import EmployeeDashboard from './EmployeeDashboard';
import EducationDashboardPage from '../education/EducationDashboardPage';

// Renders the correct role-specific dashboard. HR_ADMIN/SUPER_ADMIN see the
// org-wide view, MANAGER sees their team, everyone else sees their own
// personal dashboard.
export default function DashboardPage() {
  const user = useSelector(selectCurrentUser);

  if (['SCHOOL', 'COLLEGE'].includes(user?.tenant?.type)) {
    return <EducationDashboardPage />;
  }

  if (user?.role === 'HR_ADMIN' || user?.role === 'SUPER_ADMIN') {
    return <HRDashboard />;
  }
  if (user?.role === 'MANAGER') {
    return <ManagerDashboard />;
  }
  return <EmployeeDashboard />;
}
