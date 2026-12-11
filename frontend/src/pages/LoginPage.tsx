import React, { useState } from "react";
import { motion } from "framer-motion";
import {
  Eye,
  EyeOff,
  ArrowRight,
  FileText,
  Check,
  BookOpen
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { IrisMark } from "../components/ui/DesignSystem";

interface LoginPageProps {
  onSwitchToRegister?: () => void;
  initialMode?: "login" | "register";
}

export const LoginPage: React.FC<LoginPageProps> = ({
  initialMode = "login"
}) => {
  const { login, register } = useAuth();
  const { toast } = useToast();

  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const calculatePasswordStrength = (pass: string) => {
    let score = 0;
    if (!pass) return 0;
    if (pass.length >= 6) score += 1;
    if (pass.length >= 10) score += 1;
    if (/[A-Z]/.test(pass)) score += 1;
    if (/[0-9!@#$%^&*]/.test(pass)) score += 1;
    return score;
  };

  const strengthScore = calculatePasswordStrength(password);
  const strengthLabels = ["Weak", "Fair", "Good", "Strong"];
  const strengthColors = [
    "bg-[var(--danger)]",
    "bg-[var(--warning)]",
    "bg-accent",
    "bg-[var(--positive)]"
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || success) return;
    setError(null);
    setLoading(true);

    try {
      if (mode === "login") {
        await login(email || "admin@iris.ai", password || "password123");
      } else {
        await register(name || "Workspace User", email || "newuser@iris.ai", password || "password123");
      }
      setLoading(false);
      setSuccess(true);
      await new Promise((resolve) => setTimeout(resolve, 350));
    } catch (err: any) {
      setError(err.message || "Authentication failed. Check your credentials and try again.");
      setLoading(false);
      setSuccess(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (loading || success) return;
    setError(null);
    setLoading(true);

    try {
      await login("google.dev@iris.ai", "password123");
      setLoading(false);
      setSuccess(true);
      await new Promise((resolve) => setTimeout(resolve, 350));
    } catch (err: any) {
      setError(err.message || "Google authentication failed. Please try again.");
      setLoading(false);
      setSuccess(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-canvas text-ink font-sans overflow-y-auto lg:overflow-hidden">
      {/* Left Panel: Editorial Product Preview */}
      <div className="hidden lg:flex lg:w-[54%] flex-col justify-between p-12 bg-sidebar border-r border-hairline">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-accent text-accent-fg flex items-center justify-center shrink-0 shadow-[0_1px_2px_rgba(36,88,199,0.2)]">
            <IrisMark className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[15px] font-semibold tracking-tight text-ink block leading-tight">
              Iris AI
            </span>
            <span className="text-xs text-ink-muted block leading-tight">
              Document Intelligence
            </span>
          </div>
        </div>

        <div className="my-auto max-w-xl space-y-7">
          <div className="space-y-2.5">
            <h1 className="text-3xl font-semibold text-ink tracking-[-0.02em] leading-[1.18]">
              Document intelligence with verifiable page citations
            </h1>
            <p className="text-sm text-ink-secondary leading-relaxed max-w-lg">
              Upload PDFs, Word documents, or text files. Ask focused questions, compare specifications, and trace every answer back to its source passage.
            </p>
          </div>

          <div className="bg-canvas border border-hairline rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-hairline pb-3">
              <div className="flex items-center gap-2 text-xs text-ink-secondary">
                <BookOpen className="w-4 h-4 text-accent" strokeWidth={1.5} />
                <span className="font-semibold text-ink">Q3 Compliance Review</span>
              </div>
              <span className="text-[11px] font-mono text-ink-muted">3 indexed sources</span>
            </div>

            <div className="space-y-3 text-[13px]">
              <div className="bg-surface border border-hairline rounded-lg px-3.5 py-2.5 text-ink font-medium">
                What recovery window is required for tier-one ingestion pipelines?
              </div>

              <div className="space-y-2.5 text-ink-secondary leading-relaxed">
                <p>
                  Tier-one ingestion workers must recover within 15 minutes of a node failure and verify checksum integrity before resuming queue reads{" "}
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-accent-soft text-accent border border-accent/20 font-mono text-[11px] font-medium align-middle">
                    [Doc-0]
                  </span>
                  .
                </p>

                <div className="bg-surface border border-hairline rounded-lg p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-ink">
                      <FileText className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.5} />
                      Operational_SLA_2026.pdf
                    </span>
                    <span className="font-mono text-[11px] text-[var(--positive)] tabular-nums">
                      Page 14 · 94% match
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted border-l-2 border-accent/40 pl-2.5">
                    "Section 4.2: Automated failover for primary document workers shall complete within 900 seconds with full SHA-256 verification."
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-hairline flex items-center justify-between text-xs text-ink-muted">
          <span>Iris AI Enterprise Workspace</span>
          <span className="font-mono">PDF · DOCX · TXT · OCR</span>
        </div>
      </div>

      {/* Right Panel: Authentication Form */}
      <div className="w-full lg:w-[46%] flex flex-col justify-center items-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-5">
          {/* Mobile Brand Header */}
          <div className="lg:hidden flex items-center gap-2.5 mb-2">
            <div className="w-8 h-8 rounded-lg bg-accent text-accent-fg flex items-center justify-center">
              <IrisMark className="w-4 h-4" />
            </div>
            <span className="text-base font-semibold text-ink tracking-tight">Iris AI</span>
          </div>

          {/* Mode Switcher */}
          <div className="p-1 rounded-lg bg-raised border border-hairline grid grid-cols-2 gap-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`h-8 rounded-md font-medium transition-colors duration-150 ${
                mode === "login"
                  ? "bg-surface text-ink shadow-[var(--shadow-card)]"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`h-8 rounded-md font-medium transition-colors duration-150 ${
                mode === "register"
                  ? "bg-surface text-ink shadow-[var(--shadow-card)]"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              Create account
            </button>
          </div>

          {/* Auth Card */}
          <motion.div
            key={mode}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="p-6 sm:p-8 rounded-xl bg-surface border border-hairline shadow-[var(--shadow-card)] space-y-5"
          >
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-ink tracking-tight">
                {mode === "login" ? "Sign in to your workspace" : "Create your workspace account"}
              </h2>
              <p className="text-xs text-ink-secondary">
                {mode === "login"
                  ? "Access your uploaded documents and citation threads"
                  : "Set up an account to index and query your documents"}
              </p>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-[var(--danger-soft)] border border-[var(--danger)]/25 text-[var(--danger)] text-xs flex items-center gap-2 animate-shake">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--danger)] shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "register" && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink block">
                    Full name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Jane Doe"
                    className="w-full h-10 bg-canvas border border-hairline focus:border-accent rounded-lg px-3.5 text-[13px] text-ink outline-none transition-colors placeholder-ink-muted"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink block">
                  Email address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full h-10 bg-canvas border border-hairline focus:border-accent rounded-lg px-3.5 text-[13px] text-ink outline-none transition-colors placeholder-ink-muted"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-ink">
                    Password
                  </label>
                  {mode === "login" && (
                    <button
                      type="button"
                      onClick={() =>
                        toast({
                          variant: "info",
                          title: "Password reset",
                          description: "Enter your workspace email or contact your administrator."
                        })
                      }
                      className="text-xs text-accent hover:underline font-medium"
                    >
                      Forgot password
                    </button>
                  )}
                </div>

                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full h-10 bg-canvas border border-hairline focus:border-accent rounded-lg px-3.5 pr-10 text-[13px] text-ink outline-none transition-colors placeholder-ink-muted"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-2.5 text-ink-muted hover:text-ink transition-colors"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" strokeWidth={1.5} />
                    ) : (
                      <Eye className="w-4 h-4" strokeWidth={1.5} />
                    )}
                  </button>
                </div>

                {mode === "register" && password.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span>Password strength</span>
                      <span className="font-medium text-ink">
                        {strengthLabels[strengthScore - 1] || "Too short"}
                      </span>
                    </div>
                    <div className="h-1 w-full bg-raised rounded-full overflow-hidden flex gap-1">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`h-full flex-1 rounded-full transition-colors duration-200 ${
                            step <= strengthScore ? strengthColors[strengthScore - 1] : "bg-transparent"
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {mode === "login" && (
                <div className="flex items-center justify-between text-xs pt-0.5">
                  <label className="flex items-center gap-2 text-ink-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-hairline text-accent focus:ring-accent bg-canvas cursor-pointer"
                    />
                    <span>Remember me for 30 days</span>
                  </label>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || success}
                className="w-full h-10 px-4 rounded-lg font-medium text-[13px] text-accent-fg bg-accent hover:bg-accent-hover shadow-[0_1px_2px_rgba(36,88,199,0.2)] transition-[background-color,transform,opacity] duration-150 active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <span>{mode === "login" ? "Sign in" : "Create account"}</span>
                {success ? (
                  <Check className="w-4 h-4" strokeWidth={1.75} />
                ) : loading ? (
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                )}
              </button>
            </form>

            <div className="relative flex items-center justify-center my-2">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-hairline" />
              </div>
              <span className="relative px-3 bg-surface text-xs text-ink-muted">
                or
              </span>
            </div>

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading || success}
              className="w-full h-10 px-4 rounded-lg bg-canvas border border-hairline hover:border-[var(--border-strong)] text-[13px] font-medium text-ink flex items-center justify-center gap-2.5 transition-colors duration-150 disabled:opacity-50"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.5 1 3.7 3.6 1.9 7.3l3.7 2.9C6.5 7.3 9 5 12 5z"
                />
                <path
                  fill="#4285F4"
                  d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.8z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.6 14.8c-.2-.7-.4-1.5-.4-2.3s.2-1.6.4-2.3L1.9 7.3C.7 9.7 0 10.8 0 12.5s.7 2.8 1.9 5.2l3.7-2.9z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3 0-5.5-2.3-6.4-5.2L1.9 16C3.7 19.7 7.5 23 12 23z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>
          </motion.div>

          <p className="text-center text-xs text-ink-secondary">
            {mode === "login" ? "No account yet? " : "Already have an account? "}
            <button
              type="button"
              onClick={() => setMode(mode === "login" ? "register" : "login")}
              className="text-accent hover:underline font-medium"
            >
              {mode === "login" ? "Create account" : "Sign in"}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};
export default LoginPage;
