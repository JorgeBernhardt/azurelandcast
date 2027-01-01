import { expect, it } from "vitest";
import { carried, readAddress, withChoices } from "./address";

const FULL = "#gate=upgrade&from=4.0.0&to=5.16.0&view=code";
it("changing one choice keeps the others", () => {
  expect(withChoices(FULL, { gate: "write" })).toBe("#gate=write&from=4.0.0&to=5.16.0&view=code");
  expect(withChoices(FULL, { from: "5.0.0", to: "5.1.0" })).toBe("#gate=upgrade&from=5.0.0&to=5.1.0&view=code");
  expect(withChoices("#view=code", { view: undefined })).toBe("");
});
it("understands the plain links to a gate", () => {
  expect(readAddress("#write").get("gate")).toBe("write");
  expect(withChoices("#write", { view: "code" })).toBe("#gate=write&view=code");
});
it("another resource gets the versions and the view, never the ID", () => {
  expect(carried("#id=%2Fsubscriptions%2Fx&from=4.0.0&to=5.0.0&release=5.0.0&view=code&gate=import")).toBe("#from=4.0.0&to=5.0.0&view=code");
  expect(carried("#id=%2Fsubscriptions%2Fx")).toBe("");
  expect(carried("")).toBe("");
});
it("keeps an ID whole", () => expect(readAddress(withChoices("#id=%2Fsubscriptions%2Fa%20b", { gate: "write" })).get("id")).toBe("/subscriptions/a b"));
