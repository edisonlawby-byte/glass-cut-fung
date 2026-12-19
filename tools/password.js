'use strict';
// Input stays on this machine. Paste only the resulting hash into Vercel.
const { hashPassword } = require('../lib/server');
const readline = require('node:readline');
const { Writable } = require('node:stream');
let silent = false;
const output = new Writable({ write(chunk, encoding, callback) { if (!silent) process.stdout.write(chunk, encoding); callback(); } });
const rl = readline.createInterface({ input: process.stdin, output, terminal: true });
rl.question('Enter a new password (12–128 characters, hidden): ', password => {
  silent = false; rl.close(); process.stdout.write('\n');
  try { console.log(hashPassword(password)); } catch (error) { console.error(error.message); process.exitCode = 1; }
});
silent = true;
