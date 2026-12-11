import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import AppLayout from './components/AppLayout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';

const CreateDocumentPage = lazy(() => import('./pages/CreateDocumentPage'));
const DocumentDetailPage = lazy(() => import('./pages/DocumentDetailPage'));
const CompaniesPage = lazy(() => import('./pages/CompaniesPage'));
const DocTypesPage = lazy(() => import('./pages/DocTypesPage'));
const UsersManagementPage = lazy(() => import('./pages/UsersManagementPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const GoogleDriveStoragePage = lazy(() => import('./pages/GoogleDriveStoragePage'));

function PageFallback() {
  return (
    <div className="py-14 text-center text-xs font-medium text-[#64748B]">
      Đang tải trang...
    </div>
  );
}

function ProtectedRoute({ children, adminOnly = false, allowedRoles = null, disallowRoles = null }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-sm font-medium text-[#475569]">
        Đang chuyển đến hệ thống Ban Hành Văn Bản...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (adminOnly && user.role !== 'ADMIN') {
    return <Navigate to="/" replace />;
  }
  if (Array.isArray(allowedRoles) && !allowedRoles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }
  if (Array.isArray(disallowRoles) && disallowRoles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }
  return (
    <AppLayout>
      <Suspense fallback={<PageFallback />}>{children}</Suspense>
    </AppLayout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/create"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'HR', 'CORP_CLERK']}>
                <CreateDocumentPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/documents/:id"
            element={
              <ProtectedRoute>
                <DocumentDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/users"
            element={
              <ProtectedRoute adminOnly>
                <UsersManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/gdrive"
            element={
              <ProtectedRoute adminOnly>
                <GoogleDriveStoragePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/companies"
            element={
              <ProtectedRoute adminOnly>
                <CompaniesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/doc-types"
            element={
              <ProtectedRoute adminOnly>
                <DocTypesPage />
              </ProtectedRoute>
            }
          />
          <Route path="/organization" element={<Navigate to="/companies" replace />} />
          <Route
            path="/profile"
            element={
              <ProtectedRoute disallowRoles={['VIEWER']}>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
