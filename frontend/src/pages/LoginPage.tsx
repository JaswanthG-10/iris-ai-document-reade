import React, { useState } from "react";
import { motion } from "framer-motion";
import {
  Eye,
  EyeOff,
  ArrowRight,
  Check,
  Mail,
  Lock,
  User as UserIcon,
  Zap,
  MessageSquare,
  Search
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Button, Input, IrisMark } from "../components/ui/DesignSystem";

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
    "bg-accent-secondary",
    "bg-[var(--positive)]"
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || success) return;
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Email address and password are required.");
      return;
    }
    if (mode === "register") {
      if (name.trim().length < 2) {
        setError("Full name must be at least 2 characters.");
        return;
      }
      if (password.length < 6) {
        setError("Password must be at least 6 characters.");
        return;
      }
    }

    setLoading(true);
    try {
      localStorage.setItem("iris_remember_me", rememberMe ? "true" : "false");
      if (mode === "login") {
        await login(trimmedEmail, password);
      } else {
        await register(name.trim(), trimmedEmail, password);
      }
      setLoading(false);
      setSuccess(true);
    } catch (err: any) {
      setError(err?.message || "Authentication failed. Check your credentials and try again.");
      setLoading(false);
      setSuccess(false);
    }
  };

  const capabilities = [
    {
      icon: Zap,
      title: "Smart Summaries",
      description: "Generate meaningful document summaries."
    },
    {
      icon: MessageSquare,
      title: "Ask Anything",
      description: "Ask questions about uploaded documents."
    },
    {
      icon: Search,
      title: "Search & Discover",
      description: "Find information across your documents."
    }
  ];

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-canvas text-ink font-sans overflow-x-hidden">
      {/* Left Panel: Editorial Branding & Capabilities */}
      <div className="relative w-full lg:w-[50%] xl:w-[48%] flex flex-col justify-between p-6 sm:p-10 lg:p-12 xl:p-16 bg-surface lg:bg-[#F3F4FA] dark:lg:bg-sidebar border-b lg:border-b-0 lg:border-r border-hairline overflow-hidden">
        {/* Subtle geometric background curve */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 900"
          fill="none"
          className="hidden lg:block pointer-events-none absolute inset-0 w-full h-full object-cover opacity-75 dark:opacity-20"
          preserveAspectRatio="none"
        >
          <path
            d="M0 0H580C540 240 680 430 800 520V900H0V0Z"
            fill="#FFFFFF"
            fillOpacity="0.55"
          />
          <path
            d="M0 680C220 620 510 660 800 760V900H0V680Z"
            fill="#27265F"
            fillOpacity="0.08"
          />
        </svg>

        {/* Top Brand Header */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent text-accent-fg flex items-center justify-center shrink-0 shadow-[0_2px_6px_rgba(39,38,95,0.22)]">
            <IrisMark className="w-5 h-5" />
          </div>
          <div>
            <span className="text-base font-semibold tracking-tight text-ink block leading-tight">
              Iris AI
            </span>
            <span className="text-xs text-ink-secondary block leading-tight">
              Document Intelligence
            </span>
          </div>
        </div>

        {/* Center Hero Copy & Capabilities */}
        <div className="relative z-10 my-8 lg:my-auto max-w-md space-y-7">
          <div className="space-y-3">
            <h1 className="text-2xl sm:text-3xl xl:text-[34px] font-semibold text-ink tracking-[-0.025em] leading-[1.15]">
              Turn your documents into real insights.
            </h1>
            <p className="text-sm text-ink-secondary leading-relaxed">
              Summarize, explore, and ask questions about your documents with verifiable AI-powered answers.
            </p>
          </div>

          <div className="space-y-3.5">
            {capabilities.map((cap) => {
              const Icon = cap.icon;
              return (
                <div key={cap.title} className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-lg bg-surface border border-hairline shadow-[var(--shadow-card)] flex items-center justify-center text-accent shrink-0 mt-0.5">
                    <Icon className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[13.5px] font-semibold text-ink leading-snug">
                      {cap.title}
                    </h2>
                    <p className="text-xs text-ink-secondary leading-relaxed">
                      {cap.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Subtle Document-Stack Motif & Footer */}
        <div className="relative z-10 hidden lg:block pt-6 space-y-4">
          <div className="relative h-24 w-full max-w-md">
            <div className="absolute bottom-0 left-0 right-12 h-16 rounded-xl bg-surface border border-hairline shadow-[var(--shadow-card)] px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-md bg-[var(--danger-soft)] border border-[var(--danger)]/20 flex items-center justify-center text-[10px] font-mono font-semibold text-[var(--danger)]">
                  PDF
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="h-2.5 w-36 rounded bg-raised" />
                  <div className="h-2 w-24 rounded bg-raised" />
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--positive-soft)] text-[var(--positive)] border border-[var(--positive)]/20">
                Ready
              </span>
            </div>
            <div className="absolute bottom-4 left-8 right-2 h-16 -z-10 rounded-xl bg-accent/5 border border-accent/15" />
          </div>

          <div className="pt-3 border-t border-hairline flex items-center justify-between text-xs text-ink-secondary">
            <span>Built for smarter work</span>
            <span className="font-mono text-[11px] text-ink-muted">PDF · DOCX · TXT · OCR</span>
          </div>
        </div>
      </div>

      {/* Right Panel: Clean White Authentication Card */}
      <div className="flex-1 flex flex-col justify-center items-center p-5 sm:p-10 lg:p-12 bg-canvas">
        <div className="w-full max-w-[420px] space-y-5">
          <motion.div
            key={mode}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="rounded-2xl bg-surface border border-hairline shadow-[var(--shadow-card)] overflow-hidden"
          >
            {/* Segmented Tab Header */}
            <div className="grid grid-cols-2 border-b border-hairline">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`py-3.5 text-[13px] font-semibold transition-colors relative ${
                  mode === "login"
                    ? "text-ink"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                <span>Sign In</span>
                {mode === "login" && (
                  <span className="absolute bottom-0 left-6 right-6 h-[2px] bg-accent rounded-full" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                }}
                className={`py-3.5 text-[13px] font-semibold transition-colors relative ${
                  mode === "register"
                    ? "text-ink"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                <span>Create Account</span>
                {mode === "register" && (
                  <span className="absolute bottom-0 left-6 right-6 h-[2px] bg-accent rounded-full" />
                )}
              </button>
            </div>

            <div className="p-6 sm:p-8 space-y-5">
              <div className="space-y-1">
                <h2 className="text-xl font-semibold text-ink tracking-tight">
                  {mode === "login" ? "Welcome back" : "Create your account"}
                </h2>
                <p className="text-xs text-ink-secondary">
                  {mode === "login"
                    ? "Continue your journey with Iris AI"
                    : "Start indexing and querying your documents"}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-[var(--danger-soft)] border border-[var(--danger)]/25 text-[var(--danger)] text-xs flex items-center gap-2 animate-shake"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--danger)] shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === "register" && (
                  <Input
                    id="auth-name"
                    type="text"
                    label="Full name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Jane Doe"
                    leftIcon={<UserIcon className="w-4 h-4" strokeWidth={1.5} />}
                  />
                )}

                <Input
                  id="auth-email"
                  type="email"
                  label="Email address"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  leftIcon={<Mail className="w-4 h-4" strokeWidth={1.5} />}
                />

                <div className="space-y-1.5">
                  <Input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    label="Password"
                    required
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    leftIcon={<Lock className="w-4 h-4" strokeWidth={1.5} />}
                    rightSlot={
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="p-1 text-ink-muted hover:text-ink transition-colors"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" strokeWidth={1.5} />
                        ) : (
                          <Eye className="w-4 h-4" strokeWidth={1.5} />
                        )}
                      </button>
                    }
                  />

                  {mode === "register" && password.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-[11px] text-ink-muted">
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
                    <label className="flex items-center gap-2 text-ink-secondary cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-3.5 h-3.5 rounded border-hairline text-accent focus:ring-accent-secondary cursor-pointer"
                      />
                      <span>Remember me</span>
                    </label>

                    <button
                      type="button"
                      onClick={() =>
                        toast({
                          variant: "info",
                          title: "Password reset",
                          description: "Contact your workspace administrator or register a new workspace account."
                        })
                      }
                      className="text-accent-secondary hover:underline font-medium"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}

                <Button
                  type="submit"
                  size="lg"
                  disabled={loading || success}
                  className="w-full justify-center"
                >
                  <span>{mode === "login" ? "Sign In" : "Create Account"}</span>
                  {success ? (
                    <Check className="w-4 h-4" strokeWidth={1.75} />
                  ) : loading ? (
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                  )}
                </Button>
              </form>

              <p className="text-center text-xs text-ink-secondary pt-1">
                {mode === "login" ? "Don't have an account? " : "Already have an account? "}
                <button
                  type="button"
                  onClick={() => {
                    setMode(mode === "login" ? "register" : "login");
                    setError(null);
                  }}
                  className="text-accent-secondary hover:underline font-medium"
                >
                  {mode === "login" ? "Create account" : "Sign in"}
                </button>
              </p>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
