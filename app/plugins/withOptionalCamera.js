const { withAndroidManifest } = require('@expo/config-plugins');

// The CAMERA permission (used to photograph a question for the chat or a profile picture)
// makes Google Play assume a camera is REQUIRED, which hides the app from devices without
// one (some tablets, Chromebooks, Android TV). Declaring the camera features as optional
// keeps those devices supported; there, students can still pick photos from the gallery.
const FEATURES = ['android.hardware.camera', 'android.hardware.camera.autofocus', 'android.hardware.camera.front', 'android.hardware.camera.any'];

module.exports = function withOptionalCamera(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    manifest['uses-feature'] = manifest['uses-feature'] || [];
    for (const name of FEATURES) {
      const existing = manifest['uses-feature'].find((f) => f.$?.['android:name'] === name);
      if (existing) existing.$['android:required'] = 'false';
      else manifest['uses-feature'].push({ $: { 'android:name': name, 'android:required': 'false' } });
    }
    return mod;
  });
};
