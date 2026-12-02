import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, Home } from "lucide-react";

// A real 404: the prerender status meta tells crawlers this URL does not exist,
// and the palette comes from the design tokens so the page reads correctly in
// both light and dark.
export default function PageNotFound() {
  const location = useLocation();
  const pageName = location.pathname.replace(/^\/+/, "");

  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "prerender-status-code";
    meta.content = "404";
    document.head.appendChild(meta);
    return () => {
      meta.remove();
    };
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6 py-16 text-foreground">
      <div className="w-full max-w-md text-center">
        <p className="font-heading text-6xl font-light text-muted-foreground/50">404</p>
        <div className="mx-auto mt-3 h-px w-16 bg-border" />
        <h1 className="mt-6 font-heading text-2xl font-semibold">Page not found</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {pageName ? (
            <>The page <span className="font-medium text-foreground">“{pageName}”</span> does not exist in this app.</>
          ) : (
            <>This page does not exist in this app.</>
          )}
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            to="/"
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 sm:w-auto"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            Go to dashboard
          </Link>
          <button
            type="button"
            onClick={() => window.history.back()}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-border px-4 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground sm:w-auto"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Go back
          </button>
        </div>
      </div>
    </div>
  );
}