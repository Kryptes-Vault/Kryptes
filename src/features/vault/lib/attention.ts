/** What needs a look in the family file, and the dates that go to a calendar. All on this device. */
import { type Cover, watchCover } from "./cover";
import { cardEnds, type Dated, day, daysUntil, showDate, today, TYPES } from "./family";
import type { Item } from "./items";

/** `cover` marks the alerts that Cover watch shows in its own list. */
export type Alert = { item: Item<"record"> | Item<"card"> | Item<"bank">; level: "unpaid" | "expired" | "soon" | "unclear" | "no-nominee" | "check"; text: string; cover?: true };
const LEVELS: Alert["level"][] = ["unpaid", "expired", "soon", "unclear", "no-nominee", "check"];

const CARD_NOTICE = 30;
export const needsNominee = (i: Item) => i.kind === "bank" || (i.kind === "record" && !!TYPES[i.data.type].nominee);

/** Someone with monthly premiums would otherwise see a warning every month until the next statement is added. */
const LEVEL: Partial<Record<Cover["state"], (c: Cover) => Alert["level"]>> = {
  unpaid: () => "unpaid", returned: () => "unpaid", changed: () => "unclear", unseen: (c) => (c.every === "month" ? "check" : "unclear"), due: (c) => (c.every === "month" ? "check" : "soon"),
};
/** A yearly premium and the renewal date on the policy are one event. */
const sameEvent = (c: Cover | undefined, date: string) => !!c && c.every === "year" && !!c.due && Math.abs(day(c.due) - day(date)) <= 45;
const paidFor = (c: Cover | undefined, date: string) => !!c && c.every === "year" && !!c.last && day(c.last) >= day(date) - 45;

export function attention(items: Item[], now = today()): Alert[] {
  const out: (Alert & { days: number })[] = [];
  const covers = new Map(watchCover(items, now).map((c) => [c.item.id, c]));
  for (const item of items) {
    if (item.kind !== "record" && item.kind !== "card" && item.kind !== "bank") continue;
    const cover = covers.get(item.id);
    const level = cover && LEVEL[cover.state]?.(cover);
    if (cover && level) out.push({ item, level, text: cover.text, cover: true, days: cover.due ? daysUntil(cover.due, now) : 0 });
    const date = item.kind === "record" ? item.data.date : item.kind === "card" ? cardEnds(item.data.expiry) : "";
    if (date && !(level && sameEvent(cover, date))) {
      const days = daysUntil(date, now);
      const notice = item.kind === "record" ? item.data.notice : CARD_NOTICE;
      const what = item.kind === "record" ? TYPES[item.data.type].date : "Card expires on";
      const away = days === 0 ? "today" : days === 1 ? "tomorrow" : days === -1 ? "yesterday" : days > 0 ? `in ${days} days` : `${-days} days ago`;
      if (days <= notice) {
        if (paidFor(cover, date)) out.push({ item, level: "check", text: `Paid on ${showDate(cover!.last)}. Change the renewal date to the next one`, days });
        else out.push({ item, level: days < 0 ? "expired" : "soon", text: `${what} ${showDate(date)}, ${away}`, days });
      }
    }
    if (needsNominee(item) && item.kind !== "card") {
      if (item.data.nominee === "no") out.push({ item, level: "no-nominee", text: "No nominee. Your family may need extra papers to claim it", days: 0 });
      else if (item.data.nominee !== "yes") out.push({ item, level: "check", text: "Check whether it has a nominee", days: 0 });
    }
  }
  return out.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.days - b.days).map(({ days: _, ...alert }) => alert);
}

/** What the number in the menu counts. Something still to check is a to-do, not a warning. */
export const urgent = (alerts: Alert[]) => alerts.filter((a) => a.level !== "check").length;

export function datesOf(items: Item[], now = today()): Dated[] {
  const dated = items.flatMap((i): Dated[] =>
    i.kind === "record" ? [{ id: i.id, title: `${i.data.name}: ${TYPES[i.data.type].date.toLowerCase()}`, date: i.data.date, notice: i.data.notice }]
    : i.kind === "card" ? [{ id: i.id, title: `${i.data.bank} card expires`, date: cardEnds(i.data.expiry), notice: CARD_NOTICE }]
    : [],
  );
  // A reminder for every monthly premium would only be noise
  const premiums = watchCover(items, now)
    .filter((c) => c.due && c.every !== "month" && !(c.item.data.date && sameEvent(c, c.item.data.date)))
    .map((c): Dated => ({ id: `${c.item.id}-premium`, title: `${c.item.data.name}: premium due`, date: c.due, notice: c.item.data.notice }));
  return [...dated, ...premiums].filter((d) => d.date && d.date >= now);
}
