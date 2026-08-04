const { spawn } = require('child_process');

console.log('Starting MedAgency Web Application Services...');

// 1. Boot Express server (Port 3000)
const server = spawn('node', ['server.js'], { stdio: 'inherit', shell: true });

// 2. Boot Vite frontend server (Port 5173)
const vite = spawn('npx', ['vite'], { stdio: 'inherit', shell: true });

// Handle process termination cleanly
process.on('SIGINT', () => {
  server.kill();
  vite.kill();
  process.exit();
});
