import assert from "node:assert/strict";
import { test } from "node:test";
import { focusScope } from "../src/lib/company-focus.ts";

test("sem empresa em foco, o escopo é o acesso inteiro", () => {
  assert.equal(focusScope("", null), null);
  assert.deepEqual(focusScope("", ["a", "b"]), ["a", "b"]);
});

test("empresa em foco dentro do acesso restringe a ela", () => {
  assert.deepEqual(focusScope("a", null), ["a"]);
  assert.deepEqual(focusScope("b", ["a", "b"]), ["b"]);
});

test("empresa fora do acesso não amplia nem restringe", () => {
  assert.deepEqual(focusScope("x", ["a", "b"]), ["a", "b"]);
  assert.deepEqual(focusScope("x", []), []);
});
