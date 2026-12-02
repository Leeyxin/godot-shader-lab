"""Fetch the pinned official engine and only the required Web export template."""
import io
import os
from pathlib import Path
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / '.tools'
VERSION = '4.5.1-stable'
BASE = f'https://github.com/godotengine/godot-builds/releases/download/{VERSION}/Godot_v{VERSION}'

class RemoteZip(io.RawIOBase):
    def __init__(self, url):
        response = urllib.request.urlopen(urllib.request.Request(url, method='HEAD'))
        self.url = response.url
        self.length = int(response.headers['Content-Length'])
        self.pos = 0
    def seekable(self): return True
    def seek(self, offset, whence=0):
        self.pos = offset if whence == 0 else (self.pos if whence == 1 else self.length) + offset
        return self.pos
    def tell(self): return self.pos
    def read(self, size=-1):
        size = min(size if size >= 0 else self.length, self.length-self.pos)
        if size <= 0: return b''
        def fetch_range(bounds):
            start, end = bounds
            req = urllib.request.Request(self.url, headers={'Range': f'bytes={start}-{end}'})
            with urllib.request.urlopen(req, timeout=120) as response:
                if response.status != 206:
                    raise RuntimeError('Server must support byte ranges; refusing full template download.')
                return response.read()
        chunks = [(start, min(start + 1048576, self.pos + size) - 1)
                  for start in range(self.pos, self.pos + size, 1048576)]
        with ThreadPoolExecutor(max_workers=12) as pool:
            data = b''.join(pool.map(fetch_range, chunks))
        self.pos += len(data)
        return data

TOOLS.mkdir(exist_ok=True)
binary = TOOLS / f'Godot_v{VERSION}_linux.x86_64'
if not binary.exists():
    print('Downloading Godot editor...', flush=True)
    data = urllib.request.urlopen(BASE + '_linux.x86_64.zip').read()
    zipfile.ZipFile(io.BytesIO(data)).extractall(TOOLS)
binary.chmod(0o755)
template = TOOLS / 'web_nothreads_release.zip'
if not template.exists():
    print('Downloading single-threaded Web template...', flush=True)
    with zipfile.ZipFile(RemoteZip(BASE + '_export_templates.tpz')) as archive:
        name = next(n for n in archive.namelist() if n.endswith('/web_nothreads_release.zip'))
        template.write_bytes(archive.read(name))
print('Godot 4.5.1 and Web template ready.', flush=True)
