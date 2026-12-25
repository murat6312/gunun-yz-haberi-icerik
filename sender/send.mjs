// Generated: "npm run build-sender" in the pipeline writes this file. Do not edit it here.

// src/cli/tick.ts
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

// src/publish/content.ts
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z as z2 } from "zod";

// delivery.ts
var delivery = {
  /** Europe/Istanbul has been UTC+3 all year since 2016. */
  utcOffsetHours: 3,
  schedule: {
    /** The draft pull request is opened at this local time. */
    draftAt: "07:00",
    /** A draft approved after this local time is not published; the day closes as one without a story. */
    approvalDeadline: "12:00",
    /**
     * A day without a record is closed this long after the deadline, so that an approval given
     * just before it still has time to be published.
     */
    closeGraceMinutes: 10,
    /**
     * A story is announced no sooner than this long after it was published. The feed is served by
     * GitHub Pages, which puts a push online after a build of its own (about half a minute when
     * measured, sometimes more); a notification that arrives before the story does opens an empty page.
     */
    settleMinutes: 6,
    /** Notification slots the reader can choose from. */
    slots: {
      morning: "09:00",
      noon: "13:00",
      evening: "20:00"
    },
    /**
     * A notification that could not go out on time goes out late, but not after this: every reader gets
     * the story on its own day, and nothing rings at night.
     */
    lastSendAt: "21:30",
    /** A phone that was offline still gets the notification until this time, and not after it. */
    quietFrom: "22:00"
  },
  /** Longest texts the app shows; the feed is checked against them. */
  titleMax: 60,
  summaryMax: 200,
  noticeMax: 200,
  /** The feed carries this many days. Play's news policy wants content no older than 30 days. */
  feedDays: 30,
  sendTimeoutMs: 2e4
};
var SLOT_NAMES = Object.keys(delivery.schedule.slots);
var topicForSlot = (slot) => `slot-${slot}`;

// src/time.ts
var OFFSET_MS = delivery.utcOffsetHours * 36e5;
var HOUR_MS = 36e5;
function localDate(instant) {
  return new Date(instant.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}
function localInstant(date, hhmm) {
  return new Date(Date.parse(`${date}T${hhmm}:00Z`) - OFFSET_MS);
}
function deadlineOf(date) {
  return localInstant(date, delivery.schedule.approvalDeadline);
}
function addDays(date, days) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 24 * HOUR_MS).toISOString().slice(0, 10);
}

// src/publish/story.ts
import { z } from "zod";

// src/types.ts
var CATEGORIES = ["model", "product", "research", "policy", "business", "hardware", "safety"];

