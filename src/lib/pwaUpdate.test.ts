import { registerSW } from "virtual:pwa-register";
import { afterEach, expect, it, vi } from "vitest";
import { startPwaUpdates } from "./pwaUpdate";

vi.mock("virtual:pwa-register", () => ({ registerSW: vi.fn() }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it.each([
  ["/", 1],
  ["/sala/ABCD", 1],
  ["/jogo/partida", 0],
] as const)("handles an update on %s without interrupting a game", (pathname, calls) => {
  const reload = vi.fn();
  vi.stubGlobal("window", { location: { pathname, reload } });
  startPwaUpdates();
  vi.mocked(registerSW).mock.calls[0]?.[0]?.onNeedReload?.();
  expect(reload).toHaveBeenCalledTimes(calls);
});
