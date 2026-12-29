import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import {
  getAdminUsers,
  getAdminRoles,
  getAdminCoupons,
  createAdminRole,
  deleteAdminRole,
  createAdminCoupon,
  deleteAdminCoupon,
  type AdminUser,
  type AdminRoleDTO,
  type CouponDTO,
  getAdminGradeReviews,
  approveGradeReview,
  rejectGradeReview,
  getAdminWarningAlerts,
  getAdminSeniorLane,
  grantAdminSeniorLane,
  getAdminThreats,
  decideAdminThreat,
  type GradeReviewDTO,
  type AdminWarningAlertDTO,
  type SeniorLaneGrantDTO,
  type RatingThreatReportDTO,
} from "@/lib/adminApi";
import { isHuddlesEnabled } from "@/lib/featureFlags";
import { AdminHuddlesTabs } from "@/components/huddles/AdminHuddlesTabs";
import { FounderTrustAdminTab } from "@/components/huddles/FounderTrustAdminTab";
import { AdminSafetyQueuesTab } from "@/components/safety/AdminSafetyQueuesTab";
import { HUDDLE_COPY } from "@/components/huddles/copy";
import { toast } from "sonner";
import { AlertTriangle, Award, BadgeCheck, Briefcase, ChevronDown, Copy, Flag, Loader2, LogOut, Plus, Scale, ShieldAlert, ShieldCheck, Ticket, Trash2, UserCheck, Users } from "lucide-react";
import { Field, PasswordField } from "@/components/auth/AuthParts";
import { Avatar, CardSkeletons, Chip, ChipRow, Notice, PageHero, SectionTitle, Tag } from "@/components/feed/FeedParts";
import { panel } from "@/components/PublicPage";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const card = "rounded-3xl border border-border bg-card p-5 shadow-sm";

/** "SENIOR_SCOUT" becomes "Senior scout". */
const gradeName = (code?: string | null) => (code ? code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, " ") : "None");