// src/publish/story.ts
var passed = z.literal("pass");
var scanSchema = z.object({ items: z.number().int().min(0), events: z.number().int().min(0) });
var storySchema = z.object({
  id: z.iso.date(),
  date: z.iso.date(),
  title: z.string().min(1).max(delivery.titleMax),
  summary: z.string().min(1).max(delivery.summaryMax),
  whatHappened: z.string().min(1),
  whyItMatters: z.string().min(1),
  uncertain: z.string().min(1),
  category: z.enum(CATEGORIES),
  /** The primary source comes first. */
  sources: z.array(z.object({ name: z.string().min(1), url: z.url(), tier: z.enum(["A", "B"]), publishedAt: z.iso.datetime() })).min(1),
  checks: z.object({ numbers: passed, names: passed, claims: passed, banned: passed, freshness: passed }),
  approvedBy: z.enum(["editor", "auto"]),
  publishedAt: z.iso.datetime(),
  status: z.enum(["published", "corrected", "withdrawn"]),
  correction: z.object({ date: z.iso.date(), text: z.string().min(1) }).optional(),
  scan: scanSchema
});
var quietDaySchema = z.object({ date: z.iso.date(), quiet: z.literal(true), scan: scanSchema });
var missedDaySchema = z.object({ date: z.iso.date(), missed: z.literal(true) });
var removedDaySchema = z.object({ date: z.iso.date(), removed: z.literal(true) });
var daySchema = z.union([storySchema, quietDaySchema, missedDaySchema, removedDaySchema]);
var noticeSchema = z.object({
  text: z.string().min(1).max(delivery.noticeMax),
  until: z.iso.date(),
  /** True during a break: no draft is written and no day is closed until then. */
  pause: z.boolean()
});
var feedSchema = z.object({
  version: z.literal(1),
  generatedAt: z.iso.datetime(),
  /** An app older than this asks its reader to update. */
  minAppVersion: z.string().regex(/^\d+\.\d+\.\d+$/).optional(),
  notice: noticeSchema.optional(),
  days: z.array(daySchema)
});
function isStory(day) {
  return "title" in day;
}
var PublishError = class extends Error {
};
function assertPublishable(candidate) {
  const record = candidate ?? {};
  if (record.approvedBy !== "editor" && record.approvedBy !== "auto") {
    throw new PublishError("The story has no approval; an unapproved story cannot be published.");
  }
  const failed = ["numbers", "names", "claims", "banned", "freshness"].filter((check) => record.checks?.[check] !== "pass");
  if (failed.length > 0) {
    throw new PublishError(`The story did not pass these checks: ${failed.join(", ")}. An unverified story cannot be published.`);
  }
  const parsed = storySchema.safeParse(candidate);
  if (!parsed.success) {
    throw new PublishError(`The story is not valid: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`);
  }
  if (parsed.data.id !== parsed.data.date) throw new PublishError("The story id must be its date.");
  return parsed.data;
}

