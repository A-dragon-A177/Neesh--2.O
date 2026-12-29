import { BookOpen, Clapperboard, FileText, LayoutDashboard, MessageCircle, Users } from "lucide-react";

/** The parts of a project. The side menu and the phone menu both use this list. */
export const PROJECT_TABS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "blog", label: "Page", longLabel: "Spotlight page", icon: FileText },
  { id: "audience", label: "Audience", icon: Users },
  { id: "elevator-pitch", label: "Pitch", icon: Clapperboard },
  { id: "chatbot", label: "Chatbot", icon: MessageCircle },
  { id: "knowledge", label: "Teach your chatbot", icon: BookOpen },
];