function Facts({ items }: { items: [string, string | number][] }) {
  return (
    <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[15px]">
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="break-words font-bold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// ─── Helpers ───
function daysSince(dateStr: string | null): number {
  if (!dateStr) return 999;
  const d = new Date(dateStr);
  const now = new Date();
  return Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
}
function formatDate(dateStr: string | null): string {
  if (!dateStr) return "Unknown";
  return new Date(dateStr).toLocaleDateString("en-IN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

// ─── Tab type ───
type Tab =
  | "users"
  | "roles"
  | "coupons"
  | "founder-trust"
  | "safety-queues"
  | "grade-reviews"
  | "senior-lane"
  | "threat-reports"
  | "huddle-disputes"
  | "huddle-roles"
  | "huddle-flags";

const AdminDashboard = () => {
  const navigate = useNavigate();
  const { isAdmin, adminName, adminLogout, loading: authLoading } = useAdminAuth();

  // Data
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [roles, setRoles] = useState<AdminRoleDTO[]>([]);
  const [coupons, setCoupons] = useState<CouponDTO[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  // Tab
  const [activeTab, setActiveTab] = useState<Tab>("users");

  // Role form
  const [roleUsername, setRoleUsername] = useState("");
  const [rolePassword, setRolePassword] = useState("");
  const [roleDisplayName, setRoleDisplayName] = useState("");
  
  const [creatingRole, setCreatingRole] = useState(false);

  // Coupon form
  const [couponCode, setCouponCode] = useState("");
  const [couponName, setCouponName] = useState("");
  const [couponDiscount, setCouponDiscount] = useState("");
  const [couponExpiry, setCouponExpiry] = useState("");
  const [couponMaxUses, setCouponMaxUses] = useState("");
  const [creatingCoupon, setCreatingCoupon] = useState(false);
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);

  // Grade reviews, Senior Lane & Threats
  const [gradeReviews, setGradeReviews] = useState<GradeReviewDTO[]>([]);
  const [warningAlerts, setWarningAlerts] = useState<AdminWarningAlertDTO[]>([]);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);

  const [seniorGrants, setSeniorGrants] = useState<SeniorLaneGrantDTO[]>([]);
  const [seniorGrantCap, setSeniorGrantCap] = useState({ count: 0, maxLifetimeGrants: 15 });
  const [slExplorerId, setSlExplorerId] = useState("");
  const [slRole, setSlRole] = useState("");
  const [slCompany, setSlCompany] = useState("");
  const [slLinkedinChecked, setSlLinkedinChecked] = useState(false);
  const [slWorkEmailChecked, setSlWorkEmailChecked] = useState(false);
  const [grantingSl, setGrantingSl] = useState(false);

  const [threats, setThreats] = useState<RatingThreatReportDTO[]>([]);
  const [threatNotes, setThreatNotes] = useState<Record<string, string>>({});
  const [decidingThreatId, setDecidingThreatId] = useState<string | null>(null);

  // Auth guard
  useEffect(() => {
    if (!authLoading && !isAdmin) {
      navigate("/login");
    }
  }, [authLoading, isAdmin, navigate]);

  // Load data
  const fetchData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [u, r, c] = await Promise.all([
        getAdminUsers(),
        getAdminRoles(),
        getAdminCoupons(),
      ]);
      setUsers(u);
      setRoles(r);
      setCoupons(c);
    } catch (err) {
      console.error("Failed to load admin data:", err);
      toast.error("We could not load the admin lists.");
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) fetchData();
  }, [isAdmin, fetchData]);

  const loadGradeReviews = async () => {
    try {
      const [reviews, alertsRes] = await Promise.all([
        getAdminGradeReviews(),
        getAdminWarningAlerts().catch(() => ({ alerts: [] })),
      ]);
      setGradeReviews(reviews);
      setWarningAlerts(alertsRes.alerts || []);
    } catch {
      toast.error("We could not load the grades.");
    }
  };

  const loadSeniorLane = async () => {
    try {
      const res = await getAdminSeniorLane();
      setSeniorGrants(res.grants || []);
      setSeniorGrantCap({ count: res.count || 0, maxLifetimeGrants: res.maxLifetimeGrants || 15 });
    } catch {
      toast.error("We could not load Senior Lane.");
    }
  };

  const loadThreats = async () => {
    try {
      const res = await getAdminThreats();
      setThreats(res.threats || []);
    } catch {
      toast.error("We could not load the rating reports.");
    }
  };

  useEffect(() => {
    if (!isAdmin) return;
    if (activeTab === "grade-reviews") loadGradeReviews();
    if (activeTab === "senior-lane") loadSeniorLane();
    if (activeTab === "threat-reports") loadThreats();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, activeTab]);

  // Handlers
  const handleLogout = () => {
    adminLogout();
    navigate("/login");
  };

  const handleCreateRole = async () => {
    if (!roleUsername || !rolePassword) {
      toast.error("Add an email and a password.");
      return;
    }
    setCreatingRole(true);
    try {
      await createAdminRole(roleUsername, rolePassword, roleDisplayName || roleUsername);
      toast.success("Admin added.");
      setRoleUsername("");
      setRolePassword("");
      setRoleDisplayName("");
      const r = await getAdminRoles();
      setRoles(r);
    } catch (err: any) {
      toast.error(err.message || "We could not add the admin.");
    } finally {
      setCreatingRole(false);
    }
  };

  const handleDeleteRole = async (id: string) => {
    try {
      await deleteAdminRole(id);
      toast.success("Admin removed.");
      setRoles((prev) => prev.filter((r) => r.id !== id));
    } catch (err: any) {
      toast.error(err.message || "We could not remove the admin.");
    }
  };

  const handleCreateCoupon = async () => {
    if (!couponCode || !couponName || !couponDiscount) {
      toast.error("Add a code, a name and a discount.");
      return;
    }
    setCreatingCoupon(true);
    try {
      await createAdminCoupon({
        code: couponCode.toUpperCase(),
        name: couponName,
        discountPercentage: parseInt(couponDiscount),
        expiryDate: couponExpiry ? new Date(couponExpiry).toISOString() : null,
        maxUses: parseInt(couponMaxUses) || 9999,
      });
      toast.success("Coupon added.");
      setCouponCode("");
      setCouponName("");
      setCouponDiscount("");
      setCouponExpiry("");
      setCouponMaxUses("");
      const c = await getAdminCoupons();
      setCoupons(c);
    } catch (err: any) {
      toast.error(err.message || "We could not add the coupon.");
    } finally {
      setCreatingCoupon(false);
    }
  };

  const handleDeleteCoupon = async (id: string) => {
    try {
      await deleteAdminCoupon(id);
      toast.success("Coupon deleted.");
      setCoupons((prev) => prev.filter((c) => c.id !== id));
    } catch (err: any) {
      toast.error(err.message || "We could not delete the coupon.");
    }
  };

  const handleApproveGrade = async (queueId: string, reviewType: string) => {
    setApprovingId(queueId);
    try {
      const result = await approveGradeReview(queueId);
      toast.success(
        reviewType === "DEMOTION"
          ? `Demoted to ${result.newGrade}`
          : `Approved transition to ${result.newGrade}!`
      );
      setGradeReviews((prev) => prev.filter((r) => r.id !== queueId));
    } catch (err: any) {
      toast.error(err.message || "We could not save your decision.");
    } finally {
      setApprovingId(null);
    }
  };

  const handleRejectGrade = async (queueId: string) => {
    const reason = (rejectReasons[queueId] || "").trim();
    if (!reason) {
      toast.error("Write why you say no.");
      return;
    }
    setRejectingId(queueId);
    try {
      await rejectGradeReview(queueId, reason);
      toast.success("Rejected. They can be checked again after 14 days.");
      setGradeReviews((prev) => prev.filter((r) => r.id !== queueId));
    } catch (err: any) {
      toast.error(err.message || "We could not save your decision.");
    } finally {
      setRejectingId(null);
    }
  };

  const handleGrantSeniorLane = async () => {
    if (!slExplorerId.trim() || !slRole.trim() || !slCompany.trim()) {
      toast.error("Fill in the ID, the job and the company.");
      return;
    }
    if (!slLinkedinChecked || !slWorkEmailChecked) {
      toast.error("Tick both checks first.");
      return;
    }
    setGrantingSl(true);
    try {
      const nowIso = new Date().toISOString();
      await grantAdminSeniorLane(slExplorerId.trim(), {
        role: slRole.trim(),
        company: slCompany.trim(),
        linkedinCheckedAt: nowIso,
        workEmailCheckedAt: nowIso,
      });
      toast.success("Senior Lane given.");
      setSlExplorerId("");
      setSlRole("");
      setSlCompany("");
      setSlLinkedinChecked(false);
      setSlWorkEmailChecked(false);
      await loadSeniorLane();
    } catch (err: any) {
      toast.error(err.message || "We could not save it.");
    } finally {
      setGrantingSl(false);
    }
  };

  const handleDecideThreat = async (reportId: string, decision: "UPHELD" | "DISMISSED") => {
    setDecidingThreatId(reportId);
    try {
      await decideAdminThreat(reportId, decision, threatNotes[reportId] || "");
      toast.success(decision === "UPHELD" ? "Saved. The rating does not count." : "Saved. The rating counts again.");
      setThreats((prev) => prev.filter((t) => t.id !== reportId));
    } catch (err: any) {
      toast.error(err.message || "We could not save your decision.");
    } finally {
      setDecidingThreatId(null);
    }
  };

  const copyCoupon = (code: string) => {
    navigator.clipboard.writeText(code);
    toast.success("Code copied.");
  };

  // Stats
  const totalUsers = users.length;
  const activeUsers = users.filter((u) => daysSince(u.updatedAt) <= 7).length;
  const inactiveUsers = users.filter((u) => daysSince(u.updatedAt) > 7).length;

  if (authLoading || !isAdmin) {
    return (
      <div role="status" className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-10 w-10 animate-spin text-link" aria-hidden="true" />
        <span className="sr-only">Loading</span>
      </div>
    );
  }

  const tabs = [
    { id: "users", label: "People", icon: Users },
    { id: "roles", label: "Admins", icon: ShieldCheck },
    { id: "coupons", label: "Coupons", icon: Ticket },
    { id: "founder-trust", label: "Founder trust", icon: UserCheck },
    { id: "safety-queues", label: "Safety", icon: ShieldAlert },
    { id: "grade-reviews", label: "Grades", icon: Award, count: gradeReviews.length },
    { id: "senior-lane", label: "Senior Lane", icon: Briefcase },
    { id: "threat-reports", label: "Rating reports", icon: Flag, count: threats.length },
    ...(isHuddlesEnabled()
      ? [
          { id: "huddle-disputes", label: `${HUDDLE_COPY.huddle} disputes`, icon: Scale },
          { id: "huddle-roles", label: "Job checks", icon: BadgeCheck },
          { id: "huddle-flags", label: "Fraud flags", icon: AlertTriangle },
        ]
      : []),
  ] as { id: typeof activeTab; label: string; icon: typeof Users; count?: number }[];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <main className="mx-auto w-full max-w-7xl px-4 pb-20 pt-6 sm:px-6 lg:px-8">
        <PageHero icon={ShieldCheck} label="Admin" title="Neesh" accent="Control" text={`Signed in as ${adminName || "Admin"}`}>
          <Button variant="outline" onClick={handleLogout}>
            <LogOut className="text-icon" aria-hidden="true" /> Sign out
          </Button>
        </PageHero>

        <dl className="mb-6 grid grid-cols-3 gap-3">
          {[
            { label: "People", value: totalUsers },
            { label: "Active this week", value: activeUsers },
            { label: "Not active", value: inactiveUsers },
          ].map((s) => (
            <div key={s.label} className="flex flex-col-reverse justify-end rounded-2xl border border-border bg-card p-4 shadow-sm">
              <dt className="text-sm text-muted-foreground">{s.label}</dt>
              <dd className="text-2xl font-extrabold tracking-tight text-link sm:text-3xl">{s.value}</dd>
            </div>
          ))}
        </dl>

        <ChipRow label="Admin sections" className="mb-6">
          {tabs.map(({ id, label, icon: Icon, count }) => (
            <Chip key={id} selected={activeTab === id} onClick={() => setActiveTab(id)}>
              <Icon className="h-4 w-4" aria-hidden="true" /> {label}
              {count ? <span className="rounded-md bg-brand px-1.5 text-sm font-bold text-brand-foreground">{count}</span> : null}
            </Chip>
          ))}
        </ChipRow>

        {loadingData ? (
          <CardSkeletons count={3} label="Loading" className="grid gap-4 space-y-0 md:grid-cols-2 xl:grid-cols-3" />
        ) : (
          <>
            {activeTab === "users" &&
              (users.length === 0 ? (
                <Notice title="Nobody here yet" text="New people show up here after they sign up." />
              ) : (
                <ul className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {users.map((user) => {
                    const inactive = daysSince(user.updatedAt) > 7;
                    const isExpanded = expandedUserId === user.id;
                    const left = user.subscriptionExpiresAt && user.subscriptionPlan !== "Free" ? Math.max(0, Math.ceil((new Date(user.subscriptionExpiresAt).getTime() - Date.now()) / 86400000)) : null;
                    return (
                      <li key={user.id} className={card}>
                        <div className="flex items-start gap-3">
                          <Avatar name={user.name || user.email || "?"} className="h-11 w-11 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <h2 className="break-words font-extrabold">{user.name || "No name"}</h2>
                            <p className="break-all text-sm text-muted-foreground">{user.email}</p>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Tag tone={inactive ? "grey" : "lime"}>{inactive ? "Not active" : "Active"}</Tag>
                          <Tag tone={user.subscriptionPlan === "Free" ? "grey" : "blue"}>{user.subscriptionPlan}</Tag>
                        </div>
                        <Facts
                          items={[
                            ["Joined", formatDate(user.createdAt)],
                            ["Last seen", formatDate(user.updatedAt)],
                            ["Startups", user.projectCount],
                            ["Work", user.occupation || "Not given"],
                          ]}
                        />
                        <Button variant="outline" className="mt-4" aria-expanded={isExpanded} onClick={() => setExpandedUserId(isExpanded ? null : user.id)}>
                          Payments <ChevronDown className={cn("text-icon transition-transform", isExpanded && "rotate-180")} aria-hidden="true" />
                        </Button>
                        {isExpanded && (
                          <>
                            <Facts
                              items={[
                                ["Paid", user.paymentAmount != null ? `$${user.paymentAmount.toFixed(2)}` : "Nothing"],
                                ["Paid on", user.paymentDate ? formatDate(user.paymentDate) : "Never"],
                                ["Coupon", user.couponUsed || "None"],
                                ["Plan ends", left === null ? "No end date" : left > 0 ? `In ${left} day${left === 1 ? "" : "s"}` : "Ended"],
                                ["Promoted posts", user.promotedBlogCount],
                              ]}
                            />
                            {user.promotionTags && user.promotionTags.length > 0 && (
                              <div className="mt-3 flex flex-wrap gap-2">
                                {user.promotionTags.map((tag: string) => (
                                  <Tag key={tag} tone="blue">
                                    {tag}
                                  </Tag>
                                ))}
                              </div>
                            )}
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ))}

            {activeTab === "roles" && (
              <div className="space-y-6">
                <form
                  className={panel}
                  aria-labelledby="new-admin"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleCreateRole();
                  }}
                >
                  <SectionTitle icon={Plus} id="new-admin">
                    Add an admin
                  </SectionTitle>
                  <div className="my-5 grid gap-5 md:grid-cols-3">
                    <Field label="Email" type="email" autoComplete="off" value={roleUsername} onChange={(e) => setRoleUsername(e.target.value)} />
                    <PasswordField label="Password" autoComplete="new-password" value={rolePassword} onChange={(e) => setRolePassword(e.target.value)} />
                    <Field label="Name" autoComplete="off" value={roleDisplayName} onChange={(e) => setRoleDisplayName(e.target.value)} />
                  </div>
                  <Button type="submit" disabled={creatingRole}>
                    {creatingRole ? "Adding..." : "Add admin"}
                  </Button>
                </form>
                {roles.length === 0 ? (
                  <Notice title="No other admins" text="Add one above when you need help." />
                ) : (
                  <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {roles.map((role) => (
                      <li key={role.id} className={cn(card, "flex items-center justify-between gap-3")}>
                        <div className="min-w-0">
                          <h2 className="break-words font-extrabold">{role.displayName}</h2>
                          <p className="break-all text-sm text-muted-foreground">{role.username}</p>
                          <p className="text-sm text-muted-foreground">Added {formatDate(role.createdAt)}</p>
                        </div>
                        <Button variant="ghost" size="icon" className="text-destructive" aria-label={`Remove ${role.displayName}`} onClick={() => handleDeleteRole(role.id)}>
                          <Trash2 aria-hidden="true" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {activeTab === "coupons" && (
              <div className="space-y-6">
                <form
                  className={panel}
                  aria-labelledby="new-coupon"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleCreateCoupon();
                  }}
                >
                  <SectionTitle icon={Plus} id="new-coupon">
                    Add a coupon
                  </SectionTitle>
                  <div className="my-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    <Field label="Code" placeholder="LAUNCH50" value={couponCode} onChange={(e) => setCouponCode(e.target.value.toUpperCase())} />
                    <Field label="Name" value={couponName} onChange={(e) => setCouponName(e.target.value)} />
                    <Field label="Discount, %" type="number" min="1" max="100" value={couponDiscount} onChange={(e) => setCouponDiscount(e.target.value)} />
                    <Field label="Ends on" type="datetime-local" value={couponExpiry} onChange={(e) => setCouponExpiry(e.target.value)} />
                    <Field label="How many times it works" type="number" min="1" value={couponMaxUses} onChange={(e) => setCouponMaxUses(e.target.value)} />
                  </div>
                  <Button type="submit" disabled={creatingCoupon}>
                    {creatingCoupon ? "Adding..." : "Add coupon"}
                  </Button>
                </form>
                {coupons.length === 0 ? (
                  <Notice title="No coupons yet" text="Add one above." />
                ) : (
                  <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {coupons.map((coupon) => (
                      <li key={coupon.id} className={card}>
                        <div className="flex items-start justify-between gap-3">
                          <h2 className="break-words font-extrabold">{coupon.name}</h2>
                          <Tag tone={coupon.valid ? "lime" : "grey"}>{coupon.valid ? "Works" : "Ended"}</Tag>
                        </div>
                        <p className="mt-2 break-all text-xl font-extrabold tracking-wide text-link">{coupon.code}</p>
                        <Facts
                          items={[
                            ["Discount", `${coupon.discountPercentage}%`],
                            ["Used", `${coupon.usedCount} of ${coupon.maxUses}`],
                            ["Ends", coupon.expiryDate ? formatDate(coupon.expiryDate) : "Never"],
                            ["Added", formatDate(coupon.createdAt)],
                          ]}
                        />
                        <div className="mt-4 flex flex-wrap gap-2">
                          <Button variant="outline" onClick={() => copyCoupon(coupon.code)}>
                            <Copy className="text-icon" aria-hidden="true" /> Copy
                          </Button>
                          <Button variant="ghost" className="text-destructive" onClick={() => handleDeleteCoupon(coupon.id)}>
                            <Trash2 aria-hidden="true" /> Delete
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {activeTab === "founder-trust" && <FounderTrustAdminTab />}
            {activeTab === "safety-queues" && <AdminSafetyQueuesTab />}
            {isHuddlesEnabled() && (activeTab === "huddle-disputes" || activeTab === "huddle-roles" || activeTab === "huddle-flags") && <AdminHuddlesTabs activeSubTab={activeTab} />}

            {activeTab === "grade-reviews" && (
              <div className="space-y-6">
                {warningAlerts.length > 0 && (
                  <section className="rounded-3xl border border-warning bg-warning/10 p-5" aria-labelledby="mail-problems">
                    <h2 id="mail-problems" className="font-extrabold">
                      Warning emails that did not go out ({warningAlerts.length})
                    </h2>
                    <ul className="mt-2 space-y-1 text-[15px]">
                      {warningAlerts.map((a) => (
                        <li key={a.explorer_id} className="break-words">
                          @{a.explorer_profiles?.username || a.explorer_id}: {a.last_email_error || "We will try again"}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {gradeReviews.length === 0 ? (
                  <Notice title="Nothing to check" text="Grade changes that need your yes show up here." />
                ) : (
                  <ul className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {gradeReviews.map((review) => {
                      const isDemotion = review.review_type === "DEMOTION";
                      const busy = approvingId === review.id || rejectingId === review.id;
                      return (
                        <li key={review.id} className={cn(card, isDemotion && "border-destructive/50")}>
                          <div className="flex flex-wrap gap-2">
                            <Tag tone={isDemotion ? "grey" : "lime"}>{isDemotion ? "Moves down" : review.review_type === "SENIOR_LANE_PROMOTION" ? "Senior Lane" : "Moves up"}</Tag>
                            <Tag tone="blue">
                              {gradeName(review.current_grade)} to {gradeName(review.next_grade)}
                            </Tag>
                          </div>
                          <h2 className="mt-3 break-words text-lg font-extrabold">{review.display_name}</h2>
                          <p className="text-sm text-muted-foreground">
                            @{review.username}, {review.domain_name}
                          </p>
                          <Facts
                            items={[
                              ["Signatures", review.counted_signatures ?? review.verified_interaction_count ?? 0],
                              ["Huddles", review.counted_huddles ?? 0],
                              ["Rating", Number(review.avg_founder_rating ?? 0).toFixed(2)],
                              ["Days on Neesh", review.days_since_joined ?? 0],
                              ["Streak", review.streak ?? 0],
                            ]}
                          />
                          {Array.isArray(review.sample_signatures) && review.sample_signatures.length > 0 && (
                            <div className="mt-4 rounded-2xl border border-link/25 bg-tint p-4 text-[15px]">
                              <h3 className="font-bold">Some of their Signatures</h3>
                              <ul className="mt-2 list-disc space-y-1 pl-5">
                                {review.sample_signatures.slice(0, 5).map((sig, idx) => (
                                  <li key={sig.tapId || idx} className="break-words">
                                    {sig.changeNote}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                          <div className="mt-4">
                            <Field label="Reason, if you say no" value={rejectReasons[review.id] || ""} onChange={(e) => setRejectReasons((prev) => ({ ...prev, [review.id]: e.target.value }))} />
                          </div>
                          <div className="mt-4 grid grid-cols-2 gap-3">
                            <Button onClick={() => handleApproveGrade(review.id, review.review_type)} disabled={busy}>
                              {approvingId === review.id ? "Saving..." : "Approve"}
                            </Button>
                            <Button variant="outline" onClick={() => handleRejectGrade(review.id)} disabled={busy}>
                              {rejectingId === review.id ? "Saving..." : "Reject"}
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            {activeTab === "senior-lane" && (
              <div className="space-y-6">
                <form
                  className={panel}
                  aria-labelledby="senior-title"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleGrantSeniorLane();
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <SectionTitle icon={Briefcase} id="senior-title">
                      Give Senior Lane
                    </SectionTitle>
                    <Tag tone="blue">
                      {seniorGrantCap.count} of {seniorGrantCap.maxLifetimeGrants} used
                    </Tag>
                  </div>
                  <div className="my-5 grid gap-5 md:grid-cols-3">
                    <Field label="Explorer profile ID" value={slExplorerId} onChange={(e) => setSlExplorerId(e.target.value)} />
                    <Field label="Job you checked" value={slRole} onChange={(e) => setSlRole(e.target.value)} />
                    <Field label="Company you checked" value={slCompany} onChange={(e) => setSlCompany(e.target.value)} />
                  </div>
                  <div className="mb-5 flex flex-col text-[15px] sm:flex-row sm:gap-8">
                    <label className="flex min-h-11 cursor-pointer items-center gap-3">
                      <input type="checkbox" className="h-5 w-5 accent-link" checked={slLinkedinChecked} onChange={(e) => setSlLinkedinChecked(e.target.checked)} />I checked their LinkedIn
                    </label>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3">
                      <input type="checkbox" className="h-5 w-5 accent-link" checked={slWorkEmailChecked} onChange={(e) => setSlWorkEmailChecked(e.target.checked)} />I checked their work email
                    </label>
                  </div>
                  <Button type="submit" disabled={grantingSl}>
                    {grantingSl ? "Saving..." : "Give Senior Lane"}
                  </Button>
                </form>
                <ul className="grid gap-4 md:grid-cols-2">
                  {seniorGrants.map((g) => (
                    <li key={g.id} className={card}>
                      <div className="flex items-start justify-between gap-3">
                        <h2 className="break-all font-extrabold">@{g.explorer_profiles?.username || g.explorer_id}</h2>
                        <Tag tone={g.used_at ? "grey" : "lime"}>{g.used_at ? "Used" : "Ready"}</Tag>
                      </div>
                      <p className="mt-1 text-[15px]">
                        {g.role} at {g.company}
                      </p>
                      {g.explorer_profiles?.pioneer_grade && <p className="text-sm text-muted-foreground">Grade now: {gradeName(g.explorer_profiles.pioneer_grade)}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {activeTab === "threat-reports" &&
              (threats.length === 0 ? (
                <Notice title="Nothing to check" text="Reports about unfair ratings show up here." />
              ) : (
                <ul className="grid gap-4 md:grid-cols-2">
                  {threats.map((tr) => (
                    <li key={tr.id} className={card}>
                      <div className="flex items-start justify-between gap-3">
                        <h2 className="break-all font-extrabold">@{tr.explorer_profiles?.username || tr.explorer_id}</h2>
                        <Tag tone="blue">{String(tr.source_type).toLowerCase().replace(/_/g, " ")}</Tag>
                      </div>
                      <p className="my-3 break-words text-[15px]">{tr.reason}</p>
                      <Field label="Your note" value={threatNotes[tr.id] || ""} onChange={(e) => setThreatNotes((prev) => ({ ...prev, [tr.id]: e.target.value }))} />
                      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                        <Button disabled={decidingThreatId === tr.id} onClick={() => handleDecideThreat(tr.id, "UPHELD")}>
                          Do not count the rating
                        </Button>
                        <Button variant="outline" disabled={decidingThreatId === tr.id} onClick={() => handleDecideThreat(tr.id, "DISMISSED")}>
                          Count it again
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              ))}
          </>
        )}
      </main>
    </div>
  );
};

export default AdminDashboard;
