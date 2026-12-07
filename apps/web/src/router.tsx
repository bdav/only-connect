import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AdminRoute, ProtectedRoute } from './components/routeGuards';
import AdminInvitesPage from './pages/AdminInvitesPage';
import GameBuilderPage from './pages/GameBuilderPage';
import LoginPage from './pages/LoginPage';
import MyGamesPage from './pages/MyGamesPage';
import PresenterPage from './pages/PresenterPage';
import QuestionBankPage from './pages/QuestionBankPage';
import QuestionEditorPage from './pages/QuestionEditorPage';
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
          { path: '/games/:gameId', element: <GameBuilderPage /> },
          { path: '/sessions/:sessionId', element: <PresenterPage /> },
          { path: '/questions', element: <QuestionBankPage /> },
          { path: '/questions/:questionId', element: <QuestionEditorPage /> },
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
