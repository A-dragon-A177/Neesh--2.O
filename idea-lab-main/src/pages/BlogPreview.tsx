import { shareLink } from '@/lib/share';
import { useParams, Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { getSpotlightTitle } from "@/lib/spotlightTitles";
import { buildSectionsFromValidationAnswers, isExcludedDataSection } from "@/lib/spotlightSections";
import { Button } from "@/components/ui/button";
import { ChevronLeft, Image, Share2, Send, MessageCircle, Copy, Check, Loader2, Volume2, VolumeX, Play, Pause, X, Star, Eye, EyeOff, AlertCircle, Bookmark, User } from "lucide-react";
import { NeeshLogo } from "@/components/NeeshLogo";
import ReactMarkdown from 'react-markdown';
import { useEffect, useState, useRef, useMemo, useCallback } from "react";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import defaultChatbotAvatar from "@/assets/chatbot-avatar.png";
import { toast } from "@/hooks/use-toast";
import { generateShareableUrl } from "@/lib/slugify";
import { useBlogs, type Blog, type CustomField } from "@/hooks/useBlogs";
import { useProjects } from "@/hooks/useProjects";
import { useCoverImage } from "@/hooks/useCoverImage";
import { supabase } from "@/integrations/supabase/client";
import { usePublicFAQs } from "@/hooks/useFAQs";
import CommentSection from "@/components/project/CommentSection";
import { useQuestions } from "@/hooks/useQuestions";
import apiClient from "@/lib/api";
import { Notice } from "@/components/feed/FeedParts";
import MoreLikeThis from "@/components/project/MoreLikeThis";
import { PublicSpotlightRedirect } from "@/components/project/PublicSpotlightRedirect";
import { useBackHome } from "@/lib/sharedLink";

import BlogMetaTags from "@/components/BlogMetaTags";
import { useAuth } from "@/hooks/useAuth";
import { ReportButton } from "@/components/safety/ReportButton";
import { sanitizeSpotlightText } from "@/lib/sanitizeText";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

interface FeedbackFormField {
  id: string;
  type: string;
  label: string;
  placeholder?: string;
  required: boolean;
  options?: string[];
  scaleMin?: number;
  scaleMax?: number;
  scaleMinLabel?: string;
  scaleMaxLabel?: string;
}

interface Section {
  id: string;
  title: string;
  content: string;
  type: string;
  imageUrl?: string;
  videoUrl?: string;
  // For feedback sections
  feedbackTitle?: string;
  feedbackDescription?: string;
  feedbackFields?: FeedbackFormField[];
}

interface BlogData {
  id?: string;
  title: string;
  ownerId?: string | null;
  coverImage?: string;
  sections: Section[];
  elevatorPitchUrl?: string | null;
  elevatorPitchThumbnail?: string | null;
  elevatorPitchDuration?: number | null;
  chatbot_name?: string;
  bot_avatar_url?: string;
  welcome_message?: string;
  chatbotEnabled?: boolean;
  earlyAccessPrice?: number | null;
  interestTags?: Array<{ id: string; label: string; priority: number; color?: string }>;
}

interface ChatSourceCitation {
  index: number;
  title: string;
  sourceType: string;
  excerpt?: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "bot";
  content: string;
  timestamp: Date;
  sources?: ChatSourceCitation[];
  canSendToFounder?: boolean;
  originalQuery?: string;
  sentToFounder?: boolean;
}

interface BlogPreviewProps {
  publicId?: string;
  defaultView?: "pitch" | "blog";
  /** Set when the page is shown inside a side panel. */
  onBack?: () => void;
}

const BlogPreview = ({ publicId, defaultView, onBack }: BlogPreviewProps) => {
  const { id: paramId } = useParams();
  const id = publicId || paramId;
  const { getPublicBlog, getBlog } = useBlogs();
  const { user, loading: authLoading, signIn, signInWithGoogle, signInWithGithub } = useAuth();
  const [showSignInGate, setShowSignInGate] = useState(false);
  const [followingStartup, setFollowingStartup] = useState(false);
  const [savedSpotlight, setSavedSpotlight] = useState(false);

  // Inline Email & Password Sign-In State for Spotlight Modal
  const [inlineEmail, setInlineEmail] = useState("");
  const [inlinePassword, setInlinePassword] = useState("");
  const [showInlinePassword, setShowInlinePassword] = useState(false);
  const [inlineSubmitting, setInlineSubmitting] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);

  // Auto-close sign-in modal if user becomes authenticated
  useEffect(() => {
    if (user) {
      setShowSignInGate(false);
      setInlineError(null);
      if (id) {
        apiClient
          .get<{ followedProjectIds?: string[]; savedSpotlights?: string[] }>('/api/me/connections')
          .then((conn) => {
            if (!conn) return;
            setFollowingStartup(Boolean(conn.followedProjectIds?.includes(id)));
            setSavedSpotlight(Boolean(conn.savedSpotlights?.includes(id)));
          })
          .catch(() => { });
      }
    }
  }, [user, id]);

  const handleInlinePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlineEmail.trim() || !inlinePassword.trim()) {
      setInlineError("Please enter both email and password.");
      return;
    }
    try {
      setInlineSubmitting(true);
      setInlineError(null);
      const { data, error } = await signIn(inlineEmail.trim(), inlinePassword.trim());
      if (error) {
        setInlineError(error.message || "Invalid email or password.");
      } else {
        toast({
          title: "You are signed in",
          description: `Welcome, ${data?.user?.user_metadata?.full_name || data?.user?.email || "User"}! You can now interact and submit feedback.`,
        });
        setShowSignInGate(false);
        setInlineEmail("");
        setInlinePassword("");
      }
    } catch (err: any) {
      setInlineError(err?.message || "Sign-in failed. Please check your credentials.");
    } finally {
      setInlineSubmitting(false);
    }
  };

  const handleSignIn = async (provider: 'google' | 'github') => {
    try {
      const currentUrl = window.location.href.split('#')[0];
      try {
        sessionStorage.setItem('post_login_redirect', currentUrl);
      } catch { }
      if (provider === 'google') {
        await signInWithGoogle(currentUrl);
      } else {
        await signInWithGithub(currentUrl);
      }
    } catch (e) {
      console.error(e);
    }
  };
  const { getProject } = useProjects();
  const backHome = useBackHome();
  const { coverImage } = useCoverImage(id);
  const { faqs, loading: faqsLoading } = usePublicFAQs(id);
  const { reportQuestion } = useQuestions(id);

  const [blogData, setBlogData] = useState<BlogData | null>(null);
  const [activeView, setActiveView] = useState<"pitch" | "blog">("blog");
  const [pitchMuted, setPitchMuted] = useState(false);
  const [pitchPlaying, setPitchPlaying] = useState(true);
  const [pitchCenterIconVisible, setPitchCenterIconVisible] = useState(false);
  const pitchHideIconTimerRef = useRef<NodeJS.Timeout | null>(null);

  const showPitchCenterIconTemporarily = () => {
    setPitchCenterIconVisible(true);
    if (pitchHideIconTimerRef.current) {
      clearTimeout(pitchHideIconTimerRef.current);
    }
    pitchHideIconTimerRef.current = setTimeout(() => {
      setPitchCenterIconVisible(false);
    }, 2000);
  };

  useEffect(() => {
    return () => {
      if (pitchHideIconTimerRef.current) {
        clearTimeout(pitchHideIconTimerRef.current);
      }
    };
  }, []);

  const touchStartRef = useRef<number | null>(null);

  // Chatbot settings derived from blogData
  const botName = blogData?.chatbot_name || 'Assistant';
  const chatbotAvatar = blogData?.bot_avatar_url || defaultChatbotAvatar;
  const initialWelcomeMessage = blogData?.welcome_message || "Hello. Ask me anything about this startup.";
  const [chatPopupOpen, setChatPopupOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  /** The founder's preview was opened by someone else. */
  const [notMine, setNotMine] = useState(false);
  const [loadStartTime] = useState(() => Date.now());
  const [slowLoad, setSlowLoad] = useState(false);
  const [scrollY, setScrollY] = useState(0);
  const [readingProgress, setReadingProgress] = useState(0);
  const [coverImageBroken, setCoverImageBroken] = useState(false);
  const [activeSection, setActiveSection] = useState<string>("");
  const [visibleSections, setVisibleSections] = useState<Set<string>>(new Set());
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  // Re-initialize welcome message when blogData changes
  useEffect(() => {
    setChatMessages([{
      id: "1",
      role: "bot",
      content: initialWelcomeMessage,
      timestamp: new Date(),
    }]);
  }, [initialWelcomeMessage]);
  const [chatInput, setChatInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [feedbackValues, setFeedbackValues] = useState<Record<string, any>>({});

  // Auto-populate logged-in user email and name into the feedback form fields
  useEffect(() => {
    if (user) {
      const userEmail = user.email || '';
      const userName = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || '';
      setFeedbackValues(prev => {
        const next = { ...prev };
        if (!next['__email__']) next['__email__'] = userEmail;
        if (!next['__name__']) next['__name__'] = userName;

        if (blogData?.sections) {
          const feedbackSection = blogData.sections.find(s => s.type === "feedback");
          if (feedbackSection?.feedbackFields) {
            feedbackSection.feedbackFields.forEach(f => {
              const labelLower = (f.label || "").toLowerCase();
              if ((f.id === "1" || labelLower.includes("name")) && !next[f.id]) {
                next[f.id] = userName;
              }
              if ((f.id === "2" || f.type === "email" || labelLower.includes("email")) && !next[f.id]) {
                next[f.id] = userEmail;
              }
            });
          }
        }
        return next;
      });
    }
  }, [user, blogData?.sections]);

  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  const [hasSubmittedFeedback, setHasSubmittedFeedback] = useState(false);
  const [interestModalOpen, setInterestModalOpen] = useState(false);
  const [selectedTag, setSelectedTag] = useState<{ id: string; label: string; priority: number } | null>(null);
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const [otherInterestText, setOtherInterestText] = useState("");
  const [isSubmittingInterest, setIsSubmittingInterest] = useState(false);
  const [hasSubmittedInterest, setHasSubmittedInterest] = useState(false);
  const [accessStatus, setAccessStatus] = useState<"NONE" | "REQUESTED" | "ACCEPTED" | "DECLINED">("NONE");
  const [isRequestingAccess, setIsRequestingAccess] = useState(false);
  const [accessMessage, setAccessMessage] = useState<string | null>(null);
  const [accessLink, setAccessLink] = useState<string | null>(null);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [isUpdateSubmission, setIsUpdateSubmission] = useState(false);
  const [neeshCount, setNeeshCount] = useState<number>(0);
  const [userActivity, setUserActivity] = useState<{
    alreadySubmitted?: boolean;
    interested?: boolean;
    tagLabel?: string | null;
    interestTagLabel?: string | null;
    tagId?: string | null;
    interestTagId?: string | null;
    tagPriority?: number | null;
    otherText?: string | null;
    interestOtherText?: string | null;
    hasSubmittedFeedback?: boolean;
    hasFeedback?: boolean;
    feedbackText?: string | null;
    feedbackSubmittedAt?: string | null;
    name?: string | null;
    occupation?: string | null;
  } | null>(null);

  const fetchNeeshCount = useCallback(async () => {
    if (!id) return;
    try {
      const res = await apiClient.get<{ count: number }>(`/api/public/projects/${id}/interest-count`, { skipAuth: true });
      if (res && typeof res.count === "number") {
        setNeeshCount(res.count);
      }
    } catch (e) {
      console.warn("Error fetching interest count:", e);
    }
  }, [id]);

  useEffect(() => {
    fetchNeeshCount();
  }, [fetchNeeshCount]);

  // Check if logged-in user has already submitted interest or feedback
  useEffect(() => {
    if (!id || !user) return;

    const emailKey = (user.email || user.id).toLowerCase();

    // 1. Fast-path: read from localStorage for instant restoration
    try {
      const cachedInterest = localStorage.getItem(`neesh_interest_${id}_${emailKey}`);
      if (cachedInterest) {
        const parsed = JSON.parse(cachedInterest);
        if (parsed.tagId || parsed.tagLabel || parsed.otherText) {
          setHasSubmittedInterest(true);
          if (parsed.tagId === "other" || parsed.tagLabel === "Other") {
            setSelectedTagId("other");
            setSelectedTag(null);
            if (parsed.otherText) setOtherInterestText(parsed.otherText);
          } else if (parsed.tagId) {
            setSelectedTagId(parsed.tagId);
          }
        }
      }

      const cachedFeedback = localStorage.getItem(`neesh_feedback_${id}_${emailKey}`);
      if (cachedFeedback) {
        const parsedFb = JSON.parse(cachedFeedback);
        if (parsedFb && typeof parsedFb === "object" && Object.keys(parsedFb).length > 0) {
          setHasSubmittedFeedback(true);
          setFeedbackValues(prev => ({ ...parsedFb, ...prev }));
        }
      }
    } catch (e) {
      // Ignore JSON parse errors
    }

    // 2. Fetch authoritative state from backend API (uses Bearer token, never email query param)
    apiClient.get<any>(
      `/api/public/projects/${id}/check-interest`
    ).then(res => {
      if (!res) return;
      setUserActivity(res);
      if (res.accessStatus) {
        setAccessStatus(res.accessStatus);
      }
      setAccessMessage(res.accessStatus === "ACCEPTED" ? (res.accessMessage || null) : null);
      setAccessLink(res.accessStatus === "ACCEPTED" ? (res.accessLink || null) : null);

      const isInterested = Boolean(res.alreadySubmitted || res.interested);
      if (isInterested) {
        setHasSubmittedInterest(true);
        const tagLabel = res.tagLabel || res.interestTagLabel;
        const tagId = res.tagId || res.interestTagId;
        const otherText = res.otherText || res.interestOtherText;

        if (tagId === "other" || tagLabel === "Other" || (!tagId && !tagLabel && otherText)) {
          setSelectedTagId("other");
          setSelectedTag(null);
          if (otherText) setOtherInterestText(otherText);
        } else if (tagId) {
          setSelectedTagId(tagId);
          if (otherText) setOtherInterestText(otherText);
        } else if (otherText) {
          setOtherInterestText(otherText);
        }
      }

      const hasFb = Boolean(res.hasSubmittedFeedback || res.hasFeedback || res.feedbackText);
      if (hasFb) {
        setHasSubmittedFeedback(true);
        if (res.name) {
          setFeedbackValues(prev => ({ ...prev, '__name__': prev['__name__'] || res.name }));
        }
        if (res.occupation) {
          setFeedbackValues(prev => ({ ...prev, '__occupation__': prev['__occupation__'] || res.occupation }));
        }
        if (res.feedbackText) {
          const lines = String(res.feedbackText).split('\n');
          const restored: Record<string, any> = {};
          lines.forEach(line => {
            const colonIdx = line.indexOf(':');
            if (colonIdx > 0) {
              const label = line.substring(0, colonIdx).trim().toLowerCase();
              const val = line.substring(colonIdx + 1).trim();
              if (label.includes("rate") || label.includes("experience")) {
                const starMatch = val.match(/\d+/);
                restored['rating'] = starMatch ? starMatch[0] : val;
              } else if (label.includes("comment") || label.includes("feedback") || label.includes("thought")) {
                restored['comments'] = val;
              }
              restored[label] = val;
            } else if (line.trim()) {
              restored['comments'] = line.trim();
            }
          });
          setFeedbackValues(prev => ({ ...restored, ...prev }));
        }
      }
    }).catch(err => {
      console.warn("Could not check user activity:", err);
    });
  }, [id, user?.email]);

  const userInteractedWithTagsRef = useRef(false);

  // Synchronize selectedTag object once blogData.interestTags is loaded
  useEffect(() => {
    if (userInteractedWithTagsRef.current) return;
    if (!blogData?.interestTags || blogData.interestTags.length === 0) return;
    if (!userActivity) return;

    const tagLabel = userActivity.tagLabel || userActivity.interestTagLabel;
    const tagId = userActivity.tagId || userActivity.interestTagId;
    const otherText = userActivity.otherText || userActivity.interestOtherText;

    if (tagId === "other" || tagLabel === "Other" || (!tagId && !tagLabel && otherText)) {
      setSelectedTagId("other");
      setSelectedTag(null);
      if (otherText) setOtherInterestText(otherText);
      return;
    }

    if (tagId) {
      const match = blogData.interestTags.find(t => t.id === tagId);
      if (match) {
        setSelectedTag(match);
        setSelectedTagId(match.id);
        if (otherText) setOtherInterestText(otherText);
        return;
      }
    }

    if (tagLabel) {
      const match = blogData.interestTags.find(
        t => t.label.trim().toLowerCase() === tagLabel.trim().toLowerCase()
      );
      if (match) {
        setSelectedTag(match);
        setSelectedTagId(match.id);
        if (otherText) setOtherInterestText(otherText);
      }
    }
  }, [blogData?.interestTags, userActivity]);

  // Stable randomized arrangement of interest tags so audience cannot infer priority #1, #2, etc.
  const displayInterestTags = useMemo(() => {
    if (!blogData?.interestTags || blogData.interestTags.length === 0) return [];
    const copy = [...blogData.interestTags];
    let seed = 1337;
    const seedKey = `${blogData.id || publicId || id || 'neesh'}_interest_tags`;
    for (let i = 0; i < seedKey.length; i++) {
      seed = (seed * 31 + seedKey.charCodeAt(i)) >>> 0;
    }
    for (let i = copy.length - 1; i > 0; i--) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const j = Math.floor(((seed >>> 0) / 4294967296) * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }, [blogData?.id, blogData?.interestTags, publicId, id]);

  const handleInterestSubmit = async () => {
    if (!user) {
      setShowSignInGate(true);
      return;
    }

    const isOther = selectedTagId === "other";
    if (!selectedTag && !isOther) {
      toast({
        title: "Selection required",
        description: "Please select an interest option or specify custom details.",
        variant: "destructive",
      });
      return;
    }

    if (isOther && !otherInterestText.trim()) {
      toast({
        title: "Details required",
        description: "Please describe how you would like to be interested.",
        variant: "destructive",
      });
      return;
    }

    const wasAlreadySubmitted = hasSubmittedInterest;

    try {
      setIsSubmittingInterest(true);
      const displayName = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split("@")[0] || "User";
      const userEmail = user.email || "";

      const res = await apiClient.post<{ alreadySubmitted?: boolean }>(`/api/public/projects/${id}/interest`, {
        name: displayName,
        email: userEmail,
        tagId: isOther ? "other" : (selectedTag?.id || "other"),
        tagLabel: isOther ? "Other" : (selectedTag ? selectedTag.label : "Other"),
        tagPriority: isOther ? 99 : (selectedTag ? selectedTag.priority : 99),
        otherText: isOther ? otherInterestText.trim() : undefined,
      });

      try {
        localStorage.setItem(`neesh_interest_${id}_${userEmail.toLowerCase()}`, JSON.stringify({
          tagId: isOther ? "other" : selectedTag?.id,
          tagLabel: isOther ? "Other" : selectedTag?.label,
          otherText: isOther ? otherInterestText.trim() : "",
          submittedAt: new Date().toISOString()
        }));
      } catch (e) { }

      const isUpdate = Boolean(res?.alreadySubmitted || wasAlreadySubmitted);
      setIsUpdateSubmission(isUpdate);
      setHasSubmittedInterest(true);
      setJustSubmitted(true);
      fetchNeeshCount();
      toast({
        title: isUpdate ? "Interest Updated! ✅" : "Interest Submitted! 🎉",
        description: isUpdate
          ? "Your interest tag selection has been updated."
          : "Thank you for supporting this startup! The founder will see your interest in their dashboard.",
      });
    } catch (err) {
      console.error("Error submitting interest:", err);
      toast({
        title: "Submission failed",
        description: "Could not record interest. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsSubmittingInterest(false);
    }
  };
  const [branding, setBranding] = useState<{
    subscriptionPlan: string;
    customLogoUrl: string | null;
    customBrandingText: string | null;
    showNeeshBranding: boolean;
  } | null>(null);

  // Generate a stable session ID once per page load for grouping anonymous chat questions
  const sessionIdRef = useRef<string>(
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : Math.random().toString(36).substring(2, 15)
  );

  const updateFeedbackValue = useCallback((fieldId: string, value: any) => {
    if (authLoading) return;
    if (!user) {
      setShowSignInGate(true);
      return;
    }
    setFeedbackValues(prev => ({ ...prev, [fieldId]: value }));
  }, [user, authLoading]);

  const handleFeedbackSubmit = useCallback(async () => {
    if (authLoading) return;
    if (!user) {
      setShowSignInGate(true);
      return;
    }
    if (!id || submittingFeedback) return;

    // Find feedback section fields
    const feedbackSection = blogData?.sections.find(s => s.type === "feedback");
    const fields = feedbackSection?.feedbackFields || [];

    const getVal = (f?: FeedbackFormField) => {
      if (!f) return "";
      return feedbackValues[f.id] !== undefined ? String(feedbackValues[f.id]).trim() : "";
    };

    const nameField = fields.find(f => f.id === "1" || (f.label || "").toLowerCase().includes("name"));
    const emailField = fields.find(f => f.id === "2" || f.type === "email" || (f.label || "").toLowerCase().includes("email"));
    const occupationField = fields.find(f => f.id === "3" || f.type === "occupation" || (f.label || "").toLowerCase().includes("occupation") || (f.label || "").toLowerCase().includes("role"));

    const name = (getVal(nameField) || feedbackValues['__name__'] || user.user_metadata?.full_name || user.user_metadata?.name || '').trim();
    const email = (getVal(emailField) || feedbackValues['__email__'] || user.email || '').trim();
    const occupation = (getVal(occupationField) || feedbackValues['__occupation__'] || '').trim();

    if (!name) {
      toast({ title: "Name Required", description: "Please fill in your name before submitting feedback.", variant: "destructive" });
      return;
    }

    if (!email) {
      toast({ title: "Email Required", description: "Please fill in your email address before submitting feedback.", variant: "destructive" });
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast({ title: "Invalid Email", description: "Please enter a valid email address.", variant: "destructive" });
      return;
    }

    // Check all required fields from form builder
    for (const field of fields) {
      if (field.required) {
        const val = feedbackValues[field.id];
        const isFilled = val !== undefined && val !== null && val !== "" && (!Array.isArray(val) || val.length > 0);
        if (!isFilled) {
          toast({
            title: "Required Field Missing",
            description: `Please answer "${field.label}" before submitting.`,
            variant: "destructive",
          });
          return;
        }
      }
    }

    // Build feedback text with readable question labels (excluding identity fields)
    const feedbackParts: string[] = [];
    for (const field of fields) {
      if (
        field.id === "1" ||
        field.id === "2" ||
        field.id === "3" ||
        field.type === "email" ||
        field.type === "occupation" ||
        (field.label || "").toLowerCase().includes("name") ||
        (field.label || "").toLowerCase().includes("email") ||
        ((field.label || "").toLowerCase().includes("occupation") && field.id !== "rating")
      ) {
        continue;
      }

      const val = feedbackValues[field.id];
      if (val !== undefined && val !== null && val !== "") {
        let displayVal = "";
        if (typeof val === "boolean") {
          displayVal = val ? "Yes" : "No";
        } else if (Array.isArray(val)) {
          displayVal = val.join(", ");
        } else if (field.type === "rating" || field.type === "star_rating" || (field.label || "").toLowerCase().includes("rate")) {
          displayVal = `${val} Star${Number(val) > 1 ? "s" : ""}`;
        } else {
          displayVal = String(val);
        }
        feedbackParts.push(`${field.label}: ${displayVal}`);
      }
    }

    // Catch any loose feedback values not in defined fields (e.g. standalone ratings/comments)
    for (const [key, val] of Object.entries(feedbackValues)) {
      if (key.startsWith('__') || fields.some(f => f.id === key) || key === "1" || key === "2" || key === "3") continue;
      if (val !== undefined && val !== null && val !== "") {
        feedbackParts.push(`${key}: ${val}`);
      }
    }

    setSubmittingFeedback(true);
    try {
      const res = await apiClient.post<{ alreadySubmitted?: boolean }>(`/api/public/projects/${id}/feedback`, {
        name,
        email,
        occupation: occupation || undefined,
        feedbackText: feedbackParts.join('\n') || 'Feedback submitted via blog spotlight',
        feedbackSource: 'Form',
      }, { skipAuth: true });

      try {
        localStorage.setItem(`neesh_feedback_${id}_${email.toLowerCase()}`, JSON.stringify(feedbackValues));
      } catch (e) { }

      const wasAlreadySubmitted = hasSubmittedFeedback || Boolean(res?.alreadySubmitted);
      setHasSubmittedFeedback(true);
      toast({
        title: wasAlreadySubmitted ? "Feedback Updated! ✅" : "Thank you! 🎉",
        description: wasAlreadySubmitted
          ? "Your feedback answers have been updated successfully."
          : "Your feedback has been submitted successfully."
      });
      setFeedbackSubmitted(true);
      setTimeout(() => {
        setFeedbackSubmitted(false);
      }, 4000);
    } catch (err) {
      console.error('Feedback submission error:', err);
      toast({ title: "Submission failed", description: "Please try again later.", variant: "destructive" });
    } finally {
      setSubmittingFeedback(false);
    }
  }, [id, feedbackValues, submittingFeedback, user, authLoading, blogData?.sections, hasSubmittedFeedback]);

  const heroRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());
  const chatEndRef = useRef<HTMLDivElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);

  const commentSectionRef = useRef<HTMLDivElement>(null);

  // Show "taking longer than usual" after 5 seconds (Render cold start)
  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setSlowLoad(true), 5000);
    return () => clearTimeout(timer);
  }, [loading]);

  // Automatic Spotlight & Pitch View Tracking (deduplicated per session)
  useEffect(() => {
    if (!id) return;
    const viewKey = `viewed_spotlight_${id}`;
    if (sessionStorage.getItem(viewKey)) return;
    sessionStorage.setItem(viewKey, "true");

    const resolvedId = id.includes("-") && id.length > 36 && id.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
      ? id.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)![0]
      : id;

    // Automatic Spotlight & Pitch View Tracking (backend only, once per session)
    apiClient.post(`/api/public/projects/${resolvedId}/record-pitch-view`, {}, { skipAuth: true }).catch(() => { });
  }, [id]);

  // Fetch blog data from the database — only depends on `id`, NOT `coverImage`
  // coverImage from localStorage is used as a fallback at render time, not as a trigger.
  useEffect(() => {
    const loadBlogData = async () => {
      if (!id) return;
      setLoading(true);
      try {
        // For public access (shared link), only fetch blog data via public endpoint
        // For owner preview (/project/:id/preview), fetch via authenticated owner endpoint first so drafts preview cleanly
        const blog = publicId
          ? await getPublicBlog(id).catch(() => null)
          : ((typeof getBlog === "function" ? await getBlog(id).catch(() => null) : null) || await getPublicBlog(id).catch(() => null));

        const project = publicId
          ? await apiClient.get<any>(`/api/public/projects/id/${id}`, { skipAuth: true }).catch(() => null)
          : await getProject(id).catch(() => null);
        const projectIndustry: string | null = project?.industry ?? null;
        setNotMine(!publicId && !project);

        if (blog || project) {
          // Build sections from blog data
          const sections: Section[] = [];

          if (blog?.introduction) {
            sections.push({
              id: "intro",
              title: "Introduction",
              content: blog.introduction,
              type: "text",
            });
          }

          if (blog?.content && blog.content.trim().length > 0) {
            sections.push({
              id: "content",
              title: "Content",
              content: blog.content.trim(),
              type: "text",
            });
          }

          // Add custom fields as sections
          const FEEDBACK_TYPES = [
            "short_text", "long_text", "multiple_choice", "checkboxes", "dropdown",
            "linear_scale", "scale", "date", "time", "file_upload", "rating", "star_rating",
            "number", "email", "phone", "url", "toggle", "occupation", "feedback_field"
          ];
          const standaloneFeedbackFields: FeedbackFormField[] = [];
          let feedbackFormTitle = "Feedback Form";
          let feedbackFormDesc = "We'd love to hear your thoughts! Please fill out this form.";

          const rawCustomFields = blog?.custom_fields || (blog as any)?.customFields;
          if (rawCustomFields && Array.isArray(rawCustomFields)) {
            rawCustomFields.forEach((field: any, idx: number) => {
              if (field.type === "feedback") {
                // Feedback form section
                feedbackFormTitle = field.title || feedbackFormTitle;
                feedbackFormDesc = field.description || feedbackFormDesc;
                sections.push({
                  id: field.id || `feedback-${idx}`,
                  title: field.title || "Feedback Form",
                  content: field.description || "",
                  type: "feedback",
                  feedbackTitle: field.title,
                  feedbackDescription: field.description,
                  feedbackFields: field.fields || [],
                });
              } else if (
                FEEDBACK_TYPES.includes(field.type) ||
                (field.label && field.type !== "image" && field.type !== "video" && field.type !== "text" && field.type !== "spotlight_section")
              ) {
                // Standalone feedback field
                standaloneFeedbackFields.push({
                  id: field.id || String(idx + 1),
                  type: field.type || "short_text",
                  label: field.label || field.title || `Question ${idx + 1}`,
                  placeholder: field.placeholder || "",
                  required: Boolean(field.required),
                  options: field.options,
                  scaleMin: field.scaleMin,
                  scaleMax: field.scaleMax,
                  scaleMinLabel: field.scaleMinLabel,
                  scaleMaxLabel: field.scaleMaxLabel,
                });
              } else if (
                field.type === "image" ||
                field.imageUrl ||
                (typeof field.value === "string" &&
                  (field.value.includes("/image/") ||
                    field.value.startsWith("data:image/") ||
                    field.value.match(/\.(webp|png|jpg|jpeg|gif|svg)(\?.*)?$/i)))
              ) {
                // Image section
                const imgUrl = field.imageUrl || field.value || "";
                sections.push({
                  id: field.id || `image-${idx}`,
                  title: field.sectionTitle || field.title || `Image ${field.order !== undefined ? field.order + 1 : idx + 1}`,
                  content: "",
                  type: "image",
                  imageUrl: imgUrl,
                });
              } else if (
                field.type === "video" ||
                field.videoUrl ||
                (typeof field.value === "string" &&
                  (field.value.includes("/video/") ||
                    field.value.startsWith("blob:") ||
                    field.value.startsWith("data:video/") ||
                    field.value.includes("/pitch-videos/") ||
                    field.value.match(/\.(mp4|webm|mov|ogg)(\?.*)?$/i)))
              ) {
                // Video section
                const vidUrl = field.videoUrl || field.value || "";
                sections.push({
                  id: field.id || `video-${idx}`,
                  title: field.sectionTitle || field.title || `Video ${field.order !== undefined ? field.order + 1 : idx + 1}`,
                  content: "",
                  type: "video",
                  videoUrl: vidUrl,
                });
              } else if (field.value && typeof field.value === "string" && field.value.trim().length > 0) {
                const rawTitle = field.sectionTitle || field.title || "";
                if (isExcludedDataSection(rawTitle) || isExcludedDataSection(field.title) || isExcludedDataSection(field.value)) {
                  return;
                }
                if (rawTitle.toLowerCase() === "content" && !field.value.trim()) {
                  return;
                }
                // Content/text section — resolve industry-specific heading
                const resolvedTitle = field.type === "spotlight_section" && field.sectionTitle
                  ? getSpotlightTitle(field.sectionTitle, projectIndustry)
                  : field.sectionTitle || field.title || `Section ${field.order !== undefined ? field.order + 1 : idx + 1}`;
                sections.push({
                  id: field.id || `section-${idx}`,
                  title: resolvedTitle,
                  content: field.value.trim(),
                  type: field.type || "text",
                });
              }
            });
          }

          // If standalone feedback fields were gathered and no feedback section exists yet, create one!
          if (standaloneFeedbackFields.length > 0 && !sections.some(s => s.type === "feedback")) {
            sections.push({
              id: "feedback-form",
              title: feedbackFormTitle,
              content: feedbackFormDesc,
              type: "feedback",
              feedbackTitle: feedbackFormTitle,
              feedbackDescription: feedbackFormDesc,
              feedbackFields: standaloneFeedbackFields,
            });
          }

          // Merge answered questionnaire questions from project validation_answers
          if (project?.validation_answers || project?.validationAnswers) {
            try {
              const rawAnswers = project.validation_answers || project.validationAnswers;
              const answerSections = buildSectionsFromValidationAnswers(rawAnswers);

              let customIdx = sections.length + 1;
              for (const item of answerSections) {
                const rawKey = item.sectionTitle.toLowerCase();
                const resolvedTitle = getSpotlightTitle(item.sectionTitle, projectIndustry);
                const resolvedKey = resolvedTitle.toLowerCase();

                const existing = sections.find(
                  (s) =>
                    s.title.toLowerCase() === rawKey ||
                    s.title.toLowerCase() === resolvedKey
                );

                if (existing) {
                  if (!existing.content || !existing.content.trim()) {
                    existing.content = item.value;
                  }
                } else {
                  sections.push({
                    id: `auto-${customIdx++}`,
                    title: resolvedTitle,
                    content: item.value,
                    type: "text",
                  });
                }
              }
            } catch (e) {
              console.warn("[BlogPreview] Error merging validation_answers into sections:", e);
            }
          }




          // Use DB image if available and non-empty, otherwise try localStorage fallback
          const rawBlogCover = blog?.cover_image_url || (blog as any)?.coverImageUrl;
          const dbCoverImage = rawBlogCover && rawBlogCover.length > 10 ? rawBlogCover : null;
          const finalCoverImage = dbCoverImage || coverImage || undefined;

          const pitchUrl = project?.elevatorPitchUrl || project?.elevator_pitch_url || null;
          const pitchThumbnail = project?.elevatorPitchThumbnail || project?.elevator_pitch_thumbnail || null;
          // Use ?? for duration since || would drop duration=0 (valid short video)
          const pitchDuration = project?.elevatorPitchDuration ?? project?.elevator_pitch_duration ?? null;

          setBlogData({
            id: id,
            ownerId: project?.ownerId || project?.owner_id || null,
            title: blog?.heading || project?.title || "Untitled",
            coverImage: finalCoverImage,
            sections,
            elevatorPitchUrl: pitchUrl,
            elevatorPitchThumbnail: pitchThumbnail,
            elevatorPitchDuration: pitchDuration,
            chatbotEnabled: Boolean((blog as any)?.chatbotEnabled),
            interestTags: (() => {
              const raw = blog?.interest_tags || (blog as any)?.interestTags;
              let tagsList: any[] | null = null;
              if (Array.isArray(raw) && raw.length > 0) {
                tagsList = raw;
              } else if (typeof raw === "string") {
                try {
                  const parsed = JSON.parse(raw);
                  if (Array.isArray(parsed) && parsed.length > 0) tagsList = parsed;
                } catch {
                  tagsList = null;
                }
              }
              if (tagsList && tagsList.length > 0) {
                return tagsList.map((t: any, idx: number) => ({
                  id: t?.id ? String(t.id) : String(idx + 1),
                  label: typeof t === "string" ? t : (t?.label || t?.name || `Option ${idx + 1}`),
                  priority: typeof t?.priority === "number" ? t.priority : idx + 1,
                  color: t?.color,
                }));
              }
              return [
                { id: "1", label: "Pilot Users", priority: 1, color: "#FFD700" },
                { id: "2", label: "Investment", priority: 2, color: "#C0C0C0" },
                { id: "3", label: "Crowdfunding", priority: 3, color: "#CD7F32" },
                { id: "4", label: "Join Team", priority: 4, color: "#94A3B8" },
              ];
            })(),
          });

          if (defaultView) {
            setActiveView(defaultView);
          } else {
            setActiveView("blog");
          }
        }
      } catch (err) {
        console.error("Error loading blog data:", err);
      } finally {
        setLoading(false);
        setSlowLoad(false);
      }
    };

    loadBlogData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Fetch branding info for the blog
  useEffect(() => {
    if (!id) return;
    const fetchBranding = async () => {
      try {
        const data = await apiClient.get<{
          subscriptionPlan: string;
          customLogoUrl: string | null;
          customBrandingText: string | null;
          showNeeshBranding: boolean;
        }>(`/api/public/blog-branding/${id}`, { skipAuth: true });
        setBranding(data);
      } catch (err) {
        console.error("[BlogPreview] Error fetching branding:", err);
        setBranding({ subscriptionPlan: "FREE", customLogoUrl: null, customBrandingText: null, showNeeshBranding: true });
      }
    };
    fetchBranding();
  }, [id]);

  // Scroll and reading progress effect - MUST be before any conditional returns
  useEffect(() => {
    const handleScroll = () => {
      setScrollY(window.scrollY);

      // Calculate reading progress
      if (contentRef.current) {
        const contentTop = contentRef.current.offsetTop;
        const contentHeight = contentRef.current.scrollHeight;
        const windowHeight = window.innerHeight;
        const scrolled = window.scrollY - contentTop + windowHeight;
        const progress = Math.min(100, Math.max(0, (scrolled / contentHeight) * 100));
        setReadingProgress(progress);
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Intersection observer for section visibility
  useEffect(() => {
    if (!blogData) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const sectionId = entry.target.getAttribute("data-section-id");
          if (sectionId) {
            setVisibleSections((prev) => {
              const newSet = new Set(prev);
              if (entry.isIntersecting) {
                newSet.add(sectionId);
                setActiveSection(sectionId);
              }
              return newSet;
            });
          }
        });
      },
      { threshold: 0.3, rootMargin: "-20% 0px -60% 0px" }
    );

    sectionRefs.current.forEach((element) => {
      observer.observe(element);
    });

    return () => observer.disconnect();
  }, [blogData]);



  // Scroll chat to bottom when new messages arrive, but only if user is near bottom
  useEffect(() => {
    if (!chatContainerRef.current) return;

    const container = chatContainerRef.current;
    const isAtBottom = container.scrollHeight - container.scrollTop <= container.clientHeight + 150;

    if (isAtBottom) {
      // Use scrollTo on the container instead of scrollIntoView on the element
      // to avoid jumping the whole page viewport
      container.scrollTo({
        top: container.scrollHeight,
        behavior: "smooth"
      });
    }
  }, [chatMessages, isTyping]);

  // Calculate reading time
  const readingTime = useMemo(() => {
    if (!blogData) return 0;
    const totalWords = blogData.sections.reduce((acc, section) => {
      return acc + (section.content?.split(/\s+/).length || 0) + (section.title?.split(/\s+/).length || 0);
    }, 0) + (blogData.title?.split(/\s+/).length || 0);
    return Math.max(1, Math.ceil(totalWords / 200));
  }, [blogData]);

  // FAQ chips for quick questions
  const defaultChips = [
    "Summarize this blog",
    "What's the main takeaway?",
    "Explain in simple terms",
    "Related topics?",
  ];

  const faqChips = useMemo(() => {
    if (faqs && faqs.length > 0) {
      return faqs.map(f => f.question);
    }
    return defaultChips;
  }, [faqs]);

  const shareableUrl = useMemo(() => {
    if (!blogData || !id) return "";
    return generateShareableUrl(id, blogData.title);
  }, [blogData, id]);

  // Render feedback form field based on type
  const renderFeedbackField = (field: FeedbackFormField) => {
    const value = feedbackValues[field.label] ?? '';
    switch (field.type) {
      case "short_text":
      case "email":
      case "phone":
      case "url":
      case "number":
        return (
          <Input
            type={field.type === "number" ? "number" : field.type === "email" ? "email" : "text"}
            placeholder={field.placeholder || `Enter ${field.label.toLowerCase()}`}
            className="w-full"
            value={value}
            onChange={(e) => updateFeedbackValue(field.label, field.type === "number" ? Number(e.target.value) : e.target.value)}
          />
        );
      case "long_text":
        return (
          <textarea
            placeholder={field.placeholder || "Enter your response..."}
            className="w-full min-h-[120px] px-3 py-2 border border-border rounded-lg bg-background text-foreground resize-none focus:outline-none focus:ring-2 focus:ring-primary"
            value={value}
            onChange={(e) => updateFeedbackValue(field.label, e.target.value)}
          />
        );
      case "rating":
        return (
          <div className="flex gap-2">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => updateFeedbackValue(field.label, star)}
                className={`w-10 h-10 rounded-lg border transition-colors text-lg ${value >= star
                  ? 'bg-primary/20 border-primary shadow-sm'
                  : 'border-border hover:bg-primary/10 hover:border-primary'
                  }`}
              >
                ⭐
              </button>
            ))}
          </div>
        );
      case "multiple_choice":
        return (
          <div className="space-y-2">
            {field.options?.map((option, idx) => (
              <label key={idx} className={`flex items-center gap-3 p-3 border rounded-lg cursor-pointer transition-colors ${value === option ? 'border-primary bg-primary/10' : 'border-border hover:bg-muted/30'
                }`}>
                <input type="radio" name={field.id} className="w-10 h-10" checked={value === option}
                  onChange={() => updateFeedbackValue(field.label, option)} />
                <span className="text-foreground">{option}</span>
              </label>
            ))}
          </div>
        );
      case "checkboxes": {
        const checkedValues: string[] = Array.isArray(value) ? value : [];
        return (
          <div className="space-y-2">
            {field.options?.map((option, idx) => (
              <label key={idx} className={`flex items-center gap-3 p-3 border rounded-lg cursor-pointer transition-colors ${checkedValues.includes(option) ? 'border-primary bg-primary/10' : 'border-border hover:bg-muted/30'
                }`}>
                <input type="checkbox" className="w-10 h-10" checked={checkedValues.includes(option)}
                  onChange={(e) => {
                    const newValues = e.target.checked
                      ? [...checkedValues, option]
                      : checkedValues.filter(v => v !== option);
                    updateFeedbackValue(field.label, newValues);
                  }} />
                <span className="text-foreground">{option}</span>
              </label>
            ))}
          </div>
        );
      }
      case "dropdown":
        return (
          <select className="w-full px-3 py-2 border border-border rounded-lg bg-background text-foreground"
            value={value}
            onChange={(e) => updateFeedbackValue(field.label, e.target.value)}>
            <option value="">Select an option</option>
            {field.options?.map((option, idx) => (
              <option key={idx} value={option}>{option}</option>
            ))}
          </select>
        );
      case "linear_scale":
        return (
          <div className="flex items-center gap-4">
            <span className="text-sm text-muted-foreground">{field.scaleMinLabel || field.scaleMin}</span>
            <div className="flex gap-2">
              {Array.from({ length: (field.scaleMax || 5) - (field.scaleMin || 1) + 1 }, (_, i) => (field.scaleMin || 1) + i).map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => updateFeedbackValue(field.label, num)}
                  className={`w-10 h-10 rounded-lg border transition-colors font-medium ${value === num
                    ? 'bg-primary/20 border-primary shadow-sm'
                    : 'border-border hover:bg-primary/10 hover:border-primary'
                    }`}
                >
                  {num}
                </button>
              ))}
            </div>
            <span className="text-sm text-muted-foreground">{field.scaleMaxLabel || field.scaleMax}</span>
          </div>
        );
      case "date":
        return <Input type="date" className="w-full" value={value} onChange={(e) => updateFeedbackValue(field.label, e.target.value)} />;
      case "time":
        return <Input type="time" className="w-full" value={value} onChange={(e) => updateFeedbackValue(field.label, e.target.value)} />;
      case "toggle":
        return (
          <label className="flex items-center gap-3 cursor-pointer">
            <input type="checkbox" className="w-12 h-12" checked={!!value}
              onChange={(e) => updateFeedbackValue(field.label, e.target.checked)} />
            <span className="text-foreground">{field.placeholder || "Toggle"}</span>
          </label>
        );
      case "occupation":
        return <Input placeholder={field.placeholder || "e.g. Developer, Designer, Student..."} className="w-full" value={value}
          onChange={(e) => updateFeedbackValue(field.label, e.target.value)} />;
      default:
        return <Input placeholder={field.placeholder} className="w-full" value={value}
          onChange={(e) => updateFeedbackValue(field.label, e.target.value)} />;
    }
  };
  if (!loading && notMine) {
    return (
      <PublicSpotlightRedirect
        projectId={id}
        fallback={
          <main className="mx-auto max-w-xl p-4 md:p-8">
            <Notice title="This Spotlight is not public yet" text="The founder has not published it, or the link is wrong.">
              <Button asChild>
                <Link to="/spotlight">See all Spotlights</Link>
              </Button>
            </Notice>
          </main>
        }
      />
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <div className="mx-auto max-w-6xl animate-pulse space-y-4 px-4 py-20 sm:px-6">
          <div className="h-56 rounded-3xl bg-muted" />
          <div className="h-9 w-2/3 rounded-xl bg-muted" />
          <div className="h-40 rounded-3xl border border-border bg-card shadow-sm" />
          <div className="h-40 rounded-3xl border border-border bg-card shadow-sm" />
        </div>

        {/* Centered loading indicator */}
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50">
          <div role="status" className="flex items-center gap-3 whitespace-nowrap rounded-full bg-card px-5 py-3 shadow-lg">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            <span className="text-sm text-muted-foreground">
              {slowLoad ? 'Still loading, one moment' : 'Loading blog...'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  const handleSendMessage = async (message: string) => {
    if (authLoading) return;
    if (!user) {
      setShowSignInGate(true);
      return;
    }
    if (!message.trim() || isTyping) return;

    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      role: "user",
      content: message,
      timestamp: new Date(),
    };

    setChatMessages((prev) => [...prev, userMessage]);
    setChatInput("");
    setIsTyping(true);

    try {
      // Call the backend API (same endpoint as the chatbot tester)
      const response = await apiClient.post<any>(`/api/public/projects/${id}/chat`, {
        query: message,
        userName: feedbackValues['__name__'] || user?.user_metadata?.full_name || (user?.email ? user.email.split('@')[0] : undefined),
        userEmail: feedbackValues['__email__'] || user?.email || undefined,
        sessionId: sessionIdRef.current,
      }, { skipAuth: true });

      const botMessage: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: "bot",
        content: response?.answer || response?.response || response?.text || "The founder hasn't shared this yet.",
        timestamp: new Date(),
        sources: Array.isArray(response?.sources) ? response.sources : [],
        canSendToFounder: Boolean(response?.canSendToFounder),
        originalQuery: message,
      };

      setChatMessages((prev) => [...prev, botMessage]);
    } catch (err) {
      console.error("Chat error:", err);
      const errorMessage: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: "bot",
        content: "I'm sorry, something went wrong. Please try again.",
        timestamp: new Date(),
      };
      setChatMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleShare = async () => {
    if (!shareableUrl) return;
    if (!(await shareLink(shareableUrl, blogData?.title))) return;
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  };


  const toggleFollow = async () => {
    if (!user) { setShowSignInGate(true); return; }
    try {
      if (followingStartup) {
        await apiClient.delete(`/api/projects/${id}/follow`);
        setFollowingStartup(false);
      } else {
        await apiClient.post(`/api/projects/${id}/follow`, {});
        setFollowingStartup(true);
      }
    } catch {
      toast({ title: "Could not update", description: "Please try again.", variant: "destructive" });
    }
  };

  const toggleSave = async () => {
    if (!user) { setShowSignInGate(true); return; }
    try {
      if (savedSpotlight) {
        await apiClient.delete(`/api/bookmarks/SPOTLIGHT/${id}`);
        setSavedSpotlight(false);
      } else {
        await apiClient.post('/api/bookmarks', { targetType: 'SPOTLIGHT', targetId: id });
        setSavedSpotlight(true);
      }
    } catch {
      toast({ title: "Could not save", description: "Please try again.", variant: "destructive" });
    }
  };

  const openInterest = () => {
    if (!user) { setShowSignInGate(true); return; }
    userInteractedWithTagsRef.current = false;
    setJustSubmitted(false);
    setInterestModalOpen(true);
  };

  const isChatbotEnabled = Boolean(blogData?.chatbotEnabled);

  const openChat = () => {
    if (!isChatbotEnabled) return;
    if (!user) { setShowSignInGate(true); return; }
    setChatPopupOpen(true);
  };

  const requestAccess = async () => {
    if (!user) { setShowSignInGate(true); return; }
    if (!id) return;
    setIsRequestingAccess(true);
    try {
      const res = await apiClient.post<{ accessStatus: "REQUESTED" | "ACCEPTED" }>(`/api/projects/${id}/request-access`, {});
      const next = res?.accessStatus || "REQUESTED";
      setAccessStatus(next);
      toast({
        title: next === "ACCEPTED" ? "You already have access" : "Request sent",
        description: next === "ACCEPTED" ? "The founder has said yes." : "The founder will see it in their inbox.",
      });
    } catch (err: any) {
      toast({ title: "Could not ask for access", description: err?.message || "Please try again.", variant: "destructive" });
    } finally {
      setIsRequestingAccess(false);
    }
  };

  const goBack = () => {
    if (onBack) onBack();
    else backHome();
  };

  // Inside a side panel the page is narrow even on a desktop, so the wide layout stays off.
  const wide = !onBack;
  const hasPitch = Boolean(blogData?.elevatorPitchUrl);
  const round = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-icon transition-colors hover:border-link/40 hover:bg-tint";

  const accessButton = (className: string) => (
    <Button
      size="lg"
      disabled={isRequestingAccess || accessStatus !== "NONE"}
      onClick={requestAccess}
      className={cn(className, accessStatus !== "NONE" && "bg-secondary text-foreground disabled:opacity-100")}
    >
      {accessStatus === "ACCEPTED"
        ? "You have access"
        : accessStatus === "REQUESTED"
          ? "Access requested"
          : accessStatus === "DECLINED"
            ? "Access not given"
            : isRequestingAccess
              ? "Asking"
              : "Ask for access"}
    </Button>
  );
  const interestButton = (className: string) => (
    <Button size="lg" variant="secondary" onClick={openInterest} className={className}>
      {hasSubmittedInterest ? "Interested" : "I'm interested"}
    </Button>
  );

  const facts = [
    // Audience numbers are for the founder only, not for a shared link.
    ...(publicId ? [] : [{ label: "Interested", value: String(neeshCount) }]),
    ...(blogData?.elevatorPitchDuration ? [{ label: "Pitch", value: `${Math.round(blogData.elevatorPitchDuration)} sec` }] : []),
    { label: "Read", value: `${readingTime} min` },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <BlogMetaTags
        title={blogData?.title || "Untitled Blog"}
        description={blogData?.sections?.[0]?.content?.substring(0, 160) || "Read this blog on Neesh AI"}
        imageUrl={blogData?.coverImage || undefined}
        url={shareableUrl}
      />

      <header className="sticky top-0 z-30 bg-background/95">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:px-6">
          {publicId ? (
            <button type="button" onClick={goBack} className="flex h-11 shrink-0 items-center gap-1 rounded-full bg-secondary pl-3 pr-5 text-sm font-semibold transition-colors hover:bg-secondary/70">
              <ChevronLeft className="h-5 w-5" aria-hidden="true" /> Back
            </button>
          ) : (
            <Button asChild variant="secondary">
              <Link to={`/project/${id}?tab=blog`}>
                <ChevronLeft aria-hidden="true" /> Back to Editor
              </Link>
            </Button>
          )}
          <p className="min-w-0 flex-1 truncate text-center text-sm font-semibold">Spotlight</p>
          {blogData && (
            <>
              {publicId && (
                <button type="button" onClick={toggleSave} aria-pressed={savedSpotlight} aria-label={savedSpotlight ? "Remove saved Spotlight" : "Save Spotlight"} className={cn(round, savedSpotlight && "bg-tint text-link")}>
                  <Bookmark className={cn("h-5 w-5", savedSpotlight && "fill-current")} aria-hidden="true" />
                </button>
              )}
              <button type="button" onClick={handleShare} aria-label={linkCopied ? "Link copied" : "Copy the link"} className={round}>
                {linkCopied ? <Check className="h-5 w-5" aria-hidden="true" /> : <Share2 className="h-5 w-5" aria-hidden="true" />}
              </button>
            </>
          )}
        </div>
        {wide && (
          <div className="h-0.5">
            <div className="h-full bg-link" style={{ width: `${readingProgress}%` }} />
          </div>
        )}
      </header>

      {blogData ? (
        activeView === "pitch" && hasPitch ? (
          <div className="fixed inset-0 z-40 flex select-none items-center justify-center bg-black text-white">
            <video
              src={blogData.elevatorPitchUrl!}
              poster={blogData.elevatorPitchThumbnail || undefined}
              muted={pitchMuted}
              autoPlay
              loop
              playsInline
              preload="metadata"
              ref={(el) => {
                if (!el) return;
                if (pitchPlaying) el.play().catch(() => { });
                else el.pause();
              }}
              className="h-full w-full object-contain"
            />
            <button
              type="button"
              aria-label={pitchPlaying ? "Pause video" : "Play video"}
              onClick={() => {
                showPitchCenterIconTemporarily();
                setPitchPlaying((p) => !p);
              }}
              className="absolute inset-0 flex items-center justify-center"
            >
              <span className={cn("flex h-16 w-16 items-center justify-center rounded-full bg-card text-foreground transition-opacity duration-200", pitchCenterIconVisible || !pitchPlaying ? "opacity-100" : "opacity-0")}>
                {pitchPlaying ? <Pause className="h-7 w-7 fill-current" aria-hidden="true" /> : <Play className="ml-1 h-7 w-7 fill-current" aria-hidden="true" />}
              </span>
            </button>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black to-transparent" />
            <div className="absolute inset-x-4 top-[calc(12px+env(safe-area-inset-top,0px))] flex justify-between">
              <Button
                variant="outline"
                onClick={() => {
                  setActiveView("blog");
                  setPitchPlaying(false);
                }}
              >
                <ChevronLeft aria-hidden="true" /> Back
              </Button>
              <Button variant="outline" onClick={() => setPitchMuted(!pitchMuted)}>
                {pitchMuted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
                {pitchMuted ? "Turn sound on" : "Mute"}
              </Button>
            </div>
            <div className="absolute inset-x-4 bottom-[calc(16px+env(safe-area-inset-bottom,0px))] mx-auto max-w-xl">
              <h1 className="text-2xl font-extrabold tracking-tight">{blogData.title}</h1>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Button size="lg" onClick={openInterest} className="px-4">
                  {hasSubmittedInterest ? "Interested" : "I'm interested"}
                </Button>
                <Button
                  id="pitch-view-blog-btn"
                  size="lg"
                  variant="outline"
                  className="px-4"
                  onClick={() => {
                    setActiveView("blog");
                    setPitchPlaying(false);
                  }}
                >
                  Read the page
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div>
            {/* Cover, fading into the page */}
            <div ref={heroRef} className="mx-auto max-w-6xl">
              {blogData.coverImage && !coverImageBroken && (
                <div className={cn("relative h-[300px] overflow-hidden", wide && "lg:mx-6 lg:h-[400px] lg:rounded-t-3xl")}>
                  <img
                    src={blogData.coverImage}
                    alt=""
                    className="h-full w-full object-cover"
                    decoding="async"
                    onError={() => setCoverImageBroken(true)}
                  />
                  <div className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-background to-transparent" />
                </div>
              )}
              <div className={cn("relative px-4 sm:px-6", blogData.coverImage && !coverImageBroken ? "-mt-14" : "pt-6")}>
                <h1 className={cn("break-words text-[28px] font-extrabold leading-tight tracking-tight", wide && "lg:text-[40px]")}>
                  {blogData.title || "Untitled Blog"}
                </h1>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {hasPitch && (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setActiveView("pitch");
                        setPitchPlaying(true);
                      }}
                    >
                      <Play className="fill-current" aria-hidden="true" /> Watch the pitch
                    </Button>
                  )}
                  {publicId && (
                    <Button variant="outline" aria-pressed={followingStartup} onClick={toggleFollow}>
                      {followingStartup ? "Following" : "Follow"}
                    </Button>
                  )}
                  {publicId && blogData.ownerId && (
                    <Button asChild variant="outline">
                      <Link to={`/founder/${blogData.ownerId}`}>Founder</Link>
                    </Button>
                  )}
                  {publicId && id && <ReportButton targetType="SPOTLIGHT" targetId={id} compact={false} />}
                </div>
              </div>
            </div>

            <div className={cn("mx-auto grid max-w-6xl gap-4 px-4 py-6 sm:px-6", wide && "lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_1fr] lg:gap-x-6")}>
              <dl className={cn("grid min-w-0 gap-2", ["grid-cols-1", "grid-cols-2", "grid-cols-3"][facts.length - 1], wide && "lg:col-start-1")}>
                {facts.map((f) => (
                  <div key={f.label} className="rounded-2xl border border-border bg-card shadow-sm p-4">
                    <dt className="text-[13px] text-muted-foreground">{f.label}</dt>
                    <dd className="mt-1 text-lg font-bold tracking-tight text-link">{f.value}</dd>
                  </div>
                ))}
              </dl>

              <aside aria-label="Take part" className={cn("min-w-0", wide && "lg:col-start-2 lg:row-span-2 lg:row-start-1")}>
                <div className={cn("space-y-4", wide && "lg:sticky lg:top-20")}>
                  {accessStatus === "ACCEPTED" && (accessMessage || accessLink) && (
                    <section id="founder-access-card" className="rounded-3xl border border-brand bg-brand-soft/40 p-5 text-brand-foreground sm:p-6">
                      <h2 className="text-lg font-extrabold tracking-tight">The founder gave you access</h2>
                      {accessMessage && <p className="mt-2 whitespace-pre-wrap break-words text-base">{accessMessage}</p>}
                      {accessLink && (
                        <a href={accessLink} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block break-all text-sm font-semibold underline">
                          {accessLink}
                        </a>
                      )}
                    </section>
                  )}
                  {wide && (
                    <section className="hero-card hidden space-y-2 rounded-3xl border border-link/25 p-6 lg:block">
                      <h2 className="text-lg font-extrabold tracking-tight">Want to try it?</h2>
                      <p className="pb-3 text-sm leading-relaxed text-muted-foreground">Ask the founder for access, or say how you would like to help.</p>
                      {accessButton("w-full")}
                      {interestButton("w-full")}
                    </section>
                  )}
                  {isChatbotEnabled && (
                    <button type="button" onClick={openChat} className="flex w-full items-center gap-4 rounded-3xl border border-border bg-card shadow-sm p-5 text-left transition-colors hover:bg-secondary">
                      <img src={chatbotAvatar} alt="" className="h-12 w-12 shrink-0 object-contain" />
                      <span className="min-w-0">
                        <span className="block text-base font-bold">Ask the chatbot</span>
                        <span className="block text-sm text-muted-foreground">Answers from this startup's page</span>
                      </span>
                    </button>
                  )}
                </div>
              </aside>

              <main ref={contentRef} className={cn("min-w-0", wide && "lg:col-start-1")}>
                <div className="space-y-4">
                  {blogData.sections.map((section) => (
                    <section
                      key={section.id}
                      ref={(el) => {
                        if (el) sectionRefs.current.set(section.id, el);
                      }}
                      data-section-id={section.id}
                    >
                      <div className="rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-8">

                        {section.type === "feedback" ? (
                          // Render Feedback Form
                          <div className="space-y-6">
                            <div>
                              <h2 className="mb-3 text-xl font-extrabold tracking-tight text-foreground">
                                {section.feedbackTitle || section.title}
                              </h2>
                              {section.feedbackDescription && (
                                <p className="text-muted-foreground">{section.feedbackDescription}</p>
                              )}
                            </div>
                            {hasSubmittedFeedback && (
                              <div className="rounded-2xl bg-muted p-4 text-sm font-semibold">
                                You have already sent feedback. You can change your answers below.
                              </div>
                            )}
                            <div className="space-y-6">
                              {/* If feedbackFields does NOT already include Name/Email/Role, show identity fields */}
                              {(!section.feedbackFields || section.feedbackFields.length === 0 || !section.feedbackFields.some(f => (f.label || "").toLowerCase().includes("name"))) && (
                                <div className="space-y-2">
                                  <label className="block text-foreground font-medium text-sm md:text-base">
                                    Name <span className="text-destructive ml-1">*</span>
                                  </label>
                                  <Input
                                    placeholder="Your name"
                                    className="w-full bg-background"
                                    value={feedbackValues['__name__'] || ''}
                                    onChange={(e) => updateFeedbackValue('__name__', e.target.value)}
                                  />
                                </div>
                              )}

                              {(!section.feedbackFields || section.feedbackFields.length === 0 || !section.feedbackFields.some(f => (f.label || "").toLowerCase().includes("email"))) && (
                                <div className="space-y-2">
                                  <label className="block text-foreground font-medium text-sm md:text-base">
                                    Email <span className="text-destructive ml-1">*</span>
                                  </label>
                                  <Input
                                    type="email"
                                    placeholder="your@email.com"
                                    className="w-full bg-background"
                                    value={feedbackValues['__email__'] || ''}
                                    onChange={(e) => updateFeedbackValue('__email__', e.target.value)}
                                  />
                                </div>
                              )}

                              {(!section.feedbackFields || section.feedbackFields.length === 0 || !section.feedbackFields.some(f => (f.label || "").toLowerCase().includes("occupation") || (f.label || "").toLowerCase().includes("role"))) && (
                                <div className="space-y-2">
                                  <label className="block text-foreground font-medium text-sm md:text-base">
                                    Occupation / Role
                                  </label>
                                  <Input
                                    placeholder="e.g., Software Engineer, Investor, Marketer"
                                    className="w-full bg-background"
                                    value={feedbackValues['__occupation__'] || ''}
                                    onChange={(e) => updateFeedbackValue('__occupation__', e.target.value)}
                                  />
                                </div>
                              )}

                              {/* Dynamic custom feedback fields - Full Interactive UI */}
                              {(section.feedbackFields || []).map((field) => {
                                const rawType = (field.type || "short_text").toLowerCase();
                                const label = (field.label || "").toLowerCase();
                                const val = feedbackValues[field.id] !== undefined ? feedbackValues[field.id] : "";

                                return (
                                  <div key={field.id} className="space-y-2.5">
                                    <label className="block text-foreground font-semibold text-sm md:text-base">
                                      {field.label}
                                      {field.required && <span className="text-destructive ml-1">*</span>}
                                    </label>

                                    {/* 1. Star Rating */}
                                    {(rawType === "rating" || rawType === "star_rating" || label.includes("rate") || label.includes("experience")) ? (
                                      <div className="space-y-2 py-1">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          {[1, 2, 3, 4, 5].map((star) => {
                                            const num = Number(val) || 0;
                                            return (
                                              <button
                                                key={star}
                                                type="button"
                                                onClick={() => updateFeedbackValue(field.id, String(star))}
                                                className="flex h-11 w-11 items-center justify-center rounded-full"
                                                title={`${star} Star${star > 1 ? "s" : ""}`}
                                              >
                                                <Star
                                                  className={`w-8 h-8 sm:w-9 sm:h-9 transition-colors ${num >= star
                                                    ? "fill-foreground text-foreground"
                                                    : "text-muted-foreground/60"
                                                    }`}
                                                />
                                              </button>
                                            );
                                          })}
                                          {Number(val) > 0 && (
                                            <span className="ml-2 text-sm font-semibold text-muted-foreground">
                                              {Number(val) === 5 ? "5 of 5, Excellent" :
                                                Number(val) === 4 ? "4 of 5, Very Good" :
                                                  Number(val) === 3 ? "3 of 5, Good" :
                                                    Number(val) === 2 ? "2 of 5, Fair" : "1 of 5, Poor"}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    ) : (rawType === "linear_scale" || rawType === "scale") ? (
                                      /* 2. Linear Scale */
                                      <div className="space-y-2 py-1">
                                        <div className="flex justify-between text-xs text-muted-foreground font-medium px-0.5">
                                          <span>{field.scaleMinLabel || `1 (Lowest)`}</span>
                                          <span>{field.scaleMaxLabel || `5 (Highest)`}</span>
                                        </div>
                                        <div className="flex items-center gap-2 justify-between flex-wrap">
                                          {Array.from(
                                            { length: (field.scaleMax || 5) - (field.scaleMin || 1) + 1 },
                                            (_, i) => (field.scaleMin || 1) + i
                                          ).map((itemVal) => (
                                            <button
                                              key={itemVal}
                                              type="button"
                                              onClick={() => updateFeedbackValue(field.id, String(itemVal))}
                                              className={`min-w-[44px] h-11 px-3.5 rounded-xl font-bold transition-all border cursor-pointer ${val === String(itemVal)
                                                ? "bg-link text-white border-link"
                                                : "bg-muted/40 hover:bg-muted border-border text-foreground"
                                                }`}
                                            >
                                              {itemVal}
                                            </button>
                                          ))}
                                        </div>
                                      </div>
                                    ) : (rawType === "long_text" || rawType === "textarea" || label.includes("comment") || label.includes("thought") || label.includes("feedback")) ? (
                                      /* 3. Textarea / Comments */
                                      <Textarea
                                        placeholder={field.placeholder || "Share your thoughts and feedback..."}
                                        rows={4}
                                        value={val}
                                        onChange={(e) => updateFeedbackValue(field.id, e.target.value)}
                                        className="w-full bg-background"
                                      />
                                    ) : (rawType === "multiple_choice" || rawType === "radio") ? (
                                      /* 4. Multiple Choice / Radio Cards */
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                                        {(field.options || ["Option 1", "Option 2", "Option 3"]).map((opt, idx) => {
                                          const isSelected = val === opt;
                                          return (
                                            <button
                                              key={idx}
                                              type="button"
                                              onClick={() => updateFeedbackValue(field.id, opt)}
                                              className={`flex items-center gap-3 p-3.5 rounded-xl border text-left text-sm font-medium transition-all cursor-pointer ${isSelected
                                                ? "border-primary bg-primary/10 text-foreground font-semibold shadow-sm ring-1 ring-primary/40"
                                                : "border-border/60 bg-background hover:bg-muted/40 text-foreground"
                                                }`}
                                            >
                                              <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${isSelected ? "border-primary bg-primary" : "border-muted-foreground/40"}`}>
                                                {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                                              </div>
                                              <span>{opt}</span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                    ) : (rawType === "checkboxes") ? (
                                      /* 5. Checkbox List */
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                                        {(field.options || ["Option 1", "Option 2", "Option 3"]).map((opt, idx) => {
                                          const selectedArr = Array.isArray(val) ? val : val ? [val] : [];
                                          const isChecked = selectedArr.includes(opt);
                                          return (
                                            <button
                                              key={idx}
                                              type="button"
                                              onClick={() => {
                                                const updated = isChecked
                                                  ? selectedArr.filter((item: string) => item !== opt)
                                                  : [...selectedArr, opt];
                                                updateFeedbackValue(field.id, updated);
                                              }}
                                              className={`flex items-center gap-3 p-3.5 rounded-xl border text-left text-sm font-medium transition-all cursor-pointer ${isChecked
                                                ? "border-primary bg-primary/10 text-foreground font-semibold shadow-sm ring-1 ring-primary/40"
                                                : "border-border/60 bg-background hover:bg-muted/40 text-foreground"
                                                }`}
                                            >
                                              <div className={`w-4 h-4 rounded-md border flex items-center justify-center ${isChecked ? "border-primary bg-primary text-white" : "border-muted-foreground/40"}`}>
                                                {isChecked && <Check className="w-3 h-3 text-white stroke-[3]" />}
                                              </div>
                                              <span>{opt}</span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                    ) : (rawType === "select" || rawType === "dropdown") ? (
                                      /* 6. Select Dropdown */
                                      <Select value={val} onValueChange={(selected) => updateFeedbackValue(field.id, selected)}>
                                        <SelectTrigger className="w-full bg-background">
                                          <SelectValue placeholder={field.placeholder || "Select an option"} />
                                        </SelectTrigger>
                                        <SelectContent>
                                          {(field.options || []).map((opt, idx) => (
                                            <SelectItem key={idx} value={opt}>
                                              {opt}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                    ) : (rawType === "toggle" || rawType === "switch") ? (
                                      /* 7. Toggle Switch */
                                      <div className="flex items-center gap-3 pt-1">
                                        <Switch
                                          checked={!!val}
                                          onCheckedChange={(checked) => updateFeedbackValue(field.id, checked)}
                                        />
                                        <span className="text-sm text-muted-foreground">{val ? "Yes" : "No"}</span>
                                      </div>
                                    ) : (rawType === "email" || label.includes("email")) ? (
                                      /* 8. Email */
                                      <Input
                                        type="email"
                                        placeholder={field.placeholder || "your@email.com"}
                                        value={val}
                                        onChange={(e) => updateFeedbackValue(field.id, e.target.value)}
                                        className="w-full bg-background"
                                      />
                                    ) : (rawType === "date") ? (
                                      /* 9. Date */
                                      <Input
                                        type="date"
                                        value={val}
                                        onChange={(e) => updateFeedbackValue(field.id, e.target.value)}
                                        className="w-full bg-background"
                                      />
                                    ) : (rawType === "time") ? (
                                      /* 10. Time */
                                      <Input
                                        type="time"
                                        value={val}
                                        onChange={(e) => updateFeedbackValue(field.id, e.target.value)}
                                        className="w-full bg-background"
                                      />
                                    ) : (rawType === "number") ? (
                                      /* 11. Number */
                                      <Input
                                        type="number"
                                        placeholder={field.placeholder || "0"}
                                        value={val}
                                        onChange={(e) => updateFeedbackValue(field.id, e.target.value)}
                                        className="w-full bg-background"
                                      />
                                    ) : (
                                      /* 12. Standard Input (Text / Occupation / Short text) */
                                      <Input
                                        placeholder={field.placeholder || (label.includes("occupation") || label.includes("role") ? "e.g., Software Engineer, Investor, Marketer" : label.includes("name") ? "Your name" : "Your answer")}
                                        value={val}
                                        onChange={(e) => updateFeedbackValue(field.id, e.target.value)}
                                        className="w-full bg-background"
                                      />
                                    )}
                                  </div>
                                );
                              })}

                              <Button
                                onClick={handleFeedbackSubmit}
                                disabled={submittingFeedback}
                                className="mt-6 w-full"
                              >
                                {submittingFeedback ? (
                                  <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    Submitting...
                                  </>
                                ) : hasSubmittedFeedback ? (
                                  "Update Feedback"
                                ) : (
                                  "Submit Feedback"
                                )}
                              </Button>
                            </div>
                          </div>
                        ) : section.type === "image" || section.imageUrl ? (
                          // Image Section
                          <div>
                            {section.title && !section.title.startsWith("Image ") && (
                              <h2 className="mb-3 text-xl font-extrabold tracking-tight text-foreground">
                                {section.title}
                              </h2>
                            )}
                            <div className="mb-4 overflow-hidden rounded-2xl bg-muted">
                              <img
                                src={section.imageUrl || section.content}
                                alt={section.title || "Section image"}
                                className="w-full h-auto max-h-[800px] object-contain rounded-xl mx-auto"
                                loading="lazy"
                              />
                            </div>
                            {section.content &&
                              section.content !== section.imageUrl &&
                              !section.content.startsWith("http://") &&
                              !section.content.startsWith("https://") &&
                              !section.content.startsWith("blob:") &&
                              !section.content.startsWith("data:") && (
                                <p className="whitespace-pre-wrap text-base leading-relaxed">
                                  {section.content}
                                </p>
                              )}
                          </div>
                        ) : section.type === "video" || section.videoUrl ? (
                          // Video Section
                          <div>
                            {section.title && !section.title.startsWith("Video ") && (
                              <h2 className="mb-3 text-xl font-extrabold tracking-tight text-foreground">
                                {section.title}
                              </h2>
                            )}
                            <div className="mb-4 overflow-hidden rounded-2xl bg-black">
                              <video
                                src={section.videoUrl || section.content}
                                controls
                                playsInline
                                preload="metadata"
                                className="w-full h-auto max-h-[600px] object-contain rounded-lg mx-auto"
                              />
                            </div>
                            {section.content &&
                              section.content !== section.videoUrl &&
                              !section.content.startsWith("http://") &&
                              !section.content.startsWith("https://") &&
                              !section.content.startsWith("blob:") &&
                              !section.content.startsWith("data:") && (
                                <p className="whitespace-pre-wrap text-base leading-relaxed">
                                  {section.content}
                                </p>
                              )}
                          </div>
                        ) : (section.title.toLowerCase().includes("rate") && (section.title.toLowerCase().includes("experience") || section.title.toLowerCase().includes("how"))) || section.type === "rating" ? (
                          <div className="space-y-4">
                            <h2 className="mb-3 text-xl font-extrabold tracking-tight text-foreground">
                              {section.title}
                            </h2>
                            {section.content && <p className="text-muted-foreground">{section.content}</p>}
                            <div className="space-y-3 py-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                {[1, 2, 3, 4, 5].map((star) => {
                                  const val = Number(feedbackValues[section.id || 'rating']) || 0;
                                  return (
                                    <button
                                      key={star}
                                      type="button"
                                      onClick={() => updateFeedbackValue(section.id || 'rating', String(star))}
                                      className="flex h-11 w-11 items-center justify-center rounded-full"
                                      title={`${star} Star${star > 1 ? "s" : ""}`}
                                    >
                                      <Star
                                        className={`w-9 h-9 transition-colors ${val >= star
                                          ? "fill-foreground text-foreground"
                                          : "text-muted-foreground/60"
                                          }`}
                                      />
                                    </button>
                                  );
                                })}
                                {Number(feedbackValues[section.id || 'rating']) > 0 && (
                                  <span className="ml-2 text-sm font-semibold text-muted-foreground">
                                    {Number(feedbackValues[section.id || 'rating']) === 5 ? "5 of 5, Excellent" :
                                      Number(feedbackValues[section.id || 'rating']) === 4 ? "4 of 5, Very Good" :
                                        Number(feedbackValues[section.id || 'rating']) === 3 ? "3 of 5, Good" :
                                          Number(feedbackValues[section.id || 'rating']) === 2 ? "2 of 5, Fair" : "1 of 5, Poor"}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        ) : (section.title.toLowerCase().includes("additional comments") || section.title.toLowerCase().includes("comments") || section.type === "long_text") ? (
                          <div className="space-y-3">
                            <h2 className="mb-3 text-xl font-extrabold tracking-tight text-foreground">
                              {section.title}
                            </h2>
                            <Textarea
                              placeholder="Share your thoughts and feedback..."
                              rows={4}
                              value={feedbackValues[section.id || 'comments'] || ''}
                              onChange={(e) => updateFeedbackValue(section.id || 'comments', e.target.value)}
                              className="w-full bg-background"
                            />
                          </div>
                        ) : (
                          // Standard Text/Content Section (render markdown cleanly so headings like ## Problem format properly)
                          <div>
                            <h2 className="mb-3 text-xl font-extrabold tracking-tight text-foreground">
                              {section.title}
                            </h2>
                            <div className="break-words text-base leading-relaxed text-foreground space-y-3 [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:mt-4 [&_h1]:mb-2 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:mt-5 [&_h2]:mb-2 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:mt-4 [&_h3]:mb-1.5 [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_strong]:font-bold">
                              <ReactMarkdown>{sanitizeSpotlightText(section.content)}</ReactMarkdown>
                            </div>
                          </div>
                        )}
                      </div>
                    </section>
                  ))}
                </div>

                {blogData.sections.length === 0 && (
                  <div className="text-center py-16 text-muted-foreground">
                    <p className="text-lg">No sections added yet.</p>
                    <p className="text-sm mt-2">Go back to the editor to add content.</p>
                  </div>
                )}

              {/* Interest Tags Selection Modal */}
              <Dialog open={interestModalOpen} onOpenChange={(open) => {
                setInterestModalOpen(open);
                if (!open) {
                  setJustSubmitted(false);
                }
              }}>
                <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
                  <DialogHeader className="space-y-2">
                    <DialogTitle className="pr-12 text-left text-2xl font-bold tracking-tight">
                      How would you like to help?
                    </DialogTitle>
                    <DialogDescription className="text-left text-base text-muted-foreground">
                      The founder sees your answer.
                    </DialogDescription>
                  </DialogHeader>

                  {justSubmitted ? (
                    <div className="py-8 text-center space-y-4">
                      <h4 className="text-lg font-bold text-foreground">
                        {isUpdateSubmission ? "Answer updated" : "The founder knows"}
                      </h4>
                      <p className="text-sm text-muted-foreground">
                        {isUpdateSubmission
                          ? "Your new answer is saved."
                          : "Your answer went to the founder."}
                      </p>
                      <Button
                        onClick={() => {
                          setJustSubmitted(false);
                          setInterestModalOpen(false);
                        }}
                        className="min-w-32"
                      >
                        Done
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-4 py-2">
                      {hasSubmittedInterest && (
                        <div className="p-3 rounded-xl bg-tint border border-border text-link text-xs font-semibold text-center flex items-center justify-center gap-1.5">
                          You have already expressed interest in this project.
                        </div>
                      )}

                      {/* Tags List */}
                      <div className="space-y-2.5 ">
                        {displayInterestTags.map((tag, idx) => {
                          const isSelected = selectedTagId === tag.id || (selectedTag && selectedTag.id === tag.id);

                          return (
                            <button
                              key={tag.id || idx}
                              type="button"
                              onClick={() => {
                                userInteractedWithTagsRef.current = true;
                                setSelectedTag(tag);
                                setSelectedTagId(tag.id);
                                setOtherInterestText("");
                              }}
                              className={`w-full text-left p-4 rounded-2xl border-2 transition-all flex items-center justify-between group ${isSelected
                                ? "border-link bg-tint text-foreground"
                                : "border-border bg-card text-foreground hover:border-link/40"
                                }`}
                            >
                              <div className="flex items-center gap-3">
                                <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all ${isSelected ? "border-link bg-link text-white" : "border-muted-foreground/40 bg-background group-hover:border-foreground/25"
                                  }`}>
                                  {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                </div>
                                <span className="font-semibold text-foreground text-sm sm:text-base">{tag.label}</span>
                              </div>
                              {isSelected && <span className="sr-only">Selected</span>}
                            </button>
                          );
                        })}

                        {/* "Other" Option */}
                        <button
                          type="button"
                          onClick={() => {
                            userInteractedWithTagsRef.current = true;
                            setSelectedTag(null);
                            setSelectedTagId("other");
                          }}
                          className={`w-full text-left p-4 rounded-2xl border-2 transition-all flex items-center justify-between group ${selectedTagId === "other"
                            ? "border-link bg-tint text-foreground"
                            : "border-border bg-card text-foreground hover:border-link/40"
                            }`}
                        >
                          <div className="flex items-center gap-3">
                            <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all ${selectedTagId === "other" ? "border-link bg-link text-white" : "border-muted-foreground/40 bg-background group-hover:border-foreground/25"
                              }`}>
                              {selectedTagId === "other" && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </div>
                            <span className="font-semibold text-foreground text-sm sm:text-base">Something else</span>
                          </div>
                          {selectedTagId === "other" && <span className="sr-only">Selected</span>}
                        </button>

                        {/* Other Text Box */}
                        {selectedTagId === "other" && (
                          <div className="pt-2 pb-1 space-y-2 animate-in fade-in duration-200">
                            <label className="text-sm font-semibold">
                              Tell the founder in your own words
                            </label>
                            <Textarea
                              autoFocus
                              value={otherInterestText}
                              onChange={(e) => setOtherInterestText(e.target.value)}
                              placeholder="For example, I can test it in my clinic"
                              className="min-h-[96px]"
                            />
                          </div>
                        )}
                      </div>

                      {/* Submit Button */}
                      <div className="pt-2">
                        <Button
                          onClick={handleInterestSubmit}
                          disabled={
                            isSubmittingInterest ||
                            (!selectedTag && selectedTagId !== "other") ||
                            (selectedTagId === "other" && !otherInterestText.trim())
                          }
                          size="lg"
                          className="w-full"
                        >
                          {isSubmittingInterest ? (
                            <Loader2 className="w-5 h-5 animate-spin" />
                          ) : hasSubmittedInterest ? (
                            "Update my answer"
                          ) : (
                            "Send to the founder"
                          )}
                        </Button>
                      </div>
                    </div>
                  )}
                </DialogContent>
              </Dialog>

              {/* Comment Section */}
              <div ref={commentSectionRef} className="mt-4">
                {id && <CommentSection projectId={id} onRequireSignIn={() => setShowSignInGate(true)} user={user} />}
              </div>




              {/* Branding Footer */}
              <footer className="py-8">
                <div className="text-center">
                  {branding?.showNeeshBranding !== false ? (
                    <div className="flex items-center justify-center gap-2 opacity-60 hover:opacity-100 transition-opacity">
                      <span className="text-xs text-muted-foreground">Powered by</span>
                      <NeeshLogo size="sm" />
                    </div>
                  ) : (
                    <div className="flex items-center justify-center gap-3">
                      {branding?.customLogoUrl && (
                        <img
                          src={branding.customLogoUrl}
                          alt="Brand logo"
                          className="h-6 w-auto object-contain"
                        />
                      )}
                      {branding?.customBrandingText && (
                        <span className="text-sm text-muted-foreground font-medium">
                          {branding.customBrandingText}
                        </span>
                      )}
                      {!branding?.customLogoUrl && !branding?.customBrandingText && (
                        <div className="flex items-center justify-center gap-2 opacity-60">
                          <span className="text-xs text-muted-foreground">Powered by</span>
                          <NeeshLogo size="sm" />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </footer>
              </main>
            </div>

            {/* Always in reach on a phone and in a side panel */}
            <div className={cn("sticky bottom-0 z-20 bg-gradient-to-t from-background via-background to-transparent px-4 pb-[calc(12px+env(safe-area-inset-bottom,0px))] pt-6", wide && "lg:hidden")}>
              <div className="mx-auto flex max-w-2xl gap-2">
                {isChatbotEnabled && (
                  <button type="button" onClick={openChat} aria-label="Ask the chatbot" className={cn(round, "h-12 w-12 bg-card shadow-md hover:bg-secondary")}>
                    <MessageCircle className="h-5 w-5" aria-hidden="true" />
                  </button>
                )}
                {interestButton("flex-1 bg-card px-3 shadow-md")}
                {accessButton("flex-1 px-3 shadow-md")}
              </div>
            </div>
          </div>
        )) : (
        <main className="mx-auto max-w-3xl px-4 py-12">
          <div className="text-center py-20">
            <div className="w-20 h-20 rounded-3xl bg-muted/50 flex items-center justify-center mx-auto mb-6">
              <Image className="w-10 h-10 text-muted-foreground" />
            </div>
            <h2 className="font-display text-2xl font-semibold text-foreground mb-2">
              No Blog Content
            </h2>
            <p className="text-muted-foreground mb-6">
              {publicId ? "This blog has no content yet." : "Start editing your blog to see the preview here."}
            </p>
            {!publicId && (
              <Link to={`/project/${id}?tab=blog`}>
                <Button className="rounded-2xl">Go to Editor</Button>
              </Link>
            )}
          </div>
        </main>
      )}

      {/* Floating Chatbot FAB + Popup Chat Panel */}
      {blogData && isChatbotEnabled && (
        <>
          {/* Floating Chat Popup Panel */}
          {chatPopupOpen && (
            <div role="dialog" aria-label={botName} onKeyDown={(e) => e.key === "Escape" && setChatPopupOpen(false)} className="fixed inset-x-0 bottom-0 z-[100] animate-in slide-in-from-bottom-4 fade-in duration-200 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[400px]">
              <div className="relative flex h-[85dvh] flex-col overflow-hidden rounded-t-3xl bg-card shadow-2xl sm:h-[min(600px,calc(100dvh-48px))] sm:rounded-3xl">

                {/* Header */}
                <div className="relative flex items-center gap-3 px-5 py-4 border-b border-border/30 shrink-0">
                  <div className="relative">
                    <div className="w-10 h-10">
                      <img src={chatbotAvatar} alt="" className="w-full h-full object-contain" />
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="truncate text-base font-bold text-foreground">
                      {botName}
                    </h3>
                    <p className="text-[13px] text-muted-foreground">Answers from this startup's page</p>
                  </div>
                  <button
                    onClick={() => setChatPopupOpen(false)}
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary"
                    aria-label="Close chat"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>

                {/* FAQ Chips */}
                {faqs.length > 0 && (
                  <div className="relative flex flex-wrap gap-1.5 px-4 py-3 border-b border-border/20 shrink-0">
                    {faqs.slice(0, 4).map((faq) => (
                      <button
                        key={faq.id}
                        onClick={() => handleSendMessage(faq.question)}
                        className="min-h-11 rounded-2xl bg-muted px-4 py-2 text-left text-sm text-foreground transition-colors hover:bg-secondary"
                      >
                        {faq.question}
                      </button>
                    ))}
                  </div>
                )}

                {/* Chat Messages */}
                <div
                  ref={chatContainerRef}
                  className="chat-bg relative flex-1 overflow-y-auto px-4 py-4 space-y-3 scrollbar-thin scrollbar-thumb-muted scrollbar-track-transparent"
                >
                  {chatMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-3xl px-4 py-3 ${msg.role === "user"
                          ? "rounded-br-lg bg-link text-white"
                          : "rounded-bl-lg bg-card text-foreground"
                          }`}
                      >
                        {msg.role === "user" ? (
                          <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                        ) : (
                          <div className="space-y-2">
                            <div className="prose prose-sm dark:prose-invert max-w-none text-left w-full break-words [&>p]:mb-2 [&>p:last-child]:mb-0 [&>ul]:mb-2 [&>ol]:mb-2 [&>ul]:pl-5 [&>ol]:pl-5 [&>li]:mb-1 [&>ul>li]:list-disc [&>ol>li]:list-decimal leading-relaxed text-sm">
                              <ReactMarkdown>
                                {sanitizeSpotlightText(msg.content)}
                              </ReactMarkdown>
                            </div>
                            {msg.sources && msg.sources.length > 0 && (
                              <div className="pt-1.5 border-t border-border/40 text-[13px] text-muted-foreground space-y-0.5">
                                <div className="font-semibold text-foreground/80">Sources:</div>
                                {msg.sources.map((src) => (
                                  <div key={`${msg.id}-${src.index}`} className="truncate">
                                    [{src.index}] {src.title}
                                  </div>
                                ))}
                              </div>
                            )}
                            {msg.canSendToFounder && id && (
                              <div className="pt-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={msg.sentToFounder}
                                  onClick={async () => {
                                    try {
                                      await apiClient.post(
                                        `/api/public/projects/${id}/ask-founder`,
                                        { question: msg.originalQuery || msg.content },
                                        { skipAuth: !user }
                                      );
                                      setChatMessages((prev) =>
                                        prev.map((m) => (m.id === msg.id ? { ...m, sentToFounder: true } : m))
                                      );
                                      toast({ title: "Sent to founder", description: "The founder received your question." });
                                    } catch (e: any) {
                                      toast({ title: "Could not send", description: e?.message || "Please try again.", variant: "destructive" });
                                    }
                                  }}
                                  className="h-11 shrink-0"
                                >
                                  {msg.sentToFounder ? "Sent to founder" : "Send this question to the founder"}
                                </Button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}

                  {/* Typing indicator */}
                  {isTyping && (
                    <div className="flex justify-start">
                      <div className="rounded-3xl rounded-bl-lg bg-card px-4 py-3.5">
                        <div className="flex gap-1.5">
                          <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/60 animate-bounce" style={{ animationDelay: "0ms" }} />
                          <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/60 animate-bounce" style={{ animationDelay: "150ms" }} />
                          <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/60 animate-bounce" style={{ animationDelay: "300ms" }} />
                        </div>
                      </div>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* Input Area */}
                <div className="relative flex gap-2 px-4 py-3 border-t border-border/30 shrink-0">
                  <Input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onFocus={() => {
                      if (!user) setShowSignInGate(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage(chatInput);
                      }
                    }}
                    aria-label="Your question"
                    autoFocus={Boolean(user)}
                    placeholder="Type your question"
                    className="flex-1"
                  />
                  <Button
                    onClick={() => handleSendMessage(chatInput)}
                    disabled={!chatInput.trim() || isTyping}
                    size="icon"
                    aria-label="Send"
                    className="h-12 w-12 shrink-0 md:h-12 md:w-12"
                  >
                    <Send className="w-4 h-4" />
                  </Button>
                </div>
                <p className="shrink-0 px-4 pb-3 text-[13px] text-muted-foreground">
                  The founder can read the questions asked here, without your name.
                </p>
              </div>
            </div>
          )}
        </>
      )}

      <Dialog open={showSignInGate} onOpenChange={setShowSignInGate}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="pr-12 text-left text-2xl font-bold tracking-tight">Sign in to take part</DialogTitle>
            <DialogDescription className="text-left text-base text-muted-foreground">
              Ask for access, talk to the chatbot or leave feedback.
            </DialogDescription>
          </DialogHeader>
          <div>
            {/* OAuth Buttons */}
            <div className="space-y-2 relative z-10">
              <Button
                type="button"
                onClick={() => handleSignIn('google')}
                className="w-full border-0 bg-secondary text-foreground hover:bg-secondary/70"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </svg>
                Continue with Google
              </Button>

              <Button
                type="button"
                onClick={() => handleSignIn('github')}
                className="w-full bg-foreground text-background hover:bg-foreground/90"
              >
                <svg className="w-4 h-4 shrink-0 fill-current" viewBox="0 0 24 24">
                  <path d="M12 2A10 10 0 0 0 2 12c0 4.42 2.87 8.17 6.84 9.5.5.08.66-.23.66-.5v-1.69c-2.77.6-3.36-1.34-3.36-1.34-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.87 1.52 2.34 1.07 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.92 0-1.11.38-2 1.03-2.71-.1-.25-.45-1.29.1-2.64 0 0 .84-.27 2.75 1.02.79-.22 1.65-.33 2.5-.33.85 0 1.71.11 2.5.33 1.91-1.29 2.75-1.02 2.75-1.02.55 1.35.2 2.39.1 2.64.65.71 1.03 1.6 1.03 2.71 0 3.82-2.34 4.66-4.57 4.91.36.31.69.92.69 1.85V21c0 .27.16.59.67.5C19.14 20.16 22 16.42 22 12A10 10 0 0 0 12 2z" />
                </svg>
                Continue with GitHub
              </Button>
            </div>

            {/* Divider */}
            <div className="relative my-4 flex items-center justify-center">
              <div className="border-t border-border w-full" />
              <span className="absolute bg-card px-3 text-[13px] text-muted-foreground">
                or use your email
              </span>
            </div>

            {/* Inline Email & Password Form */}
            <form onSubmit={handleInlinePasswordSignIn} className="space-y-3 text-left relative z-10">
              {inlineError && (
                <div className="flex items-center gap-2 rounded-2xl border border-destructive/40 bg-destructive/5 p-4 text-sm font-semibold text-destructive" role="alert">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{inlineError}</span>
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="gate-email" className="text-sm font-semibold">
                  Email
                </label>
                <Input
                  id="gate-email"
                  autoComplete="email"
                  type="email"
                  placeholder="name@example.com"
                  value={inlineEmail}
                  onChange={(e) => {
                    setInlineEmail(e.target.value);
                    if (inlineError) setInlineError(null);
                  }}
                  required
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="gate-password" className="text-sm font-semibold">
                  Password
                </label>
                <div className="relative">
                  <Input
                    id="gate-password"
                    autoComplete="current-password"
                    type={showInlinePassword ? "text" : "password"}
                    placeholder="Enter your password"
                    value={inlinePassword}
                    onChange={(e) => {
                      setInlinePassword(e.target.value);
                      if (inlineError) setInlineError(null);
                    }}
                    className="pr-14"
                    required
                  />
                  <button
                    type="button"
                    aria-label={showInlinePassword ? "Hide password" : "Show password"}
                    onClick={() => setShowInlinePassword(!showInlinePassword)}
                    className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground"
                  >
                    {showInlinePassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                disabled={inlineSubmitting}
                size="lg"
                className="w-full"
              >
                {inlineSubmitting ? (
                  <span className="flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Signing in
                  </span>
                ) : (
                  "Sign in"
                )}
              </Button>
            </form>

            <p className="mt-4 text-center text-sm text-muted-foreground">
              New here?{" "}
              <Link
                to={`/signup?returnTo=${encodeURIComponent(window.location.href.split('#')[0])}`}
                onClick={() => {
                  try {
                    sessionStorage.setItem('post_login_redirect', window.location.href.split('#')[0]);
                  } catch { }
                  setShowSignInGate(false);
                }}
                className="font-semibold text-link hover:underline"
              >
                Create an account
              </Link>
            </p>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
};

export default BlogPreview;
