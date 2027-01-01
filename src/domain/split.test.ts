import { expect, it } from 'vitest';
import { splitDay } from './split';

it('respecte les totaux par livreur et par magasin, magasin habituel en premier', () => {
  const drivers = { a: 9, b: 4, c: 1 }, stores = { x: 6, y: 7, z: 1 };
  const plan = splitDay(drivers, stores, (d) => ({ a: 'x', b: 'y' })[d]);
  const count = (d: string) => [...plan.values()].flat().filter((v) => v === d).length;
  expect(Object.fromEntries([...plan].map(([s, l]) => [s, l.length]))).toEqual(stores);
  expect([count('a'), count('b'), count('c')]).toEqual([9, 4, 1]);
  expect(plan.get('x')).toEqual(Array(6).fill('a'));
});
it('refuse deux totaux différents', () => expect(() => splitDay({ a: 2 }, { x: 3 }, () => undefined)).toThrow('différents'));
