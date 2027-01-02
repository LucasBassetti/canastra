// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { cycleStart } from "./voiceUsage";

const modules = import.meta.glob("./**/*.ts");
const host = "host-token-00000000001";
const guest = "guest-token-0000000002";
const outsider = "outsider-token-00000003";
const GB = 1e9;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-01-31T23:59:00Z"));
  vi.stubEnv("VOICE_CYCLE_DAY", "1");
  vi.stubEnv("VOICE_LOCAL", "false");
  for (const key of ["CF_ACCOUNT_ID", "CF_ANALYTICS_TOKEN", "TURN_KEY_ID", "TURN_KEY_API_TOKEN"])
    vi.stubEnv(key, "test");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

async function setup(solo = false) {
  const t = convexTest(schema, modules);
  for (const token of [host, guest, outsider])
    await t.mutation(api.players.upsert, { token, name: token.slice(0, 4) });
  const code = await t.mutation(api.rooms.create, { token: host });
  if (!solo) await t.mutation(api.rooms.join, { token: guest, code });
  await t.mutation(api.rooms.fillWithBots, { token: host, code });
  const gameId = await t.mutation(api.rooms.start, { token: host, code });
  const usage = (bytes: number) => t.mutation(internal.voiceUsage.record, { checkedAt: Date.now(), bytes });
  const join = (token: string) => t.action(api.voice.join, { token, code, gameId });
  const register = async (token: string, listener?: boolean) => {
    const id = await t.mutation(internal.voice.register, { token, code, gameId, listener });
    if (id === "stale" || id === "limit" || id === "solo") throw new Error(id);
    await t.mutation(api.voice.renew, { token, id });
    return { token, id };
  };
  return { t, usage, join, register, gameId, code };
}

it("lets only the host shut down voice and blocks even pending joins until re-enabled", async () => {
  const { t, usage, register, join, gameId, code } = await setup();
  const setVoice = (token: string, enabled: boolean) =>
    t.mutation(api.rooms.setVoiceEnabled, { token, gameId, code, enabled });
  const view = (token: string) => t.query(api.games.view, { token, gameId });
  await usage(0);
  const a = await register(host);
  const b = await register(guest, true);
  await t.mutation(api.voice.signal, { ...a, to: b.id, sdp: "offer" });
  expect(await view(host)).toMatchObject({ isHost: true, voiceEnabled: true });
  await expect(setVoice(guest, false)).rejects.toThrow("HOST_ONLY");
  await setVoice(host, false);
  expect(await view(guest)).toMatchObject({ isHost: false, voiceEnabled: false });
  expect(await t.query(api.voice.listen, a)).toBe("ended");
  expect(await t.mutation(api.voice.renew, { ...b, publish: true })).toBe("ended");
  expect(await t.run((ctx) => ctx.db.query("voiceSignals").collect())).toEqual([]);
  await expect(setVoice(guest, true)).rejects.toThrow("HOST_ONLY");
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  for (const token of [host, guest]) {
    expect(await join(token)).toEqual({ status: "unavailable" });
    expect(await t.mutation(internal.voice.register, { token, code, gameId })).toBe("solo");
  }
  expect(fetch).not.toHaveBeenCalled();
  await setVoice(host, true);
  expect(await t.run((ctx) => ctx.db.query("voiceSessions").collect())).toEqual([]);
  await register(guest);
  expect(await t.query(api.voice.active, { token: host, code, gameId })).toBe(true);
});

it("connects automatic listeners only to speakers and lets a listener start talking", async () => {
  const { t, usage, register, gameId, code } = await setup();
  const active = (token: string) => t.query(api.voice.active, { token, code, gameId });
  await usage(0);
  await expect(register(guest, true)).rejects.toThrow("solo");
  const a = await register(host);
  expect(await active(guest)).toBe(true);
  expect(await active(outsider)).toBe(false);
  await t.mutation(api.rooms.replaceBot, { token: outsider, code, seat: 3 });
  const b = await register(guest, true);
  const c = await register(outsider, true);
  expect(await active(host)).toBe(false);
  await t.mutation(api.voice.signal, { ...b, to: c.id, sdp: "ignored" });
  expect(await t.query(api.voice.listen, c)).toEqual([{ id: a.id, seat: 0, sdp: null }]);
  await t.mutation(api.voice.renew, { ...b, publish: true });
  await t.mutation(api.voice.leave, a);
  expect(await t.query(api.voice.listen, c)).toEqual([{ id: b.id, seat: 2, sdp: null }]);
  await t.mutation(api.voice.leave, b);
  expect(await active(host)).toBe(false);
  expect(await t.query(api.voice.listen, c)).toEqual([]);
});

