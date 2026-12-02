// Cookie / analytics consent.
//
// The choice is stored once in localStorage and reported to the page through
// Google Consent Mode v2, so analytics scripts wait for it instead of running
// at page load. PostHog is started only after analytics consent is granted and
// is stopped again if the visitor later declines.

export const CONSENT_KEY = "gymsync_cookie_consent_v1";
const CONSENT_EVENT = "gymsync:consent-change";
const OPEN_EVENT = "gymsync:consent-open";

/** "granted" | "denied" | null (no choice saved yet). */
export function readConsent() {
  try {
    const raw = localStorage.getItem(CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.analytics === "granted" ? "granted" : "denied";
  } catch {
    return null;
  }
}

/** Pushes the visitor's choice to Consent Mode v2. Called on every load and change. */
export function pushConsentMode(granted) {
  if (typeof window === "undefined") return;
  const value = granted ? "granted" : "denied";
  window.dataLayer = window.dataLayer || [];
  const gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  gtag("consent", "update", {
    analytics_storage: value,
    ad_storage: value,
    ad_user_data: value,
    ad_personalization: value,
  });
}

export function saveConsent(granted) {
  try {
    localStorage.setItem(CONSENT_KEY, JSON.stringify({ analytics: granted ? "granted" : "denied", saved_at: new Date().toISOString() }));
  } catch {
    // Storage can be blocked; the choice still applies to this page view.
  }
  pushConsentMode(granted);
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: granted ? "granted" : "denied" }));
}

/** Lets any "Cookie settings" link reopen the banner. */
export function openConsentSettings() {
  window.dispatchEvent(new CustomEvent(OPEN_EVENT));
}

export function onConsentChange(listener) {
  const handler = (event) => listener(event.detail === "granted");
  window.addEventListener(CONSENT_EVENT, handler);
  return () => window.removeEventListener(CONSENT_EVENT, handler);
}

export function onConsentOpen(listener) {
  window.addEventListener(OPEN_EVENT, listener);
  return () => window.removeEventListener(OPEN_EVENT, listener);
}