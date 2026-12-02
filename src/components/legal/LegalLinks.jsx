import React from "react";
import { Link } from "react-router-dom";
import { openConsentSettings } from "@/lib/cookieConsent";

const links = [
  { label: "Privacy", to: "/privacy" },
  { label: "Terms", to: "/terms" },
  { label: "Refunds", to: "/refund-policy" },
];

export default function LegalLinks({ className = "" }) {
  return (
    <div className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm text-muted-foreground ${className}`}>
      {links.map((link) => (
        <Link key={link.to} to={link.to} className="hover:text-foreground hover:underline">
          {link.label}
        </Link>
      ))}
      <button type="button" onClick={openConsentSettings} className="hover:text-foreground hover:underline">
        Cookie settings
      </button>
    </div>
  );
}