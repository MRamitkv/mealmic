import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import RequireAuth from "./components/RequireAuth";
import ConfirmPage from "./pages/ConfirmPage";
import EntryPage from "./pages/EntryPage";
import ExerciseConfirmPage from "./pages/ExerciseConfirmPage";
import ExerciseEntryPage from "./pages/ExerciseEntryPage";
import ExerciseLogPage from "./pages/ExerciseLogPage";
import ExercisePage from "./pages/ExercisePage";
import LogPage from "./pages/LogPage";
import LoginPage from "./pages/LoginPage";
import NotFoundPage from "./pages/NotFoundPage";
import ProfilePage from "./pages/ProfilePage";
import RegisterPage from "./pages/RegisterPage";
import TodayPage from "./pages/TodayPage";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<Layout />}>
          <Route path="/" element={<Navigate to="/today" replace />} />
          <Route path="/today" element={<TodayPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/log" element={<LogPage />} />
          <Route path="/confirm" element={<ConfirmPage />} />
          <Route path="/entries/:id" element={<EntryPage />} />
          <Route path="/exercise" element={<ExercisePage />} />
          <Route path="/exercise/log" element={<ExerciseLogPage />} />
          <Route path="/exercise/confirm" element={<ExerciseConfirmPage />} />
          <Route path="/exercise/entries/:id" element={<ExerciseEntryPage />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
