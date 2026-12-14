// One worker per server process. Bound pending jobs so uploaded files cannot pile up.
export function createQueue(capacity = 3) {
  let pending = 0;
  let tail = Promise.resolve();
  return {
    get full() {
      return pending >= capacity;
    },
    enqueue(run) {
      if (pending >= capacity)
        throw Object.assign(new Error('Converter busy. Please retry shortly.'), {
          code: 'QUEUE_FULL',
        });
      pending++;
      const result = tail.then(run).finally(() => {
        pending--;
      });
      tail = result.catch(() => {});
      return result;
    },
  };
}
export const conversions = createQueue();
