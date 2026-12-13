import { spawn } from 'child_process';
import http from 'http';

const vite = spawn('npx', ['vite', '--port=3000', '--host=127.0.0.1'], {
  stdio: 'inherit',
  shell: true,
});

function waitForServer(url, retries = 40) {
  return new Promise((resolve, reject) => {
    const attempt = (n) => {
      http
        .get(url, (res) => {
          res.resume();
          resolve();
        })
        .on('error', () => {
          if (n <= 0) reject(new Error('Vite dev server timed out'));
          else setTimeout(() => attempt(n - 1), 350);
        });
    };
    attempt(retries);
  });
}

waitForServer('http://127.0.0.1:3000')
  .then(() => {
    const electron = spawn('npx', ['electron', '.'], {
      stdio: 'inherit',
      shell: true,
      env: { ...process.env, VITE_DEV_SERVER_URL: 'http://127.0.0.1:3000' },
    });
    electron.on('close', (code) => {
      vite.kill();
      process.exit(code ?? 0);
    });
  })
  .catch((err) => {
    console.error(err);
    vite.kill();
    process.exit(1);
  });
