import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { type ActionCtx, internalAction, internalMutation, internalQuery } from "./_generated/server";

declare const process: { env: Record<string, string | undefined> };
const GB = 1_000_000_000;
const LIMIT = 950 * GB;
const WARN = 900 * GB;
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function cycleStart(now: number) {
  const date = new Date(now);
  const start = Number(process.env.VOICE_CYCLE_DAY ?? 1);
  if (!Number.isInteger(start) || start < 1 || start > 31) throw new Error("Invalid VOICE_CYCLE_DAY");
  const month = (offset: number) => {
    const year = date.getUTCFullYear();
    const m = date.getUTCMonth() + offset;
    const last = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
    return Date.UTC(year, m, Math.min(last, start));
  };
  return day(month(now < month(0) ? -1 : 0));
}

export function status(usage: Doc<"voiceUsage"> | null, now: number) {
  if (!usage || usage.cycle !== cycleStart(now)) return "stale";
  if (usage.bytes >= LIMIT) return "limit";
  return now - usage.checkedAt < 150_000 ? "ok" : "stale";
}

export const read = internalQuery({
  args: {},
  handler: (ctx) => ctx.db.query("voiceUsage").unique(),
});

export const record = internalMutation({
  args: { checkedAt: v.number(), bytes: v.number() },
  handler: async (ctx, { checkedAt, bytes }) => {
    const old = await ctx.db.query("voiceUsage").unique();
    const cycle = cycleStart(checkedAt);
    if (cycle !== cycleStart(Date.now()) || (old && checkedAt < old.checkedAt))
      return status(old, Date.now());
    // Never reopen a blocked cycle on a delayed or downsampled response.
    const previous = old?.cycle === cycle ? old.bytes : 0;
    const next = { cycle, checkedAt, bytes: Math.max(previous, bytes) };
    if (old) await ctx.db.patch(old._id, next);
    else await ctx.db.insert("voiceUsage", next);
    if (previous < WARN && bytes >= WARN) console.warn("Voz atingiu 900 GB neste ciclo", cycle);
    if (previous < LIMIT && bytes >= LIMIT) {
      console.warn("Voz bloqueada aos 950 GB", cycle);
      await ctx.scheduler.runAfter(0, internal.voice.sweep, {});
    }
    return bytes >= LIMIT || previous >= LIMIT ? ("limit" as const) : ("ok" as const);
  },
});

export const localVoice = () =>
  process.env.VOICE_LOCAL === "true" &&
  /^http:\/\/(127\.0\.0\.1|localhost):/.test(process.env.CONVEX_CLOUD_URL ?? "");

// Account-wide TURN egress. Keep each range shorter than a week, including both end dates.
async function measure(now: number) {
  if (localVoice()) return 0;
  const account = process.env.CF_ACCOUNT_ID;
  const token = process.env.CF_ANALYTICS_TOKEN;
  if (!account || !token) throw new Error("Missing TURN analytics configuration");
  const ranges: string[] = [];
  const step = 6 * 86400000;
  for (let from = Date.parse(cycleStart(now)); from <= now; from += step) {
    ranges.push(
      `d${ranges.length}: callsTurnUsageAdaptiveGroups(limit:1, filter:{date_geq:"${day(from)}", date_leq:"${day(Math.min(now, from + step - 1))}"}) {sum {egressBytes}}`,
    );
  }
  const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      query: `{viewer{accounts(filter:{accountTag:${JSON.stringify(account)}}){${ranges.join(" ")}}}}`,
    }),
  });
  if (!response.ok) throw new Error("TURN analytics unavailable");
  const { data, errors } = await response.json();
  const usage = data?.viewer?.accounts?.[0];
  if (errors?.length || !usage) throw new Error("TURN analytics failed");
  return ranges.reduce((sum, _, i) => {
    const rows = usage[`d${i}`];
    const bytes = Array.isArray(rows) && !rows.length ? 0 : rows?.[0]?.sum?.egressBytes;
    if (!Number.isFinite(bytes) || bytes < 0) throw new Error("Invalid TURN usage");
    return sum + bytes;
  }, 0);
}

export async function checkUsage(ctx: ActionCtx): Promise<"ok" | "limit" | "stale"> {
  const usage = await ctx.runQuery(internal.voiceUsage.read, {});
  const now = Date.now();
  const state = status(usage, now);
  if (state === "limit" || (state === "ok" && usage && now - usage.checkedAt < 45_000)) return state;
  const bytes = await measure(now);
  return ctx.runMutation(internal.voiceUsage.record, { checkedAt: now, bytes });
}

export const refresh = internalAction({
  args: {},
  handler: (ctx) => checkUsage(ctx),
});

const turnUrl = () => `https://rtc.live.cloudflare.com/v1/turn/keys/${process.env.TURN_KEY_ID}/credentials`;
const auth = () => ({
  Authorization: `Bearer ${process.env.TURN_KEY_API_TOKEN}`,
  "Content-Type": "application/json",
});
export type IceServer = { urls: string[]; username?: string; credential?: string };
export async function credentials(): Promise<IceServer[]> {
  if (localVoice()) return [];
  if (!process.env.TURN_KEY_ID || !process.env.TURN_KEY_API_TOKEN) throw new Error("TURN not configured");
  const response = await fetch(`${turnUrl()}/generate-ice-servers`, {
    method: "POST",
    headers: auth(),
    body: JSON.stringify({ ttl: 14400 }),
  });
  if (!response.ok) throw new Error("TURN unavailable");
  const { iceServers } = await response.json();
  if (!iceServers?.some((s: IceServer) => s.username && s.credential))
    throw new Error("Missing TURN credentials");
  return iceServers;
}

export const revoke = internalAction({
  args: { username: v.string() },
  handler: async (_, { username }) => {
    const response = await fetch(`${turnUrl()}/${encodeURIComponent(username)}/revoke`, {
      method: "POST",
      headers: auth(),
    });
    if (!response.ok) console.warn("Could not revoke TURN credentials", response.status);
  },
});
