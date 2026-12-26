// The runtime and both panels read the same persisted outbox. Pausing changes
// scheduling eligibility, not which records a member has yet to receive.
function pendingForMember(board, member) {
  if (!member || member.state === 'killed' || member.role === 'monitor') return []
  const posts = board?.posts ?? []
  const cursor = member.cursor ?? 0
  if (!posts.length || posts.at(-1).no <= cursor) return []

  // Seek by post number so sparse snapshots work too.
  let first = 0
  let end = posts.length
  while (first < end) {
    const middle = Math.floor((first + end) / 2)
    if (posts[middle].no <= cursor) first = middle + 1
    else end = middle
  }
  const pending = []
  for (let index = first; index < posts.length; index++) {
    const post = posts[index]
    if (post.kind !== 'goal' && post.to?.includes(member.name)) pending.push(post)
  }
  // A new verifier starts only on a real report or an explicit mention.
  if (member.role === 'verifier' && !member.started && pending.every(post => post.kind === 'brief')) return []
  return pending
}

function canResume(board, member, pending) {
  if (board.phase !== 'active' || !['worker', 'verifier', 'auditor'].includes(member.role)) return false
  if (member.state === 'paused') return true
  return member.state === 'waiting' && pending.length > 0
}

// Optimistic precondition for a retry. These are the facts visible when the
// user clicked. A newer assignment, decision or delivery needs a fresh intent.
function recoveryTicket(member, pending) {
  return {
    cursor: member.cursor ?? 0,
    briefNo: member.briefNo ?? 0,
    reportNo: member.report ?? 0,
    verdict: member.verdict ?? 'pending',
    through: pending.at(-1)?.no ?? 0,
  }
}

export { canResume, pendingForMember, recoveryTicket }
