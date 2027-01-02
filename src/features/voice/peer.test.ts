import { expect, it } from "vitest";
import { voiceSdp } from "./peer";

it("requests a low-bandwidth Opus stream without losing FEC or changing other codecs", () => {
  const sdp = [
    "m=audio 9 UDP/TLS/RTP/SAVPF 109 101",
    "a=rtpmap:109 opus/48000/2",
    "a=fmtp:109 minptime=10;useinbandfec=1;usedtx=0;stereo=1",
    "a=fmtp:101 0-16",
    "a=ptime:20",
    "",
  ].join("\r\n");
  const result = voiceSdp(sdp);
  expect(result).toContain("a=fmtp:109 minptime=10;useinbandfec=1;usedtx=1;maxaveragebitrate=12000;stereo=0");
  expect(result).toContain("a=fmtp:101 0-16\r\na=ptime:60\r\n");
  expect(voiceSdp(result)).toEqual(result);
});

it("respects a shorter packet limit and leaves non-Opus descriptions alone", () => {
  const base = "a=maxptime:20\r\n";
  expect(voiceSdp(base)).toBe(base);
  const result = voiceSdp(`a=rtpmap:111 opus/48000/2\r\n${base}`);
  expect(result).toContain("a=fmtp:111 usedtx=1");
  expect(result).not.toContain("a=ptime:");
  expect(voiceSdp("a=rtpmap:111 opus/48000/2\r\na=maxptime:40\r\n")).toContain("a=ptime:40");
});
