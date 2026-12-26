import { useState, useEffect, useRef } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
    ArrowLeft,
    Camera,
    Edit3,
    LogOut,
    Loader2,
    Save,
    X,
    User,
    Briefcase,
    MapPin,
    Phone,
    Mail,
    Calendar,
    FileText,
    Upload,
    Crown,
    Palette,
    Image as ImageIcon,
    Type,
} from "lucide-react";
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
            toast.success("Profile updated successfully!");
            setIsEditing(false);
        } else {
            toast.error("Failed to update profile. Please try again.");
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
            toast.error("Failed to sign out");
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
                toast.success("Branding updated! Your published blogs will reflect these changes.");
            } else {
                toast.error("Failed to update branding.");
            }
        } catch {
            toast.error("Failed to update branding.");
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
            toast.success("Logo uploaded! Click 'Save Branding' to apply.");
        } catch {
            toast.error("Failed to process logo image.");
        } finally {
            setLogoUploading(false);
        }
    };

    const handleProfileImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!file.type.startsWith("image/")) {
            toast.error("Please upload a valid image file.");
            return;
        }
        if (file.size > 20 * 1024 * 1024) {
            toast.error("Image too large. Please upload under 20MB.");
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
            toast.success("Image uploaded! Click Save to apply.");
        } catch (err) {
            console.error("Profile image upload failed:", err);
            toast.error("Failed to process image.");
        }

        // Reset input so same file can be re-uploaded
        if (profileImageInputRef.current) {
            profileImageInputRef.current.value = "";
        }
    };

    const loading = authLoading || profileLoading;

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-background">
                <div className="flex flex-col items-center gap-3">
                    <Loader2 className="w-8 h-8 animate-spin text-primary" />
                    <p className="text-sm text-muted-foreground">Loading profile...</p>
                </div>
            </div>
        );
    }

    if (!user) return null;

    const displayName = profile?.name || user.email?.split("@")[0] || "User";
    const initials = displayName
        .split(" ")
        .map((n: string) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2);
    const memberSince = profile?.createdAt
        ? new Date(profile.createdAt).toLocaleDateString("en-US", {
            month: "long",
            year: "numeric",
        })
        : "";

    return (
        <div className="min-h-screen bg-background">
            {/* Header */}
            <header className="bg-card border-b border-border/50 sticky top-0 z-40 shadow-sm">
                <div className="container mx-auto px-4 sm:px-6 py-3 sm:py-4">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                            <button
                                onClick={() => navigate("/dashboard")}
                                className="w-10 h-10 rounded-full bg-muted flex items-center justify-center hover:bg-muted/80 transition-colors"
                            >
                                <ArrowLeft className="w-5 h-5 text-muted-foreground" />
                            </button>
                            <div>
                                <h1 className="font-display text-lg font-bold text-foreground">
                                    Profile Settings
                                </h1>
                                <p className="text-xs text-muted-foreground">
                                    Manage your account information
                                </p>
                            </div>
                        </div>
                        <NeeshLogo size="md" />
                    </div>
                </div>
            </header>

            {/* Main Content */}
            <main className="container mx-auto px-4 sm:px-6 py-6 sm:py-8 max-w-3xl">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-6 border-b border-border/50 pb-3">
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            onClick={() => setActiveSection("profile")}
                            className={`px-4 py-1.5 rounded text-xs font-bold transition-colors ${
                                activeSection === "profile"
                                    ? "bg-slate-950 text-white"
                                    : "bg-muted text-muted-foreground hover:text-foreground"
                            }`}
                        >
                            Profile
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveSection("notifications")}
                            className={`px-4 py-1.5 rounded text-xs font-bold transition-colors ${
                                activeSection === "notifications"
                                    ? "bg-slate-950 text-white"
                                    : "bg-muted text-muted-foreground hover:text-foreground"
                            }`}
                        >
                            Notifications
                        </button>
                        {isHuddlesEnabled() && (
                            <button
                                type="button"
                                onClick={() => setActiveSection("huddles")}
                                className={`px-4 py-1.5 rounded text-xs font-bold transition-colors ${
                                    activeSection === "huddles"
                                        ? "bg-[#85CED1] text-slate-950"
                                        : "bg-muted text-muted-foreground hover:text-foreground"
                                }`}
                            >
                                {HUDDLE_COPY.huddles}
                            </button>
                        )}
                    </div>
                    {user && (
                        <Link
                            to={`/founder/${user.id}`}
                            className="text-xs font-bold text-[#0E7C86] hover:underline"
                        >
                            View Public Founder Profile →
                        </Link>
                    )}
                </div>

                {activeSection === "notifications" ? (
                    <NotificationPreferencesTab />
                ) : isHuddlesEnabled() && activeSection === "huddles" ? (
                    <ExplorerHuddleSettingsTab />
                ) : (
                    <>
                {/* Profile Card */}
                <div className="bg-card border border-border/30 rounded-lg overflow-hidden shadow-sm mb-6">
                    {/* Cover gradient */}
                    <div className="h-32 bg-gradient-to-r from-primary/20 via-accent/10 to-primary/5 relative" />

                    {/* Avatar + Basic Info */}
                    <div className="px-6 pb-6 -mt-16 relative">
                        <div className="flex flex-col sm:flex-row sm:items-end gap-4">
                            {/* Avatar */}
                            <div className="relative group">
                                <div className="w-28 h-28 rounded-full border-4 border-card bg-muted flex items-center justify-center overflow-hidden shadow-md">
                                    {profile?.profileImageUrl || formData.profileImageUrl ? (
                                        <img
                                            src={profile?.profileImageUrl || formData.profileImageUrl}
                                            alt={displayName}
                                            className="w-full h-full object-cover"
                                        />
                                    ) : (
                                        <span className="text-3xl font-bold text-primary/60">
                                            {initials}
                                        </span>
                                    )}
                                </div>
                                {isEditing && (
                                    <>
                                        <input
                                            ref={profileImageInputRef}
                                            type="file"
                                            accept="image/*"
                                            className="hidden"
                                            onChange={handleProfileImageUpload}
                                        />
                                        <button
                                            onClick={() => profileImageInputRef.current?.click()}
                                            className="absolute bottom-1 right-1 w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-md hover:bg-primary/90 transition-colors"
                                        >
                                            <Camera className="w-4 h-4" />
                                        </button>
                                    </>
                                )}
                            </div>

                            {/* Name & Role */}
                            <div className="flex-1 min-w-0 pb-1">
                                <h2 className="text-xl font-bold text-foreground truncate">
                                    {displayName}
                                </h2>
                                {profile?.occupation && (
                                    <p className="text-sm text-muted-foreground flex items-center gap-1.5 mt-0.5">
                                        <Briefcase className="w-3.5 h-3.5" />
                                        {profile.occupation}
                                    </p>
                                )}
                                {profile?.location && (
                                    <p className="text-sm text-muted-foreground flex items-center gap-1.5 mt-0.5">
                                        <MapPin className="w-3.5 h-3.5" />
                                        {profile.location}
                                    </p>
                                )}
                            </div>

                            {/* Edit/Save Buttons */}
                            <div className="flex items-center gap-2">
                                {isEditing ? (
                                    <>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={handleCancel}
                                            disabled={saving}
                                        >
                                            <X className="w-4 h-4 mr-1" />
                                            Cancel
                                        </Button>
                                        <Button
                                            size="sm"
                                            onClick={handleSave}
                                            disabled={saving}
                                        >
                                            {saving ? (
                                                <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                                            ) : (
                                                <Save className="w-4 h-4 mr-1" />
                                            )}
                                            {saving ? "Saving..." : "Save Changes"}
                                        </Button>
                                    </>
                                ) : (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setIsEditing(true)}
                                    >
                                        <Edit3 className="w-4 h-4 mr-1" />
                                        Edit Profile
                                    </Button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Details Sections */}
                <div className="bg-card border border-border/30 rounded-lg shadow-sm overflow-hidden">
                    {/* Personal Information */}
                    <div className="p-6">
                        <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider mb-4">
                            Personal Information
                        </h3>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                            {/* Full Name */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                                    <User className="w-3.5 h-3.5" />
                                    Full Name
                                </Label>
                                {isEditing ? (
                                    <Input
                                        value={formData.name}
                                        onChange={(e) =>
                                            setFormData({ ...formData, name: e.target.value })
                                        }
                                        placeholder="Enter your full name"
                                    />
                                ) : (
                                    <p className="text-sm text-foreground py-2 px-3 bg-muted/50 rounded min-h-[40px] flex items-center">
                                        {profile?.name || "—"}
                                    </p>
                                )}
                            </div>

                            {/* Email (read-only) */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                                    <Mail className="w-3.5 h-3.5" />
                                    Email Address
                                </Label>
                                <p className="text-sm text-foreground py-2 px-3 bg-muted/50 rounded min-h-[40px] flex items-center">
                                    {user.email}
                                </p>
                            </div>

                            {/* Occupation */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                                    <Briefcase className="w-3.5 h-3.5" />
                                    Occupation
                                </Label>
                                {isEditing ? (
                                    <Input
                                        value={formData.occupation}
                                        onChange={(e) =>
                                            setFormData({ ...formData, occupation: e.target.value })
                                        }
                                        placeholder="e.g. Product Designer"
                                    />
                                ) : (
                                    <p className="text-sm text-foreground py-2 px-3 bg-muted/50 rounded min-h-[40px] flex items-center">
                                        {profile?.occupation || "—"}
                                    </p>
                                )}
                            </div>

                            {/* Location */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                                    <MapPin className="w-3.5 h-3.5" />
                                    Location
                                </Label>
                                {isEditing ? (
                                    <Input
                                        value={formData.location}
                                        onChange={(e) =>
                                            setFormData({ ...formData, location: e.target.value })
                                        }
                                        placeholder="e.g. San Francisco, CA"
                                    />
                                ) : (
                                    <p className="text-sm text-foreground py-2 px-3 bg-muted/50 rounded min-h-[40px] flex items-center">
                                        {profile?.location || "—"}
                                    </p>
                                )}
                            </div>

                            {/* Phone */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                                    <Phone className="w-3.5 h-3.5" />
                                    Phone Number
                                </Label>
                                {isEditing ? (
                                    <Input
                                        value={formData.phone}
                                        onChange={(e) =>
                                            setFormData({ ...formData, phone: e.target.value })
                                        }
                                        placeholder="e.g. +1 (555) 123-4567"
                                    />
                                ) : (
                                    <p className="text-sm text-foreground py-2 px-3 bg-muted/50 rounded min-h-[40px] flex items-center">
                                        {profile?.phone || "—"}
                                    </p>
                                )}
                            </div>

                            {/* Member Since (read-only) */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                                    <Calendar className="w-3.5 h-3.5" />
                                    Member Since
                                </Label>
                                <p className="text-sm text-foreground py-2 px-3 bg-muted/50 rounded min-h-[40px] flex items-center">
                                    {memberSince || "—"}
                                </p>
                            </div>
                        </div>
                    </div>

                    <Separator />

                    {/* Bio */}
                    <div className="p-6">
                        <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider mb-4">
                            About
                        </h3>
                        <div className="space-y-1.5">
                            <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                                <FileText className="w-3.5 h-3.5" />
                                Bio
                            </Label>
                            {isEditing ? (
                                <Textarea
                                    value={formData.bio}
                                    onChange={(e) =>
                                        setFormData({ ...formData, bio: e.target.value })
                                    }
                                    placeholder="Tell us a little about yourself..."
                                    rows={4}
                                    className="resize-none"
                                />
                            ) : (
                                <p className="text-sm text-foreground py-2 px-3 bg-muted/50 rounded min-h-[80px]">
                                    {profile?.bio || "No bio added yet."}
                                </p>
                            )}
                        </div>
                    </div>

                    {isEditing && (
                        <>
                            <Separator />

                            {/* Profile Image Upload */}
                            <div className="p-6">
                                <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider mb-4">
                                    Profile Image
                                </h3>
                                <div className="space-y-3">
                                    <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                                        <Camera className="w-3.5 h-3.5" />
                                        Upload Image
                                    </Label>
                                    <div
                                        onClick={() => profileImageInputRef.current?.click()}
                                        className="border-2 border-dashed border-border/50 rounded-lg p-6 text-center cursor-pointer hover:border-primary/50 hover:bg-muted/30 transition-colors"
                                    >
                                        <Upload className="w-8 h-8 mx-auto text-muted-foreground mb-2" />
                                        <p className="text-sm text-muted-foreground">
                                            Click to upload a profile image
                                        </p>
                                        <p className="text-xs text-muted-foreground/70 mt-1">
                                            PNG, JPG, GIF up to 5MB
                                        </p>
                                    </div>
                                    {formData.profileImageUrl && (
                                        <div className="flex items-center gap-2">
                                            <div className="w-10 h-10 rounded-full overflow-hidden border border-border">
                                                <img
                                                    src={formData.profileImageUrl}
                                                    alt="Preview"
                                                    className="w-full h-full object-cover"
                                                />
                                            </div>
                                            <span className="text-xs text-muted-foreground">Current image</span>
                                            <button
                                                onClick={() => setFormData({ ...formData, profileImageUrl: "" })}
                                                className="ml-auto text-xs text-destructive hover:underline"
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </>
                    )}
                </div>

                {/* Pro Branding Section */}
                {isPro && (
                    <div className="mt-6 bg-card border border-blue-500/20 rounded-lg shadow-sm overflow-hidden">
                        <div className="p-6">
                            <div className="flex items-center gap-3 mb-4">
                                <div className="w-8 h-8 rounded-full bg-[#85CED1] flex items-center justify-center">
                                    <Crown className="w-4 h-4 text-slate-950" />
                                </div>
                                <div>
                                    <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider">
                                        White-Label Branding
                                    </h3>
                                    <p className="text-xs text-muted-foreground">
                                        Replace &quot;Powered by Neesh AI&quot; on your published blogs
                                    </p>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                <div className="space-y-1.5">
                                    <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                                        <ImageIcon className="w-3.5 h-3.5" />
                                        Custom Logo
                                    </Label>
                                    <input
                                        ref={logoInputRef}
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        onChange={(e) => {
                                            const file = e.target.files?.[0];
                                            if (file) handleLogoFileSelect(file);
                                            e.target.value = "";
                                        }}
                                    />
                                    {brandingLogoUrl ? (
                                        <div className="relative group">
                                            <div className="p-4 bg-muted/50 rounded-lg border border-border/50 flex items-center gap-3">
                                                <img
                                                    src={brandingLogoUrl}
                                                    alt="Logo preview"
                                                    className="h-10 w-auto max-w-[120px] object-contain"
                                                    onError={(e) => (e.currentTarget.style.display = 'none')}
                                                />
                                                <div className="flex-1 min-w-0">
                                                    <p className="text-xs text-muted-foreground truncate">Logo uploaded</p>
                                                </div>
                                                <div className="flex gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => logoInputRef.current?.click()}
                                                        className="text-xs px-2 py-1 rounded bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                                                    >
                                                        Replace
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setBrandingLogoUrl("")}
                                                        className="text-xs px-2 py-1 rounded bg-destructive/10 text-destructive hover:bg-destructive/20 transition-colors"
                                                    >
                                                        Remove
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    ) : (
                                        <div
                                            className={`relative border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-all ${
                                                logoDragActive
                                                    ? "border-primary bg-primary/5"
                                                    : "border-border/60 hover:border-primary/50 hover:bg-muted/30"
                                            }`}
                                            onClick={() => logoInputRef.current?.click()}
                                            onDragOver={(e) => { e.preventDefault(); setLogoDragActive(true); }}
                                            onDragLeave={() => setLogoDragActive(false)}
                                            onDrop={(e) => {
                                                e.preventDefault();
                                                setLogoDragActive(false);
                                                const file = e.dataTransfer.files?.[0];
                                                if (file) handleLogoFileSelect(file);
                                            }}
                                        >
                                            {logoUploading ? (
                                                <div className="flex flex-col items-center gap-2">
                                                    <Loader2 className="w-6 h-6 text-primary animate-spin" />
                                                    <p className="text-xs text-muted-foreground">Processing...</p>
                                                </div>
                                            ) : (
                                                <div className="flex flex-col items-center gap-2">
                                                    <Upload className="w-6 h-6 text-muted-foreground" />
                                                    <p className="text-xs text-muted-foreground">
                                                        <span className="text-primary font-medium">Click to upload</span> or drag and drop
                                                    </p>
                                                    <p className="text-[10px] text-muted-foreground/60">PNG, JPG, SVG, WebP (max 10MB)</p>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                                <div className="space-y-1.5">
                                    <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                                        <Type className="w-3.5 h-3.5" />
                                        Custom Branding Text
                                    </Label>
                                    <Input
                                        value={brandingText}
                                        onChange={(e) => setBrandingText(e.target.value)}
                                        placeholder="e.g. Powered by Your Brand"
                                    />
                                </div>
                            </div>

                            {/* Branding Preview */}
                            <div className="mt-4 p-4 bg-muted/30 rounded-lg border border-border/30">
                                <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-3">Blog Footer Preview</p>
                                <div className="flex items-center justify-center gap-3 py-3">
                                    {brandingLogoUrl && (
                                        <img src={brandingLogoUrl} alt="Brand" className="h-5 w-auto object-contain" onError={(e) => (e.currentTarget.style.display = 'none')} />
                                    )}
                                    {brandingText ? (
                                        <span className="text-sm text-muted-foreground font-medium">{brandingText}</span>
                                    ) : !brandingLogoUrl ? (
                                        <div className="flex items-center gap-2 opacity-60">
                                            <span className="text-xs text-muted-foreground">Powered by</span>
                                            <NeeshLogo size="sm" />
                                        </div>
                                    ) : null}
                                </div>
                            </div>

                            <Button
                                className="mt-4 w-full sm:w-auto bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-bold"
                                onClick={handleSaveBranding}
                                disabled={savingBranding}
                            >
                                {savingBranding ? (
                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                ) : (
                                    <Palette className="w-4 h-4 mr-2" />
                                )}
                                {savingBranding ? "Saving..." : "Save Branding"}
                            </Button>
                        </div>
                    </div>
                )}

                {/* Data Export, Cases Link, Blocked Users & Account Deletion (J1, J2, J6) */}
                <div className="mt-4 flex justify-end">
                    <Link to="/cases" className="text-xs font-semibold text-[#0E7C86] hover:underline">
                        View my safety cases &amp; appeals →
                    </Link>
                </div>
                <AccountDataSection />

                {/* Danger Zone — Sign Out */}
                <div className="mt-6 bg-card border border-destructive/20 rounded-lg shadow-sm p-6">
                    <div className="flex flex-col sm:flex-row gap-4 justify-between sm:items-center">
                        <div>
                            <h3 className="text-sm font-semibold text-foreground">
                                Sign Out
                            </h3>
                            <p className="text-xs text-muted-foreground mt-0.5">
                                Sign out of your account on this device
                            </p>
                        </div>
                        <Button
                            variant="outline"
                            className="w-full sm:w-auto border-destructive/50 text-destructive hover:bg-destructive hover:text-destructive-foreground transition-colors h-11"
                            onClick={handleSignOut}
                        >
                            <LogOut className="w-4 h-4 mr-2" />
                            Sign Out
                        </Button>
                    </div>
                </div>
                    </>
                )}
            </main>
        </div>
    );
};

export default ProfileSettings;
