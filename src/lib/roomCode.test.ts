import { describe, expect, it } from "vitest";
import { parseRoomCode } from "./roomCode";

describe("parseRoomCode", () => {
  it("reads links, the invite text and bare codes", () => {
    expect(parseRoomCode("https://canastra-familia.vercel.app/sala/KXWB")).toBe("KXWB");
    expect(
      parseRoomCode("Vem jogar Canastra comigo! Entre por este link: https://x.app/sala/abcd (código ABCD)"),
    ).toBe("ABCD");
    expect(parseRoomCode(" kxwb ")).toBe("KXWB");
  });

  it("rejects anything else", () => {
    expect(parseRoomCode("")).toBeNull();
    expect(parseRoomCode("https://canastra-familia.vercel.app/")).toBeNull();
    expect(parseRoomCode("ABCDE")).toBeNull();
  });
});
