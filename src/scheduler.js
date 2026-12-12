// An Agent may be disposed and reopened with the same session id. Key jobs by
// the live Agent as well as by board and member. A late completion must never
// clear, wake or cancel the reopened session's job.
export class MemberScheduler {
  #jobs = new Set()

  constructor(drain) {
    this.drain = drain
  }

  #find(root, boardId, memberId) {
    for (const job of this.#jobs) {
      if (job.root === root && job.boardId === boardId && !job.controller.signal.aborted
        && (memberId === undefined || job.memberId === memberId)) return job
    }
  }

  busy(root, boardId) {
    return !!this.#find(root, boardId)
  }

  selecting(root, boardId, memberId) {
    return this.#find(root, boardId, memberId)?.kind === 'selection'
  }

  #start(root, boardId, memberId, kind, action) {
    const job = { root, boardId, memberId, kind, controller: new AbortController(), again: false }
    this.#jobs.add(job)
    job.promise = Promise.resolve().then(async () => {
      try {
        do {
          job.again = false
          await action(job)
        } while (job.again && !job.controller.signal.aborted)
      } finally {
        this.#jobs.delete(job)
      }
    })
    return job.promise
  }

  select(root, boardId, memberId, action) {
    if (this.#find(root, boardId, memberId)) throw new Error('Wait for the current delivery or model change to finish.')
    return this.#start(root, boardId, memberId, 'selection', job => action(job.controller.signal))
  }

  deliver(root, boardId, memberId, retry = false) {
    const active = this.#find(root, boardId, memberId)
    if (active?.kind === 'selection') {
      // Public messages stay in the journal while the Host selects a model.
      // Even a failed selection must release any messages that arrived meanwhile.
      const resume = () => {
        if (!active.controller.signal.aborted) return this.deliver(root, boardId, memberId, retry)
      }
      return active.promise.then(resume, resume)
    }
    if (active) {
      // A fresh post may need another pass. Double-clicks join the same attempt.
      if (!retry) active.again = true
      return active.promise
    }
    return this.#start(root, boardId, memberId, 'delivery', this.drain)
  }

  cancel(root, boardId, memberId) {
    this.#find(root, boardId, memberId)?.controller.abort()
  }

  detach(root) {
    for (const job of this.#jobs) if (job.root === root) job.controller.abort()
  }

  dispose() {
    const jobs = [...this.#jobs]
    for (const job of jobs) job.controller.abort()
    return Promise.allSettled(jobs.map(job => job.promise))
  }
}
