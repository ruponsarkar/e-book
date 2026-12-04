const { withAppBuildGradle } = require('@expo/config-plugins');

/** Keep release signing configured after Expo regenerates the ignored android/ folder. */
module.exports = function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, (modConfig) => {
    const contents = modConfig.modResults.contents;

    if (contents.includes('ANDROID_UPLOAD_STORE_FILE')) {
      return modConfig;
    }

    const signingConfig = `release {
            def uploadStoreFile = findProperty('ANDROID_UPLOAD_STORE_FILE') ?: System.getenv('ANDROID_UPLOAD_STORE_FILE')
            def uploadStorePassword = findProperty('ANDROID_UPLOAD_STORE_PASSWORD') ?: System.getenv('ANDROID_UPLOAD_STORE_PASSWORD')
            def uploadKeyAlias = findProperty('ANDROID_UPLOAD_KEY_ALIAS') ?: System.getenv('ANDROID_UPLOAD_KEY_ALIAS')
            def uploadKeyPassword = findProperty('ANDROID_UPLOAD_KEY_PASSWORD') ?: System.getenv('ANDROID_UPLOAD_KEY_PASSWORD')

            if (uploadStoreFile && uploadStorePassword && uploadKeyAlias && uploadKeyPassword) {
                storeFile file(uploadStoreFile)
                storePassword uploadStorePassword
                keyAlias uploadKeyAlias
                keyPassword uploadKeyPassword
            } else {
                throw new GradleException('Release signing requires ANDROID_UPLOAD_STORE_FILE, ANDROID_UPLOAD_STORE_PASSWORD, ANDROID_UPLOAD_KEY_ALIAS, and ANDROID_UPLOAD_KEY_PASSWORD.')
            }
        }`;

    if (!contents.includes('signingConfigs {')) {
      throw new Error('Could not find signingConfigs block in android/app/build.gradle');
    }
    let updated = contents.replace('signingConfigs {', `signingConfigs {\n        ${signingConfig}`);
    const releaseSigning = /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?signingConfig\s+)signingConfigs\.(?:debug|release)/;
    if (!releaseSigning.test(updated)) {
      throw new Error('Could not find release signingConfig in android/app/build.gradle');
    }
    updated = updated.replace(releaseSigning, '$1signingConfigs.release');
    modConfig.modResults.contents = updated;

    return modConfig;
  });
};
