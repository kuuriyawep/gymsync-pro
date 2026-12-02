import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Cookie } from "lucide-react";
import { Button } from "@/components/ui/button";
import { initAnalytics, stopAnalytics } from "@/lib/posthog";
import { onConsentChange, onConsentOpen, pushConsentMode, readConsent, saveConsent } from "@/lib/cookieConsent";

export default function CookieConsentBanner() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const saved = readConsent();
    // Consent Mode v2 starts empty on every page load, so re-send the saved choice.
    pushConsentMode(saved === "granted");
    if (saved === "granted") initAnalytics();
    if (saved === null) setOpen(true);

    const offChange = onConsentChange((granted) => {
      if (granted) initAnalytics();
      else stopAnalytics();
    });
    const offOpen = onConsentOpen(() => setOpen(true));
    return () => {
      offChange();
      offOpen();
    };
  }, []);

  const choose = (granted) => {
    saveConsent(granted);
    setOpen(false);
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Cookie choices"
      className="fixed inset-x-0 bottom-0 z-[9999] border-t border-border bg-card text-foreground shadow-[0_-12px_40px_rgba(0,0,0,0.24)]"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center sm:gap-6">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted">
            <Cookie className="h-4 w-4" aria-hidden="true" />
          </span>
          <p className="text-sm leading-relaxed text-muted-foreground">
            We use a cookie to keep you signed in, and optional analytics to see which parts of the app are used. Analytics
            stay off until you accept them. Read our{" "}
            <Link to="/privacy" className="text-foreground underline">Privacy Policy</Link>.
          </p>
        </div>
        <div className="flex shrink-0 gap-3 sm:ml-auto">
          <Button variant="outline" onClick={() => choose(false)} className="h-11 flex-1 px-5 sm:flex-none">
            Decline analytics
          </Button>
          <Button onClick={() => choose(true)} className="h-11 flex-1 px-5 sm:flex-none">
            Accept analytics
          </Button>
        </div>
      </div>
    </div>
  );
}