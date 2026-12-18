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
    <div className="min-h-screen w-full relative bg-[linear-gradient(135deg,#F8F9FE_0%,#F1F3FC_52%,#E9ECFA_100%)] text-ink font-sans overflow-hidden flex items-center">
      {/* Subtle geometric curved ribbons matching the workspace backdrop */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 900"
        fill="none"
        className="pointer-events-none absolute inset-0 w-full h-full object-cover"
        preserveAspectRatio="none"
      >
        <path
          d="M0 0H690C645 250 760 470 960 620C1130 745 1290 830 1440 870V900H0V0Z"
          fill="#FFFFFF"
          fillOpacity="0.62"
        />
        <path
          d="M0 725C290 660 610 700 940 805C1140 868 1300 895 1440 900H0V725Z"
          fill="#DDE1F8"
          fillOpacity="0.5"
        />
      </svg>

      {/* Subtle layered document stack anchored unobtrusively near bottom-left-center */}
      <svg
        aria-hidden="true"
        viewBox="0 0 320 190"
        fill="none"
        className="hidden lg:block pointer-events-none select-none absolute bottom-0 left-[25%] xl:left-[28%] w-[280px] xl:w-[310px] h-auto z-0 drop-shadow-[0_8px_24px_rgba(39,38,95,0.06)]"
      >
        <g transform="rotate(-14 100 150)">
          <rect
            x="24"
            y="42"
            width="116"
            height="142"
            rx="11"
            fill="#E3E7FA"
            stroke="#CDD3F3"
            strokeWidth="1.2"
          />
          <rect x="42" y="66" width="64" height="7" rx="3.5" fill="#B8C0EE" />
          <rect x="42" y="84" width="78" height="5" rx="2.5" fill="#CBD1F4" />
          <rect x="42" y="96" width="60" height="5" rx="2.5" fill="#CBD1F4" />
        </g>
        <g transform="rotate(8 180 132)">
          <rect
            x="116"
            y="30"
            width="130"
            height="156"
            rx="12"
            fill="#FFFFFF"
            stroke="#DCE0F4"
            strokeWidth="1.4"
          />
          <rect x="136" y="54" width="46" height="8" rx="4" fill="#6C6BE8" fillOpacity="0.35" />
          <rect x="136" y="74" width="88" height="6" rx="3" fill="#CED3F4" />
          <rect x="136" y="88" width="76" height="6" rx="3" fill="#DFE3F8" />
          <rect x="136" y="102" width="84" height="6" rx="3" fill="#DFE3F8" />
          <rect x="136" y="116" width="58" height="6" rx="3" fill="#DFE3F8" />
        </g>
      </svg>

      {/* Main Two-Column Centered Container */}
      <div className="relative z-10 w-full max-w-[1160px] mx-auto px-6 sm:px-10 lg:px-14 py-10 lg:py-14 flex flex-col lg:flex-row items-center justify-between gap-10 lg:gap-16">
        {/* Left Section: Brand, Headline, Supporting Copy & 3 Capabilities */}
        <div className="w-full lg:max-w-[490px] space-y-7">
          <div className="flex items-center gap-2.5">
            <IrisMark className="w-7 h-7 text-accent shrink-0" />
            <span className="text-[20px] font-bold tracking-[-0.02em] text-ink leading-none">
              Iris AI
            </span>
          </div>

          <div className="space-y-3.5">
            <h1 className="text-[32px] sm:text-[38px] xl:text-[42px] font-bold text-ink tracking-[-0.03em] leading-[1.13]">
              Turn your documents into real insights.
            </h1>
            <p className="text-[15px] text-ink-secondary leading-[1.6] max-w-[440px]">
              Summarize, explore, and ask questions about your documents with verifiable AI-powered answers.
            </p>
          </div>

          <div className="space-y-4 pt-1">
            {capabilities.map((cap) => {
              const Icon = cap.icon;
              return (
                <div key={cap.title} className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-white/90 border border-[#E4E7F5] shadow-[0_2px_8px_rgba(39,38,95,0.04)] flex items-center justify-center text-accent-secondary shrink-0">
                    <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[14px] font-semibold text-ink leading-snug">
                      {cap.title}
                    </h2>
                    <p className="text-[13px] text-ink-secondary leading-snug mt-0.5">
                      {cap.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Section: Clean Elevated White Authentication Card */}
        <div className="w-full max-w-[430px] shrink-0">
          <motion.div
            key={mode}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="rounded-2xl bg-surface border border-[#E6E8F2] shadow-[0_16px_44px_rgba(39,38,95,0.08)] overflow-hidden"
          >
            {/* Segmented Tab Header */}
            <div className="grid grid-cols-2 border-b border-[#EBEEF6]">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`py-4 text-[13.5px] font-semibold transition-colors relative cursor-pointer ${
                  mode === "login"
                    ? "text-ink"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                <span>Sign In</span>
                {mode === "login" && (
                  <span className="absolute bottom-0 inset-x-0 h-[2.5px] bg-accent" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                }}
                className={`py-4 text-[13.5px] font-semibold transition-colors relative cursor-pointer ${
                  mode === "register"
                    ? "text-ink"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                <span>Create Account</span>
                {mode === "register" && (
                  <span className="absolute bottom-0 inset-x-0 h-[2.5px] bg-accent" />
                )}
              </button>
            </div>

            <div className="px-7 sm:px-8 py-7 space-y-5">
              <div className="space-y-1">
                <h2 className="text-[22px] font-bold text-ink tracking-[-0.02em]">
                  {mode === "login" ? "Welcome back" : "Create your account"}
                </h2>
                <p className="text-[13px] text-ink-secondary">
                  {mode === "login"
                    ? "Continue your journey with Iris AI"
                    : "Start indexing and querying your documents"}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger)]/25 text-[var(--danger)] text-xs flex items-center gap-2 animate-shake"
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
                    leftIcon={<UserIcon className="w-4 h-4" strokeWidth={1.6} />}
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
                  leftIcon={<Mail className="w-4 h-4" strokeWidth={1.6} />}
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
                    leftIcon={<Lock className="w-4 h-4" strokeWidth={1.6} />}
                    rightSlot={
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="p-1 text-ink-muted hover:text-ink transition-colors cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" strokeWidth={1.6} />
                        ) : (
                          <Eye className="w-4 h-4" strokeWidth={1.6} />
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
                  <div className="flex items-center justify-between text-[12.5px] pt-0.5">
                    <label className="flex items-center gap-2 text-ink-secondary cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 rounded border-[#D4D8EB] accent-accent cursor-pointer"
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
                      className="text-accent-secondary hover:text-accent font-medium hover:underline cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  </div>
                )}

                <Button
                  type="submit"
                  size="lg"
                  disabled={loading || success}
                  className="w-full h-11 rounded-xl text-[14px] font-semibold justify-center mt-1"
                >
                  <span>{mode === "login" ? "Sign In" : "Create Account"}</span>
                  {success ? (
                    <Check className="w-4 h-4" strokeWidth={1.9} />
                  ) : loading ? (
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <ArrowRight className="w-4 h-4" strokeWidth={1.9} />
                  )}
                </Button>
              </form>

              <p className="text-center text-[12.5px] text-ink-secondary pt-1">
                {mode === "login" ? "Don't have an account? " : "Already have an account? "}
                <button
                  type="button"
                  onClick={() => {
                    setMode(mode === "login" ? "register" : "login");
                    setError(null);
                  }}
                  className="text-accent-secondary hover:text-accent hover:underline font-semibold cursor-pointer"
                >
                  {mode === "login" ? "Create Account" : "Sign In"}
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
