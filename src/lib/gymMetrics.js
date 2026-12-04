// Live, gym-scoped metrics derived purely from the data already loaded through
// the membersData backend function (Supabase members / memberships /
// membership_plans / payments rows). Nothing here is mocked: every number is a
// calculation over real records for the signed-in gym.

import { GYM_TIME_ZONE, addDays, addMonths, gymDateKey, gymToday } from "./gymTime.js";


// Every amount in the app is rendered through money(). It used to hardcode a
// dollar sign while Settings offered a currency selector, so a gym that chose
// SOS or KES still showed "$" on every page, receipt and report. The gym's
// chosen currency is applied here once, at the single formatting point.
const CURRENCY_SYMBOLS = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  SOS: "SOS ",
  ETB: "ETB ",
  KES: "KES ",
  AED: "AED ",
};

let activeCurrency = "USD";

export function setMoneyCurrency(code) {
  const next = String(code || "").toUpperCase();
  if (CURRENCY_SYMBOLS[next]) activeCurrency = next;
}

export const activeMoneyCurrency = () => activeCurrency;

export const currencySymbol = (code) => CURRENCY_SYMBOLS[String(code || "").toUpperCase()] || CURRENCY_SYMBOLS[activeCurrency];

// Supabase date columns arrive as YYYY-MM-DD. Parse those in local time so a
// date-only value never shifts to the previous day in a UTC+ time zone.
export function parseDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "string") {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (match) {
      const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
      return Number.isNaN(date.getTime()) ? null : date;
    }
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Every bucket boundary below is a gym calendar day ("YYYY-MM-DD" in
// Africa/Mogadishu). A payment taken at 01:00 in Mogadishu must land in the
// gym's day — the browser's own date differs by three hours.
const dayKeyOf = (value) => gymDateKey(value);
const inDayRange = (payment, startKey, endKey) => {
  const key = dayKeyOf(payment.paidAt);
  return Boolean(key) && key >= startKey && key <= endKey;
};
const dayLabel = (key) => new Date(`${key}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

const total = (rows) => rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
const receivedPayments = (payments) => (payments || []).filter((payment) => Number(payment.amount) > 0);

export const money = (value) => `${CURRENCY_SYMBOLS[activeCurrency]}${Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

export const normalizePhone = (value) => String(value || "").replace(/\D/g, "");

export function percentChange(current, previous) {
  if (!Number.isFinite(previous) || previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

// "1 month" -> month, "3 months" -> quarter, so a plan price reads
// "$15 / month" the way an owner says it out loud.
export function planRate(plan) {
  const months = Number(String(plan?.duration || "").replace(/[^\d]/g, ""));
  if (!months) return "";
  if (months === 1) return "month";
  if (months === 3) return "quarter";
  if (months === 12) return "year";
  return `${months} months`;
}

export function buildPaymentIndex(payments = []) {
  const index = new Map();
  payments.forEach((payment) => {
    if (!payment.memberId) return;
    const list = index.get(payment.memberId) || [];
    list.push(payment);
    index.set(payment.memberId, list);
  });
  return index;
}

// Last thing that actually happened for this member: a payment, a profile
// edit, or the moment they were registered.
export function lastActivityFor(member, paymentIndex) {
  const paid = (paymentIndex.get(member.id) || []).map((payment) => payment.paidAt);
  return [member.updatedAt, member.createdAt, ...paid]
    .map(parseDate)
    .filter(Boolean)
    .sort((a, b) => b - a)[0] || null;
}

export function formatActivity(value) {
  const date = value instanceof Date ? value : parseDate(value);
  if (!date) return "No activity yet";
  // Shown in the gym's own zone, so a payment taken at 01:00 in Mogadishu is
  // not labelled with yesterday's date for an owner travelling abroad.
  const day = new Intl.DateTimeFormat("en-US", { timeZone: GYM_TIME_ZONE, month: "short", day: "numeric", year: "numeric" }).format(date);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: GYM_TIME_ZONE, hour: "2-digit", minute: "2-digit" }).format(date);
  return `${day} • ${time}`;
}

// A member is "Pending" while an active membership still carries a balance.
export function memberDisplayStatus(member) {
  if (member.status === "Suspended") return "Suspended";
  if (member.status === "Expired") return "Expired";
  if (member.status === "Expiring Soon") return "Expiring Soon";
  if (member.paymentStatus && member.paymentStatus !== "Paid") return "Pending";
  return member.status || "Active";
}

// Revenue for the current month, split into membership payments (tied to a
// membership record) and everything else, plus the month-over-month change and
// a 30-day sparkline.
export function buildRevenueMetrics(payments = []) {
  const todayKey = gymToday();
  const monthStartKey = `${todayKey.slice(0, 7)}-01`;
  const prevMonthStartKey = addMonths(monthStartKey, -1);
  const prevMonthEndKey = addDays(monthStartKey, -1);
  const paid = receivedPayments(payments);
  const thisMonth = paid.filter((payment) => inDayRange(payment, monthStartKey, todayKey));
  const lastMonth = paid.filter((payment) => inDayRange(payment, prevMonthStartKey, prevMonthEndKey));
  const membership = thisMonth.filter((payment) => payment.membershipId);
  const others = thisMonth.filter((payment) => !payment.membershipId);
  const sparkline = Array.from({ length: 30 }, (_, index) => {
    const key = addDays(todayKey, index - 29);
    return { label: dayLabel(key), revenue: total(paid.filter((payment) => inDayRange(payment, key, key))) };
  });
  return {
    total: total(thisMonth),
    membership: total(membership),
    other: total(others),
    change: percentChange(total(thisMonth), total(lastMonth)),
    sparkline,
  };
}

// Revenue chart buckets: daily for 7d / 30d, weekly for 90d.
export function buildRevenueSeries(payments = [], range = "30d") {
  const todayKey = gymToday();
  const paid = receivedPayments(payments);
  if (range === "90d") {
    const weeks = 13;
    const firstWeekKey = addDays(todayKey, -(weeks * 7 - 1));
    return Array.from({ length: weeks }, (_, index) => {
      const startKey = addDays(firstWeekKey, index * 7);
      const endKey = addDays(startKey, 6);
      return { label: dayLabel(startKey), revenue: total(paid.filter((payment) => inDayRange(payment, startKey, endKey))) };
    });
  }
  const days = range === "7d" ? 7 : 30;
  return Array.from({ length: days }, (_, index) => {
    const key = addDays(todayKey, index - (days - 1));
    return { label: dayLabel(key), revenue: total(paid.filter((payment) => inDayRange(payment, key, key))) };
  });
}

// Current member counts with the same counts measured at the end of last month
// (rebuilt from membership periods, so renewals and expired rows are read from
// their real history rather than guessed).
export function buildMemberMetrics(members = [], memberships = []) {
  const monthStartKey = `${gymToday().slice(0, 7)}-01`;
  const asOfKey = addDays(monthStartKey, -1);
  const expiringByKey = addDays(asOfKey, 7);
  const countBy = (status) => members.filter((member) => member.status === status).length;
  const existingThen = members.filter((member) => {
    const created = dayKeyOf(member.createdAt || member.registeredDate);
    return created && created <= asOfKey;
  });
  const covering = (memberId) => memberships.filter((membership) => {
    const start = dayKeyOf(membership.startDate);
    const end = dayKeyOf(membership.endDate);
    return membership.memberId === memberId && start && start <= asOfKey && (!membership.endDate || (end && end >= asOfKey));
  });
  const activeThen = existingThen.filter((member) => member.status !== "Suspended" && covering(member.id).length > 0).length;
  const expiringThen = existingThen.filter((member) => memberships.some((membership) => {
    const end = dayKeyOf(membership.endDate);
    return membership.memberId === member.id && end && end >= asOfKey && end <= expiringByKey;
  })).length;
  const expiredThen = existingThen.filter((member) => memberships.some((membership) => {
    const end = dayKeyOf(membership.endDate);
    return membership.memberId === member.id && end && end < asOfKey;
  })).length;
  const pendingThen = existingThen.filter((member) => covering(member.id).some((membership) => Number(membership.amountDue || 0) > Number(membership.amountPaid || 0))).length;
  const active = countBy("Active");
  const expiring = countBy("Expiring Soon");
  const expired = countBy("Expired");
  const pending = members.filter((member) => member.paymentStatus === "Pending").length;
  return {
    total: members.length,
    active,
    expiring,
    expired,
    pending,
    totalChange: percentChange(members.length, existingThen.length),
    activeChange: percentChange(active, activeThen),
    expiringChange: percentChange(expiring, expiringThen),
    expiredChange: percentChange(expired, expiredThen),
    pendingChange: percentChange(pending, pendingThen),
  };
}

// Newest payments with the plan they belong to and whether the membership they
// were applied to is still carrying a balance.
export function buildRecentPayments(payments = [], memberships = [], members = [], limit = 5) {
  const membershipById = new Map(memberships.map((membership) => [membership.id, membership]));
  const planByMember = new Map(members.map((member) => [member.id, member.plan]));
  return [...receivedPayments(payments)]
    .filter((payment) => parseDate(payment.paidAt))
    .sort((a, b) => parseDate(b.paidAt) - parseDate(a.paidAt))
    .slice(0, limit)
    .map((payment) => {
      const membership = payment.membershipId ? membershipById.get(payment.membershipId) : null;
      const outstanding = membership ? Number(membership.amountDue || 0) > Number(membership.amountPaid || 0) : false;
      return {
        id: payment.id,
        memberName: payment.memberName || "Member",
        date: parseDate(payment.paidAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
        plan: planByMember.get(payment.memberId) || "—",
        amount: Number(payment.amount),
        status: outstanding ? "Partial" : "Paid",
      };
    });
}