import { shareOrigin } from "@/lib/platform";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useState, useEffect, useRef, useCallback } from "react";
import { Check, KeyRound, Loader2, LogIn, Mail, RefreshCw, Send, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { AuthShell, BusyLabel, CodeInput, DevCode, Field, OrDivider, PasswordField, PasswordRules, SocialButtons, passwordRules, textButton } from "@/components/auth/AuthParts";
import { Chip } from "@/components/feed/FeedParts";
import { SeoHead } from "@/components/SeoHead";
import { TempDevLogins } from "@/components/dev/TempDevLogins";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

const BASE_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:8082";

// ─── Rate limiting ───
const MAX_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 60;
const loginAttempts = new Map<string, { count: number; blockedUntil: number }>();

type ForgotStep = "email" | "otp" | "password" | "link_sent";

const FORGOT_TEXT: Record<ForgotStep, [string, string]> = {
  email: ["Reset your password", "We can email you a link or a 6-digit code."],
  link_sent: ["Check your email", "The link lets you choose a new password."],
  otp: ["Enter your code", "It is in the email we just sent you."],
  password: ["Choose a new password", "You will use it the next time you sign in."],
};

const Login = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lockoutRemaining, setLockoutRemaining] = useState(0);
  const lockoutTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const { signIn, signInWithGoogle, signInWithGithub, user, loading } = useAuth();
  const navigate = useNavigate();

  // ─── Sign In Mode State ───
  const [loginMode, setLoginMode] = useState<"password" | "otp">("password");
  const [loginOtpSent, setLoginOtpSent] = useState(false);
  const [loginOtpValue, setLoginOtpValue] = useState("");
  const [loginOtpCooldown, setLoginOtpCooldown] = useState(0);
  const [isSendingLoginOtp, setIsSendingLoginOtp] = useState(false);
  const [isVerifyingLoginOtp, setIsVerifyingLoginOtp] = useState(false);

  // ─── Forgot Password State ───
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState<ForgotStep>("email");
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotOtp, setForgotOtp] = useState("");
  const [forgotNewPassword, setForgotNewPassword] = useState("");
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState("");
  const [isForgotLoading, setIsForgotLoading] = useState(false);
  const [forgotResendCooldown, setForgotResendCooldown] = useState(0);
  const [forgotDevOtp, setForgotDevOtp] = useState("");

  const allForgotPasswordChecksPassed = passwordRules.every((r) => r.test(forgotNewPassword));
  const passwordsMatch = forgotNewPassword === forgotConfirmPassword && forgotConfirmPassword.length > 0;

  // Cleanup lockout timer
  useEffect(() => {
    return () => {
      if (lockoutTimerRef.current) clearInterval(lockoutTimerRef.current);
    };
  }, []);

  // Resend cooldown timer
  useEffect(() => {
    if (forgotResendCooldown <= 0) return;
    const timer = setInterval(() => {
      setForgotResendCooldown(prev => {
        if (prev <= 1) { clearInterval(timer); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [forgotResendCooldown]);

  // Login OTP cooldown timer
  useEffect(() => {
    if (loginOtpCooldown <= 0) return;
    const timer = setInterval(() => {
      setLoginOtpCooldown(prev => {
        if (prev <= 1) { clearInterval(timer); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [loginOtpCooldown]);

  const startLockoutTimer = (until: number) => {
    if (lockoutTimerRef.current) clearInterval(lockoutTimerRef.current);
    const update = () => {
      const remaining = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLockoutRemaining(remaining);
      if (remaining <= 0 && lockoutTimerRef.current) {
        clearInterval(lockoutTimerRef.current);
        lockoutTimerRef.current = null;
      }
    };
    update();
    lockoutTimerRef.current = setInterval(update, 1000);
  };

  const [searchParams] = useSearchParams();
  const isResetFlow = searchParams.get("reset") === "true" || (typeof window !== "undefined" && window.location.hash.includes("type=recovery"));

  useEffect(() => {
    if (isResetFlow) {
      setForgotOpen(true);
      setForgotStep("password");
    }
  }, [isResetFlow]);

  const getTargetRedirect = useCallback(() => {
    let target = "/dashboard";
    const fromQuery = searchParams.get("returnTo");
    if (fromQuery) {
      target = fromQuery;
    } else {
      try {
        const stored = sessionStorage.getItem("post_login_redirect");
        if (stored) {
          sessionStorage.removeItem("post_login_redirect");
          target = stored;
        }
      } catch {}
    }

    // Sanitize: never redirect to an external or old deployment domain
    if (target.startsWith("http://") || target.startsWith("https://")) {
      try {
        const parsed = new URL(target);
        if (parsed.origin !== window.location.origin) {
          target = parsed.pathname + parsed.search + parsed.hash;
        }
      } catch {
        target = "/dashboard";
      }
    }

    return target.startsWith("/") ? target : `/${target}`;
  }, [searchParams]);

  useEffect(() => {
    if (!loading && user && !isResetFlow) {
      const target = getTargetRedirect();
      navigate(target);
    }
  }, [user, loading, navigate, getTargetRedirect, isResetFlow]);

  // ─── Login Handler ───
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email || !password) {
      toast.error("Please fill in all fields");
      return;
    }

    // Rate limit check
    const emailLower = email.toLowerCase();
    const attempt = loginAttempts.get(emailLower);
    if (attempt && attempt.blockedUntil > Date.now()) {
      const secs = Math.ceil((attempt.blockedUntil - Date.now()) / 1000);
      toast.error(`Too many failed attempts. Try again in ${secs} seconds.`);
      startLockoutTimer(attempt.blockedUntil);
      return;
    }

    setIsSubmitting(true);

    const { error } = await signIn(email, password);

    if (error) {
      console.error("[Login] Error:", error.message, error);

      // Track failed attempts for rate limiting
      const prev = loginAttempts.get(emailLower) || { count: 0, blockedUntil: 0 };
      prev.count++;
      if (prev.count >= MAX_ATTEMPTS) {
        prev.blockedUntil = Date.now() + LOCKOUT_SECONDS * 1000;
        prev.count = 0;
        startLockoutTimer(prev.blockedUntil);
        toast.error(`Too many failed login attempts. Please wait ${LOCKOUT_SECONDS} seconds.`);
      } else if (error.message.includes("Invalid login credentials")) {
        if (import.meta.env.DEV) {
          toast.error("Invalid credentials. Use Dev Founder or Dev Explorer below.");
        } else {
          toast.error(`Invalid email or password. (${MAX_ATTEMPTS - prev.count} attempts remaining)`);
        }
      } else if (error.message.includes("Email not confirmed")) {
        toast.error("Please verify your email before signing in.");
      } else if (error.message.includes("User not found")) {
        toast.error("No account found with this email. Please sign up first.");
      } else if (error.message.includes("Too many requests")) {
        toast.error("Too many login attempts. Please wait a few minutes.");
      } else {
        toast.error(error.message || "An error occurred during sign in");
      }
      loginAttempts.set(emailLower, prev);
      setIsSubmitting(false);
    } else {
      loginAttempts.delete(emailLower);
      setLockoutRemaining(0);
      toast.success("You are signed in.");
      const target = getTargetRedirect();
      if (target.startsWith("http://") || target.startsWith("https://")) {
        window.location.href = target;
      } else {
        navigate(target);
      }
    }
  };

  // ─── Sign In with Email OTP ───
  const handleSendLoginOtp = useCallback(async () => {
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error("Please enter a valid email address.");
      return;
    }

    setIsSendingLoginOtp(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
      });

      if (error) {
        if (error.message.includes("rate limit") || (error as any).status === 429) {
          toast.error("Too many emails. Use your password, or wait a few minutes.");
        } else {
          toast.error(error.message || "We could not send the code. Please try again.");
        }
      } else {
        toast.success("Code sent. Check your email.");
        setLoginOtpSent(true);
        setLoginOtpCooldown(60);
      }
    } catch (err: any) {
      console.error("[Login] OTP send error:", err);
      toast.error("We could not send the code. Please try again.");
    } finally {
      setIsSendingLoginOtp(false);
    }
  }, [email]);

  const handleVerifyLoginOtp = useCallback(async () => {
    if (loginOtpValue.length !== 6) {
      toast.error("Please enter the complete 6-digit code.");
      return;
    }

    setIsVerifyingLoginOtp(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: loginOtpValue,
        type: "email",
      });

      if (error) {
        toast.error(error.message || "Invalid or expired login code.");
      } else if (data?.session) {
        toast.success("You are signed in.");
        const target = getTargetRedirect();
        if (target.startsWith("http://") || target.startsWith("https://")) {
          window.location.href = target;
        } else {
          navigate(target);
        }
      }
    } catch (err: any) {
      console.error("[Login] OTP verify error:", err);
      toast.error("Verification failed. Please try again.");
    } finally {
      setIsVerifyingLoginOtp(false);
    }
  }, [email, loginOtpValue, getTargetRedirect, navigate]);

  // ─── Forgot Password: Send Supabase Reset Link (Reliable default) ───
  const handleForgotSendResetLink = useCallback(async () => {
    if (!forgotEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(forgotEmail)) {
      toast.error("Please enter a valid email address.");
      return;
    }

    setIsForgotLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(forgotEmail.trim(), {
        redirectTo: `${shareOrigin()}/login?reset=true`,
      });

      if (error) {
        if (error.message.includes("rate limit") || (error as any).status === 429) {
          toast.info("We sent you a 6-digit code instead.");
          handleForgotSendOtp();
        } else {
          toast.error(error.message || "We could not send the email. Please try again.");
        }
      } else {
        toast.success("Link sent. Check your email.");
        setForgotStep("link_sent");
      }
    } catch (err: any) {
      console.error("[ForgotPassword] Reset link error:", err);
      toast.error("We could not send the link. Please try again.");
    } finally {
      setIsForgotLoading(false);
    }
  }, [forgotEmail]);

  // ─── Forgot Password: Send 6-Digit OTP ───
  const handleForgotSendOtp = useCallback(async () => {
    if (!forgotEmail) {
      toast.error("Please enter your email address.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(forgotEmail)) {
      toast.error("Please enter a valid email address.");
      return;
    }

    setIsForgotLoading(true);
    try {
      const res = await fetch(`${BASE_URL}/api/public/otp/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: forgotEmail.trim(), purpose: "FORGOT_PASSWORD" }),
      });
      
      let data: any = null;
      try {
        data = await res.json();
      } catch {
        // Not a JSON response
      }

      if (res.ok && data?.success) {
        if (data.otpCode) {
          setForgotDevOtp(data.otpCode);
          setForgotOtp(data.otpCode);
        }
        toast.success(data.message || "Code sent. Check your email.");
        setForgotStep("otp");
        setForgotResendCooldown(15);
      } else {
        const errorMsg = data?.message || "We could not send a code.";
        toast.error(`${errorMsg} Use the email link instead.`);
      }
    } catch (err) {
      console.error("[ForgotPassword] OTP send error:", err);
      toast.error("We could not send a code. Use the email link instead.");
    } finally {
      setIsForgotLoading(false);
    }
  }, [forgotEmail]);

  // ─── Forgot Password: Verify OTP ───
  const handleForgotVerifyOtp = useCallback(async () => {
    if (forgotOtp.length !== 6) {
      toast.error("Please enter the full 6-digit code.");
      return;
    }

    setIsForgotLoading(true);
    try {
      const res = await fetch(`${BASE_URL}/api/public/otp/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: forgotEmail.trim(), otp: forgotOtp, purpose: "FORGOT_PASSWORD" }),
      });

      let data: any = null;
      try {
        data = await res.json();
      } catch {
        // Not a JSON response
      }

      if (res.ok && data?.success) {
        toast.success("Code accepted. Choose a new password.");
        setForgotStep("password");
      } else {
        toast.error(data?.message || "That code is not right. Please try again.");
      }
    } catch (err) {
      console.error("[ForgotPassword] OTP verify error:", err);
      toast.error("Verification failed. Please try again.");
    } finally {
      setIsForgotLoading(false);
    }
  }, [forgotEmail, forgotOtp]);

  // ─── Forgot Password: Change Password (OTP or Reset Link) ───
  const handleForgotChangePassword = useCallback(async () => {
    if (!allForgotPasswordChecksPassed) {
      toast.error("Please meet all password requirements.");
      return;
    }
    if (!passwordsMatch) {
      toast.error("Passwords do not match.");
      return;
    }

    setIsForgotLoading(true);
    try {
      // 1. If we have a verified OTP, try backend reset
      if (forgotOtp && forgotOtp.length === 6 && forgotEmail) {
        const res = await fetch(`${BASE_URL}/api/public/otp/reset-password`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: forgotEmail.trim(),
            otp: forgotOtp,
            newPassword: forgotNewPassword,
          }),
        });

        let data: any = null;
        try {
          data = await res.json();
        } catch {}

        if (res.ok && data?.success) {
          toast.success("Password changed. You can sign in now.");
          setForgotOpen(false);
          resetForgotState();
          return;
        }
      }

      // 2. Fall back to Supabase updateUser (used for recovery links or sessions)
      const { error } = await supabase.auth.updateUser({
        password: forgotNewPassword,
      });

      if (error) {
        toast.error(error.message || "We could not change it. Ask for a new link.");
      } else {
        toast.success("Password changed. You can sign in now.");
        setForgotOpen(false);
        resetForgotState();
        navigate("/login", { replace: true });
      }
    } catch (err) {
      console.error("[ForgotPassword] Change password error:", err);
      toast.error("We could not change it. Please try again.");
    } finally {
      setIsForgotLoading(false);
    }
  }, [forgotEmail, forgotOtp, forgotNewPassword, allForgotPasswordChecksPassed, passwordsMatch, navigate]);

  // The phone app comes back here when Google or GitHub sign-in did not finish.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("error") === "signin") toast.error("Sign-in did not finish. Please try again.");
  }, []);

  // ─── Dev-only one-click login (only active when import.meta.env.DEV) ───
  const handleDevLogin = useCallback(async (role: 'FOUNDER' | 'EXPLORER' = 'FOUNDER') => {
    if (!import.meta.env.DEV) return;
    setIsSubmitting(true);
    const devEmail = import.meta.env.VITE_DEV_EMAIL;
    const devPassword = import.meta.env.VITE_DEV_PASSWORD;

    // 1. If explicit credentials are provided in env, attempt standard signIn first
    if (devEmail && devPassword) {
      try {
        const { error } = await signIn(devEmail, devPassword);
        if (!error) {
          toast.success("Dev login successful!");
          const target = getTargetRedirect();
          window.location.href = target.startsWith("http") ? target : `${window.location.origin}${target}`;
          return;
        }
        console.warn("[DevLogin] Supabase password sign-in failed, falling back to local dev session:", error.message);
      } catch (e) {
        console.warn("[DevLogin] Supabase sign-in exception, falling back to local dev session:", e);
      }
    }

    // 2. Instant local dev session (zero external dependency, 100% reliable)
    try {
      const { loginAsDevUser } = await import("@/lib/devAuth");
      await loginAsDevUser(role);
      toast.success(`Logged in as Dev ${role === 'FOUNDER' ? 'Founder' : 'Explorer'}!`);
      const target = getTargetRedirect();
      setTimeout(() => {
        window.location.href = target.startsWith("http") ? target : `${window.location.origin}${target}`;
      }, 300);
    } catch (err: any) {
      console.error("[DevLogin] Failed to create dev session:", err);
      toast.error(`Dev login failed: ${err.message || 'Unknown error'}`);
      setIsSubmitting(false);
    }
  }, [signIn, getTargetRedirect]);

  const resetForgotState = () => {
    setForgotStep("email");
    setForgotEmail("");
    setForgotOtp("");
    setForgotNewPassword("");
    setForgotConfirmPassword("");
    setForgotResendCooldown(0);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-link" aria-label="Loading" />
      </div>
    );
  }

  const busy = isSubmitting || isSendingLoginOtp || isVerifyingLoginOtp;

  return (
    <>
      <SeoHead
        title="Sign In to Your Dashboard | Neesh AI"
        description="Sign in to Neesh AI to manage your Sparks, Spotlights, pitch reels and leads."
        path="/login"
        noindex
      />
      <AuthShell icon={LogIn} label="Sign in" title="Welcome" accent="Back" text="Sign in to see your Sparks, Spotlights and leads.">
        <div role="group" aria-label="How to sign in" className="mb-6 grid grid-cols-2 gap-2">
          <Chip className="justify-center" selected={loginMode === "password"} onClick={() => setLoginMode("password")}>
            Password
          </Chip>
          <Chip className="justify-center" selected={loginMode === "otp"} onClick={() => setLoginMode("otp")}>
            Email code
          </Chip>
        </div>

        {loginMode === "otp" ? (
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (loginOtpSent) handleVerifyLoginOtp();
              else handleSendLoginOtp();
            }}
          >
            {!loginOtpSent ? (
              <>
                <Field label="Email address" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required disabled={busy} />
                <Button type="submit" size="lg" className="w-full" disabled={isSendingLoginOtp || !email}>
                  <BusyLabel busy={isSendingLoginOtp} icon={Mail} busyText="Sending code...">
                    Send My Code
                  </BusyLabel>
                </Button>
              </>
            ) : (
              <>
                <p className="text-center text-base text-muted-foreground">
                  Enter the 6-digit code sent to <strong className="break-all text-foreground">{email}</strong>
                </p>
                <CodeInput value={loginOtpValue} onChange={setLoginOtpValue} />
                <Button type="submit" size="lg" className="w-full" disabled={isVerifyingLoginOtp || loginOtpValue.length !== 6}>
                  <BusyLabel busy={isVerifyingLoginOtp} icon={ShieldCheck} busyText="Checking...">
                    Check and Sign In
                  </BusyLabel>
                </Button>
                <div className="flex flex-wrap items-center justify-between gap-x-4">
                  <button type="button" className={textButton} disabled={loginOtpCooldown > 0 || isSendingLoginOtp} onClick={handleSendLoginOtp}>
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    {loginOtpCooldown > 0 ? `Send again in ${loginOtpCooldown}s` : "Send again"}
                  </button>
                  <button
                    type="button"
                    className={textButton}
                    onClick={() => {
                      setLoginOtpSent(false);
                      setLoginOtpValue("");
                    }}
                  >
                    Change email
                  </button>
                </div>
              </>
            )}
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <Field label="Email address" type="email" autoComplete="username" inputMode="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required disabled={isSubmitting} />
            <div>
              <PasswordField label="Password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required disabled={isSubmitting} />
              <button
                type="button"
                className={cn(textButton, "ml-auto flex")}
                onClick={() => {
                  resetForgotState();
                  setForgotEmail(email);
                  setForgotOpen(true);
                }}
              >
                Forgot password?
              </button>
            </div>
            {lockoutRemaining > 0 && (
              <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-center text-sm font-semibold text-destructive">
                Too many tries. Wait {lockoutRemaining} seconds.
              </p>
            )}
            <Button type="submit" size="lg" className="w-full" disabled={isSubmitting || lockoutRemaining > 0}>
              <BusyLabel busy={isSubmitting} icon={LogIn} busyText="Signing in...">
                {lockoutRemaining > 0 ? `Wait ${lockoutRemaining}s` : "Sign In"}
              </BusyLabel>
            </Button>
          </form>
        )}

        <OrDivider>or sign in with</OrDivider>
        <SocialButtons disabled={busy} onGoogle={() => signInWithGoogle(getTargetRedirect())} onGithub={() => signInWithGithub(getTargetRedirect())} />

        {import.meta.env.DEV && (
          <div className="mt-6 rounded-xl border border-dashed border-border p-4">
            <p className="mb-3 text-center text-sm font-semibold text-muted-foreground">Developer only</p>
            <div className="grid grid-cols-2 gap-3">
              <Button type="button" variant="outline" disabled={isSubmitting} onClick={() => handleDevLogin("FOUNDER")}>
                Dev Founder
              </Button>
              <Button type="button" variant="outline" disabled={isSubmitting} onClick={() => handleDevLogin("EXPLORER")}>
                Dev Explorer
              </Button>
            </div>
            <TempDevLogins getTargetRedirect={getTargetRedirect} disabled={isSubmitting} />
          </div>
        )}

        <p className="mt-6 text-center text-sm text-muted-foreground">
          New here?{" "}
          <Link to={`/signup${window.location.search}`} className={textButton}>
            Create an account
          </Link>
        </p>
      </AuthShell>

      <Dialog
        open={forgotOpen}
        onOpenChange={(open) => {
          setForgotOpen(open);
          if (!open) resetForgotState();
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-2xl font-extrabold">{FORGOT_TEXT[forgotStep][0]}</DialogTitle>
            <DialogDescription className="text-base">{FORGOT_TEXT[forgotStep][1]}</DialogDescription>
          </DialogHeader>
          <div className="space-y-5 pt-2">
            {forgotStep === "email" && (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleForgotSendResetLink();
                }}
              >
                <Field label="Email address" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={forgotEmail} onChange={(e) => setForgotEmail(e.target.value)} disabled={isForgotLoading} />
                <Button type="submit" size="lg" className="w-full" disabled={isForgotLoading || !forgotEmail}>
                  <BusyLabel busy={isForgotLoading} icon={Send} busyText="Sending...">
                    Email Me a Link
                  </BusyLabel>
                </Button>
                <Button type="button" variant="outline" size="lg" className="w-full" disabled={isForgotLoading || !forgotEmail} onClick={handleForgotSendOtp}>
                  <Mail aria-hidden="true" /> Send a 6-digit code
                </Button>
              </form>
            )}

            {forgotStep === "link_sent" && (
              <div className="space-y-4">
                <p className="rounded-xl border border-link/25 bg-tint p-4 text-base">
                  Sent to <strong className="break-all">{forgotEmail}</strong>. Open the email and tap the link.
                </p>
                <Button
                  type="button"
                  size="lg"
                  className="w-full"
                  onClick={() => {
                    setForgotOpen(false);
                    resetForgotState();
                  }}
                >
                  Back to Sign In
                </Button>
                <Button type="button" variant="outline" size="lg" className="w-full" onClick={handleForgotSendResetLink} disabled={isForgotLoading}>
                  Send again
                </Button>
              </div>
            )}

            {forgotStep === "otp" && (
              <div className="space-y-5">
                <p className="text-center text-base text-muted-foreground">
                  Sent to <strong className="break-all text-foreground">{forgotEmail}</strong>
                </p>
                <DevCode code={forgotDevOtp} onUse={setForgotOtp} />
                <CodeInput value={forgotOtp} onChange={setForgotOtp} />
                <Button type="button" size="lg" className="w-full" disabled={isForgotLoading || forgotOtp.length !== 6} onClick={handleForgotVerifyOtp}>
                  <BusyLabel busy={isForgotLoading} icon={ShieldCheck} busyText="Checking...">
                    Check Code
                  </BusyLabel>
                </Button>
                <div className="flex flex-wrap items-center justify-between gap-x-4">
                  <button type="button" className={textButton} disabled={forgotResendCooldown > 0 || isForgotLoading} onClick={handleForgotSendOtp}>
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    {forgotResendCooldown > 0 ? `Send again in ${forgotResendCooldown}s` : "Send again"}
                  </button>
                  <button
                    type="button"
                    className={textButton}
                    onClick={() => {
                      setForgotStep("email");
                      setForgotOtp("");
                    }}
                  >
                    Change email
                  </button>
                </div>
                <button type="button" className={cn(textButton, "w-full justify-center border-t border-border pt-3")} onClick={handleForgotSendResetLink} disabled={isForgotLoading}>
                  No code? Email me a link instead
                </button>
              </div>
            )}

            {forgotStep === "password" && (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleForgotChangePassword();
                }}
              >
                <PasswordField label="New password" autoComplete="new-password" value={forgotNewPassword} onChange={(e) => setForgotNewPassword(e.target.value)} disabled={isForgotLoading} />
                <PasswordRules password={forgotNewPassword} />
                <PasswordField label="Type it again" autoComplete="new-password" value={forgotConfirmPassword} onChange={(e) => setForgotConfirmPassword(e.target.value)} disabled={isForgotLoading} />
                {forgotConfirmPassword.length > 0 && (
                  <p role="status" className={cn("flex items-center gap-2 text-sm font-semibold", passwordsMatch ? "text-foreground" : "text-destructive")}>
                    {passwordsMatch ? <Check className="h-4 w-4 text-link" aria-hidden="true" /> : <X className="h-4 w-4" aria-hidden="true" />}
                    {passwordsMatch ? "Passwords match" : "Passwords do not match"}
                  </p>
                )}
                <Button type="submit" size="lg" className="w-full" disabled={isForgotLoading || !allForgotPasswordChecksPassed || !passwordsMatch}>
                  <BusyLabel busy={isForgotLoading} icon={KeyRound} busyText="Saving...">
                    Save New Password
                  </BusyLabel>
                </Button>
              </form>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default Login;
