import { expect, it } from "vitest";
import {
  crc32Finalize,
  crc32FromBytes,
  crc32HexFromText,
  crc32Update,
} from "./crc32";

it("matches IEEE CRC32 for empty, text, binary and streamed input", () => {
  const bytes = new TextEncoder().encode("123456789");
  expect(crc32FromBytes(new Uint8Array())).toBe(0);
  expect(crc32HexFromText("123456789")).toBe("CBF43926");
  expect(crc32HexFromText("313233343536373839", "hex", false)).toBe("cbf43926");
  const first = crc32Update(0xffffffff, bytes.subarray(0, 3));
  expect(crc32Finalize(crc32Update(first, bytes.subarray(3)))).toBe(0xcbf43926);
});
