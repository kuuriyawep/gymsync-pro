import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import LegalLinks from "@/components/legal/LegalLinks";

export default function LegalPage({ title, updated, summary, children }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex h-16 max-w-3xl items-center px-4">
          <Link to="/" className="flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to GymSync Pro
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:py-14">
        <h1 className="font-heading text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Last updated {updated}</p>
        {summary && <p className="mt-5 text-base leading-relaxed text-muted-foreground">{summary}</p>}

        <div className="mt-10 space-y-8 text-sm leading-relaxed sm:text-base [&_h2]:font-heading [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:tracking-tight [&_p]:mt-3 [&_p]:text-muted-foreground [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5 [&_ul]:text-muted-foreground [&_a]:text-foreground [&_a]:underline">
          {children}
        </div>

        <div className="mt-14 border-t border-border pt-8">
          <LegalLinks />
          <p className="mt-4 text-center text-xs text-muted-foreground">
            GymSync Pro · <a href="mailto:support@gymsync.pro" className="underline">support@gymsync.pro</a>
          </p>
        </div>
      </main>
    </div>
  );
}