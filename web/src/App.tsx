import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { getToken } from './api/client';
import Login from './pages/Login';
import Spaces from './pages/Spaces';
import Lab from './pages/Lab';

/** 登录守卫：无 token 时跳转登录页。 */
function RequireAuth({ children }: { children: ReactNode }) {
  return getToken() ? <>{children}</> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          path="/"
          element={
            <RequireAuth>
              <Spaces />
            </RequireAuth>
          }
        />
        <Route
          path="/spaces/:id"
          element={
            <RequireAuth>
              <Lab />
            </RequireAuth>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
