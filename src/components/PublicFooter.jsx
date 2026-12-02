import React from "react";
import { Link } from "react-router-dom";
import { Dumbbell, Mail } from "lucide-react";
import LegalLinks from "@/components/legal/LegalLinks";

const productLinks = [
  { label: "About", to: "/about" },
  { label: "Contact", to: "/contact" },
  { label: "Sign in", to: "/login" },
];

// Public footer for the pages a visitor reaches before signing in. It carries
// the legal links, a working contact address and the same cookie control as the
// consent banner, so the choice stays reachable from every public page.
export default function PublicFooter({ className = "" }) {
  return (
    <footer className={`border-t border-border bg-background ${className}`}>
      <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link to="/" className="flex items-center gap-2 font-heading text-sm font-bold">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Dumbbell className="h-4 w-4" aria-hidden="true" />
            </span>
            GymSync Pro
          </Link>
          <p className="mt-2 max-w-xs text-xs leading-relaxed text-muted-foreground">
            Gym management for member records, payments and daily operations.
          </p>
        </div>

        <nav aria-label="Footer" className="flex flex-col gap-2 text-sm">
          {productLinks.map((link) => (
            <Link key={link.to} to={link.to} className="text-muted-foreground hover:text-foreground hover:underline">
              {link.label}
            </Link>
          ))}
          <a href="mailto:support@gymsync.pro" className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground hover:underline">
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            support@gymsync.pro
          </a>
        </nav>
      </div>

      <div className="mx-auto max-w-3xl border-t border-border px-4 py-4">
        <LegalLinks />
        <p className="mt-3 text-center text-xs text-muted-foreground">© {new Date().getFullYear()} GymSync Pro</p>
      </div>
    </footer>
  );
}