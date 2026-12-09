import { z } from 'zod'

/**
 * Per-Session "swarm on every user message" selection.
 *
 * Mirrors DSH's own `team/mode` record: one appended, ignorable plugin record
 * carries the whole selection, a projection folds it into client-visible state,
 * and the Host reads the projection instead of scanning the log.
 */
export const MODE_EVENT = 'plugin:dsh-agy-swarm/mode'
export const MODE_KEY = 'agySwarmMode'

const modePayload = z.object({ enabled: z.boolean() })
const modeState = z.object({ enabled: z.boolean(), inherited: z.number().int().nonnegative() })

/**
 * Client-visible view of the selection. The reference is reused while the
 * selection is unchanged so the projection registry never republishes it.
 */
const modeViews = new WeakMap()

function viewOf(state) {
  let view = modeViews.get(state)
  if (view === undefined) {
    view = { enabled: state.enabled }
    modeViews.set(state, view)
  }
  return view
}

export const modeProjection = {
  key: MODE_KEY,
  stateVersion: 1,
  stateSchema: modeState,
  // A fork keeps its parent's history but starts with the selection off, like a new Session.
  init: (header, inherited = 0) => ({ enabled: false, inherited }),
  apply(state, event) {
    if (event.type !== MODE_EVENT || event.seq < state.inherited) return state
    const parsed = modePayload.safeParse(event.data)
    if (!parsed.success || parsed.data.enabled === state.enabled) return state
    return { ...state, enabled: parsed.data.enabled }
  },
  wire: { summary: false, viewSchema: modePayload, view: viewOf },
}

/**
 * Read and write one Session's saved selection through the projection handle.
 * The record is appended only when the value changes, so retrying a save is
 * idempotent; callers own the durability flush.
 */
export class SwarmMode {
  constructor(handle, appendRecord) {
    this.handle = handle
    this.appendRecord = appendRecord
  }

  state(session) {
    return this.handle.stateOf(session)
  }

  enabled(session) {
    return this.handle.stateOf(session).enabled === true
  }

  /** Append the selection when it differs; returns whether a record was written. */
  save(session, enabled) {
    if (this.enabled(session) === enabled) return false
    this.appendRecord(session, MODE_EVENT, { enabled })
    return true
  }
}
