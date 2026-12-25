/** Routes: `/`, `/auth`, `/dashboard/:view`, `/share/:id`, `/emergency`, and the legal pages. */
import { Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { Toaster } from "sonner";
import { AuthProvider } from "@/contexts/AuthContext";
import { page } from "@/lib/page";

const Landing = page(() => import("@/features/landing/Landing"));
const VaultApp = page(() => import("@/features/vault/VaultApp"));
const AuthPage = page(() => import("@/features/auth/AuthPage"));
const AuthCallback = page(() => import("@/features/auth/AuthPage").then((m) => ({ default: m.AuthCallback })));
const ResetPassword = page(() => import("@/features/auth/AuthPage").then((m) => ({ default: m.ResetPassword })));
const ShareReceive = page(() => import("./pages/ShareReceive"));
const EmergencyOpen = page(() => import("./pages/EmergencyOpen"));
const Privacy = page(() => import("./pages/Legal").then((m) => ({ default: m.Privacy })));
const Terms = page(() => import("./pages/Legal").then((m) => ({ default: m.Terms })));
const NotFound = page(() => import("./pages/NotFound"));

const Loading = () => (
  <div role="status" aria-label="Loading" className="grid min-h-screen place-items-center bg-white text-[#c84a04]">
    <Loader2 className="h-8 w-8 animate-spin" />
  </div>
);

const App = () => (
  <AuthProvider>
    <Toaster position="bottom-right" theme="light" />
    <BrowserRouter>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/auth/reset" element={<ResetPassword />} />
          <Route path="/dashboard/:view?" element={<ProtectedRoute><VaultApp /></ProtectedRoute>} />
          <Route path="/share/:secretId" element={<ShareReceive />} />
          <Route path="/emergency" element={<EmergencyOpen />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          {/* Addresses from earlier versions */}
          <Route path="/login" element={<Navigate to="/auth" replace />} />
          <Route path="/auth/login" element={<Navigate to="/auth" replace />} />
          <Route path="/vault-finance" element={<Navigate to="/dashboard/finance" replace />} />
          <Route path="/vault/banking/new" element={<Navigate to="/dashboard/banking" replace />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </AuthProvider>
);

export default App;
