from pathlib import Path
from hashlib import sha256
import json
from zipfile import ZipFile, ZIP_DEFLATED
root=Path(__file__).resolve().parents[1]
version=json.loads((root/'package.json').read_text())['version']
output=root/f'deliverables/ai-platform-{version}.zip'
connector_version=json.loads((root/'browser-connector/manifest.json').read_text())['version']
connector=root/f'deliverables/chrome-connector-{connector_version}.zip'
archive=root/'public/cloud-browser.zip'
with ZipFile(archive) as bundle:
    for name in ('manifest.json','report-reader.js','report-explore.js','report-tabs.js'):
        if bundle.read(name)!=(root/'browser-connector'/name).read_bytes():
            raise SystemExit('Rebuild the Chrome connector with npm run pack:browser before packaging.')
with ZipFile(root/'public/report-computer.zip') as helper:
    if json.loads(helper.read('report-computer/package.json'))['version']!=version:
        raise SystemExit('Rebuild the local browser helper with npm run pack:computer before packaging.')
files=[root/x for x in ['package.json','render.yaml','README.md','PROJECT_CONTEXT.md','.env.example','.gitignore','start-platform.sh','start-platform.cmd']]
private={'__pycache__','.data','.agent-browser-tools','.browser-profile','browser-sessions','.agent-browser-enabled',
         '.env','.git','node_modules','runtime-backups','upgrade-backups','report-backups','test-results'}
for folder in ['src','public','test','scripts','docs','design-system','browser-connector']:
    for p in (root/folder).rglob('*'):
        if private.intersection(p.relative_to(root).parts) or p.name.startswith('.env.') or not p.is_file():
            continue
        # The connector shares JavaScript with public/. Only follow links to
        # an already included file. The archive must also run without symlinks.
        if not p.is_symlink() or p.resolve() in files:
            files.append(p)
files.extend((root/'config').glob('browser-policy*.example.json'))
files.append(root/'config/browser-policy.agent-browser.json')
# The shared planner reads this server policy at module load. Bundle just the
# public, data-free libraries used by its offline regression tests.
files.append(root/'config/outcome-spaces.js')
files.extend(root/'sofia-production/studio'/name for name in ('creative.js','registry.js','shot-library.js'))
files.extend((root/'specs/016-autonomous-supervisor').glob('*.md'))
files.extend(root/'config/fonts'/name for name in ('fonts.conf','WorkbenchHanSC-Regular.otf','OFL.txt'))
files.append(root/'deliverables/历史交互原型_V1.html')
files.append(root/'deliverables/muyaju-selection-demo.html')
files.append(root/'deliverables/电商数字员工通用知识包_V0.14.md')
files.extend((root/'deliverables/知识库入门包_V0.14').glob('*.md'))
files.extend((root/'deliverables/企业知识资料_V0.16').glob('*.md'))
with ZipFile(output,'w',ZIP_DEFLATED) as z:
    z.write(root/'deliverables/ai-platform-preview.html','AI数字员工协作工作台/先打开预览.html')
    for p in sorted(set(files)):
        z.write(p,'AI数字员工协作工作台/'+str(p.relative_to(root)))
connector.write_bytes(archive.read_bytes())
checksum=root/f'deliverables/SHA256SUMS-{version}.txt'
checksum.write_text(''.join(f'{sha256(p.read_bytes()).hexdigest()}  {p.name}\n' for p in (output,connector)),encoding='utf-8')
print(f'Created {output.name}, {connector.name} and {checksum.name}.')
