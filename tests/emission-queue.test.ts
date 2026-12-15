import test from "node:test";
import assert from "node:assert/strict";
import { companyQueue, afterPrinted } from "../src/lib/emission-queue.ts";
const a = { id: "1", client_id: "A", copies: 3 },
  b = { id: "2", client_id: "B", copies: 1 },
  c = { id: "3", client_id: "A", copies: 4 };
const all = [a, b, c];
test("só a fila da empresa selecionada pode ser enviada", () => {
  assert.deepEqual(companyQueue(all, ""), []);
  assert.deepEqual(companyQueue(all, "A"), [a, c]);
});
test("saída parcial mantém apenas cópias restantes e a fila da outra empresa", () => {
  assert.deepEqual(afterPrinted(all, [a, c], 5), [b, { ...c, copies: 2 }]);
  assert.deepEqual(afterPrinted(all, [a, c], 0), all);
  assert.equal(c.copies, 4);
});
test("conclusão preserva itens que não participaram do envio", () => {
  assert.deepEqual(afterPrinted(all, [a, c], Infinity), [b]);
  assert.deepEqual(afterPrinted(all, [{ ...a, id: "avulsa" }], 1), all);
});
