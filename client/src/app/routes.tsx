import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthGuard } from '../core/auth/AuthGuard';
import { AppShell } from '../components/layout/AppShell';
import { SignInView } from '../features/auth/views/SignInView';
import { SignUpView } from '../features/auth/views/SignUpView';

const DashboardView = lazy(() => import('../features/dashboard/views/DashboardView'));
const LibraryView = lazy(() => import('../features/documents/views/LibraryView'));
const SearchView = lazy(() => import('../features/search/views/SearchView'));
const ChatView = lazy(() => import('../features/chat/views/ChatView'));
const HistoryView = lazy(() => import('../features/chat-history/views/HistoryView'));
const ProcessingHistoryView = lazy(
  () => import('../features/documents/views/ProcessingHistoryView')
);
const SettingsView = lazy(() => import('../features/settings/views/SettingsView'));
const EditProfileView = lazy(() => import('../features/settings/views/EditProfileView'));

function RouteLoader() {
  return (
    <div className="py-48 flex items-center justify-center gap-2 font-t04 text-t04 text-on-surface-variant">
      <Loader2 className="w-5 h-5 animate-spin text-secondary" aria-hidden="true" />
      <span>Loading workspace...</span>
    </div>
  );
}

export const router = createBrowserRouter([
  {
    path: '/signin',
    element: <SignInView />,
  },
  {
    path: '/signup',
    element: <SignUpView />,
  },
  {
    path: '/',
    element: (
      <AuthGuard>
        <AppShell />
      </AuthGuard>
    ),
    children: [
      {
        index: true,
        element: (
          <Suspense fallback={<RouteLoader />}>
            <DashboardView />
          </Suspense>
        ),
      },
      {
        path: 'library',
        element: (
          <Suspense fallback={<RouteLoader />}>
            <LibraryView />
          </Suspense>
        ),
      },
      {
        path: 'documents',
        element: <Navigate to="/library" replace />,
      },
      {
        path: 'jobs',
        element: (
          <Suspense fallback={<RouteLoader />}>
            <ProcessingHistoryView />
          </Suspense>
        ),
      },
      {
        path: 'search',
        element: (
          <Suspense fallback={<RouteLoader />}>
            <SearchView />
          </Suspense>
        ),
      },
      {
        path: 'chat',
        element: (
          <Suspense fallback={<RouteLoader />}>
            <ChatView />
          </Suspense>
        ),
      },
      {
        path: 'chat/:documentId',
        element: (
          <Suspense fallback={<RouteLoader />}>
            <ChatView />
          </Suspense>
        ),
      },
      {
        path: 'history',
        element: (
          <Suspense fallback={<RouteLoader />}>
            <HistoryView />
          </Suspense>
        ),
      },
      {
        path: 'settings',
        element: (
          <Suspense fallback={<RouteLoader />}>
            <SettingsView />
          </Suspense>
        ),
      },
      {
        path: 'settings/profile',
        element: (
          <Suspense fallback={<RouteLoader />}>
            <EditProfileView />
          </Suspense>
        ),
      },
      {
        path: '*',
        element: <Navigate to="/" replace />,
      },
    ],
  },
]);
