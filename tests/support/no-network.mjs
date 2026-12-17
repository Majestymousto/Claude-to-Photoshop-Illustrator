// Preloaded with `node --import`: any network access throws, to prove the export works offline.
import net from 'node:net';
import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';
const deny = (what) => () => { throw new Error(`réseau interdit pendant le test (${what})`); };
net.connect = net.createConnection = deny('net.connect');
dns.lookup = deny('dns.lookup');
dns.promises.lookup = deny('dns.promises.lookup');
globalThis.fetch = deny('fetch');
syncBuiltinESMExports();
