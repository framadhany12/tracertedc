// Satu perintah untuk menyalakan aplikasi: `npm start` (atau `npm run dev`).
// Urutan: MySQL XAMPP → bebaskan port dari server Tracer lama → migrasi DB → build shared → API + web.
// Ctrl+C mematikan API dan web. MySQL dibiarkan jalan (dipakai bersama aplikasi XAMPP lain).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const XAMPP_DIR = process.env.XAMPP_DIR ?? 'C:\\xampp';
const DB_PORT = 3306;
const PORTS = [
  { port: 3000, name: 'API' },
  { port: 5173, name: 'web (Vite)' },
];

const step = (msg) => console.log(`\x1b[1m› ${msg}\x1b[0m`);
const fail = (msg) => {
  console.error(`\n\x1b[31m${msg}\x1b[0m\n`);
  process.exit(1);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** true bila ada proses yang sudah mendengarkan port ini (IPv4 atau IPv6). */
function portBusy(port) {
  const probe = (host) =>
    new Promise((resolve) => {
      const socket = net.connect({ port, host });
      socket.once('connect', () => (socket.destroy(), resolve(true)));
      socket.once('error', () => resolve(false));
      socket.setTimeout(500, () => (socket.destroy(), resolve(false)));
    });
  return Promise.all([probe('127.0.0.1'), probe('::1')]).then((r) => r.some(Boolean));
}

function pidsOn(port) {
  if (!isWin) return [];
  const out = ['TCP', 'TCPv6'].map((p) => spawnSync('netstat', ['-ano', '-p', p], { encoding: 'utf8' }).stdout ?? '').join('\n');
  const pids = new Set();
  for (const line of out.split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (cols[3] === 'LISTENING' && cols[1]?.endsWith(`:${port}`)) pids.add(cols[4]);
  }
  return [...pids];
}

function commandLine(pid) {
  const r = spawnSync('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`], { encoding: 'utf8' });
  return (r.stdout ?? '').trim();
}

async function startMysql() {
  if (await portBusy(DB_PORT)) return step(`MySQL sudah jalan di port ${DB_PORT}`);
  const mysqld = path.join(XAMPP_DIR, 'mysql', 'bin', 'mysqld.exe');
  if (!existsSync(mysqld)) fail(`MySQL belum jalan dan ${mysqld} tidak ditemukan. Nyalakan MySQL manual, atau set XAMPP_DIR.`);
  step('Menyalakan MySQL XAMPP');
  const ini = path.join(XAMPP_DIR, 'mysql', 'bin', 'my.ini');
  spawn(mysqld, [`--defaults-file=${ini}`, '--standalone'], { cwd: XAMPP_DIR, detached: true, stdio: 'ignore', windowsHide: true }).unref();
  for (let i = 0; i < 60; i++) {
    await sleep(500);
    if (await portBusy(DB_PORT)) return;
  }
  fail(`MySQL tidak siap setelah 30 detik. Cek ${path.join(XAMPP_DIR, 'mysql', 'data', 'mysql_error.log')}.`);
}

/** Port yang dipegang server Tracer lama dimatikan; port yang dipakai aplikasi lain tidak disentuh. */
async function freePorts() {
  const foreign = [];
  for (const { port, name } of PORTS) {
    if (!(await portBusy(port))) continue;
    for (const pid of pidsOn(port)) {
      const cmd = commandLine(pid);
      if (cmd.toLowerCase().includes(ROOT.toLowerCase())) {
        step(`Mematikan server lama di port ${port} (PID ${pid})`);
        spawnSync('taskkill', ['/PID', pid, '/T', '/F'], { stdio: 'ignore' });
      } else {
        foreign.push(`  - ${port} (${name}), PID ${pid}: ${cmd || 'proses tidak dikenal'}`);
      }
    }
  }
  if (foreign.length) fail(`Port dipakai aplikasi lain, tidak saya matikan:\n${foreign.join('\n')}`);
  for (const { port } of PORTS) {
    for (let i = 0; i < 10 && (await portBusy(port)); i++) await sleep(300);
    if (await portBusy(port)) fail(`Port ${port} masih terpakai.`);
  }
}

function run(cmd, cwd = ROOT) {
  const r = spawnSync(cmd, { cwd, stdio: 'inherit', shell: true });
  if (r.status !== 0) fail(`Gagal: ${cmd}`);
}

await startMysql();
await freePorts();
step('Menerapkan migrasi database');
run('npx prisma migrate deploy', path.join(ROOT, 'apps', 'api'));
step('Membangun packages/shared');
run('npm run build:shared');

const tasks = [
  { name: 'api', color: '\x1b[36m', script: 'dev:api' },
  { name: 'web', color: '\x1b[35m', script: 'dev:web' },
];

step('Menjalankan API (http://localhost:3000/api/v1) dan web (http://localhost:5173)');
const children = tasks.map(({ name, color, script }) => {
  const child = spawn(`npm run ${script}`, { cwd: ROOT, shell: true, env: { ...process.env, FORCE_COLOR: '1' } });
  const prefix = `${color}[${name}]\x1b[0m `;
  const pipe = (stream, out) => {
    let rest = '';
    stream.on('data', (chunk) => {
      const lines = (rest + chunk).split(/\r?\n/);
      rest = lines.pop();
      for (const line of lines) out.write(prefix + line + '\n');
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => {
    console.log(`${prefix}berhenti (kode ${code ?? 'sinyal'})`);
    shutdown(code ?? 1);
  });
  return child;
});

let stopping = false;
function shutdown(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode !== null) continue;
    // Di Windows, kill() tidak menjangkau proses cucu (nest/vite) lewat shell.
    if (isWin) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  }
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
