"""Verify the packaged BOOX Preview itself. Does not install or run an APK."""
import argparse
import json
import re
import runpy
import shutil
import subprocess
from pathlib import Path
from zipfile import ZipFile


def command(tool, *args):
    executable = shutil.which(tool)
    if not executable:
        raise SystemExit(f'Add Android SDK Build Tools 36 to PATH: missing {tool}')
    return subprocess.check_output([executable, *map(str, args)], text=True, encoding='utf-8')


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify(apk, dist, legacy=False):
    # Reuse the PWA parity test: CRC, stale assets, workers, OCR, DjVu and Back.
    runpy.run_path(str(Path(__file__).with_name('pwa-android.py')))['verify'](apk, dist)
    version, code, suffix = ('1.1.1', 3, '111') if legacy else ('1.2.1', 5, '121')
    package = f'app.universalreader.reader.preview{suffix}'
    badging = command('aapt', 'dump', 'badging', apk)
    for field in (f"package: name='{package}'", f"versionCode='{code}'", f"versionName='{version}-preview'",
                  "sdkVersion:'24'", "targetSdkVersion:'36'", "compileSdkVersion='36'",
                  f"application-label:'Universal Reader {version} Preview'",
                  "launchable-activity: name='app.universalreader.reader.MainActivity'"):
        require(field in badging, f'Missing APK field: {field}')
    # Check the merged permissions (including libraries), not merely app/src.
    grants = command('aapt', 'dump', 'permissions', apk)
    used = set(re.findall(r"uses-permission[^:]*: name='([^']+)'", grants))
    allowed = {'android.permission.INTERNET',
               f'{package}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'}
    required = {'android.permission.INTERNET'}
    if not legacy:
        required.add('android.permission.VIBRATE')
    allowed.update(required)
    require(required <= used <= allowed, f'Unexpected permissions: {used}')
    print(f'{package} · {version}-preview ({code}), minSDK 24, target/compile 36. Permissions:', ', '.join(sorted(used)))

    with ZipFile(apk) as archive:
        config = json.loads(archive.read('assets/capacitor.config.json'))
        require(config['appId'] == 'app.universalreader.reader' and
                config['server']['androidScheme'] == 'https' and not config['server'].get('url') and
                config['server']['cleartext'] is False and config['loggingBehavior'] == 'none' and
                config['android']['allowMixedContent'] is False and
                config['android']['webContentsDebuggingEnabled'] is False,
                'Unsafe Capacitor configuration')
        expected = {b'Lapp/universalreader/reader/' + name + b';' for name in
                    (b'ReaderImportPlugin', b'ImportStream', b'ReaderBackupPlugin', b'MainActivity')}
        if not legacy:
            expected.update({b'Lapp/universalreader/reader/ReaderPageKeysPlugin;',
                             b'Lapp/universalreader/reader/PageKeyRouter;'})
        for name in archive.namelist():
            require(not name.lower().endswith(('.keystore', '.jks', '.p12', '.pfx', '.key')),
                    'Unexpected key material in APK')
            if re.fullmatch(r'classes[0-9]*\.dex', name):
                dex = archive.read(name)
                expected = {item for item in expected if item not in dex}
        require(not expected, f'Native descriptors missing from DEX: {expected}')

    report = command('apksigner', 'verify', '--verbose', '--print-certs', apk)
    require('Verified using v2 scheme (APK Signature Scheme v2): true' in report,
            'Missing APK v2 signature')
    certificates = re.findall(r'^Signer #\d+ certificate SHA-256 digest: ([a-f0-9]{64})$',
                              report, re.MULTILINE)
    require(len(certificates) == 1, 'Expected a single debug certificate')
    command('zipalign', '-c', '-P', '16', '4', apk)
    print('Native descriptors, local-only Capacitor config, APK v2 signature, zipalign OK.')
    print('Signer certificate SHA-256:', certificates[0])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('apk', type=Path, nargs='?', default=Path('android/app/build/outputs/apk/debug/app-debug.apk'))
    parser.add_argument('--dist', type=Path, default=Path('dist'))
    parser.add_argument('--legacy-111', action='store_true', help='Audit the archived V1.1.1 APK')
    options = parser.parse_args()
    verify(options.apk, options.dist, options.legacy_111)
