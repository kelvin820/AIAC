// Starts the real local server for a test on a port nobody is using, and fails at once when it cannot start.
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {once} from 'node:events';

export async function freePort() {
  const probe = createServer().listen(0, '127.0.0.1'); await once(probe, 'listening');
  const {port} = probe.address(); await new Promise(done => probe.close(done)); return port;
}

export async function startServer(dataDir, env = {}, {pick = freePort, tries = 5, timeout = 20_000} = {}) {
  for (let left = tries; ; left--) {
    const port = await pick(), child = spawn(process.execPath, ['server.mjs'], {env:{...process.env, LLM_MODE:'mock', ...env, DATA_DIR:dataDir, PORT:String(port)}, stdio:['ignore', 'pipe', 'pipe']});
    let errors = '', timer; child.stderr.on('data', part => { errors += part; });
    const closed = new Promise(done => child.once('close', done)), stop = async () => { child.kill(); await closed; };
    const outcome = await Promise.race([once(child.stdout, 'data').then(() => 'ready'), closed.then(() => 'closed'), new Promise(done => { timer = setTimeout(done, timeout, 'timeout'); })]);
    clearTimeout(timer);
    if (outcome === 'ready') return {port, base:`http://127.0.0.1:${port}`, stop};
    await stop();
    // Another program can take the port between picking it and using it: pick again.
    if (outcome === 'closed' && errors.includes('EADDRINUSE') && left > 1) continue;
    throw Error(`server did not start on port ${port} (${outcome}): ${errors.trim() || 'no error output'}`);
  }
}
