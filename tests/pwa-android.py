"""Check every release web asset against a locally built Universal Reader APK."""
from hashlib import sha256
from pathlib import Path
import argparse
import json
from zipfile import ZipFile


def verify(apk: Path, dist: Path) -> None:
    paths = sorted(p for p in dist.rglob('*') if p.is_file())
    required = [
        'index.html', 'ur-pdf/ocr/worker.min.js', 'ur-pdf/ocr/tesseract-core-lstm.wasm.js',
        'ur-pdf/djvu/LICENSE', 'ur-pdf/djvu/THIRD_PARTY_NOTICES',
        *(f'ur-pdf/ocr/{lang}.traineddata' for lang in ('eng', 'rus', 'tur', 'ara')),
    ]
    missing = [key for key in required if not (dist / key).is_file() or not (dist / key).stat().st_size]
    if missing:
        raise ValueError(f'Run npm run android:sync. Missing or empty production assets: {missing}')
    # Vite hashes and emits the two decoder variants in assets/.
    decoders = [p.read_bytes() for p in dist.glob('assets/djvu_rs_bg-*.wasm')]
    if len(set(decoders)) != 2 or not all(data.startswith(b'\x00asm') for data in decoders):
        raise ValueError('Missing or invalid DjVu WebAssembly decoder variants')
    with ZipFile(apk) as package:
        corrupt = package.testzip()
        if corrupt:
            raise ValueError(f'CRC error: {corrupt}')
        if len(package.namelist()) != len(set(package.namelist())):
            raise ValueError('Duplicate APK entry')
        plugins = json.loads(package.read('assets/capacitor.plugins.json'))
        if not any(plugin.get('pkg') == '@capacitor/app' and
                   plugin.get('classpath') == 'com.capacitorjs.plugins.app.AppPlugin'
                   for plugin in plugins):
            raise ValueError('Missing native Capacitor App plugin. Run npm run android:sync.')
        for p in paths:
            key = 'assets/public/' + p.relative_to(dist).as_posix()
            if package.read(key) != p.read_bytes():
                raise ValueError(f'Asset mismatch: {key}')
        allowed = {'assets/public/' + p.relative_to(dist).as_posix() for p in paths}
        ignored = {'assets/public/cordova.js', 'assets/public/cordova_plugins.js'}
        extras = [k for k in package.namelist() if k.startswith('assets/public/') and
                  k not in allowed and k not in ignored and not k.endswith('/')]
        if extras:
            raise ValueError('Stale assets: ' + ', '.join(extras))
    print(f'APK CRC OK; {len(paths)}/{len(paths)} files byte-identical. APK SHA-256: {sha256(apk.read_bytes()).hexdigest()}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('apk', type=Path, nargs='?', default=Path('android/app/build/outputs/apk/debug/app-debug.apk'))
    parser.add_argument('--dist', type=Path, default=Path('dist'))
    options = parser.parse_args()
    verify(options.apk, options.dist)
