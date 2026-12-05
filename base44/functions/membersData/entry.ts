import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { secrets } from 'base44:runtime';
import { createSupabaseRestClient } from '../../shared/supabaseRest.ts';
import { deny, hasPermission, resolveAccess } from '../../shared/authz.ts';

// Client-supplied free text is trimmed, stripped of control characters and
// capped before it reaches the database. A pasted script, a bidi override or an
// oversized name could otherwise break a layout, a CSV export or a PDF, and
// would be stored forever.
const cleanText = (value: unknown, max: number) =>
  String(value ?? '')
    .replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
const cleanName = (value: unknown) => cleanText(value, 80).replace(/[<>{}\\/|]/g, '').trim();
const cleanPhone = (value: unknown) => cleanText(value, 25).replace(/[^\d+\s()-]/g, '');
// Notes are free text typed by an owner and then rendered in the portal, the
// CSV export and the PDF. Capping and sanitizing them here is what keeps a
// pasted script or a 40 KB paste out of every downstream view.
const cleanNote = (value: unknown) => cleanText(value, 500);
const cleanPreferredTime = (value: unknown) => cleanText(value, 40) || 'Flexible';
const validEmail = (value: unknown) => !value || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value));
const MEMBER_STATUSES = ['Active', 'Expired', 'Expiring Soon', 'Suspended'];
const cleanStatus = (value: unknown, fallback = 'Active') => {
  const text = cleanText(value, 20);
  return MEMBER_STATUSES.includes(text) ? text : fallback;
};
// A typo in the amount field (a stray extra digit) used to be stored as a real
// charge and skewed every revenue figure; anything past this is refused.
const MAX_AMOUNT = 10_000_000;
const validAmount = (value: number) => Number.isFinite(value) && value > 0 && value <= MAX_AMOUNT;

// A payment reference must be unique per transaction. Deriving it from the
// member counter or Date.now() repeated the same reference for two payments
// taken in the same millisecond, and reused TXN-1001 for every member's first
// payment — which made a receipt impossible to trace back to one charge.
const paymentReference = () => 'TXN-' + Array.from(crypto.getRandomValues(new Uint8Array(5)))
  .map((b: number) => b.toString(16).padStart(2, '0')).join('').toUpperCase();

// The member portal join code is the only secret that links an account to a
// member row. Four bytes (8 hex characters) is small enough to be worth
// guessing over many attempts, so new codes use eight bytes. Older codes stay
// valid so nobody is locked out of the portal by this change.
const newJoinToken = () => Array.from(crypto.getRandomValues(new Uint8Array(8)))
  .map((b: number) => b.toString(16).padStart(2, '0')).join('');