// src/publish/content.ts
var stateSchema = z2.object({
  /** date -> slot -> instant the notification was sent. */
  sent: z2.record(z2.string(), z2.record(z2.string(), z2.string())),
  /** Whether the last run could send at all. False until Firebase is set up; the watch then expects no notification. */
  sending: z2.boolean(),
  /** A correction readers should be told about with the next story: the line its notification opens with. */
  correctionNotice: z2.object({ storyDate: z2.iso.date(), note: z2.string(), announcedOn: z2.iso.date().nullable() }).nullable(),
  /** The day whose approved draft the publish gate refused last; it is not tried again. The reason is in the log. */
  refused: z2.iso.date().nullable()
});
var settingsSchema = z2.object({
  notice: noticeSchema.nullable(),
  minAppVersion: feedSchema.shape.minAppVersion.unwrap().nullable()
});
var dayPath = (dir, date) => join(dir, "days", `${date}.json`);
var write = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}
`, "utf8");
function readDay(dir, date) {
  const path = dayPath(dir, date);
  return existsSync(path) ? daySchema.parse(JSON.parse(readFileSync(path, "utf8"))) : null;
}
function writeDay(dir, day) {
  mkdirSync(join(dir, "days"), { recursive: true });
  write(dayPath(dir, day.date), isStory(day) ? assertPublishable(day) : day);
}
function allDays(dir) {
  const folder = join(dir, "days");
  const dates = (existsSync(folder) ? readdirSync(folder) : []).flatMap((file) => /^(\d{4}-\d{2}-\d{2})\.json$/.exec(file)?.[1] ?? []);
  return dates.map((date) => readDay(dir, date));
}
function rebuildFeed(dir, today, now2) {
  const from = addDays(today, -(delivery.feedDays - 1));
  const days = allDays(dir).filter((day) => (day.date >= from || "removed" in day) && day.date <= today).map((day) => isStory(day) ? assertPublishable(day) : day).sort((a, b) => b.date.localeCompare(a.date));
  const { notice, minAppVersion } = readSettings(dir);
  const content2 = {
    ...minAppVersion ? { minAppVersion } : {},
    ...notice && notice.until >= today ? { notice } : {},
    days
  };
  const path = join(dir, "feed.json");
  const previous = existsSync(path) ? feedSchema.safeParse(JSON.parse(readFileSync(path, "utf8"))) : null;
  const feed = feedSchema.parse({ version: 1, generatedAt: now2.toISOString(), ...content2 });
  if (previous?.success && isDeepStrictEqual({ ...previous.data, generatedAt: feed.generatedAt }, feed)) return previous.data;
  write(path, feed);
  return feed;
}
var readState = (dir) => readStateFile(join(dir, "state.json"));
function readStateFile(path) {
  if (!existsSync(path)) return { sent: {}, sending: false, correctionNotice: null, refused: null };
  return stateSchema.parse(JSON.parse(readFileSync(path, "utf8")));
}
function writeState(dir, state, today) {
  const from = addDays(today, -delivery.feedDays);
  const sent = Object.fromEntries(Object.entries(state.sent).filter(([date]) => date >= from));
  write(join(dir, "state.json"), { ...state, sent });
}
function readSettings(dir) {
  const path = join(dir, "settings.json");
  if (!existsSync(path)) return { notice: null, minAppVersion: null };
  return settingsSchema.parse(JSON.parse(readFileSync(path, "utf8")));
}
function isPaused(settings, today) {
  return settings.notice !== null && settings.notice.pause && settings.notice.until >= today;
}

// src/publish/notify.ts
import { JWT } from "google-auth-library";
function settledAt(story) {
  return new Date(Date.parse(story.publishedAt) + delivery.schedule.settleMinutes * 6e4);
}
function dueSlots(day, state, now2) {
  if (!day || !isStory(day) || day.status === "withdrawn" || day.date !== localDate(now2)) return [];
  const { slots, lastSendAt } = delivery.schedule;
  if (now2 < settledAt(day) || now2 > localInstant(day.date, lastSendAt)) return [];
  const sent = state.sent[day.date] ?? {};
  return SLOT_NAMES.filter((slot) => !sent[slot] && localInstant(day.date, slots[slot]) <= now2);
}
function correctionToAnnounce(state, today) {
  const notice = state.correctionNotice;
  if (!notice || notice.storyDate >= today) return null;
  if (notice.announcedOn === today) return notice.note;
  const started = Object.keys(state.sent[today] ?? {}).length > 0;
  return notice.announcedOn === null && !started ? notice.note : null;
}
function notificationBody(summary, note) {
  return note ? `${note}

