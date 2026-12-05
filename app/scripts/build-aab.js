// Builds a Play Store Android App Bundle signed with the configured upload key.
// Usage: npm run aab → app/dist/ExamBook-<version>-API36-<date>.aab
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const android = path.join(root, 'android');
const { version } = require('../app.json').expo;

console.log('Preparing Android project from Expo config…');
execSync('npx expo prebuild --platform android', { cwd: root, stdio: 'inherit' });

console.log('Building API 36 Play Store bundle…');
execSync('./gradlew bundleRelease', {
  cwd: android,
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'production' },
});

const built = path.join(android, 'app/build/outputs/bundle/release/app-release.aab');
const stamp = new Date().toISOString().slice(0, 10);
const dist = path.join(root, 'dist');
fs.mkdirSync(dist, { recursive: true });
const out = path.join(dist, `ExamBook-${version}-API36-${stamp}.aab`);
fs.copyFileSync(built, out);

// R8 obfuscates release builds; keep its mapping so crash reports can be decoded
// (the .aab also carries it, and Play Console uses that copy automatically).
const mapping = path.join(android, 'app/build/outputs/mapping/release/mapping.txt');
if (fs.existsSync(mapping)) fs.copyFileSync(mapping, out.replace(/\.(aab|apk)$/, '-mapping.txt'));

const mb = (fs.statSync(out).size / 1024 / 1024).toFixed(1);
console.log(`\n✔ Ready for Play Console: ${out} (${mb} MB)`);
