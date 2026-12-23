/** Exécute les tâches une par une, dans l'ordre d'arrivée. Un échec est renvoyé à son appelant sans bloquer les suivantes. */
export function serialQueue(): <T>(job: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return (job) => {
    const result = tail.then(job);
    tail = result.catch(() => undefined);
    return result;
  };
}
