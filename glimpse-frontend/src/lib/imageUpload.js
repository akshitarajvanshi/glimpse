export const MAX_PHOTOS_PER_UPLOAD = 100;
export const PHOTO_UPLOAD_BATCH_SIZE = 20;

/** Run async work in parallel without starting every large file at once. */
export async function mapWithConcurrency(items, limit, worker) {
  const results = Array.from({ length: items.length });
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await worker(items[index], index);
    }
  }

  const workerCount = Math.min(Math.max(1, limit), items.length);
  await Promise.all(Array.from({ length: workerCount }, runWorker));
  return results;
}
