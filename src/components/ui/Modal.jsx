import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Theme-aware modal: surfaces come from the design tokens, so the same modal
// renders light on the light pages and dark inside a `dark` Layout scope.
// `blocking` is for destructive or security-critical decisions: it centres on
// every viewport behind a heavier scrim so the page behind cannot distract,
// instead of sliding up like a context-preserving sheet (use <Sheet> for those).
// `preventClose` holds the dialog open while a save is in flight, so a stray
// Escape or backdrop tap cannot throw away work the server is still confirming.
export default function Modal({ open, onClose, title, subtitle, icon: Icon, children, footer, blocking = false, preventClose = false }) {
  const bodyRef = useRef(null);
  const panelRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") {
        if (!preventClose) onClose();
        return;
      }
      if (event.key !== "Tab") return;
      // Focus must stay inside the dialog: Tab can never reach the page behind.
      const panel = panelRef.current;
      if (!panel) return;
      const focusable = panel.querySelectorAll(FOCUSABLE);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!panel.contains(document.activeElement)) {
        event.preventDefault();
        first.focus({ preventScroll: true });
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, preventClose]);

  // Focus enters the dialog on open and returns to the trigger on close, so
  // keyboard and screen-reader users are never dropped back at the page top.
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const timer = setTimeout(() => {
      const target = panelRef.current?.querySelector(FOCUSABLE);
      target?.focus({ preventScroll: true });
    }, 80);
    return () => {
      clearTimeout(timer);
      if (previous instanceof HTMLElement && document.body.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, [open]);

  // Keyboard-safe: keep the focused field visible without aggressive centering.
  useEffect(() => {
    if (!open) return;
    const el = bodyRef.current;
    if (!el) return;
    const handler = (e) => {
      const t = e.target;
      if (!t) return;
      const fillable = t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable;
      if (!fillable) return;
      setTimeout(() => t.scrollIntoView({ block: "nearest", behavior: "smooth" }), 120);
    };
    el.addEventListener("focusin", handler);
    return () => el.removeEventListener("focusin", handler);
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <div className={blocking ? "fixed inset-0 z-[75] flex items-center justify-center p-4" : "fixed inset-0 z-50 flex items-end sm:items-center justify-center"}>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className={`absolute inset-0 ${blocking ? "bg-black/75 backdrop-blur-sm" : "bg-black/60"}`} onClick={blocking || preventClose ? undefined : onClose} />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === "string" ? title : undefined}
            initial={blocking ? { scale: 0.96, opacity: 0 } : { y: 24, opacity: 0 }}
            animate={blocking ? { scale: 1, opacity: 1 } : { y: 0, opacity: 1 }}
            exit={blocking ? { scale: 0.96, opacity: 0 } : { y: 24, opacity: 0 }}
            transition={{ type: "tween", duration: 0.2 }}
            className={`relative flex max-h-[85dvh] w-full flex-col border border-border bg-card text-foreground shadow-2xl ${blocking ? "rounded-2xl sm:max-w-sm" : "rounded-t-2xl sm:max-w-md sm:rounded-2xl"}`}
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-5 py-4">
              <div className="flex min-w-0 items-center gap-3">
                {Icon && (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-400">
                    <Icon className="w-5 h-5" />
                  </span>
                )}
                <div className="min-w-0">
                  <h3 className="truncate font-heading font-semibold">{title}</h3>
                  {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
                </div>
              </div>
              <button
                onClick={onClose}
                disabled={preventClose}
                aria-label="Close"
                className="shrink-0 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div ref={bodyRef} className="flex-1 overflow-y-auto overscroll-contain p-5" style={{ paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom))" }}>{children}</div>
            {footer && <div className="flex shrink-0 justify-end gap-2 border-t border-border px-5 py-4" style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}>{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}