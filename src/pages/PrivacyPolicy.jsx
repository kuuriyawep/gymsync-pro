import React from "react";
import LegalPage from "@/components/legal/LegalPage";

export default function PrivacyPolicy() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated="2 December 2026"
      summary="GymSync Pro is gym management software. This page explains what information the app handles, why, who can see it, and how you can ask for it to be corrected or deleted."
    >
      <section>
        <h2>1. Who this policy covers</h2>
        <p>
          GymSync Pro is a workspace for gym owners and their staff, and a member portal for the people who train at
          those gyms. There are two kinds of information involved:
        </p>
        <ul>
          <li><strong>Your account</strong> — the email, name and password of a gym owner or staff member, and the gym profile they set up.</li>
          <li><strong>Member records</strong> — the members, memberships, payments and attendance a gym enters into its own workspace.</li>
        </ul>
        <p>
          For member records, the gym is responsible for the data and decides why it is collected. GymSync Pro processes
          those records on the gym&apos;s behalf, so requests about a member&apos;s record are normally answered by that gym.
        </p>
      </section>

      <section>
        <h2>2. What we handle</h2>
        <ul>
          <li>Account details: name, email address, role, and the gym&apos;s name, logo and contact details.</li>
          <li>Member details entered by the gym: name, phone number, optional email and photo, membership plan, dates, notes, payments and check-ins.</li>
          <li>Support messages you send us through the app.</li>
          <li>Technical data needed to run the service: sign-in session, error reports, and aggregate usage events.</li>
        </ul>
        <p>We do not ask for payment card numbers, and we do not sell personal information.</p>
      </section>

      <section>
        <h2>3. Why we use it</h2>
        <ul>
          <li>To sign you in and keep your workspace separate from every other gym.</li>
          <li>To run the features you use: member records, renewals, balances, receipts, reports and the member portal.</li>
          <li>To send operational messages, such as membership expiry reminders that a gym has switched on.</li>
          <li>To find and fix errors, and to understand which parts of the app are used, so it can be improved.</li>
        </ul>
      </section>

      <section>
        <h2>4. Who can see it</h2>
        <p>
          Member records are visible only inside the gym that created them: the gym owner, the staff members that owner
          has invited, and the member themself in the member portal. Each gym&apos;s records are separated at the database
          level, and staff permissions are enforced on the server, not only in the interface.
        </p>
      </section>

      <section>
        <h2>5. Service providers</h2>
        <ul>
          <li><strong>Supabase</strong> — authentication and database hosting.</li>
          <li><strong>PostHog</strong> — product analytics, only if you accept analytics cookies.</li>
          <li><strong>Sentry</strong> — error monitoring, so a crash can be reproduced and fixed.</li>
        </ul>
        <p>These providers process data on our instructions and are not allowed to use it for their own advertising.</p>
      </section>

      <section>
        <h2>6. Cookies and analytics</h2>
        <p>
          Signing in requires a session cookie; it is needed for the app to work and is not optional. Analytics cookies
          are optional and stay off until you accept them — you can change your mind at any time with the
          <strong> Cookie settings</strong> link at the bottom of this page.
        </p>
      </section>

      <section>
        <h2>7. How long we keep it</h2>
        <p>
          Records stay in a gym&apos;s workspace until that gym deletes them or closes the workspace. Error reports are
          kept for a limited period and then discarded. When a workspace is closed, its records are removed from the live
          database.
        </p>
      </section>

      <section>
        <h2>8. Your choices and rights</h2>
        <ul>
          <li>Ask what personal information is held about you, and get a copy.</li>
          <li>Ask for incorrect details to be corrected.</li>
          <li>Ask for your record to be deleted, or for the use of it to be limited.</li>
          <li>Withdraw analytics consent at any time.</li>
        </ul>
        <p>
          Email <a href="mailto:support@gymsync.pro">support@gymsync.pro</a> and we will respond within 30 days. If the
          request is about a member record, we may pass it to the gym that holds it, because the gym decides what happens
          to that record.
        </p>
      </section>

      <section>
        <h2>9. Children</h2>
        <p>
          GymSync Pro is not intended for use by children. A gym that registers a minor as a member is responsible for
          having the consent required in its own country before entering that person&apos;s details.
        </p>
      </section>

      <section>
        <h2>10. Changes and contact</h2>
        <p>
          If this policy changes in a way that affects you, the updated date above will change and, for significant
          changes, we will tell account holders in the app. Questions: <a href="mailto:support@gymsync.pro">support@gymsync.pro</a>.
        </p>
      </section>
    </LegalPage>
  );
}