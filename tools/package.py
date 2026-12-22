"""Build a clean extension archive with Python's standard library."""
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
items = ['manifest.json', 'background.js', 'shared.js', 'cefr-data.js', 'bridge.js',
         'content.js', 'content.css', 'dashboard.html', 'dashboard.js', 'dashboard.css',
         'popup.html', 'popup.js', 'popup.css', 'README.md', 'CHECKLIST.md',
         'THIRD_PARTY_NOTICES.md', 'icons', 'tests', 'tools']
version = json.loads((root / 'manifest.json').read_text(encoding='utf-8'))['version']
output = root / f'LocalVocab-{version}.zip'
with ZipFile(output, 'w', ZIP_DEFLATED, compresslevel=9) as archive:
    for item in items:
        path = root / item
        files = sorted(path.rglob('*')) if path.is_dir() else [path]
        for file in files:
            if file.is_file() and '__pycache__' not in file.parts:
                archive.write(file, file.relative_to(root).as_posix())
print(f'Created {output} ({output.stat().st_size:,} bytes)')
