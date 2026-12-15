"""Build a self-contained source distribution without runtime or account data."""
from pathlib import Path
import json
import os
import re
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
manifest = json.loads((root / 'package.json').read_text(encoding='utf-8'))
output = root / 'public/report-computer.zip'
files = {}
pending = ['scripts/local-browser.mjs']
# Only static, relative module dependencies of the local entry point. Do not
# walk .data, a user's installed copy, or dynamically selected modules.
module = re.compile(r"""(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)['"](\.[^'"\s]+)['"]""")
while pending:
    name = pending.pop()
    if name in files:
        continue
    path = root / name
    assert path.suffix in ('.js', '.mjs') and path.resolve().is_relative_to(root)
    files[name] = path.read_bytes()
    for target in module.findall(files[name].decode('utf-8')):
        # Keep the import name for shared client code linked under two paths.
        pending.append(Path(os.path.normpath(path.parent / target)).relative_to(root).as_posix())

for name in ['config/browser-policy.agent-browser.json', 'config/fonts/fonts.conf',
             'config/fonts/WorkbenchHanSC-Regular.otf', 'config/fonts/OFL.txt']:
    files[name] = (root / name).read_bytes()
for name in ['启动本机浏览器.command', '启动本机浏览器.cmd', '先看这里.txt']:
    data = (root / 'scripts/report-computer' / name).read_bytes()
    if name.endswith('.cmd'):
        data = data.replace(b'\r\n', b'\n').replace(b'\n', b'\r\n')
    files[name] = data
files['package.json'] = (json.dumps({
    'name': 'muyaju-report-computer', 'version': manifest['version'],
    'type': 'module', 'private': True, 'engines': manifest['engines'],
    'scripts': {'browser:local': manifest['scripts']['browser:local']}
}, indent=2) + '\n').encode()

with ZipFile(output, 'w', ZIP_DEFLATED) as archive:
    for name, data in sorted(files.items()):
        info = ZipInfo('report-computer/' + name, (2026, 12, 15, 0, 0, 0))
        info.create_system = 3
        info.external_attr = (0o100755 if name.endswith('.command') else 0o100644) << 16
        archive.writestr(info, data, ZIP_DEFLATED)
print(f'Created {output.name} with {len(files)} files. Local setup uses the installed Chrome when available.')
