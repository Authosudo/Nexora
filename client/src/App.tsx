import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { GuidedTourOverlay } from './components/GuidedTourOverlay';
import { Layout } from './components/Layout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { TutorialProvider } from './context/TutorialContext';
import { Account } from './pages/Account';
import { AuditLog } from './pages/AuditLog';
import { Customers } from './pages/Customers';
import { Dashboard } from './pages/Dashboard';
import { Enquiries } from './pages/Enquiries';
import { EnquiryDetail } from './pages/EnquiryDetail';
import { Login } from './pages/Login';
import { Materials } from './pages/Materials';
import { NotificationsCenter } from './pages/NotificationsCenter';
import { Settings } from './pages/Settings';
import { TeamManagement } from './pages/TeamManagement';

const ProtectedApp: React.FC = () => {
  const { isAuthenticated } = useAuth();

  if (!isAuthenticated) {
    return <Login />;
  }

  return (
    <TutorialProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/enquiries" element={<Enquiries />} />
          <Route path="/enquiries/:id" element={<EnquiryDetail />} />
          <Route path="/customers" element={<Customers />} />
          <Route path="/materials" element={<Materials />} />
          <Route path="/notifications" element={<NotificationsCenter />} />
          <Route path="/team" element={<TeamManagement />} />
          <Route path="/audit" element={<AuditLog />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/account" element={<Account />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
      <GuidedTourOverlay />
    </TutorialProvider>
  );
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ProtectedApp />
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;
