// Wait on a shared or uncancellable operation without taking ownership of it.
// An aborted tool must not cancel another caller's automatic startup or catalog read.
export async function waitWithSignal(signal, start) {
  signal.throwIfAborted()
  const cancelled = Promise.withResolvers()
  const abort = () => cancelled.reject(signal.reason)
  signal.addEventListener('abort', abort, { once: true })
  try {
    return await Promise.race([cancelled.promise, start()])
  } finally {
    signal.removeEventListener('abort', abort)
  }
}
