// Pure readers for the Host, PR exporter, and embedded Web client. Record numbers
// are board-local, monotonic IDs. Names cannot be reused within a board.
const revisionPrefix = 'Revised assignment. Submit a new report.\n'

function briefOf(post, member) {
  if (!Array.isArray(post?.to) || !post.to.includes(member.name) || typeof post.text !== 'string') return null
  if (post.fact) {
    return post.fact.type === 'brief' && post.fact.memberId === member.id && typeof post.fact.brief === 'string' ? post.fact.brief : null
  }
  if (post.from === 'coordinator' && post.kind === 'brief') return post.text
  if (post.kind === 'post' && ['coordinator', 'user'].includes(post.from) && post.text?.startsWith(revisionPrefix)) {
    return post.text.slice(revisionPrefix.length)
  }
  return null
}

function reviewOf(post) {
  if (post?.kind !== 'review') return null
  if (post.fact) {
    const fact = post.fact
    return fact.type === 'review' && ['changes', 'pass'].includes(fact.verdict)
      && typeof fact.evidence === 'string' && Number.isSafeInteger(fact.reportNo) ? fact : null
  }
  const match = /^@([a-z][a-z0-9-]{0,31}) #(\d+) \[(changes|pass)\](?:\s+([\s\S]*))?$/.exec(post.text)
  return match ? { workerName: match[1], reportNo: Number(match[2]), verdict: match[3], evidence: (match[4] || '').trim() } : null
}

// One chronological fold is also used for a prefix during replay. A report
// carries its assigned reviewer in v1's single-recipient envelope; a handoff
// of a pending report has a distinct coordinator-authored record.
function deliveryFacts(member, posts, members, reviewersAtPost) {
  let brief = '', briefNo = 0, report = null, review = null, reviewer = '', latest = null
  const retired = new Set()
  let structured = false, revisedLegacy = false, conflictingReview = false
  let previousNo = 0, ordered = true
  for (const post of posts) {
    if (!Number.isSafeInteger(post.no) || post.no <= previousNo) ordered = false
    previousNo = post.no
    const revised = structured && !post.fact && post.kind === 'post' ? null : briefOf(post, member)
    if (revised != null) {
      revisedLegacy = briefNo > 0 || post.kind === 'post'
      structured = !!post.fact
      brief = revised
      briefNo = post.no
      report = review = null
      conflictingReview = false
      reviewer = post.fact?.reviewer || reviewer
    }
    if (post.kind === 'report' && post.from === member.name) {
      const fact = post.fact
      const recipient = Array.isArray(post.to) && post.to.length === 1 ? post.to[0] : ''
      const valid = fact ? fact.type === 'report' && fact.memberId === member.id && fact.briefNo === briefNo
        && fact.reviewer === recipient && (!structured || reviewer === recipient)
        : !revisedLegacy && (!structured || reviewer === recipient)
      report = valid && briefNo > 0 && post.no > briefNo && typeof post.text === 'string' && post.text.trim() ? post : null
      review = null
      conflictingReview = false
      if (report && (!structured || !reviewer)) reviewer = recipient
    }
    if (post.fact?.type === 'retire' && Array.isArray(post.fact.workers) && post.fact.workers.includes(member.id)) reviewer = post.fact.nextReviewer
    if (post.kind === 'notice' && post.from === 'coordinator') {
      if (post.fact?.type === 'retire') retired.add(post.fact.memberId)
      else {
        const name = /^Retired @([a-z][a-z0-9-]{0,31})$/.exec(post.text)?.[1]
        if (name) retired.add(name)
      }
    }
    if (!structured && !post.fact && report && post.kind === 'post' && post.from === 'coordinator'
        && post.to?.length === 1 && post.text === 'Review @' + member.name + ' report #' + report.no + '.') {
      reviewer = post.to[0]
    }
    const decision = reviewOf(post)
    if (post.from === member.name || (Array.isArray(post.to) && post.to.includes(member.name)) || decision?.workerName === member.name) latest = post
    if (decision?.workerName === member.name && reviewersAtPost) reviewersAtPost.set(post, reviewer)
    if (!decision || !report || decision.workerName !== member.name || decision.reportNo !== report.no) continue
    if (post.no <= report.no || !decision.evidence?.trim() || post.from !== reviewer) continue
    const signer = members?.find(person => person.name === post.from && person.role === 'verifier')
    if ((members && !signer) || retired.has(post.from) || (signer && retired.has(signer.id))) continue
    if (post.fact && (decision.memberId !== member.id || decision.briefNo !== briefNo
        || (signer && decision.reviewerId !== signer.id))) continue
    // A report must return to pending through resubmission before the Host can
    // record another verdict. Conflicting decisions in an export are unknown.
    if (review || conflictingReview) { review = null; conflictingReview = true }
    else review = post
  }
  return { brief, briefNo, report, review, reviewer, latest, ordered, passed: ordered && reviewOf(review)?.verdict === 'pass' }
}

function currentPass(member, facts) {
  return member.verdict === 'pass' && facts.passed && facts.report?.no === member.report
    && (member.briefNo == null || member.briefNo === facts.briefNo)
}

// Legacy projections may contain a pass/changes member field without the
// corresponding assignment, report, or independent review. Expose uncertainty
// wherever that projection is displayed.
function recordedVerdict(member, facts) {
  if (member.verdict === 'pass') return currentPass(member, facts) ? 'pass' : 'unverified'
  if (member.verdict === 'changes' && (!facts.ordered || facts.report?.no !== member.report
      || reviewOf(facts.review)?.verdict !== 'changes')) return 'unverified'
  return member.verdict
}

// Posts preserve assignment and retirement, not live process state or route changes.
// Hide fields that cannot be reconstructed rather than projecting future state backwards.
function boardAt(board, count) {
  if (count >= board.posts.length) return board
  const posts = board.posts.slice(0, Math.max(0, count))
  const members = board.members.flatMap(member => {
    const child = member.role === 'worker' || member.role === 'verifier'
    const facts = deliveryFacts(member, posts, board.members)
    if (child && !facts.briefNo) return []
    const retired = posts.some(post => post.fact?.type === 'retire' ? post.fact.memberId === member.id
      : post.kind === 'notice' && post.from === 'coordinator' && post.text === 'Retired @' + member.name)
    return [{ id: member.id, name: member.name, displayName: member.displayName, role: member.role, group: member.group,
      state: retired ? 'killed' : 'historical', brief: facts.brief || (child ? '' : member.brief),
      briefNo: facts.briefNo, reviewer: facts.reviewer, report: facts.report?.no || 0,
      verdict: reviewOf(facts.review)?.verdict || 'pending' }]
  })
  return { ...board, phase: 'active', title: board.objective?.split('\n')[0]?.slice(0, 90) || '', members, posts }
}

function briefVersion(board, member) {
  return member.briefNo ?? deliveryFacts(member, board.posts, board.members).briefNo
}

export { boardAt, briefOf, briefVersion, currentPass, deliveryFacts, recordedVerdict, reviewOf, revisionPrefix }
