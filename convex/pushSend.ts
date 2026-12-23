"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction } from "./_generated/server";

/** Tells subscribed devices that a table was created (scheduled a little after creation). */
export const sendTableNotice = internalAction({
  args: { roomId: v.id("rooms") },
  handler: async (ctx, { roomId }) => {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    if (!publicKey || !privateKey) return;
    const notice = await ctx.runMutation(internal.push.prepareTableNotice, { roomId });
    if (!notice) return;

    const mod = await import("web-push");
    // The package is CommonJS: depending on the bundler it shows up as `default` or as the module.
    const webpush = ((mod as unknown as { default?: typeof mod }).default ?? mod) as typeof mod;
    webpush.setVapidDetails("https://canastra-familia.vercel.app", publicKey, privateKey);
    const payload = JSON.stringify({
      title: notice.title,
      body: notice.body,
      url: notice.url,
      tag: notice.tag,
    });
    const gone: Id<"pushSubscriptions">[] = [];
    await Promise.all(
      notice.targets.map(async (target) => {
        try {
          await webpush.sendNotification(
            { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
            payload,
            { TTL: 15 * 60, urgency: "high" },
          );
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) gone.push(target.id);
          else console.error("Push failed", status ?? (err as Error).message);
        }
      }),
    );
    if (gone.length > 0) await ctx.runMutation(internal.push.dropSubscriptions, { ids: gone });
  },
});
