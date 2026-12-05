import {expect, it} from 'vitest';
import {completeMatchJsonBlob, matchJsonChunks} from '../json-export';

it('preserves the full JSON schema, nested poses, exclusions, empty values and Unicode', async () => {
  const frame = {source_s: 65.25, players: {p0: {court_m: [0,20], confidence: .7}}, future: false};
  const payload = {exportSchemaVersion: 3, exportedAt: new Date('2026-12-05T00:00:00Z'),
    originalDocument: {events: [{id: 'point-1', note: 'González 🎾\n"quoted" \\ \u0000'}]},
    computerVision: {trackingRows: [frame, frame], trackingChunks: [{file: '001.json', poses: [[{keypoints: [[1,2,.8]], futureMetric: null}]], ball: [], rackets: []}],
      movementChunks: [{data: {p0: [{speed: 0}]}, motion: {p0: []}}], shotMap: {events: [{rallyId: 'point-1', status: 'excluded', reason: 'contact_rejected'}]}},
    empty: {}, omitted: undefined, array: [undefined, NaN, Infinity, -0, null], 'a/b~c': 'retained'};
  const blob = await completeMatchJsonBlob(payload);
  expect(blob.type).toBe('application/json');
  expect(await blob.text()).toBe(JSON.stringify(payload));
});

it('bounds chunks even inside nested arrays and long strings, without corrupting surrogate pairs', async () => {
  const value = {nested: [{text: 'a'.repeat(65513) + '🎾'.repeat(70000) + '\ud800', poses: Array.from({length: 2000}, (_,i) => [i, null, false])}]};
  const chunks = [...matchJsonChunks(value)];
  expect(chunks.length).toBeGreaterThan(3);
  expect(chunks.every(chunk => chunk.length <= 65536)).toBe(true);
  expect(await new Blob(chunks.map(chunk => new Blob([chunk]))).text()).toBe(JSON.stringify(value));
});

it('rejects unsupported/circular data rather than producing a misleading partial export', async () => {
  const circular: {self?: unknown} = {}; circular.self = circular;
  await expect(completeMatchJsonBlob(circular)).rejects.toThrow('circular');
  await expect(completeMatchJsonBlob({unsupported: 1n})).rejects.toThrow();
});

// Optional production-sized regression: tiny input in memory, output beyond V8's single-string limit.
it.runIf(process.env.LARGE_JSON_EXPORT_TEST === '1')('creates a JSON file larger than the single-string limit', async () => {
  const row = 'x'.repeat(65536);
  const rows = Array(8200).fill(row);
  const blob = await completeMatchJsonBlob({rows});
  expect(blob.size).toBe(11 + rows.length * (row.length + 3) - 1);
  expect(blob.size).toBeGreaterThan(536870888);
  expect(await blob.slice(0, 10).text()).toBe('{"rows":["');
  expect(await blob.slice(-4).text()).toBe('x"]}');
}, 120000);

// Set MATCH_JSON_VIEWER_DIRECTORY to a worker's published viewer directory for a full-fidelity check.
it.runIf(!!process.env.MATCH_JSON_VIEWER_DIRECTORY)('round-trips every field in a real match analysis', async () => {
  const {readFile} = await import('node:fs/promises');
  const {join} = await import('node:path');
  const read = async (file: string) => JSON.parse(await readFile(join(process.env.MATCH_JSON_VIEWER_DIRECTORY!, file), 'utf8'));
  const manifest = await read('manifest.json');
  const computerVision = {trackingRows: [] as unknown[], trackingChunks: [] as unknown[], movementChunks: [] as unknown[]};
  for (let i = Math.floor(manifest.start / 60); i < Math.ceil(manifest.end / 60); i++) {
    const file = String(i).padStart(3, '0') + '.json';
    const {rows, ...metadata} = await read(file);
    computerVision.trackingRows.push(...rows);
    computerVision.trackingChunks.push({file, ...metadata});
    if (manifest.movement) computerVision.movementChunks.push({file: 'movement-' + file, ...await read('movement-' + file)});
  }
  const payload = {manifest, computerVision};
  const blob = await completeMatchJsonBlob(payload);
  expect(JSON.parse(await blob.text())).toEqual(payload);
}, 120000);
