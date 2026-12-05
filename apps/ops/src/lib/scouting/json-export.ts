/** Serialize JSON-compatible report data without creating a match-sized string. */
export function* matchJsonChunks(value: unknown): Generator<string> {
  const ancestors = new Set<object>();
  const omitted = (item: unknown) => item === undefined || typeof item === 'function' || typeof item === 'symbol';
  function* visit(item: unknown): Generator<string> {
    if (item instanceof Date) item = item.toJSON();
    if (item === null || typeof item !== 'object') {
      yield JSON.stringify(item) ?? 'null';
      return;
    }
    if (ancestors.has(item)) throw new TypeError('Cannot export circular match data.');
    ancestors.add(item);
    if (Array.isArray(item)) {
      yield '[';
      for (let i = 0; i < item.length; i++) {
        if (i) yield ',';
        yield* visit(item[i]);
      }
      yield ']';
    } else {
      yield '{';
      let first = true;
      for (const [name, child] of Object.entries(item)) {
        if (omitted(child)) continue;
        if (!first) yield ',';
        first = false;
        yield JSON.stringify(name) + ':';
        yield* visit(child);
      }
      yield '}';
    }
    ancestors.delete(item);
  }
  // Keep the text buffer small, including when a single string field is large.
  const limit = 64 * 1024;
  let buffer = '';
  for (const token of visit(value)) {
    let offset = 0;
    while (offset < token.length) {
      let end = Math.min(token.length, offset + limit - buffer.length);
      // Blob UTF-8 encoding must never see half of a surrogate pair.
      const last = token.charCodeAt(end - 1);
      if (end < token.length && last >= 0xd800 && last <= 0xdbff) end--;
      buffer += token.slice(offset, end);
      offset = end;
      if (buffer.length >= limit - 1) {
        yield buffer;
        buffer = '';
      }
    }
  }
  if (buffer) yield buffer;
}

export async function completeMatchJsonBlob(value: object, onProgress: (message: string) => void = () => {}): Promise<Blob> {
  const parts: Blob[] = [];
  let bytes = 0, lastYield = performance.now();
  onProgress('Preparing complete JSON download…');
  for (const chunk of matchJsonChunks(value)) {
    const part = new Blob([chunk]);
    parts.push(part);
    bytes += part.size;
    if (performance.now() - lastYield >= 32) {
      onProgress(`Preparing complete JSON download · ${(bytes / 1048576).toFixed(1)} MB…`);
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      lastYield = performance.now();
    }
  }
  return new Blob(parts, {type: 'application/json'});
}
