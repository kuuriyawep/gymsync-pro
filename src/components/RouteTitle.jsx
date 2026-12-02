import { useEffect } from "react";
import { useLocation } from "react-router-dom";

// One place that keeps the browser/tab title in step with the current screen,
// so shared links, history entries and bookmarks read as the page a person is
// actually on instead of the static app title.
const BASE = "GymSync Pro";

const titles = {
  "/": "Dashboard",
  "/members": "Members",
  "/members/:id": "Member details",
  "/payments": "Payments",
  "/membership": "Membership plans",
  "/trainers": "Trainers",
  "/reports": "Reports",
  "/settings": "Settings",
  "/feedback": "Feedback",
  "/support": "Support",
  "/pull-requests": "Pull requests",
  "/login": "Sign in",
  "/register": "Create account",
  "/forgot-password": "Reset your password",
  "/reset-password": "Choose a new password",
  "/join-gym": "Join your gym",
  "/welcome": "Welcome",
  "/onboarding": "Get started",
  "/about": "About",
  "/contact": "Contact",
  "/privacy": "Privacy policy",
  "/terms": "Terms of service",
  "/refund-policy": "Refund policy",
  "/member": "Member home",
  "/member/attendance": "My attendance",
  "/member/payments": "My payments",
  "/member/feedback": "My feedback",
  "/member/profile": "My profile",
};

function titleFor(pathname) {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (titles[path]) return titles[path];
  if (/^\/members\/[^/]+$/.test(path)) return titles["/members/:id"];
  const parent = Object.keys(titles)
    .filter((key) => key !== "/" && path.startsWith(`${key}/`))
    .sort((a, b) => b.length - a.length)[0];
  return parent ? titles[parent] : "";
}

export default function RouteTitle() {
  const { pathname } = useLocation();

  useEffect(() => {
    const label = titleFor(pathname);
    document.title = label ? `${label} · ${BASE}` : BASE;
  }, [pathname]);

  return null;
}