import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useState, useEffect, useCallback } from "react";
import { Check, Loader2, Mail, RefreshCw, ShieldCheck, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { AuthShell, BusyLabel, CodeInput, DevCode, Field, OrDivider, PasswordField, PasswordRules, SocialButtons, StepBar, passwordRules, textButton } from "@/components/auth/AuthParts";
import { Tag } from "@/components/feed/FeedParts";
import { SeoHead } from "@/components/SeoHead";
import { TermsAndConditions } from "@/components/TermsAndConditions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

const BASE_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:8082";

type SignupStep = "email" | "otp" | "password";

const Signup = () => {
  const [step, setStep] = useState<SignupStep>("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [otpValue, setOtpValue] = useState("");
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [devOtpCode, setDevOtpCode] = useState("");
  const { signUp, signInWithGoogle, signInWithGithub, user, loading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const getTargetRedirect = useCallback(() => {
    const role = searchParams.get("role");
    let target = role === "explorer" ? "/onboarding/explorer" : role === "founder" ? "/create-spark" : "/dashboard";
    const fromQuery = searchParams.get("returnTo") || searchParams.get("redirect");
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

  const allPasswordChecksPassed = passwordRules.every((r) => r.test(password));

  useEffect(() => {
    if (!loading && user) {
      const target = getTargetRedirect();
      navigate(target);
    }
  }, [user, loading, navigate, getTargetRedirect]);

  // Resend cooldown timer
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown(prev => {
        if (prev <= 1) { clearInterval(timer); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  // ─── OTP Send ───
  const handleSendOtp = useCallback(async () => {
    if (!email) {
      toast.error("Please enter your email address.");
      return;
    }
    // Basic email validation
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error("Please enter a valid email address.");
      return;
    }

    setIsSendingOtp(true);
    try {
      const res = await fetch(`${BASE_URL}/api/public/otp/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, purpose: "SIGNUP" }),
      });
      
      let data: any = null;
      try {
        data = await res.json();
      } catch {
        // Not a JSON response
      }

      if (res.ok && data?.success) {
        if (data.otpCode) {
          setDevOtpCode(data.otpCode);
          setOtpValue(data.otpCode);
        }
        toast.success(data.message || "Code sent. Check your email.");
        setStep("otp");
        setOtpVerified(false);
        setResendCooldown(15);
      } else {
        const errorMsg = data?.message || "We could not send a code to this email.";
        toast.error(`${errorMsg} You can set a password instead.`);
      }
    } catch (err) {
      console.error("[Signup] OTP send error:", err);
      toast.error("We could not send a code. You can set a password instead.");
    } finally {
      setIsSendingOtp(false);
    }
  }, [email]);

  // ─── OTP Verify ───
  const handleVerifyOtp = useCallback(async () => {
    if (otpValue.length !== 6) {
      toast.error("Please enter the full 6-digit code.");
      return;
    }

    setIsVerifyingOtp(true);
    try {
      const res = await fetch(`${BASE_URL}/api/public/otp/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, otp: otpValue, purpose: "SIGNUP" }),
      });

      let data: any = null;
      try {
        data = await res.json();
      } catch {
        // Not a JSON response
      }

      if (res.ok && data?.success) {
        toast.success("Email verified successfully!");
        setOtpVerified(true);
        setStep("password");
      } else {
        toast.error(data?.message || "That code is not right. Please try again.");
      }
    } catch (err) {
      console.error("[Signup] OTP verify error:", err);
      toast.error("Verification failed. Please try again.");
    } finally {
      setIsVerifyingOtp(false);
    }
  }, [email, otpValue]);

  // ─── Account Creation ───
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email || !password) {
      toast.error("Please fill in all required fields");
      return;
    }

    if (!agreedToTerms) {
      toast.error("Please agree to the Terms of Service and Privacy Policy");
      return;
    }

    if (!allPasswordChecksPassed) {
      toast.error("Please meet all password requirements before signing up.");
      return;
    }

    setIsSubmitting(true);

    const { data, error } = await signUp(email, password);

    if (error) {
      console.error("[Signup] Supabase Error:", error.message, error);

      if (error.message.includes("User already registered") || error.message.includes("already been registered")) {
        toast.error("This email is already registered. Please sign in instead.");
        setIsSubmitting(false);
        return;
      }

      // Proactively fallback to backend direct admin registration if Supabase rate-limited or failed
      try {
        const res = await fetch(`${BASE_URL}/api/public/auth/signup`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
        });
        const backendData = await res.json();
        if (res.ok && backendData.success) {
          toast.success("Your account is ready.");
          // Try logging in immediately with credentials
          const { error: loginErr } = await supabase.auth.signInWithPassword({
            email: email.trim().toLowerCase(),
            password
          });
          if (!loginErr) {
            navigate("/dashboard");
            return;
          } else {
            navigate("/login");
            return;
          }
        }
      } catch (backendErr) {
        console.error("[Signup] Direct registration fallback error:", backendErr);
      }

      if (error.message.includes("Password")) {
        toast.error("Password is too weak. Please use a stronger password.");
      } else if (error.message.includes("Invalid email")) {
        toast.error("Please enter a valid email address.");
      } else {
        toast.error(error.message || "An error occurred during sign up");
      }
      setIsSubmitting(false);
    } else {
      toast.success("Your account is ready.");
      navigate("/dashboard");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-link" aria-label="Loading" />
      </div>
    );
  }

  const currentStepIndex = (["email", "otp", "password"] as const).indexOf(step);

  return (
    <>
      <SeoHead
        title="Create Your Free Account | Neesh AI"
        description="Join Neesh AI for free. Post a startup idea, hear from people who know the market, and collect early leads."
        path="/signup"
        noindex
      />
      <AuthShell icon={UserPlus} label="Free account" title="Create Your" accent="Account" text="Start testing your ideas today.">
        <StepBar steps={["Email", "Check", "Password"]} current={currentStepIndex} className="mb-8" />

        {step === "email" && (
          <>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                handleSendOtp();
              }}
            >
              <Field label="Email address" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required disabled={isSendingOtp} />
              <Button type="submit" size="lg" className="w-full" disabled={isSendingOtp || !email}>
                <BusyLabel busy={isSendingOtp} icon={Mail} busyText="Sending code...">
                  Send My Code
                </BusyLabel>
              </Button>
              <button
                type="button"
                className={cn(textButton, "w-full justify-center")}
                disabled={!email}
                onClick={() => {
                  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                    toast.error("Please enter a valid email address first.");
                    return;
                  }
                  setOtpVerified(false);
                  setStep("password");
                }}
              >
                Skip the code and set a password
              </button>
            </form>
            <OrDivider>or join with</OrDivider>
            <SocialButtons disabled={isSendingOtp} onGoogle={() => signInWithGoogle(getTargetRedirect())} onGithub={() => signInWithGithub(getTargetRedirect())} />
          </>
        )}

        {step === "otp" && (
          <div className="space-y-5">
            <p className="text-center text-base text-muted-foreground">
              We sent a 6-digit code to <strong className="break-all text-foreground">{email}</strong>
            </p>
            <DevCode code={devOtpCode} onUse={setOtpValue} />
            <CodeInput value={otpValue} onChange={setOtpValue} />
            <Button type="button" size="lg" className="w-full" disabled={isVerifyingOtp || otpValue.length !== 6} onClick={handleVerifyOtp}>
              <BusyLabel busy={isVerifyingOtp} icon={ShieldCheck} busyText="Checking...">
                Check Code
              </BusyLabel>
            </Button>
            <div className="flex flex-wrap items-center justify-between gap-x-4">
              <button type="button" className={textButton} disabled={resendCooldown > 0 || isSendingOtp} onClick={handleSendOtp}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                {resendCooldown > 0 ? `Send again in ${resendCooldown}s` : "Send again"}
              </button>
              <button
                type="button"
                className={textButton}
                onClick={() => {
                  setStep("email");
                  setOtpValue("");
                  setOtpVerified(false);
                }}
              >
                Change email
              </button>
            </div>
            <button
              type="button"
              className={cn(textButton, "w-full justify-center border-t border-border pt-3")}
              onClick={() => {
                setOtpVerified(false);
                setStep("password");
              }}
            >
              No code? Set a password instead
            </button>
          </div>
        )}

        {step === "password" && (
          <form onSubmit={handleSubmit} className="space-y-5">
            <p className="flex items-center gap-2 rounded-xl border border-link/25 bg-tint p-3 text-sm font-semibold">
              <Mail className="h-4 w-4 shrink-0 text-icon" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{email}</span>
              {otpVerified && <Tag tone="lime" icon={Check}>Checked</Tag>}
            </p>
            <input type="email" autoComplete="username" value={email} readOnly hidden />
            <PasswordField label="Choose a password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required disabled={isSubmitting} />
            <PasswordRules password={password} />
            <div className="flex items-start gap-3 rounded-xl border border-border p-4">
              <Checkbox id="terms" checked={agreedToTerms} onCheckedChange={(checked) => setAgreedToTerms(checked as boolean)} disabled={isSubmitting} className="mt-0.5" />
              <Label htmlFor="terms" className="cursor-pointer text-sm leading-relaxed text-muted-foreground">
                I agree to the{" "}
                <TermsAndConditions type="terms" trigger={<span className="cursor-pointer font-semibold text-link hover:underline">Terms of Service</span>} /> and{" "}
                <TermsAndConditions type="privacy" trigger={<span className="cursor-pointer font-semibold text-link hover:underline">Privacy Policy</span>} />
              </Label>
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={isSubmitting || !allPasswordChecksPassed || !agreedToTerms}>
              <BusyLabel busy={isSubmitting} icon={UserPlus} busyText="Creating account...">
                Create Account
              </BusyLabel>
            </Button>
            <button type="button" className={cn(textButton, "w-full justify-center")} onClick={() => setStep("email")}>
              Change email
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link to={`/login${window.location.search}`} className={textButton}>
            Sign in
          </Link>
        </p>
      </AuthShell>
    </>
  );
};

export default Signup;
