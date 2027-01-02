/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as admin from "../admin.js";
import type * as botNames from "../botNames.js";
import type * as cleanup from "../cleanup.js";
import type * as crons from "../crons.js";
import type * as devTools from "../devTools.js";
import type * as gameStore from "../gameStore.js";
import type * as games from "../games.js";
import type * as lib from "../lib.js";
import type * as players from "../players.js";
import type * as push from "../push.js";
import type * as pushSend from "../pushSend.js";
import type * as rooms from "../rooms.js";
import type * as validators from "../validators.js";
import type * as voice from "../voice.js";
import type * as voiceUsage from "../voiceUsage.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  admin: typeof admin;
  botNames: typeof botNames;
  cleanup: typeof cleanup;
  crons: typeof crons;
  devTools: typeof devTools;
  gameStore: typeof gameStore;
  games: typeof games;
  lib: typeof lib;
  players: typeof players;
  push: typeof push;
  pushSend: typeof pushSend;
  rooms: typeof rooms;
  validators: typeof validators;
  voice: typeof voice;
  voiceUsage: typeof voiceUsage;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
