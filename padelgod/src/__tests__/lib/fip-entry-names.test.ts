import { it, expect } from 'vitest';
import { uniqueEntryNames } from '../../lib/draw-resolver.js';

it('rejects conflicting names or identifiers regardless of capture order', () => {
  const rows = [
    { name: 'Huzaima Abdul Rehman', fip_id: 'P221068' },
    { name: 'Huzaifa Abdul Rehman', fip_id: 'P221068' },
    { name: 'Pablo García Carro', fip_id: 'P100030' },
    { name: 'Pablo Garcia Carro', fip_id: 'P219980' },
    { name: 'Mario Brocal', fip_id: 'P208527' },
    { name: 'Mario Brocal', fip_id: 'P208527' },
  ];
  for (const ordered of [rows, rows.slice().reverse()]) {
    expect([...uniqueEntryNames(ordered)]).toEqual([['mario brocal', 'P208527']]);
  }
});
