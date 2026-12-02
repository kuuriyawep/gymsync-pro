import React from "react";
import LegalPage from "@/components/legal/LegalPage";

export default function RefundPolicy() {
  return (
    <LegalPage
      title="Refund Policy"
      updated="2 December 2026"
      summary="This policy covers two different things: what you pay GymSync Pro for the app, and what a gym records as paid by its own members. They are handled separately."
    >
      <section>
        <h2>1. What you pay for the app</h2>
        <p>
          GymSync Pro is billed per subscription period (monthly or yearly) at the price shown before you subscribe. The
          price, the period and the next charge date are visible in the app.
        </p>
      </section>

      <section>
        <h2>2. Cancelling</h2>
        <p>
          You can cancel at any time. Cancellation stops the next charge; the current period runs to its end and you keep
          access until then. We do not charge a cancellation fee.
        </p>
      </section>

      <section>
        <h2>3. Refunds on subscriptions</h2>
        <ul>
          <li>If you are charged for a period you did not intend to start, contact us within 14 days of the charge and we will refund it.</li>
          <li>If the app was unusable for a significant part of a period because of a fault on our side, we will refund the affected period or credit it to your account.</li>
          <li>Partial periods after a voluntary cancellation are not normally refunded.</li>
        </ul>
      </section>

      <section>
        <h2>4. A payment was taken twice</h2>
        <p>
          Duplicate charges are refunded in full. Email <a href="mailto:support@gymsync.pro">support@gymsync.pro</a> with the
          date, amount and the reference shown on the receipt, and we will confirm the refund within 7 days. The app also
          rejects a second identical payment entry made moments after the first, so a double tap does not become a double charge.
        </p>
      </section>

      <section>
        <h2>5. Member payments recorded in the app</h2>
        <p>
          Money a member pays to a gym does not pass through GymSync Pro. The app is a record of what the gym received.
          Refunds, corrections and part-payments for a membership are therefore decided and paid by the gym, and must be
          raised with that gym — not with GymSync Pro.
        </p>
      </section>

      <section>
        <h2>6. Chargebacks</h2>
        <p>
          If a charge is disputed with the card issuer, please contact us first so it can be checked and corrected
          directly. Accounts with an open dispute may have paid features paused until it is resolved.
        </p>
      </section>

      <section>
        <h2>7. How to reach us</h2>
        <p>
          Send refund requests to <a href="mailto:support@gymsync.pro">support@gymsync.pro</a> from the email address on
          the account, and include the receipt reference. We answer within 7 days.
        </p>
      </section>
    </LegalPage>
  );
}