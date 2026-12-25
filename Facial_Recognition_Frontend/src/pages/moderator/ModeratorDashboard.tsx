import { Routes, Route, Navigate } from 'react-router-dom';
import { Home, BarChart3, FileText, Users, GraduationCap, Archive, UserCheck, Briefcase } from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import ModeratorDashboardHome from './ModeratorDashboardHome';
import AttendanceOverview from './AttendanceOverview';
import AttendanceLogs from './AttendanceLogs';
import CollegeManagement from './CollegeManagement';
import ShsManagement from './ShsManagement';
import FacultyManagement from './FacultyManagement';
import GuestsManagement from './GuestsManagement';
import ModeratorArchives from './ModeratorArchives';

const ModeratorDashboard = () => {
  const navItems = [
    { path: '/moderator', label: 'Dashboard', icon: <Home size={20} />, section: 'MAIN' },
    { path: '/moderator/attendance-overview', label: 'Attendance overview', icon: <BarChart3 size={20} />, section: 'MAIN' },
    { path: '/moderator/attendance-logs', label: 'Attendance logs', icon: <FileText size={20} />, section: 'MAIN' },
    
    { path: '/moderator/college', label: 'College', icon: <Users size={20} />, section: 'GROUPS' },
    { path: '/moderator/shs', label: 'SHS', icon: <GraduationCap size={20} />, section: 'GROUPS' },
    { path: '/moderator/faculty', label: 'Faculty', icon: <Briefcase size={20} />, section: 'GROUPS' },
    { path: '/moderator/guests', label: 'Guests', icon: <UserCheck size={20} />, section: 'GROUPS' },
    
    { path: '/moderator/archives', label: 'Archives', icon: <Archive size={20} />, section: 'ADMIN' },
  ];

  return (
    <DashboardLayout navItems={navItems} title="FaceTrack">
      <Routes>
        <Route index element={<ModeratorDashboardHome />} />
        <Route path="attendance-overview" element={<AttendanceOverview />} />
        <Route path="attendance-logs" element={<AttendanceLogs />} />
        <Route path="college" element={<CollegeManagement />} />
        <Route path="shs" element={<ShsManagement />} />
        <Route path="faculty" element={<FacultyManagement />} />
        <Route path="guests" element={<GuestsManagement />} />
        <Route path="archives" element={<ModeratorArchives />} />
        <Route path="*" element={<Navigate to="/moderator" replace />} />
      </Routes>
    </DashboardLayout>
  );
};

export default ModeratorDashboard;
