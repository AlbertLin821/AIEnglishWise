import json
import os
from pathlib import Path
import re
import sys
from urllib.parse import urlparse

root = Path(__file__).resolve().parents[2]
origin = sys.argv[1].rstrip('/')
url = urlparse(origin)
if url.scheme != 'https' or not url.hostname or not url.hostname.endswith('.trycloudflare.com') or url.path:
    raise ValueError('Expected the HTTPS hostname returned by this deployment tunnel')
for target in [root / '.env', root / 'deploy/hpserver/.env']:
    source = target.read_text(encoding='utf-8')
    source = re.sub(r'^PUBLIC_ORIGIN=.*\n?', '', source, flags=re.M)
    target.write_text(source.rstrip() + '\nPUBLIC_ORIGIN=' + origin + '\n', encoding='utf-8')
    os.chmod(target, 0o600)
review = root / 'review/index.html'
html = review.read_text(encoding='utf-8')
start = html.index('const screens=') + len('const screens=')
end = html.index(';\n', start)
screens = json.loads(html[start:end])
for screen in screens:
    screen['beforeImages'] = {}
    for field in ['url', 'liveUrl']:
        value = screen.get(field, '')
        parsed = urlparse(value)
        if parsed.hostname in ['127.0.0.1', 'localhost'] or (parsed.hostname or '').endswith('.trycloudflare.com'):
            screen[field] = origin + parsed.path + ('?' + parsed.query if parsed.query else '')
data = json.dumps(screens, ensure_ascii=False).replace('<', '\\u003c')
review.write_text(html[:start] + data + html[end:], encoding='utf-8')
(root / 'review/catalog.json').write_text(json.dumps(screens, ensure_ascii=False), encoding='utf-8')
(root / 'public-origin.txt').write_text(origin + '\n', encoding='utf-8')
print('Configured public origin and review links:', origin)
