import type { ReactElement } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AdminRoute } from './auth/AdminRoute';
import { ProtectedRoute } from './auth/ProtectedRoute';
import Layout from './components/Layout';
import AdminPage from './pages/AdminPage';
import CreateMeetupPage from './pages/CreateMeetupPage';
import HomePage from './pages/HomePage';
import JoinMeetupPage from './pages/JoinMeetupPage';
import LoginPage from './pages/LoginPage';
import MeetupDetailPage from './pages/MeetupDetailPage';
import MeetupsPage from './pages/MeetupsPage';
import RegisterPage from './pages/RegisterPage';
import VenuesPage from './pages/VenuesPage';

function App(): ReactElement {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/venues" element={<VenuesPage />} />
          <Route path="/meetups" element={<MeetupsPage />} />
          <Route path="/meetups/new" element={<CreateMeetupPage />} />
          <Route path="/meetups/join" element={<JoinMeetupPage />} />
          <Route path="/meetups/:id" element={<MeetupDetailPage />} />
        </Route>
        <Route element={<AdminRoute />}>
          <Route path="/admin" element={<AdminPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default App;
