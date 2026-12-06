import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AdminRoute, ProtectedRoute } from './components/routeGuards';
import AdminInvitesPage from './pages/AdminInvitesPage';
import LoginPage from './pages/LoginPage';
import MyGamesPage from './pages/MyGamesPage';
import RegisterPage from './pages/RegisterPage';

export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  { path: '/register', element: <RegisterPage /> },
  { path: '/register/:inviteToken', element: <RegisterPage /> },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <Layout />,
        children: [
          { path: '/', element: <MyGamesPage /> },
          {
            element: <AdminRoute />,
            children: [
              { path: '/admin/invites', element: <AdminInvitesPage /> },
            ],
          },
        ],
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
