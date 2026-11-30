/**
 * Preloaded (NODE_OPTIONS=--require) into the server during performance runs: every outbound connection that is not
 * to this machine is refused, so a benchmark can never reach Open Food Facts, Google or anything else, whatever the
 * code path. Loopback (the benchmark talking to the server) is allowed.
 */
const net = require("node:net");
const LOOPBACK = /^(127\.\d+\.\d+\.\d+|::1|localhost|::ffff:127\.\d+\.\d+\.\d+)$/i;
const original = net.Socket.prototype.connect;
net.Socket.prototype.connect = function connect(...args) {
  const opts = typeof args[0] === "object" && args[0] !== null ? args[0] : { port: args[0], host: args[1] };
  const host = opts.path ? "localhost" : String(opts.host ?? "localhost");
  if (!LOOPBACK.test(host)) {
    const err = new Error(`perf: outbound connection to ${host} blocked`);
    process.nextTick(() => this.destroy(err));
    return this;
  }
  return original.apply(this, args);
};