// Date-only values come from a client form. Without this check a malformed or
// reversed range was stored as-is, and every later comparison ("expires today",
// report windows, renewals) silently read the member as expired.
const isDateOnly = (value: unknown) => {
  const text = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  return Number.isFinite(new Date(`${text}T00:00:00Z`).getTime());
};
const validPeriod = (start: unknown, end: unknown) => isDateOnly(start) && isDateOnly(end) && String(start) <= String(end);

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    const operation = body.operation;
    if (!['bootstrap', 'create', 'update', 'renew', 'delete', 'recordPayment', 'updatePayment', 'deletePayment', 'createPlan', 'updatePlan', 'togglePlan', 'deletePlan', 'memberDetails'].includes(operation)) return Response.json({ error: 'Invalid operation' }, { status: 400 });
    const restUrl = secrets.get('SUPABASE_URL').replace(/\/$/, '');
    const serviceKey = secrets.get('SUPABASE_SERVICE_ROLE_KEY');
    const rest = createSupabaseRestClient(restUrl, serviceKey);
    const { request, select, insert, update } = rest;
    const supabaseAccessToken = String(body._supabaseAccessToken || '');
    const access = await resolveAccess(base44, rest, { url: restUrl, serviceKey, accessToken: supabaseAccessToken });
    const gym = access.gym;
    if (!gym) return Response.json({ error: 'No gym found for this account.' }, { status: 404 });
    const gymFilter = encodeURIComponent(gym.id);
    const readMembers = hasPermission(access, 'members.read');
    const writeMembers = hasPermission(access, 'members.write');
    const readPayments = hasPermission(access, 'payments.read');
    const writePayments = hasPermission(access, 'payments.write');
    const writePlans = hasPermission(access, 'plans.write');
    const notificationEnabled = (key: string) => Boolean(gym.settings?.notifications?.[key] ?? true);
    // Notification text and the activity feed used to print a hardcoded "$",
    // so a gym billing in SOS read its own payments in dollars. The gym's
    // configured currency is used instead.
    const gymCurrency = String(gym.settings?.membershipDefaults?.currency || 'USD');
    const value_or_zero = (amount: number) => (Number.isFinite(Number(amount)) ? Number(amount) : 0);
    const moneyText = (amount: number) => `${gymCurrency} ${Number(value_or_zero(amount)).toLocaleString()}`;
    const notifyOwner = async (key: string, title: string, message: string) => {
      if (!notificationEnabled(key) || !gym.owner_id) return;
      await insert('notifications', {
        gym_id: gym.id,
        user_id: gym.owner_id,
        type: key,
        title,
        message: message.slice(0, 500),
      });
    };
    const notifyOwnerOnce = async (key: string, title: string, message: string) => {
      if (!notificationEnabled(key) || !gym.owner_id) return;
      const existing = await select(
        'notifications',
        `gym_id=eq.${encodeURIComponent(gym.id)}&user_id=eq.${encodeURIComponent(gym.owner_id)}&type=eq.${encodeURIComponent(key)}&title=eq.${encodeURIComponent(title)}&message=eq.${encodeURIComponent(message.slice(0, 500))}&select=id&limit=1`
      );
      if (!existing[0]) await notifyOwner(key, title, message);
    };
    // "Today" is the gym's local day, not UTC. The gym runs on Africa/Mogadishu
    // (UTC+3), so a UTC day boundary made memberships read as expired a few
    // hours early and pushed midnight payments onto the previous day.
    const localToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Mogadishu', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    // A membership row's own status flag follows its dates, so an edit that
    // extends the expiry can never leave a live period marked expired.
    const membershipStatusForDates = (endDate: string) => {
      const expiry = String(endDate || '');
      return expiry && expiry < localToday() ? 'expired' : 'active';
    };
    // Status is derived from the period that covers today, never from the label
    // a form was opened with. Renewing an expired member used to store that
    // member's old "Expired" label onto the new period, so a freshly renewed,
    // paid-through membership still read as Expired on the owner side while the
    // member portal read Active — the two sides disagreed.
    const lifecycleStatus = (membership: any, member: any, storedLabel = 'Active') => {
      if (String(member?.status || '').toLowerCase() === 'suspended') return 'Suspended';
      if (!membership) return storedLabel || 'Active';
      const expiry = String(membership.end_date || '');
      const today = localToday();
      if (!expiry) return 'Active';
      if (expiry < today) return 'Expired';
      const days = Math.floor((new Date(`${expiry}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86400000);
      return days <= 7 ? 'Expiring Soon' : 'Active';
    };
    // audit_logs.actor_id is a Supabase Auth UUID. Legacy Base44 identities are
    // not UUIDs, so only attach actor_id when the canonical Supabase identity
    // is available; the gym/action/entity still make the event auditable.
    // entity_type used to be hardcoded to 'payment', so a member or plan change
    // was filed in the audit trail as a payment. It is now explicit, and an
    // audit failure can never fail an operation that already succeeded.
    const audit = async (action: string, entityType: 'payment' | 'member' | 'plan', entityId: string | null, metadata: Record<string, any> = {}) => {
      try {
        const actorId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(access.userId) ? access.userId : null;
        await insert('audit_logs', {
          gym_id: gym.id,
          actor_id: actorId,
          action,
          entity_type: entityType,
          entity_id: entityId,
          metadata
        });
      } catch {
        // Audit is best-effort: the gym action has already been applied.
      }
    };
    if (operation === 'bootstrap' && !readMembers && !readPayments) return deny();
    if (operation === 'memberDetails' && !readMembers) return deny();
    if (['create', 'update', 'renew', 'delete'].includes(operation) && !writeMembers) return deny();
    if (['recordPayment', 'updatePayment', 'deletePayment'].includes(operation) && !writePayments) return deny();
    if (['createPlan', 'updatePlan', 'togglePlan', 'deletePlan'].includes(operation) && !writePlans) return deny();

    // A payment entered for today should show as "just now", not "16 hours
    // ago" because its time got forced to midnight UTC. Genuinely backdated
    // entries (owner catching up on an old cash payment) keep the plain
    // date, since day-level accuracy is all that matters there.
    const resolvePaidAt = (dateStr: string) => {
      if (!dateStr) return new Date().toISOString();
      return dateStr === localToday() ? new Date().toISOString() : `${dateStr}T00:00:00+03:00`;
    };
    const normalizeMethod = (value: string) => value === 'Mobile Money' ? 'mobile_money' : value.toLowerCase().replace(/\s+/g, '_');
    const memberStatus = (value: string) => value === 'Suspended' ? 'suspended' : 'active';

    // The membership balance is a derived value: it must always equal the
    // sum of its payment ledger, capped at the membership amount due.
    // Recomputing from the ledger avoids drift after edits, deletes and
    // backdated payment moves.
    const recalculateMembershipPaid = async (membershipId: string) => {
      // Both reads are independent, so they go out together instead of one
      // after the other on every payment write.
      const [membershipRows, payments] = await Promise.all([
        select('memberships', 'id=eq.' + encodeURIComponent(membershipId) + '&gym_id=eq.' + gymFilter + '&select=id,amount_due&limit=1'),
        select('payments', 'membership_id=eq.' + encodeURIComponent(membershipId) + '&gym_id=eq.' + gymFilter + '&select=amount')
      ]);
      const membership = membershipRows[0];
      if (!membership) return;
      const totalPaid = payments.reduce((sum: number, item: any) => sum + Number(item.amount || 0), 0);
      await update('memberships', 'id=eq.' + encodeURIComponent(membershipId) + '&gym_id=eq.' + gymFilter, {
        amount_paid: Math.min(Number(membership.amount_due || 0), totalPaid)
      });
    };

    // A payment is credited to the membership period its date falls inside.
    // When a member pays after their period has ended — the normal case for a
    // late or renewal payment — no window matched, so the payment was saved
    // with no membership link and never reached the member's balance. That is
    // why a member who had paid could still show as overdue. Fall back to
    // their most recent period so the ledger always reconciles.
    const findMembershipForPaymentDate = async (memberId: string, paymentDate: string) => {
      const memberships = await select('memberships', 'member_id=eq.' + encodeURIComponent(memberId) + '&gym_id=eq.' + gymFilter + '&select=id,start_date,end_date,created_at&order=created_at.desc');
      const byWindow = memberships.find((item: any) => {
        const start = String(item.start_date || '');
        const end = String(item.end_date || '');
        return start && end && paymentDate >= start && paymentDate <= end;
      });
      return byWindow || memberships[0] || null;
    };
    // Plans are priced by the owner on the Membership page. This used to create
    // a missing plan on the fly at the price the caller passed — which was 0 —
    // so a mistyped plan name quietly registered a member on a free plan. An
    // unknown plan is now refused instead of invented.
    const ensurePlan = async (name: string) => {
      // Case-insensitive: "monthly" from an older form used to miss the owner's
      // "Monthly" plan and fail the whole member save. The loose match is
      // narrowed to an exact (case-folded) name in memory, so a plan whose name
      // contains % or _ is never treated as a wildcard.
      const found = await select('membership_plans', `gym_id=eq.${gymFilter}&name=ilike.${encodeURIComponent(name)}&select=*&limit=20`);
      const wanted = String(name || '').trim().toLowerCase();
      return found.find((row: any) => String(row.name || '').trim().toLowerCase() === wanted) || null;
    };

    if (operation === 'memberDetails') {
      const memberIdRaw = String(body.memberId || '');
      if (!memberIdRaw) return Response.json({ error: 'Member ID is required' }, { status: 400 });
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(memberIdRaw)) return Response.json({ error: 'Member not found' }, { status: 404 });
      const memberId = encodeURIComponent(memberIdRaw);
      // Authorization: verify the member belongs to the authenticated user's gym.
      // Never trust a client-supplied gym_id — ownership comes from the authed user's gym.
      const owned = await select('members', `id=eq.${memberId}&gym_id=eq.${gymFilter}&select=*&limit=1`);
      if (!owned[0]) return Response.json({ error: 'Member not found' }, { status: 404 });
      let memberMetadata: any = {};
      try { memberMetadata = JSON.parse(owned[0].notes || '{}'); } catch { memberMetadata = {}; }
      const [payments, attendance, memberships, plans] = await Promise.all([
        readPayments
          ? select('payments', `member_id=eq.${memberId}&gym_id=eq.${gymFilter}&select=*&order=paid_at.desc&limit=50`)
          : Promise.resolve([]),
        select('attendance', `member_id=eq.${memberId}&gym_id=eq.${gymFilter}&select=*&order=check_in_at.desc&limit=120`),
        select('memberships', `member_id=eq.${memberId}&gym_id=eq.${gymFilter}&select=*&order=created_at.desc`),
        select('membership_plans', `gym_id=eq.${gymFilter}&select=*`)
      ]);
      const today = localToday();
      const membership = memberships.find((item: any) => String(item.start_date || '') <= today && (!item.end_date || String(item.end_date) >= today)) || memberships[0] || null;
      const plan = plans.find((p: any) => p.id === membership?.plan_id) || null;
      const paymentHistory = payments.map((p: any) => ({
        id: p.id,
        amount: Number(p.amount || 0),
        date: p.paid_at ? String(p.paid_at).slice(0, 10) : (p.created_at ? String(p.created_at).slice(0, 10) : ''),
        method: String(p.method || '').replace(/_/g, ' '),
        status: 'Paid',
        reference: p.reference || ''
      }));
      const activities = [
        ...attendance.map((a: any) => ({
          id: `attendance-${a.id}`, type: 'Check-in', text: 'Checked in at the gym',
          time: a.check_in_at ? new Date(a.check_in_at).toLocaleDateString() : '', _ts: a.check_in_at || ''
        })),
        ...(readPayments ? payments.map((p: any) => ({
          id: `payment-${p.id}`, type: 'Payment',
          text: `Payment recorded · ${Number(p.amount || 0)} · ${String(p.method || '').replace(/_/g, ' ')}`,
          time: p.paid_at ? new Date(p.paid_at).toLocaleDateString() : '', _ts: p.paid_at || ''
        })) : [])
      ].filter((a: any) => a._ts).sort((a: any, b: any) => new Date(b._ts).getTime() - new Date(a._ts).getTime()).map(({ _ts, ...rest }: any) => rest);
      const mAmountDue = Number(membership?.amount_due || 0);
      const mAmountPaid = Number(membership?.amount_paid || 0);
      const membershipExpiry = String(membership?.end_date || '');
      const membershipDays = membershipExpiry ? Math.floor((new Date(`${membershipExpiry}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86400000) : null;
      const membershipStatus = String(owned[0].status || '').toLowerCase() === 'suspended'
        ? 'suspended'
        : String(membership?.status || '').toLowerCase() === 'expired' || (membershipExpiry && membershipExpiry < today)
          ? 'expired'
          : membershipDays !== null && membershipDays >= 0 && membershipDays <= 7
            ? 'expiring'
            : (membership?.status || 'active');
      const mBalance = memberMetadata.balance_override !== undefined && memberMetadata.balance_override >= 0 ? memberMetadata.balance_override : Math.max(0, mAmountDue - mAmountPaid);
      return Response.json({
        payments: readPayments ? paymentHistory : [],
        activities,
        gender: memberMetadata.gender || '',
        canViewPayments: readPayments,
        canRecordPayments: writePayments,
        balance: readPayments ? mBalance : null,
        membership: membership ? {
          plan: plan?.name || 'No plan',
          startDate: membership.start_date || '',
          endDate: membership.end_date || '',
          amountDue: readPayments ? mAmountDue : null,
          amountPaid: readPayments ? mAmountPaid : null,
          status: membershipStatus
        } : null
      });
    }

    if (operation === 'create') {
      const input = body.member || {};
      if (cleanName(input.name).length < 2 || !cleanPhone(input.phone)) return Response.json({ error: 'A member name and phone number are required' }, { status: 400 });
      if (!input.gender || !['Male', 'Female'].includes(input.gender)) return Response.json({ error: 'Gender is required' }, { status: 400 });
      if (!validPeriod(input.startDate, input.expiryDate)) return Response.json({ error: 'A valid membership start and expiry date are required' }, { status: 400 });
      if (!validEmail(input.email)) return Response.json({ error: 'Enter a valid email address or leave it empty' }, { status: 400 });
      if (input.amountPaid !== undefined && input.amountPaid !== '' && !validAmount(Number(input.amountPaid))) return Response.json({ error: 'That payment amount is not valid' }, { status: 400 });
      const rows = await select('members', `gym_id=eq.${gymFilter}&select=notes`);
      const numbers = rows.map((row: { notes: string }) => { try { return Number(JSON.parse(row.notes || '{}').memberId?.split('-')[1]) || 1000; } catch { return 1000; } });
      const next = Math.max(1000, ...numbers) + 1;
      const amountPaid = Number(input.amountPaid) || 0;
      const balanceOverride = input.balanceOverride !== undefined && input.balanceOverride !== '' ? Number(input.balanceOverride) : null;
      // Price comes only from the plan the owner already set up in Membership
      // Plans — never from a client-supplied amount. If the named plan
      // somehow doesn't exist yet, it's created at $0 rather than trusting an
      // arbitrary frontend price; the real fix in that case is adding the
      // plan properly on the Membership page.
      const plan = await ensurePlan(input.plan || 'Monthly');
      if (!plan) return Response.json({ error: 'That membership plan does not exist yet. Create it on the Membership page first.' }, { status: 400 });
      const amountDue = Number(plan.price) || 0;
      // Never let a recorded payment exceed what's actually owed — same
      // capping rule recordPayment already applies, so a balance can't go
      // negative regardless of what was typed into Amount Paid.
      const cappedPaid = Math.min(amountDue, amountPaid);
      const joinToken = newJoinToken();
      const metadataFields: any = { memberId: `GYM-${next}`, note: cleanNote(input.note), preferredTime: cleanPreferredTime(input.preferredTime), status: cleanStatus(input.status), gender: input.gender, joinToken };
      if (balanceOverride !== null && Number.isFinite(balanceOverride) && balanceOverride >= 0) metadataFields.balance_override = balanceOverride;
      const metadata = JSON.stringify(metadataFields);
      const member = (await insert('members', { gym_id: gym.id, full_name: cleanName(input.name), phone: cleanPhone(input.phone), email: input.email ? cleanText(input.email, 254).toLowerCase() : null, avatar_url: input.photoUrl || null, base44_user_id: null, notes: metadata, status: memberStatus(String(input.status || 'Active')), joined_at: `${input.startDate}T00:00:00Z` }))[0];
      const membership = (await insert('memberships', { member_id: member.id, gym_id: gym.id, plan_id: plan.id, start_date: input.startDate, end_date: input.expiryDate, amount_due: amountDue, amount_paid: cappedPaid, status: input.status === 'Expired' ? 'expired' : 'active' }))[0];
      // The real payment record keeps the full amount actually paid (even if
      // it exceeds amountDue) — only the membership's running balance is
      // capped, the payment history itself is never altered.
      if (amountPaid > 0) {
        await insert('payments', { gym_id: gym.id, member_id: member.id, membership_id: membership.id, amount: amountPaid, method: normalizeMethod(String(input.paymentMethod || 'Cash')), reference: paymentReference(), note: 'Initial membership payment', paid_at: resolvePaidAt(input.startDate) });
        await notifyOwner('payments', 'Payment received', `${member.full_name} paid ${moneyText(amountPaid)}`);
      }
      await notifyOwner('newMembers', 'New member registered', `${member.full_name} joined ${gym.name}`);
      await audit('member.created', 'member', member.id, { name: member.full_name, plan: plan.name, amount_due: amountDue, amount_paid: amountPaid });
    }

    if (operation === 'update') {
      const input = body.member || {};
      const id = encodeURIComponent(String(body.id || ''));
      const owned = await select('members', `id=eq.${id}&gym_id=eq.${gymFilter}&select=id,notes&limit=1`);
      if (!owned[0]) return Response.json({ error: 'Member not found' }, { status: 404 });
      if (!validPeriod(input.startDate, input.expiryDate)) return Response.json({ error: 'A valid membership start and expiry date are required' }, { status: 400 });
      if (!validEmail(input.email)) return Response.json({ error: 'Enter a valid email address or leave it empty' }, { status: 400 });
      let existingMetadata: any = {};
      try { existingMetadata = JSON.parse(owned[0].notes || '{}'); } catch { existingMetadata = {}; }
      const amountPaid = Number(input.amountPaid) || 0;
      const balanceOverride = input.balanceOverride !== undefined && input.balanceOverride !== '' ? Number(input.balanceOverride) : null;
      const joinToken = existingMetadata.joinToken || newJoinToken();
      const metadataFields: any = { memberId: existingMetadata.memberId, note: cleanNote(input.note), preferredTime: cleanPreferredTime(input.preferredTime), status: cleanStatus(input.status, existingMetadata.status || 'Active'), gender: input.gender || existingMetadata.gender || '', joinToken };
      if (balanceOverride !== null && Number.isFinite(balanceOverride) && balanceOverride >= 0) metadataFields.balance_override = balanceOverride;
      const metadata = JSON.stringify(metadataFields);
      await update('members', `id=eq.${id}&gym_id=eq.${gymFilter}`, { full_name: cleanName(input.name), phone: cleanPhone(input.phone), email: input.email ? cleanText(input.email, 254).toLowerCase() : null, avatar_url: input.photoUrl || null, notes: metadata, status: memberStatus(cleanStatus(input.status, existingMetadata.status || 'Active')) });
      // Editing a member must never silently rewrite the financial ledger.
      // Amount paid changes belong to a payment transaction (or renewal).
      const plan = await ensurePlan(input.plan || 'Monthly');
      if (!plan) return Response.json({ error: 'That membership plan does not exist yet. Create it on the Membership page first.' }, { status: 400 });
      const amountDue = Number(plan.price) || 0;
      const existingMemberships = await select('memberships', `member_id=eq.${id}&gym_id=eq.${gymFilter}&select=id,amount_paid&order=created_at.desc&limit=1`);
      const latestMembership = existingMemberships[0];
      const existingPaid = Number(latestMembership?.amount_paid || 0);
      if (latestMembership) {
        // Update only the current/latest membership. Historical memberships must
        // remain immutable so past plan, dates and financial records stay intact.
        await update('memberships', `id=eq.${encodeURIComponent(latestMembership.id)}&gym_id=eq.${gymFilter}`, { plan_id: plan.id, start_date: input.startDate, end_date: input.expiryDate, amount_due: amountDue, amount_paid: existingPaid, status: membershipStatusForDates(input.expiryDate) });
        // Keep amount_paid consistent if the plan price changes, without altering the payment ledger.
        await recalculateMembershipPaid(latestMembership.id);
      } else {
        await insert('memberships', { member_id: owned[0].id, gym_id: gym.id, plan_id: plan.id, start_date: input.startDate, end_date: input.expiryDate, amount_due: amountDue, amount_paid: 0, status: membershipStatusForDates(input.expiryDate) });
      }
      await audit('member.updated', 'member', String(body.id || ''), { plan: plan.name, amount_due: amountDue, start_date: input.startDate, end_date: input.expiryDate, status: input.status || '' });
    }

    if (operation === 'renew') {
      const input = body.member || {};
      const memberIdRaw = String(body.id || '');
      const id = encodeURIComponent(memberIdRaw);
      if (!memberIdRaw) return Response.json({ error: 'Member not found' }, { status: 404 });
      const owned = await select('members', `id=eq.${id}&gym_id=eq.${gymFilter}&select=id,full_name,notes&limit=1`);
      if (!owned[0]) return Response.json({ error: 'Member not found' }, { status: 404 });
      const plan = await ensurePlan(input.plan || 'Monthly');
      if (!plan) return Response.json({ error: 'That membership plan does not exist yet. Create it on the Membership page first.' }, { status: 400 });
      const amountDue = Number(plan.price) || 0;
      const renewalPayment = Number(input.amountPaid) || 0;
      if (!Number.isFinite(renewalPayment) || renewalPayment < 0) return Response.json({ error: 'Invalid renewal payment amount' }, { status: 400 });
      if (!validPeriod(input.startDate, input.expiryDate)) return Response.json({ error: 'A valid renewal start and expiry date are required' }, { status: 400 });
      const cappedPaid = Math.min(amountDue, renewalPayment);
      // Close the previous current period before creating the new renewal.
      // Its dates, plan and payment history remain unchanged; only its lifecycle
      // status moves out of active so there is never more than one active period.
      const previousMemberships = await select('memberships', `member_id=eq.${id}&gym_id=eq.${gymFilter}&select=id,status,start_date,end_date&order=created_at.desc&limit=1`);
      const previousMembership = previousMemberships[0];
      // Renewing with a period that already exists (a double submit, or
      // re-saving the same dates) used to insert a duplicate period. Those
      // duplicates inflated the renewal counts and the 3-month reports, and
      // split one payment across two rows. Reuse the existing period instead.
      const samePeriod = Boolean(previousMembership)
        && String(previousMembership.start_date || '') === String(input.startDate)
        && String(previousMembership.end_date || '') === String(input.expiryDate);
      if (previousMembership?.status === 'active') {
        await update('memberships', `id=eq.${encodeURIComponent(previousMembership.id)}&gym_id=eq.${gymFilter}`, { status: 'expired' });
      }
      let existingMetadata: any = {};
      try { existingMetadata = JSON.parse(owned[0].notes || '{}'); } catch { existingMetadata = {}; }
      const metadata = JSON.stringify({ ...existingMetadata, note: cleanNote(input.note), preferredTime: cleanPreferredTime(input.preferredTime || existingMetadata.preferredTime), status: input.status === 'Suspended' ? 'Suspended' : 'Active', gender: input.gender || existingMetadata.gender || '' });
      await update('members', `id=eq.${id}&gym_id=eq.${gymFilter}`, { full_name: cleanName(input.name), phone: cleanPhone(input.phone), email: input.email ? cleanText(input.email, 254).toLowerCase() : null, avatar_url: input.photoUrl || null, notes: metadata, status: memberStatus(String(input.status || 'Active')) });
      // Renewal starts a new membership period. Never overwrite the previous
      // membership because its dates, plan and linked payments are historical
      // financial records that must remain immutable.
      const membership = samePeriod
        ? (await update('memberships', `id=eq.${encodeURIComponent(previousMembership.id)}&gym_id=eq.${gymFilter}`, { plan_id: plan.id, amount_due: amountDue, amount_paid: cappedPaid, status: 'active' }))[0]
        : (await insert('memberships', {
            member_id: owned[0].id,
            gym_id: gym.id,
            plan_id: plan.id,
            start_date: input.startDate,
            end_date: input.expiryDate,
            amount_due: amountDue,
            amount_paid: cappedPaid,
            status: 'active'
          }))[0];
      if (renewalPayment > 0) {
        await insert('payments', { gym_id: gym.id, member_id: owned[0].id, membership_id: membership.id, amount: renewalPayment, method: normalizeMethod(String(input.paymentMethod || 'Cash')), reference: paymentReference(), note: 'Membership renewal payment', paid_at: resolvePaidAt(input.startDate) });
        await notifyOwner('payments', 'Payment received', `${owned[0].full_name} paid ${moneyText(renewalPayment)} for renewal`);
      }
      await audit('member.renewed', 'member', owned[0].id, { plan: plan.name, amount_due: amountDue, amount_paid: renewalPayment, start_date: input.startDate, end_date: input.expiryDate, reused_period: samePeriod });
    }

    if (operation === 'delete') {
      const id = encodeURIComponent(String(body.id || ''));
      // Read the row first: a delete that matched nothing used to return 200
      // and leave the audit trail claiming a member was removed.
      const rows = await select('members', `id=eq.${id}&gym_id=eq.${gymFilter}&select=id,full_name&limit=1`);
      if (!rows[0]) return Response.json({ error: 'Member not found' }, { status: 404 });
      // Deleting the member row used to leave their periods, payments, check-ins
      // and portal messages behind as orphaned rows that still fed the reports
      // (revenue from a member who no longer existed). Remove the record with
      // everything that points at it.
      await Promise.all(['memberships', 'payments', 'attendance', 'notifications', 'feedback_requests', 'member_messages']
        .map((table) => request(`${table}?member_id=eq.${id}&gym_id=eq.${gymFilter}`, { method: 'DELETE' })));
      await request(`members?id=eq.${id}&gym_id=eq.${gymFilter}`, { method: 'DELETE' });
      await audit('member.deleted', 'member', rows[0].id, { name: rows[0].full_name });
    }

    if (operation === 'recordPayment') {
      const input = body.payment || {};
      const memberId = encodeURIComponent(String(input.memberId || ''));
      const amount = Number(input.amount);
      if (!memberId || !validAmount(amount) || !input.date) return Response.json({ error: 'Member, a positive amount and payment date are required' }, { status: 400 });
      if (!isDateOnly(String(input.date))) return Response.json({ error: 'A valid payment date is required' }, { status: 400 });
      const owned = await select('members', `id=eq.${memberId}&gym_id=eq.${gymFilter}&select=id&limit=1`);
      if (!owned[0]) return Response.json({ error: 'Member not found' }, { status: 404 });
      const paymentDate = String(input.date);
      const paidAt = resolvePaidAt(paymentDate);
      // A double tap, a retried request or a refresh right after saving can send
      // the same payment twice. An identical payment (same member, amount and
      // date) created in the last two minutes is the same payment, not a second
      // charge, so the second request is refused instead of recorded.
      // The window is compared on created_at, not paid_at: a payment entered for
      // today is stamped with the current time, so the old exact-match on
      // paid_at never matched a retry and the guard silently let a double
      // submit through.
      const since = new Date(Date.now() - 120000).toISOString();
      const recent = await select('payments', `gym_id=eq.${gymFilter}&member_id=eq.${owned[0].id}&amount=eq.${amount}&created_at=gte.${encodeURIComponent(since)}&select=id,created_at&order=created_at.desc&limit=1`);
      const lastAt = recent[0]?.created_at ? new Date(recent[0].created_at).getTime() : 0;
      if (lastAt && Date.now() - lastAt < 120000) {
        return Response.json({ error: 'This payment was just recorded, so it was not saved a second time. If it is a separate payment, wait a minute and record it again.' }, { status: 409 });
      }
      const membership = await findMembershipForPaymentDate(String(input.memberId), paymentDate);
      const reference = paymentReference();
      const payment = (await insert('payments', { gym_id: gym.id, member_id: owned[0].id, membership_id: membership?.id || null, amount, method: normalizeMethod(String(input.method || 'Cash')), reference, note: cleanNote(input.notes), paid_at: paidAt }))[0];
      await audit('payment.recorded', 'payment', payment?.id || null, {
        member_id: owned[0].id,
        membership_id: membership?.id || null,
        amount,
        payment_date: paymentDate,
        method: normalizeMethod(String(input.method || 'Cash'))
      });
      const memberRows = await select('members', `id=eq.${memberId}&gym_id=eq.${gymFilter}&select=full_name&limit=1`);
      await notifyOwner('payments', 'Payment received', `${memberRows[0]?.full_name || 'A member'} paid ${moneyText(amount)}`);
      if (membership) {
        // Derive the membership's paid amount from its ledger instead of
        // incrementing the stored value, which may already be out of sync.
        await recalculateMembershipPaid(membership.id);
      }
    }

    if (operation === 'updatePayment') {
      const id = encodeURIComponent(String(body.id || ''));
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(body.id || ''))) return Response.json({ error: 'Payment not found' }, { status: 404 });
      const amount = Number(body.amount);
      if (!validAmount(amount)) return Response.json({ error: 'Payment amount must be greater than 0' }, { status: 400 });
      const dateRaw = String(body.date || '');
      if (!dateRaw || !/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) return Response.json({ error: 'A valid payment date is required' }, { status: 400 });
      const rows = await select('payments', `id=eq.${id}&gym_id=eq.${gymFilter}&select=*&limit=1`);
      if (!rows[0]) return Response.json({ error: 'Payment not found' }, { status: 404 });
      const payment = rows[0];
      const oldMembershipId = payment.membership_id || null;
      const newMembership = await findMembershipForPaymentDate(payment.member_id, dateRaw);
      await update('payments', `id=eq.${id}&gym_id=eq.${gymFilter}`, {
        amount,
        method: normalizeMethod(String(body.method || 'Cash')),
        note: cleanNote(body.notes),
        paid_at: resolvePaidAt(dateRaw),
        membership_id: newMembership?.id || null
      });
      await audit('payment.updated', 'payment', payment.id, {
        member_id: payment.member_id,
        membership_id: payment.membership_id || null,
        before: {
          amount: Number(payment.amount || 0),
          method: payment.method || '',
          paid_at: payment.paid_at || null,
          note: payment.note || ''
        },
        after: {
          amount,
          method: normalizeMethod(String(body.method || 'Cash')),
          paid_at: resolvePaidAt(dateRaw),
          note: String(body.notes || '').slice(0, 500)
        }
      });
      if (oldMembershipId && oldMembershipId !== newMembership?.id) await recalculateMembershipPaid(oldMembershipId);
      if (newMembership?.id) await recalculateMembershipPaid(newMembership.id);
    }

    if (operation === 'deletePayment') {
      const id = encodeURIComponent(String(body.id || ''));
      const rows = await select('payments', `id=eq.${id}&gym_id=eq.${gymFilter}&select=*&limit=1`);
      if (!rows[0]) return Response.json({ error: 'Payment not found' }, { status: 404 });
      const payment = rows[0];
      await request(`payments?id=eq.${id}&gym_id=eq.${gymFilter}`, { method: 'DELETE' });
      await audit('payment.deleted', 'payment', payment.id, {
        member_id: payment.member_id,
        membership_id: payment.membership_id || null,
        amount: Number(payment.amount || 0),
        method: payment.method || '',
        paid_at: payment.paid_at || null,
        reference: payment.reference || null
      });
      if (payment.membership_id) await recalculateMembershipPaid(payment.membership_id);
    }

    if (operation === 'createPlan' || operation === 'updatePlan') {
      const input = body.plan || {};
      const name = cleanText(input.name, 60);
      const price = Number(input.price);
      const durationMonths = Math.max(1, Number.parseInt(String(input.duration), 10) || 1);
      if (!name || !Number.isFinite(price) || price < 0) return Response.json({ error: 'Valid plan name, price and duration are required' }, { status: 400 });
      const values = { name, price, duration_months: durationMonths, is_active: input.status !== 'Inactive' };
      if (operation === 'createPlan') {
        // Two plans with the same name made "Monthly" ambiguous: a new member
        // could land on either price depending on which row read first.
        const duplicate = await select('membership_plans', `gym_id=eq.${gymFilter}&name=ilike.${encodeURIComponent(name)}&select=id,name&limit=20`);
        const wanted = name.toLowerCase();
        if (duplicate.some((row: any) => String(row.name || '').trim().toLowerCase() === wanted)) {
          return Response.json({ error: 'A plan with this name already exists' }, { status: 409 });
        }
        const created = (await insert('membership_plans', { gym_id: gym.id, ...values }))[0];
        await audit('plan.created', 'plan', created?.id || null, { name, price, duration_months: durationMonths });
      } else {
        const id = encodeURIComponent(String(body.id || ''));
        const owned = await select('membership_plans', `id=eq.${id}&gym_id=eq.${gymFilter}&select=id,name,price,duration_months&limit=1`);
        if (!owned[0]) return Response.json({ error: 'Membership plan not found' }, { status: 404 });
        // Membership history references plan_id. Changing a used plan would
        // silently rewrite the meaning of historical memberships, so used
        // plans are immutable. Create a new plan for a new price/name instead.
        const used = await select('memberships', `plan_id=eq.${id}&gym_id=eq.${gymFilter}&select=id&limit=1`);
        if (used[0] && (String(owned[0].name) !== name || Number(owned[0].price) !== price || Number(owned[0].duration_months) !== durationMonths)) {
          return Response.json({ error: 'This plan is already used by membership history. Create a new plan instead of changing its name, price or duration.' }, { status: 409 });
        }
        await update('membership_plans', `id=eq.${id}&gym_id=eq.${gymFilter}`, values);
        await audit('plan.updated', 'plan', String(body.id || ''), { name, price, duration_months: durationMonths });
      }
    }

    if (operation === 'togglePlan') {
      const id = encodeURIComponent(String(body.id || ''));
      const owned = await select('membership_plans', `id=eq.${id}&gym_id=eq.${gymFilter}&select=id,is_active&limit=1`);
      if (!owned[0]) return Response.json({ error: 'Membership plan not found' }, { status: 404 });
      await update('membership_plans', `id=eq.${id}&gym_id=eq.${gymFilter}`, { is_active: !owned[0].is_active });
      await audit('plan.toggled', 'plan', String(body.id || ''), { is_active: !owned[0].is_active });
    }

    if (operation === 'deletePlan') {
      const id = encodeURIComponent(String(body.id || ''));
      const used = await select('memberships', `plan_id=eq.${id}&gym_id=eq.${gymFilter}&select=id&limit=1`);
      if (used[0]) return Response.json({ error: 'A plan assigned to members cannot be deleted' }, { status: 409 });
      await request(`membership_plans?id=eq.${id}&gym_id=eq.${gymFilter}`, { method: 'DELETE' });
      await audit('plan.deleted', 'plan', String(body.id || ''), {});
    }

    // Bounded reads: an unbounded bootstrap pulled a gym's entire history on
    // every page load, so the payload (and the wait) grew with the gym. The
    // newest rows are what the screens and the report windows actually read.
    const [members, memberships, plans, payments, trainers] = await Promise.all([
      select('members', `gym_id=eq.${gymFilter}&select=*&order=created_at.desc&limit=3000`),
      select('memberships', `gym_id=eq.${gymFilter}&select=*&order=created_at.desc&limit=6000`),
      select('membership_plans', `gym_id=eq.${gymFilter}&select=*`),
      select('payments', `gym_id=eq.${gymFilter}&select=*&order=paid_at.desc&limit=6000`),
      (access.role === 'owner' || access.permissions.includes('trainers.read'))
        ? select('trainers', `gym_id=eq.${gymFilter}&select=id,status`)
        : Promise.resolve([])
    ]);
    // Identical periods saved twice (a renewal submitted twice before the
    // guard above existed) each counted as a renewal and inflated the plan and
    // renewal reports. Collapse them on read — newest row per member + period —
    // instead of deleting history that payments may still reference.
    const seenPeriods = new Set();
    const reportMemberships = memberships.filter((item: any) => {
      const key = `${item.member_id}|${item.start_date}|${item.end_date}`;
      if (seenPeriods.has(key)) return false;
      seenPeriods.add(key);
      return true;
    });
    const titleCase = (value: string) => value.split(' ').map((part: string) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
    // The owner list and the member portal must read the same period. Both now
    // take the row covering today first, and only fall back to the newest row
    // when no period covers it (e.g. a lapse that has not been renewed yet).
    const ownerToday = localToday();
    const currentMembershipFor = (memberId: string) => {
      const rows = memberships.filter((item: any) => item.member_id === memberId);
      return rows.find((item: any) => String(item.start_date || '') <= ownerToday && (!item.end_date || String(item.end_date) >= ownerToday)) || rows[0] || null;
    };
    const result = members.map((member: any, index: number) => {
      const membership = currentMembershipFor(member.id);
      const plan = plans.find((item: any) => item.id === membership?.plan_id);
      const payment = payments.find((item: any) => item.member_id === member.id);
      let metadata: any = {};
      try { metadata = JSON.parse(member.notes || '{}'); } catch { metadata = { note: member.notes || '' }; }
      const status = lifecycleStatus(membership, member, metadata.status || titleCase(member.status || 'active'));
      const amountDue = Number(membership?.amount_due || plan?.price || 0);
      const amountPaid = Number(membership?.amount_paid || 0);
      const balance = metadata.balance_override !== undefined && metadata.balance_override >= 0 ? metadata.balance_override : Math.max(0, amountDue - amountPaid);
      const expiryDate = membership?.end_date || '';
      const expiredByDate = expiryDate && expiryDate < localToday();
      const paymentStatus = amountDue > amountPaid ? ((status === 'Expired' || expiredByDate) ? 'Overdue' : 'Pending') : 'Paid';
      return { id: member.id, memberId: metadata.memberId || `GYM-${1001 + index}`, name: member.full_name, phone: member.phone, email: member.email || '', gender: metadata.gender || '', plan: plan?.name || 'Monthly', fee: amountDue, amountPaid, balance, balanceOverride: metadata.balance_override !== undefined ? metadata.balance_override : null, status, startDate: membership?.start_date || member.joined_at.slice(0,10), expiryDate, paymentStatus, paymentMethod: payment?.method ? titleCase(payment.method.replace(/_/g, ' ')) : 'Cash', registeredDate: member.joined_at.slice(0,10), gym: gym.name, note: metadata.note || '', preferredTime: metadata.preferredTime || 'Flexible', photoUrl: member.avatar_url || null, joinToken: metadata.joinToken || '', createdAt: member.created_at, updatedAt: member.updated_at };
    });
    const names = new Map(members.map((member: any) => [member.id, member.full_name]));
    const memberActivities = members.map((member: any) => ({ id: `member-${member.id}`, type: 'member', text: `${member.full_name} was added as a member`, occurredAt: member.created_at }));
    const paymentActivities = payments.map((payment: any) => ({ id: `payment-${payment.id}`, type: 'payment', text: `${moneyText(payment.amount)} payment received from ${names.get(payment.member_id) || 'a member'}`, occurredAt: payment.paid_at || payment.created_at }));
    const updateActivities = members.filter((member: any) => member.updated_at && new Date(member.updated_at).getTime() - new Date(member.created_at).getTime() > 1000).map((member: any) => ({ id: `update-${member.id}`, type: 'update', text: `${member.full_name}'s profile was updated`, occurredAt: member.updated_at }));
    const recentActivities = [...memberActivities, ...paymentActivities, ...updateActivities].filter((item: any) => item.occurredAt).sort((a: any, b: any) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()).slice(0, 10);
    const lifecycleNotifications = memberships
      .map((membership: any) => {
        const member = members.find((item: any) => item.id === membership.member_id);
        if (!member || !membership.end_date) return null;
        const expiry = String(membership.end_date);
        const today = localToday();
        const days = Math.floor((new Date(`${expiry}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86400000);
        if (days === 5) return { key: 'expiry', title: 'Membership expires in 5 days', message: `${member.full_name} membership expires on ${expiry}` };
        if (days === 1) return { key: 'expiry', title: 'Membership expires tomorrow', message: `${member.full_name} membership expires on ${expiry}` };
        if (days === 0) return { key: 'expiry', title: 'Membership expires today', message: `${member.full_name} membership expires today` };
        if (days < 0) return { key: 'expired', title: 'Membership expired', message: `${member.full_name} membership expired on ${expiry}` };
        return null;
      })
      .filter(Boolean);
    if (access.role === 'owner' && lifecycleNotifications.length && gym.owner_id) {
      // One read of the gym's recent alerts instead of an existence query per
      // expiring member. Same dedupe, but it happens in memory — this used to
      // add a round trip per life-cycle alert to every single page load.
      try {
        const existingAlerts = await select('notifications', `gym_id=eq.${gymFilter}&user_id=eq.${encodeURIComponent(gym.owner_id)}&select=type,title,message&limit=500`);
        const seen = new Set(existingAlerts.map((row: any) => `${row.type}|${row.title}|${row.message}`));
        const missing = lifecycleNotifications.filter((item: any) => {
          if (!notificationEnabled(item.key)) return false;
          const key = `${item.key}|${item.title}|${item.message.slice(0, 500)}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        await Promise.all(missing.map((item: any) => insert('notifications', {
          gym_id: gym.id,
          user_id: gym.owner_id,
          type: item.key,
          title: item.title,
          message: item.message.slice(0, 500),
        }).catch(() => undefined)));
      } catch {
        // Alerts are best-effort — never fail the member list over them.
      }
    }
    const analytics = {
      trainers: trainers.map((trainer: any) => ({ id: trainer.id, status: trainer.status || '' })),
      payments: readPayments ? payments.map((payment: any) => ({ id: payment.id, memberId: payment.member_id, membershipId: payment.membership_id || null, memberName: names.get(payment.member_id) || 'Unknown member', amount: Number(payment.amount || 0), method: payment.method || '', reference: payment.reference || '', note: payment.note || '', paidAt: payment.paid_at || payment.created_at })) : [],
      memberships: (access.role === 'owner' || access.permissions.includes('plans.read')) ? reportMemberships.map((membership: any) => ({ id: membership.id, memberId: membership.member_id, planId: membership.plan_id, startDate: membership.start_date, endDate: membership.end_date, amountDue: Number(membership.amount_due || 0), amountPaid: Number(membership.amount_paid || 0), status: membership.status, createdAt: membership.created_at })) : [],
      plans: (access.role === 'owner' || access.permissions.includes('plans.read')) ? plans.map((plan: any) => ({ id: plan.id, name: plan.name, price: Number(plan.price || 0), duration: `${Number(plan.duration_months || 1)} ${Number(plan.duration_months || 1) === 1 ? 'month' : 'months'}`, status: plan.is_active ? 'Active' : 'Inactive', activeMembers: reportMemberships.filter((membership: any) => membership.plan_id === plan.id && membership.status === 'active').length })) : [],
      recentActivities: access.role === 'owner' ? recentActivities : recentActivities.filter((item: any) => item.type === 'member')
    };
    const safeMembers = readMembers ? result.map((member: any) => {
      if (access.role === 'owner' || access.permissions.includes('members.write')) return member;
      return { id: member.id, memberId: member.memberId, name: member.name, phone: member.phone, status: member.status, plan: member.plan, expiryDate: member.expiryDate, registeredDate: member.registeredDate, gym: member.gym };
    }) : [];
    return Response.json({ members: safeMembers, analytics });
  } catch (error) {
    // The client still gets a named operation, never raw database text that
    // could leak schema details — but the real error goes to the logs, so a
    // failing request is diagnosable instead of vanishing into a generic 500.
    console.error('membersData failed', { operation, error: error instanceof Error ? error.message : String(error) });
    return Response.json({ error: `Unable to complete ${operation || 'request'}` }, { status: 500 });
  }
}