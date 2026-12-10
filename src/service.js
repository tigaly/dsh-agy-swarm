/** Build the row-local Cordis Service without sharing runtime state across activations. */
export function createSwarmService(Service, remote) {
  return class SwarmRemoteService extends Service {
    constructor(ctx) {
      super(ctx, '@tigaly/dsh-whale-pod')
      // Construct inside the Cordis constructor: afterwards `this` may be a proxy.
      this.typertRemote = Object.freeze({
        service: this,
        serviceKey: '@tigaly/dsh-whale-pod',
        namespace: '@tigaly/dsh-whale-pod',
      })
    }

    config(args) { return remote.config(args) }
    saveConfig(args) { return remote.saveConfig(args) }
    options(args) { return remote.options(args) }
    models(args) { return remote.models(args) }
    modelInfo(args) { return remote.modelInfo(args) }
    start(args) { return remote.start(args) }
    post(args) { return remote.post(args) }
    tell(args) { return remote.tell(args) }
    revise(args) { return remote.revise(args) }
    removeMember(args) { return remote.removeMember(args) }
    stop(args) { return remote.stop(args) }
    setMode(args) { return remote.setMode(args) }
  }
}
