// Builds a standalone APK (app code included, no Metro needed) to share with testers.
// Usage: npm run apk      → app/dist/ExamBook-<version>-<date>.apk
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const android = path.join(root, 'android');
const { version } = require('../app.json').expo;
const apiUrl = require('../app.json').expo.extra?.apiUrl;

// Always sync the native project with app.json (name, permissions, R8, appearance…).
// Skipping this when android/ already existed meant app.json changes never reached the APK.
console.log('Preparing Android project from Expo config…');
execSync('npx expo prebuild --platform android', { cwd: root, stdio: 'inherit' });

// Remove old outputs so a stale file can never be shared by mistake.
fs.rmSync(path.join(android, 'app/build/outputs/apk'), { recursive: true, force: true });

console.log(`Building release APK (server: ${apiUrl})…`);
execSync('./gradlew assembleRelease', { cwd: android, stdio: 'inherit' });

const built = path.join(android, 'app/build/outputs/apk/release/app-release.apk');
const stamp = new Date().toISOString().slice(0, 16).replace('T', '-').replace(':', '');
const dist = path.join(root, 'dist');
fs.mkdirSync(dist, { recursive: true });
const out = path.join(dist, `ExamBook-${version}-${stamp}.apk`);
fs.copyFileSync(built, out);

// R8 obfuscates release builds; keep its mapping so crash reports can be decoded
// (the .aab also carries it, and Play Console uses that copy automatically).
const mapping = path.join(android, 'app/build/outputs/mapping/release/mapping.txt');
if (fs.existsSync(mapping)) fs.copyFileSync(mapping, out.replace(/\.(aab|apk)$/, '-mapping.txt'));

const mb = (fs.statSync(out).size / 1024 / 1024).toFixed(1);
console.log(`\n✔ Ready to share: ${out} (${mb} MB)`);
