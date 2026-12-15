import { expect, it } from "vitest";
import { convertCaseMultiline } from "./case";

it("keeps line boundaries and splits acronyms and camel case", () => {
  expect(
    convertCaseMultiline("XMLParser\r\nparseHTTPResponse\rtestID", "snake"),
  ).toBe("xml_parser\r\nparse_http_response\rtest_id");
  expect(convertCaseMultiline("A".repeat(50000), "snake")).toBe(
    "a".repeat(50000),
  );
});
