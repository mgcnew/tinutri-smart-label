type Entry = { id: string; client_id: string; copies: number };

export function companyQueue<T extends Entry>(items: T[], companyId: string) {
  return items.filter((item) => companyId && item.client_id === companyId);
}

// A impressora confirma cópias em ordem, inclusive quando um lote termina no meio de um item.
export function afterPrinted<T extends Entry>(queue: T[], batch: Entry[], printed: number): T[] {
  const sent = new Map<string, number>();
  for (const item of batch) {
    if (printed <= 0) break;
    const count = Math.min(printed, item.copies);
    sent.set(item.id, count);
    printed -= count;
  }
  return queue.flatMap((item) => {
    const n = sent.get(item.id);
    if (!n) return [item];
    return n >= item.copies ? [] : [{ ...item, copies: item.copies - n }];
  });
}