it("protects session IDs and only delivers a description to its seated recipient", async () => {
  const { t, usage, register, join } = await setup();
  await usage(0);
  await expect(join(outsider)).rejects.toThrow("Not playing here");
  const a = await register(host);
  const b = await register(guest);
  await t.mutation(api.voice.signal, { ...a, to: b.id, sdp: "offer" });
  expect(await t.query(api.voice.listen, { id: b.id, token: outsider })).toBe("ended");
  expect(await t.query(api.voice.listen, b)).toEqual([{ id: a.id, seat: 0, sdp: "offer" }]);
  await t.mutation(api.voice.renew, { ...b, ack: [a.id] });
  await t.mutation(api.voice.signal, { ...a, to: b.id, sdp: "duplicate" });
  expect(await t.query(api.voice.listen, b)).toEqual([{ id: a.id, seat: 0, sdp: null }]);
  await t.mutation(api.voice.leave, a);
  expect(await t.query(api.voice.listen, b)).toEqual([]);
  expect(await t.run((ctx) => ctx.db.query("voiceSignals").collect())).toEqual([]);
});

it("cuts off active calls at 950 GB, refuses admission and resets only on a fresh cycle", async () => {
  const { t, usage, register, join } = await setup();
  await usage(950 * GB - 1);
  const a = await register(host);
  expect(await t.mutation(api.voice.renew, a)).toBe("ok");
  await usage(950 * GB);
  await usage(0);
  expect(await t.query(api.voice.listen, a)).toBe("limit");
  expect(await t.mutation(api.voice.renew, a)).toBe("limit");
  expect(await join(guest)).toEqual({ status: "limit" });
  await t.mutation(internal.voice.sweep, {});
  expect(await t.run((ctx) => ctx.db.get(a.id))).toBeNull();
  vi.setSystemTime(new Date("2027-02-01T00:00:00Z"));
  expect(await usage(0)).toBe("ok");
  expect(await register(guest)).toBeDefined();
});

it("sums Cloudflare usage across the cycle before issuing any credentials", async () => {
  const { join } = await setup();
  const fetch = vi.fn(async () =>
    Response.json({
      data: {
        viewer: {
          accounts: [
            Object.fromEntries(
              Array.from({ length: 6 }, (_, i) => [
                `d${i}`,
                [{ sum: { egressBytes: i === 5 ? 200 * GB : 150 * GB } }],
              ]),
            ),
          ],
        },
      },
    }),
  );
  vi.stubGlobal("fetch", fetch);
  expect(await join(host)).toEqual({ status: "limit" });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("does not keep calls alive indefinitely if the usage data becomes stale", async () => {
  const { t, usage, register } = await setup();
  vi.setSystemTime(new Date("2027-02-12T12:00:00Z"));
  await usage(100);
  const a = await register(host);
  vi.setSystemTime(Date.now() + 80000);
  expect(await t.mutation(api.voice.renew, a)).toBe("ok");
  vi.setSystemTime(Date.now() + 71000);
  expect(await t.mutation(api.voice.renew, a)).toBe("stale");
});

it("clamps the cycle start to the last day of short months", () => {
  vi.stubEnv("VOICE_CYCLE_DAY", "31");
  expect(cycleStart(Date.parse("2027-03-01"))).toBe("2027-02-28");
});

it("blocks a solo player before contacting Cloudflare and allows a human replacement", async () => {
  vi.setSystemTime(new Date("2027-01-15T12:00:00Z"));
  const { t, usage, join, register, gameId, code } = await setup(true);
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect(await join(host)).toEqual({ status: "unavailable" });
  expect(fetch).not.toHaveBeenCalled();
  await usage(0);
  expect(await t.mutation(internal.voice.register, { token: host, code, gameId })).toBe("solo");
  await t.mutation(api.rooms.replaceBot, { token: guest, code, seat: 1 });
  const a = await register(host);
  const b = await register(guest);
  const game = await t.run((ctx) => ctx.db.get(gameId));
  vi.setSystemTime(Date.now() + 80000);
  await t.mutation(internal.games.checkAbsence, { gameId, seat: 1, version: game!.version });
  expect(await t.query(api.voice.listen, a)).toBe("ended");
  expect(await t.query(api.voice.listen, b)).toBe("ended");
  expect(await join(host)).toEqual({ status: "unavailable" });
  expect(fetch).not.toHaveBeenCalled();
});
