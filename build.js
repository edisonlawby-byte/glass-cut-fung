#!/usr/bin/env node
// Builds the Vercel frontend in dist/index.html. Account APIs run separately.
// Usage: node build.js
const fs = require('fs');
const path = require('path');
const r = (p) => fs.readFileSync(path.join(__dirname, p), 'utf8');

const css = r('src/style.css');
const code = r('src/optimizer.js') + r('src/app.js').replace('/* ACCOUNT_RUNTIME */', r('src/accounts.js'));
const state = JSON.stringify(JSON.parse(r('src/seed-state.json'))).replace(/</g, '\\u003c');

if (/<\/script/i.test(code) || /<\/style/i.test(css)) throw new Error('Source must not contain closing script/style tags');

const html = '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Glass Cut &amp; Profit</title>' +
  '<style id="css">' + css + '</style></head><body><div id="root"></div>' +
  '<script id="state" type="application/json">' + state + '</' + 'script>' +
  '<script id="app">' + code + '</' + 'script></body></html>';

fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist/index.html'), html);
console.log('dist/index.html', html.length, 'bytes');
