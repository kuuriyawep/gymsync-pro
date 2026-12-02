import posthog from "posthog-js";

const apiKey = import.meta.env.VITE_POSTHOG_KEY;
const apiHost = import.meta.env.VITE_POSTHOG_HOST || "https://us.i.posthog.com";

// Analytics must never start on page load: it waits for the visitor's cookie
// choice (see CookieConsentBanner). Until initAnalytics() runs, nothing is sent.
let started = false;

export function initAnalytics() {
  if (!apiKey) return;
  if (started) {
    posthog.opt_in_capturing();
    return;
  }
  posthog.init(apiKey, {
    api_host: apiHost,
    autocapture: true,
    capture_pageview: true,
    capture_pageleave: true,
    persistence: "localStorage",
    person_profiles: "identified_only",
    disable_session_recording: false,
  });
  started = true;
}

export function stopAnalytics() {
  if (!started) return;
  try {
    posthog.opt_out_capturing();
    posthog.reset();
  } catch {
    // Nothing was captured yet; there is nothing to stop.
  }
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith("ph_"))
      .forEach((key) => localStorage.removeItem(key));
  } catch {
    // Storage can be blocked; opting out above is what matters.
  }
}

export { posthog };