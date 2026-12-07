/**
 * Route map: public pages live outside `Layout`; forum tools use `ProtectedRoute`.
 * Add new `<Route>` entries here, then wire navigation in `Sidebar.jsx` and
 * `Layout.jsx` (`getTitle` / `getSubtitle`) so the shell stays in sync.
 */
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "./contexts/AuthContext";
import Layout from "./components/Layout/Layout";
import ProtectedRoute from "./components/ProtectedRoute/ProtectedRoute";
import RoleProtectedRoute from "./components/ProtectedRoute/RoleProtectedRoute";
import Auth from "./pages/Auth/Auth";
import Dashboard from "./pages/Dashboard/Dashboard";
import Landing from "./pages/Landing/Landing";
import MyQuestions from "./pages/MyQuestions/MyQuestions";
import PostQuestion from "./pages/PostQuestion/PostQuestion";
import QuestionDetails from "./pages/QuestionDetails/QuestionDetails";
import RagDocuments from "./pages/RagDocuments/RagDocuments";
import Admin from "./pages/Admin/Admin";
import SiteTranslator from "./components/SiteTranslator/SiteTranslator.jsx";
import VerifyEmail from "./pages/VerifyEmail/VerifyEmail";
import ForgotPassword from "./pages/ForgotPassword/ForgotPassword";
import ResetPassword from "./pages/ResetPassword/ResetPassword";

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <SiteTranslator />
        <Routes>
          {/* Public routes */}
          <Route path="/" element={<Landing />} />
          <Route path="/auth" element={<Auth />} />
          {/* The emailed links open /verify-email and /reset-password: keep
              these paths in step with backend/src/utils/mail/mailer.js. */}
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />

          {/* Protected routes with Layout */}
          <Route element={<Layout />}>
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/questions/ask"
              element={
                <ProtectedRoute>
                  <PostQuestion />
                </ProtectedRoute>
              }
            />
            <Route
              path="/my-questions"
              element={
                <ProtectedRoute>
                  <MyQuestions />
                </ProtectedRoute>
              }
            />
            <Route
              path="/question/:questionHash"
              element={
                <ProtectedRoute>
                  <QuestionDetails />
                </ProtectedRoute>
              }
            />
            <Route
              path="/rag-documents"
              element={
                <ProtectedRoute>
                  <RagDocuments />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <RoleProtectedRoute allowedRoles={["admin"]}>
                  <Admin />
                </RoleProtectedRoute>
              }
            />
            {/* The assistant is the floating widget on every page. This keeps
                old /chat links and bookmarks working. */}
            <Route
              path="/chat"
              element={<Navigate to="/dashboard" replace />}
            />
          </Route>

          {/* Catch-all redirect */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
