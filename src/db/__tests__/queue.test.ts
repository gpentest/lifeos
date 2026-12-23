import { serialQueue } from '../queue';

it('n’exécute jamais deux tâches à la fois, garde l’ordre et survit à un échec', async () => {
  const run = serialQueue();
  let active = 0;
  let max = 0;
  const order: number[] = [];
  const job = (n: number, fail = false) => async () => {
    max = Math.max(max, ++active);
    await new Promise((r) => setTimeout(r, 5 - n));
    active--;
    order.push(n);
    if (fail) throw new Error('échec');
    return n;
  };
  const results = await Promise.allSettled([run(job(1)), run(job(2, true)), run(job(3))]);
  expect(max).toBe(1);
  expect(order).toEqual([1, 2, 3]);
  expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
});