${summary}` : summary;
}
function buildMessage(story, slot, earlier2, now2) {
  const note = story.correction ? `Düzeltme: ${story.correction.text}` : earlier2;
  const expires = Math.floor(localInstant(story.date, delivery.schedule.quietFrom).getTime() / 1e3);
  return {
    message: {
      topic: topicForSlot(slot),
      notification: { title: story.title, body: notificationBody(story.summary, note) },
      data: { storyId: story.id },
      android: {
        priority: "HIGH",
        // A phone that comes online after this does not get the notification at night or on the next day.
        ttl: `${expires - Math.floor(now2.getTime() / 1e3)}s`,
        notification: { channel_id: "daily", tag: story.id }
      },
      apns: { headers: { "apns-expiration": String(expires) }, payload: { aps: { "thread-id": "daily" } } }
    }
  };
}
function parseAccount(json) {
  try {
    return JSON.parse(json);
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT is not valid JSON. Paste the whole file, from { to }.");
  }
}
function makeFcmSender(serviceAccountJson) {
  const account = parseAccount(serviceAccountJson);
  const auth = new JWT({
    email: account.client_email,
    key: account.private_key,
    scopes: ["https://www.googleapis.com/auth/firebase.messaging"]
  });
  return async (message) => {
    const { token } = await auth.getAccessToken().catch((error) => {
      throw new Error(`Google did not accept the service account: ${error.message}`);
    });
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(delivery.sendTimeoutMs)
    });
    if (!response.ok) throw new Error(`FCM answered ${response.status}: ${await response.text()}`);
  };
}
async function sendDue(day, state, now2, send) {
  const due = dueSlots(day, state, now2);
  if (due.length === 0 || !day || !isStory(day)) return [];
  const earlier2 = day.correction ? null : correctionToAnnounce(state, day.date);
  for (const slot of due) {
    await send(buildMessage(day, slot, earlier2, now2));
    state.sent[day.date] = { ...state.sent[day.date], [slot]: now2.toISOString() };
    if (earlier2 && state.correctionNotice) state.correctionNotice.announcedOn = day.date;
  }
  return due;
}

// src/publish/tick.ts
function closeAt(date) {
  return new Date(deadlineOf(date).getTime() + delivery.schedule.closeGraceMinutes * 6e4);
}
async function tick(dir, options) {
  const { send, dryRun = false, wait, earlier: earlier2, log } = options;
  let { now: now2 } = options;
  const today = localDate(now2);
  let day = readDay(dir, today);
  if (!day && now2.getTime() > closeAt(today).getTime() && !isPaused(readSettings(dir), today)) {
    day = { date: today, missed: true };
    if (!dryRun) writeDay(dir, day);
    log(`${today}: nothing was published by the deadline; ${dryRun ? "would be closed" : "closed"} as missed`);
  }
  const state = readState(dir);
  state.sending = send !== void 0;
  if (earlier2) {
    if (earlier2.sent[today]) state.sent[today] = { ...earlier2.sent[today], ...state.sent[today] };
    const announced = earlier2.correctionNotice;
    if (state.correctionNotice && announced?.storyDate === state.correctionNotice.storyDate) {
      state.correctionNotice.announcedOn ??= announced.announcedOn;
    }
  }
  if (wait && day && isStory(day) && now2.getTime() < settledAt(day).getTime() && dueSlots(day, state, settledAt(day)).length > 0) {
    const ms = settledAt(day).getTime() - now2.getTime();
    log(`waiting ${Math.ceil(ms / 1e3)} s for the story to settle before it is announced`);
    await wait(ms);
    now2 = settledAt(day);
  }
  const due = dueSlots(day, state, now2);
  if (due.length === 0) {
    log("no notification is due");
  } else if (dryRun) {
    await sendDue(day, structuredClone(state), now2, async (message) => log(JSON.stringify(message, null, 2)));
  } else if (!send) {
    log(`due: ${due.join(", ")} — not sent, FIREBASE_SERVICE_ACCOUNT is not set`);
  } else {
    try {
      log(`sent: ${(await sendDue(day, state, now2, send)).join(", ")}`);
    } finally {
      writeState(dir, state, today);
    }
  }
  if (dryRun) return;
  writeState(dir, state, today);
  log(`feed.json carries ${rebuildFeed(dir, today, now2).days.length} day(s)`);
}

// src/cli/args.ts
var args = process.argv.slice(2);
function option(name) {
  const index = args.indexOf(`--${name}`);
  const value = index >= 0 ? args[index + 1] : void 0;
  return value !== void 0 && !value.startsWith("--") ? value : void 0;
}
function flag(name) {
  return args.includes(`--${name}`);
}
function required(name) {
  const value = option(name);
  if (!value) {
    console.error(`Missing --${name}.`);
    process.exit(2);
  }
  return value;
}

// src/cli/tick.ts
var content = resolve(required("content"));
var asIf = flag("dry-run") ? option("now") : void 0;
var now = asIf ? new Date(asIf) : /* @__PURE__ */ new Date();
if (Number.isNaN(now.getTime())) {
  console.error("--now is not a valid instant.");
  process.exit(2);
}
var serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
var earlier = option("earlier");
await tick(content, {
  now,
  send: serviceAccount ? makeFcmSender(serviceAccount) : void 0,
  dryRun: flag("dry-run"),
  wait: flag("wait") ? (ms) => sleep(ms) : void 0,
  earlier: earlier ? readStateFile(earlier) : void 0,
  log: (line) => console.log(line)
});
