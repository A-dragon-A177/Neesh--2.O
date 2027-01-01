import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Shield, Lock, Loader2, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminLogin as adminLoginRequest } from "@/lib/adminApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { toast } from "sonner";

/**
 * Commit L (FIX 3): Dedicated /admin/login page so normal user logins on /login
 * never consume the 5-per-15-minute admin login rate limit.
 */
export default function AdminLoginPage() {
  const navigate = useNavigate();
  const { adminLogin: setAdminSession } = useAdminAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError("Enter both admin username and password.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await adminLoginRequest(username.trim(), password);
      if (!res?.token) {
        setError("Admin login did not return a valid session token.");
        return;
      }
      setAdminSession(res.token, res.displayName || "Admin");
      toast.success("You are signed in.");
      navigate("/admin", { replace: true });
    } catch (err: any) {
      setError(err?.message || "Invalid admin credentials.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page-grid min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-card border border-border rounded-3xl shadow-sm p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-foreground">
            <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-link/25 bg-tint"><Shield className="w-5 h-5 text-icon" aria-hidden="true" /></span>
            <h1 className="text-2xl font-extrabold tracking-tight">Admin Sign In</h1>
          </div>
          <Link to="/" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-link hover:underline">
            <ArrowLeft className="w-3.5 h-3.5" /> Home
          </Link>
        </div>

        <p className="text-[15px] text-muted-foreground">
          This page is for Neesh admins. Founders and Explorers sign in at{" "}
          <Link to="/login" className="text-link font-semibold hover:underline">/login</Link>.
        </p>

        {error && (
          <div role="alert" className="p-3 rounded-xl border border-destructive/30 bg-destructive/5 text-sm font-semibold text-destructive">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="admin-username">Username</Label>
            <Input
              id="admin-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin"
              disabled={submitting}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="admin-password">Password</Label>
            <Input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              disabled={submitting}
            />
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {submitting ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> Signing in...</>
            ) : (
              <><Lock className="w-4 h-4" /> Sign in to Admin</>
            )}
          </Button>
        </form>
      </div>
    </div>
  );
}
