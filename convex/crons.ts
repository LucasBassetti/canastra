import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// 04:00 in Brasília: delete games nobody has played for 2 days (see cleanup.ts).
crons.daily("delete old games", { hourUTC: 7, minuteUTC: 0 }, internal.cleanup.deleteOldGames, {});

crons.interval("check voice usage", { minutes: 1 }, internal.voice.sweep, {});

export default crons;
