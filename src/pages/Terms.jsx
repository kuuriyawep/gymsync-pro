import React from "react";
import LegalPage from "@/components/legal/LegalPage";

export default function Terms() {
  return (
    <LegalPage
      title="Terms of Service"
      updated="2 December 2026"
      summary="These terms are the agreement between you and GymSync Pro when you create an account or use the app. Please read them before you start."
    >
      <section>
        <h2>1. Accepting these terms</h2>
        <p>
          By creating an account or using GymSync Pro you agree to these terms. If you are agreeing on behalf of a gym or
          another organisation, you confirm you are allowed to do so.
        </p>
      </section>

      <section>
        <h2>2. Your account</h2>
        <ul>
          <li>Give accurate details when you register, and keep your password private.</li>
          <li>You are responsible for what happens under your account and for the staff you invite.</li>
          <li>Tell us straight away if you think someone else has access to your account.</li>
        </ul>
      </section>

      <section>
        <h2>3. The gym&apos;s responsibilities</h2>
        <ul>
          <li>Member records belong to the gym. The gym decides what to collect and must have a lawful reason to hold it.</li>
          <li>The gym is responsible for the accuracy of the members, plans, prices and payments it enters.</li>
          <li>GymSync Pro is software: it records payments, it does not move money between a gym and its members.</li>
        </ul>
      </section>

      <section>
        <h2>4. Acceptable use</h2>
        <p>You must not:</p>
        <ul>
          <li>Use the app to break the law, or to store information you have no right to hold.</li>
          <li>Try to access another gym&apos;s records, or get around the permissions set on your account.</li>
          <li>Copy, resell or reverse-engineer the app, or use it to send spam.</li>
          <li>Upload malicious code, or interfere with the service for other users.</li>
        </ul>
        <p>We may suspend an account that breaks these rules.</p>
      </section>

      <section>
        <h2>5. Subscriptions and billing</h2>
        <p>
          Paid plans, their prices and their billing period are shown in the app before you subscribe. Subscriptions
          renew until cancelled, and cancellation takes effect at the end of the current period. Amounts a gym charges
          its own members are between the gym and those members.
        </p>
      </section>

      <section>
        <h2>6. Availability and changes</h2>
        <p>
          We work to keep the app available and to fix faults quickly, but we do not promise uninterrupted service.
          Features may be added, changed or removed, and we will give notice of changes that materially reduce what you
          paid for.
        </p>
      </section>

      <section>
        <h2>7. Ownership</h2>
        <p>
          GymSync Pro, including its software, design and name, belongs to its owners. Your gym&apos;s data stays yours; you
          can export it while your account is active.
        </p>
      </section>

      <section>
        <h2>8. Liability</h2>
        <p>
          To the extent the law allows, GymSync Pro is not liable for indirect or consequential losses, or for lost
          profits or lost data caused by something outside our reasonable control. Nothing in these terms limits
          liability that cannot be limited by law.
        </p>
      </section>

      <section>
        <h2>9. Ending the agreement</h2>
        <p>
          You may close your workspace at any time. We may end or suspend access if these terms are seriously broken or
          an account is used in a way that puts other gyms at risk.
        </p>
      </section>

      <section>
        <h2>10. Changes and contact</h2>
        <p>
          We may update these terms; the date above will change and significant updates will be announced in the app.
          Questions: <a href="mailto:support@gymsync.pro">support@gymsync.pro</a>.
        </p>
      </section>
    </LegalPage>
  );
}