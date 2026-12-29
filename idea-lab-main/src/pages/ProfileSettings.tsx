import { useState, useEffect, useRef } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Bell, Briefcase, Calendar, Camera, Edit3, Eye, FileText, Loader2, LogOut, Mail, MapPin, Palette, Phone, Save, Settings, Upload, User, Users } from "lucide-react";
import { BusyLabel, Field } from "@/components/auth/AuthParts";
import { Avatar, CardSkeletons, Chip, ChipRow, PageHero, SectionTitle } from "@/components/feed/FeedParts";
import { panel } from "@/components/PublicPage";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { useProfile, type UpdateProfileData } from "@/hooks/useProfile";
import { useSubscription } from "@/contexts/SubscriptionContext";
import { toast } from "sonner";
import { NeeshLogo } from "@/components/NeeshLogo";
import { isHuddlesEnabled } from "@/lib/featureFlags";
import { ExplorerHuddleSettingsTab } from "@/components/huddles/ExplorerHuddleSettingsTab";
import { HUDDLE_COPY } from "@/components/huddles/copy";
import { NotificationPreferencesTab } from "@/components/NotificationPreferencesTab";
import { AccountDataSection } from "@/components/safety/AccountDataSection";

const ProfileSettings = () => {
    const { user, loading: authLoading, signOut } = useAuth();
    const { profile, loading: profileLoading, saving, updateProfile } = useProfile();
    const { subscription, isPro, updateBranding, loading: subLoading } = useSubscription();
    const navigate = useNavigate();

    const [isEditing, setIsEditing] = useState(false);
    const [activeSection, setActiveSection] = useState<"profile" | "notifications" | "huddles">("profile");
    const profileImageInputRef = useRef<HTMLInputElement>(null);
    const logoInputRef = useRef<HTMLInputElement>(null);
    const [brandingLogoUrl, setBrandingLogoUrl] = useState("");
    const [brandingText, setBrandingText] = useState("");
    const [savingBranding, setSavingBranding] = useState(false);
    const [logoDragActive, setLogoDragActive] = useState(false);
    const [logoUploading, setLogoUploading] = useState(false);
    const [formData, setFormData] = useState<UpdateProfileData>({
        name: "",
        occupation: "",
        bio: "",
        phone: "",
        location: "",
        profileImageUrl: "",
    });

    // Redirect if not logged in
    useEffect(() => {
        if (!authLoading && !user) {
            navigate("/login");
        }
    }, [user, authLoading, navigate]);

    // Populate form when profile loads
    useEffect(() => {
        if (profile) {
            setFormData({
                name: profile.name || "",
                occupation: profile.occupation || "",
                bio: profile.bio || "",
                phone: profile.phone || "",
                location: profile.location || "",
                profileImageUrl: profile.profileImageUrl || "",
            });
        }
    }, [profile]);

    // Populate branding form from subscription
    useEffect(() => {
        if (subscription) {
            setBrandingLogoUrl(subscription.customLogoUrl || "");
            setBrandingText(subscription.customBrandingText || "");
        }
    }, [subscription]);

    const handleSave = async () => {
        let payload = { ...formData };

        // If profileImageUrl is base64, compress and upload to Supabase Storage before saving
        if (payload.profileImageUrl && payload.profileImageUrl.startsWith("data:")) {
            try {
                const { uploadAvatarToStorage } = await import("@/lib/storage");
                const { compressAvatar } = await import("@/lib/imageUtils");

                const [header, data] = payload.profileImageUrl.split(",");
                const mimeMatch = header.match(/:(.*?);/);
                const mime = mimeMatch ? mimeMatch[1] : "image/webp";
                const binary = atob(data);
                const array = new Uint8Array(binary.length);
                for (let i = 0; i < binary.length; i++) {
                    array[i] = binary.charCodeAt(i);
                }
                const file = new File([array], `avatar-${Date.now()}.webp`, { type: mime });
                const compressed = await compressAvatar(file);

                try {
                    const storageUrl = await uploadAvatarToStorage(user?.id || "user", compressed);
                    payload.profileImageUrl = storageUrl;
                    setFormData(prev => ({ ...prev, profileImageUrl: storageUrl }));
                } catch (storageErr) {
                    console.warn("[ProfileSettings] Supabase storage upload failed, using tiny base64:", storageErr);
                    const reader = new FileReader();
                    const tinyBase64 = await new Promise<string>((resolve) => {
                        reader.onload = () => resolve(reader.result as string);
                        reader.readAsDataURL(compressed);
                    });
                    payload.profileImageUrl = tinyBase64;
                    setFormData(prev => ({ ...prev, profileImageUrl: tinyBase64 }));
                }
            } catch (err) {
                console.warn("[ProfileSettings] Avatar pre-save processing:", err);
            }
        }

        const result = await updateProfile(payload);
        if (result.success) {
            toast.success("Saved.");
            setIsEditing(false);
        } else {
            toast.error("We could not save it. Please try again.");
        }
    };

    const handleCancel = () => {
        if (profile) {
            setFormData({
                name: profile.name || "",
                occupation: profile.occupation || "",
                bio: profile.bio || "",
                phone: profile.phone || "",
                location: profile.location || "",
                profileImageUrl: profile.profileImageUrl || "",
            });
        }
        setIsEditing(false);
    };

    const handleSignOut = async () => {
        const { error } = await signOut();
        if (error) {
            toast.error("We could not sign you out. Please try again.");
        } else {
            toast.success("Signed out successfully");
            navigate("/login");
        }
    };

    const handleSaveBranding = async () => {
        setSavingBranding(true);
        try {
            let logoUrl = brandingLogoUrl;
            if (logoUrl && logoUrl.startsWith("data:")) {
                try {
                    const { uploadLogoToStorage } = await import("@/lib/storage");
                    const { compressImage } = await import("@/lib/imageUtils");
                    const [header, data] = logoUrl.split(",");
                    const mimeMatch = header.match(/:(.*?);/);
                    const mime = mimeMatch ? mimeMatch[1] : "image/webp";
                    const binary = atob(data);
                    const array = new Uint8Array(binary.length);
                    for (let i = 0; i < binary.length; i++) {
                        array[i] = binary.charCodeAt(i);
                    }
                    const file = new File([array], `logo-${Date.now()}.webp`, { type: mime });
                    const compressed = await compressImage(file, { maxDimension: 500, quality: 0.85 });
                    logoUrl = await uploadLogoToStorage(user?.id || "user", compressed);
                    setBrandingLogoUrl(logoUrl);
                } catch (e) {
                    console.warn("[ProfileSettings] Branding logo upload error:", e);
                }
            }
            const success = await updateBranding(logoUrl || undefined, brandingText || undefined);
            if (success) {
                toast.success("Saved. Your Spotlight shows it now.");
            } else {
                toast.error("We could not save it. Please try again.");
            }
        } catch {
            toast.error("We could not save it. Please try again.");
        } finally {
            setSavingBranding(false);
        }
    };

    const handleLogoFileSelect = async (file: File) => {
        if (!file.type.startsWith("image/")) {
            toast.error("Please upload a valid image file (PNG, JPG, SVG, WebP).");
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            toast.error("Logo too large. Please upload under 10MB.");
            return;
        }
        setLogoUploading(true);
        try {
            const { compressImage } = await import("@/lib/imageUtils");
            const compressed = await compressImage(file, { maxDimension: 500, quality: 0.85 });

            let finalLogoUrl = "";
            try {
                const { uploadLogoToStorage } = await import("@/lib/storage");
                finalLogoUrl = await uploadLogoToStorage(user?.id || "user", compressed);
            } catch {
                const reader = new FileReader();
                finalLogoUrl = await new Promise<string>((resolve, reject) => {
                    reader.onload = () => resolve(reader.result as string);
                    reader.onerror = () => reject(new Error("Failed to read image"));
                    reader.readAsDataURL(compressed);
                });
            }

            setBrandingLogoUrl(finalLogoUrl);
            toast.success("Logo added. Press Save my brand to keep it.");
        } catch {
            toast.error("We could not use this image.");
        } finally {
            setLogoUploading(false);
        }
    };

    const handleProfileImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!file.type.startsWith("image/")) {
            toast.error("Choose a picture file.");
            return;
        }
        if (file.size > 20 * 1024 * 1024) {
            toast.error("This picture is too big. The limit is 20 MB.");
            return;
        }

        try {
            const { compressAvatar } = await import("@/lib/imageUtils");
            const compressed = await compressAvatar(file);

            // Upload directly to Supabase Storage CDN
            let finalImageUrl = "";
            try {
                const { uploadAvatarToStorage } = await import("@/lib/storage");
                finalImageUrl = await uploadAvatarToStorage(user?.id || "user", compressed);
            } catch (storageErr) {
                console.warn("[ProfileSettings] Supabase storage avatar upload fallback:", storageErr);
                const reader = new FileReader();
                finalImageUrl = await new Promise<string>((resolve, reject) => {
                    reader.onload = () => resolve(reader.result as string);
                    reader.onerror = () => reject(new Error("Failed to read image"));
                    reader.readAsDataURL(compressed);
                });
            }

            setFormData(prev => ({ ...prev, profileImageUrl: finalImageUrl }));
            toast.success("Photo added. Press Save to keep it.");
        } catch (err) {
            console.error("Profile image upload failed:", err);
            toast.error("We could not use this image.");
        }

        // Reset input so same file can be re-uploaded
        if (profileImageInputRef.current) {
            profileImageInputRef.current.value = "";
        }
    };

    const loading = authLoading || profileLoading;

    if (loading) {
        return (
            <div className="min-h-screen bg-background">
                <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6">
                    <CardSkeletons count={2} label="Loading your settings" />
                </main>
            </div>
        );
    }

    if (!user) return null;

    const displayName = profile?.name || user.email?.split("@")[0] || "User";
    const memberSince = profile?.createdAt
        ? new Date(profile.createdAt).toLocaleDateString("en-IN", { month: "long", year: "numeric" })
        : "";
    const photo = formData.profileImageUrl || profile?.profileImageUrl;
    const set = (key: keyof UpdateProfileData) => (e: { target: { value: string } }) => setFormData({ ...formData, [key]: e.target.value });

    const facts = [
        { icon: Mail, label: "Email", value: user.email },
        { icon: Briefcase, label: "Work", value: profile?.occupation },
        { icon: MapPin, label: "Place", value: profile?.location },
        { icon: Phone, label: "Phone", value: profile?.phone },
        { icon: Calendar, label: "Member since", value: memberSince },
        { icon: FileText, label: "About you", value: profile?.bio },
    ];

    return (
        <div className="min-h-screen bg-background text-foreground">
            <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6">
                <PageHero icon={Settings} label="Your account" title="Profile" accent="Settings" text="What people see about you, and how we reach you.">
                    <Button asChild variant="outline">
                        <Link to={`/founder/${user.id}`}>
                            <Eye className="text-icon" aria-hidden="true" /> See my public page
                        </Link>
                    </Button>
                </PageHero>

                <ChipRow label="Settings" className="mb-6">
                    <Chip selected={activeSection === "profile"} onClick={() => setActiveSection("profile")}>
                        <User className="h-4 w-4" aria-hidden="true" /> Profile
                    </Chip>
                    <Chip selected={activeSection === "notifications"} onClick={() => setActiveSection("notifications")}>
                        <Bell className="h-4 w-4" aria-hidden="true" /> Notifications
                    </Chip>
                    {isHuddlesEnabled() && (
                        <Chip selected={activeSection === "huddles"} onClick={() => setActiveSection("huddles")}>
                            <Users className="h-4 w-4" aria-hidden="true" /> {HUDDLE_COPY.huddles}
                        </Chip>
                    )}
                </ChipRow>

                {activeSection === "notifications" ? (
                    <NotificationPreferencesTab />
                ) : isHuddlesEnabled() && activeSection === "huddles" ? (
                    <ExplorerHuddleSettingsTab />
                ) : (
                    <div className="space-y-6">
                        <section aria-label="Your profile" className={panel}>
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                                <Avatar name={displayName} src={photo} className="h-20 w-20 text-2xl" />
                                <div className="min-w-0 flex-1">
                                    <h2 className="break-words text-2xl font-extrabold tracking-tight">{displayName}</h2>
                                    {isEditing && (
                                        <div className="mt-2 flex flex-wrap items-center gap-2">
                                            <input ref={profileImageInputRef} type="file" accept="image/*" aria-label="Choose a photo" className="hidden" onChange={handleProfileImageUpload} />
                                            <Button type="button" variant="outline" onClick={() => profileImageInputRef.current?.click()}>
                                                <Camera className="text-icon" aria-hidden="true" /> Change photo
                                            </Button>
                                            {formData.profileImageUrl && (
                                                <Button type="button" variant="ghost" onClick={() => setFormData({ ...formData, profileImageUrl: "" })}>
                                                    Remove photo
                                                </Button>
                                            )}
                                        </div>
                                    )}
                                </div>
                                {!isEditing && (
                                    <Button onClick={() => setIsEditing(true)}>
                                        <Edit3 aria-hidden="true" /> Edit profile
                                    </Button>
                                )}
                            </div>

                            {isEditing ? (
                                <form
                                    className="mt-6 space-y-5 border-t border-border pt-6"
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        handleSave();
                                    }}
                                >
                                    <div className="grid gap-5 sm:grid-cols-2">
                                        <Field label="Name" autoComplete="name" value={formData.name} onChange={set("name")} placeholder="Your name" />
                                        <Field label="Work" autoComplete="organization-title" value={formData.occupation} onChange={set("occupation")} placeholder="Product designer" />
                                        <Field label="Place" autoComplete="address-level2" value={formData.location} onChange={set("location")} placeholder="Pune, India" />
                                        <Field label="Phone" type="tel" autoComplete="tel" value={formData.phone} onChange={set("phone")} placeholder="+91 98765 43210" />
                                    </div>
                                    <div>
                                        <Label htmlFor="bio" className="mb-2 block text-sm font-semibold">
                                            About you
                                        </Label>
                                        <Textarea id="bio" rows={4} value={formData.bio} onChange={set("bio")} placeholder="What do you do, and what do you like to help with?" className="text-base leading-relaxed" />
                                    </div>
                                    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                                        <Button type="button" variant="outline" onClick={handleCancel} disabled={saving}>
                                            Cancel
                                        </Button>
                                        <Button type="submit" disabled={saving}>
                                            <BusyLabel busy={saving} icon={Save} busyText="Saving...">
                                                Save
                                            </BusyLabel>
                                        </Button>
                                    </div>
                                </form>
                            ) : (
                                <dl className="mt-6 grid gap-x-6 gap-y-5 border-t border-border pt-6 sm:grid-cols-2">
                                    {facts.map((f) => (
                                        <div key={f.label} className={f.label === "About you" ? "sm:col-span-2" : undefined}>
                                            <dt className="flex items-center gap-2 text-sm text-muted-foreground">
                                                <f.icon className="h-4 w-4 text-icon" aria-hidden="true" /> {f.label}
                                            </dt>
                                            <dd className="mt-1 whitespace-pre-line break-words text-base font-semibold">
                                                {f.value || <span className="font-normal text-muted-foreground">Not added</span>}
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                            )}
                        </section>

                        {isPro && (
                            <section aria-labelledby="branding-title" className={panel}>
                                <SectionTitle icon={Palette} id="branding-title">
                                    Your brand on your Spotlight
                                </SectionTitle>
                                <p className="mt-2 text-[15px] text-muted-foreground">This replaces &quot;Powered by Neesh AI&quot; at the bottom of your page.</p>
                                <div className="mt-5 grid gap-5 sm:grid-cols-2">
                                    <div>
                                        <p className="mb-2 text-sm font-semibold">Logo</p>
                                        <input
                                            ref={logoInputRef}
                                            type="file"
                                            accept="image/*"
                                            aria-label="Choose a logo"
                                            className="hidden"
                                            onChange={(e) => {
                                                const file = e.target.files?.[0];
                                                if (file) handleLogoFileSelect(file);
                                                e.target.value = "";
                                            }}
                                        />
                                        {brandingLogoUrl ? (
                                            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border p-3">
                                                <img src={brandingLogoUrl} alt="Your logo" className="h-10 max-w-[120px] object-contain" onError={(e) => (e.currentTarget.style.display = "none")} />
                                                <Button type="button" variant="outline" className="ml-auto" onClick={() => logoInputRef.current?.click()}>
                                                    Change
                                                </Button>
                                                <Button type="button" variant="ghost" onClick={() => setBrandingLogoUrl("")}>
                                                    Remove
                                                </Button>
                                            </div>
                                        ) : (
                                            <button
                                                type="button"
                                                disabled={logoUploading}
                                                onClick={() => logoInputRef.current?.click()}
                                                onDragOver={(e) => {
                                                    e.preventDefault();
                                                    setLogoDragActive(true);
                                                }}
                                                onDragLeave={() => setLogoDragActive(false)}
                                                onDrop={(e) => {
                                                    e.preventDefault();
                                                    setLogoDragActive(false);
                                                    const file = e.dataTransfer.files?.[0];
                                                    if (file) handleLogoFileSelect(file);
                                                }}
                                                className={cn(
                                                    "flex min-h-28 w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-4 text-center transition-colors",
                                                    logoDragActive ? "border-link bg-tint" : "border-link/30 hover:bg-tint/50",
                                                )}
                                            >
                                                {logoUploading ? <Loader2 className="h-6 w-6 animate-spin text-icon" aria-hidden="true" /> : <Upload className="h-6 w-6 text-icon" aria-hidden="true" />}
                                                <span className="text-[15px] font-bold">{logoUploading ? "Uploading..." : "Add your logo"}</span>
                                                <span className="text-sm text-muted-foreground">PNG, JPG, SVG or WebP, up to 10 MB</span>
                                            </button>
                                        )}
                                    </div>
                                    <Field label="Text" value={brandingText} onChange={(e) => setBrandingText(e.target.value)} placeholder="Made by your brand" />
                                </div>
                                <div className="mt-5 rounded-2xl border border-border bg-muted/50 p-4">
                                    <p className="text-sm text-muted-foreground">How it looks</p>
                                    <div className="flex min-h-14 flex-wrap items-center justify-center gap-3 text-[15px] font-semibold">
                                        {brandingLogoUrl && <img src={brandingLogoUrl} alt="" className="h-6 object-contain" onError={(e) => (e.currentTarget.style.display = "none")} />}
                                        {brandingText || (!brandingLogoUrl && (
                                            <>
                                                Powered by <NeeshLogo size="sm" />
                                            </>
                                        ))}
                                    </div>
                                </div>
                                <Button className="mt-5" onClick={handleSaveBranding} disabled={savingBranding}>
                                    <BusyLabel busy={savingBranding} icon={Save} busyText="Saving...">
                                        Save my brand
                                    </BusyLabel>
                                </Button>
                            </section>
                        )}

                        <AccountDataSection />

                        <section aria-label="Sign out" className={cn(panel, "flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between")}>
                            <div>
                                <h2 className="text-lg font-extrabold">Sign out</h2>
                                <p className="text-[15px] text-muted-foreground">Only on this device.</p>
                            </div>
                            <Button variant="outline" onClick={handleSignOut}>
                                <LogOut className="text-icon" aria-hidden="true" /> Sign out
                            </Button>
                        </section>
                    </div>
                )}
            </main>
        </div>
    );
};

export default ProfileSettings;
