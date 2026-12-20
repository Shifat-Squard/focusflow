/**
 * Expo config plugin: withFloatingTimer
 *
 * Wires the native floating-timer overlay into an Expo prebuild project:
 * - Android:
 *   1. Copies Kotlin overlay source files and XML resources from `native/android/`
 *      into the generated `android/app/src/main/` directory so `expo prebuild --clean`
 *      never deletes them.
 *   2. Declares `FloatingTimerService` (with `specialUse` FGS type) in AndroidManifest.xml.
 *   3. Imports and registers `FloatingTimerPackage` in MainApplication.kt.
 * - iOS:
 *   Background modes are declared in app.json; Swift PiP files in `ios/FocusFlow/`
 *   can be attached to the Xcode target when building on macOS.
 */
const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
  AndroidConfig,
} = require('@expo/config-plugins');

function copyDirRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function withAndroidOverlayFiles(config) {
  return withDangerousMod(config, [
    'android',
    (config) => {
      const projectRoot = config.modRequest.projectRoot;
      const platformRoot = config.modRequest.platformProjectRoot;
      const srcRoot = path.join(projectRoot, 'native', 'android');
      const targetMain = path.join(platformRoot, 'app', 'src', 'main');

      copyDirRecursive(path.join(srcRoot, 'java'), path.join(targetMain, 'java'));
      copyDirRecursive(path.join(srcRoot, 'res'), path.join(targetMain, 'res'));

      return config;
    },
  ]);
}

function addOverlayServiceToManifest(androidManifest) {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(androidManifest);
  const services = app.service ?? (app.service = []);

  const name = 'com.focusflow.overlay.FloatingTimerService';
  const exists = services.some((s) => s.$?.['android:name'] === name);
  if (!exists) {
    services.push({
      $: {
        'android:name': name,
        'android:enabled': 'true',
        'android:exported': 'false',
        'android:foregroundServiceType': 'specialUse',
      },
      property: [
        {
          $: {
            'android:name': 'android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE',
            'android:value': 'floating_productivity_timer_overlay',
          },
        },
      ],
    });
  }
  return androidManifest;
}

function withAndroidOverlayManifest(config) {
  return withAndroidManifest(config, (config) => {
    config.modResults = addOverlayServiceToManifest(config.modResults);
    return config;
  });
}

function addPackageToMainApplication(config) {
  return withMainApplication(config, (config) => {
    let contents = config.modResults.contents;

    if (contents.includes('FloatingTimerPackage')) {
      return config;
    }

    if (contents.includes('class MainApplication')) {
      // Inject import immediately after the package declaration for template stability.
      if (!contents.includes('import com.focusflow.overlay.FloatingTimerPackage')) {
        if (/^package\s+[\w.]+/m.test(contents)) {
          contents = contents.replace(
            /^package\s+[\w.]+/m,
            (line) => `${line}\n\nimport com.focusflow.overlay.FloatingTimerPackage`,
          );
        } else {
          contents = `import com.focusflow.overlay.FloatingTimerPackage\n${contents}`;
        }
      }

      // Register inside Expo's Kotlin PackageList block.
      if (/PackageList\(this\)\.packages\.apply\s*\{/.test(contents)) {
        contents = contents.replace(
          /PackageList\(this\)\.packages\.apply\s*\{/,
          `PackageList(this).packages.apply {\n              add(FloatingTimerPackage())`,
        );
      } else if (/val packages = PackageList\(this\)\.packages/.test(contents)) {
        contents = contents.replace(
          /val packages = PackageList\(this\)\.packages/,
          `val packages = PackageList(this).packages\n            packages.add(FloatingTimerPackage())`,
        );
      }

      config.modResults.contents = contents;
    }

    return config;
  });
}

module.exports = function withFloatingTimer(config) {
  config = withAndroidOverlayFiles(config);
  config = withAndroidOverlayManifest(config);
  config = addPackageToMainApplication(config);
  return config;
};
