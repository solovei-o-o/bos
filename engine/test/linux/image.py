"""Build a disposable arm64 initramfs in a private test directory on macOS.
Requires the exact Linux kernel and vendor rootfs blobs shown below. No
third-party tar member is extracted to the host. No production data is read.
"""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import stat
import subprocess

os.umask(0o077)
here = Path(__file__).resolve().parent
release = Path('../release')
def match(file, expected):
    data = Path(file).read_bytes()
    assert hashlib.sha256(data).hexdigest() == expected, str(file)
    return data

index = '115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8'
match('linux.bin', '0c57da85c644612106cba32d3528151c73b752ad72eb0f20b898f677406e5e65')
busybox = match('bb-linux', '7d93682be37cf6ed46699f6fff546b80bf133cf8ec342c2d04bc23387f78bc34')
root = json.loads(match(index + '.json', index))
digest = next(m['digest'] for m in root['manifests']
              if m['platform']['architecture'] == 'arm64' and m['platform']['os'] == 'linux')[7:]
manifest = json.loads(match(digest + '.json', digest))

entries = {}
def add(name, data=b'', perm=0o755, uid=0, gid=None, kind=stat.S_IFREG):
    name = str(PurePosixPath(name))
    assert not name.startswith('/') and '..' not in PurePosixPath(name).parts
    if name == '.':
        return
    for parent in reversed(PurePosixPath(name).parents):
        if str(parent) != '.' and str(parent) not in entries:
            add(str(parent), kind=stat.S_IFDIR)
        if str(parent) != '.':
            assert stat.S_ISDIR(entries[str(parent)][0]), parent
    entries[name] = (kind | perm, uid, uid if gid is None else gid, data)

import tarfile
def ingest(file, package=False):
    with tarfile.open(file, 'r|gz') as archive:
        for entry in archive:
            p = PurePosixPath(entry.name)
            assert not p.is_absolute() and '..' not in p.parts and not p.name.startswith('.wh.')
            if package:
                assert p.parts[0] == 'Workspace-bOS-7.7.7'
                p = PurePosixPath('opt/bos', *p.parts[1:])
            kind, data = stat.S_IFREG, b''
            if entry.isdir():
                kind = stat.S_IFDIR
            elif entry.isfile():
                data = archive.extractfile(entry).read()
            elif entry.issym():
                assert not package
                kind, data = stat.S_IFLNK, entry.linkname.encode()
            elif entry.islnk():
                assert not package
                data = entries[entry.linkname][-1]
            else:
                raise ValueError('Unknown archive entry ' + str(p))
            add(str(p), data, entry.mode & 0o1777, entry.uid, entry.gid, kind)

for item in manifest['layers']:
    h = item['digest'][7:]
    match(h + '.tar.gz', h)
    ingest(h + '.tar.gz')

archive = release / 'Workspace-bOS-7.7.7-server.tar.gz'
match(archive, (release / 'server.sha256').read_text().split()[0])
pin = (release / 'release-key.sha256').read_text().strip()
assert len(pin) == 64 and len(bytes.fromhex(pin)) == 32
ingest(archive, True)

for directory in ('dev', 'proc', 'sys', 'run', 'tmp'):
    add(directory, perm=0o1777 if directory == 'tmp' else 0o755, kind=stat.S_IFDIR)
for directory in ('run/secrets', 'srv/bos', 'backup'):
    add(directory, perm=0o700, uid=1000, kind=stat.S_IFDIR)
add('busybox', busybox)
add('check.mjs', (here / 'check.mjs').read_bytes(), 0o644)
key = subprocess.check_output(['openssl', 'ecparam', '-name', 'prime256v1', '-genkey', '-noout'])
cert = subprocess.check_output(['openssl','req','-new','-x509','-key','/dev/stdin',
    '-subj','/CN=team.example.test','-sha256','-days','1','-addext','subjectAltName=DNS:team.example.test',
    '-addext','basicConstraints=critical,CA:FALSE','-addext','extendedKeyUsage=serverAuth'], input=key)
for file, data in {'bos_tls_key':key, 'bos_tls_cert':cert, 'bos_master':os.urandom(32),
                   'bos_recovery':os.urandom(32), 'bos_new':os.urandom(32)}.items():
    add('run/secrets/' + file, data, 0o400, 1000)
add('init', ('''#!/busybox sh
/busybox mount -t devtmpfs devtmpfs /dev
/busybox mount -t proc proc /proc
/busybox mount -t sysfs sysfs /sys
if [ -e /dev/hvc0 ]; then exec >/dev/hvc0 2>&1; fi
export PATH=/usr/local/bin:/usr/bin:/bin:/sbin:/usr/sbin
/busybox ip link set lo up
/busybox uname -sm
/busybox date -u
export NODE_ENV=production HOME=/home/node
export BOS_ORIGIN=https://team.example.test BOS_TLS_CERT_FILE=/run/secrets/bos_tls_cert
export BOS_TLS_KEY_FILE=/run/secrets/bos_tls_key BOS_MASTER_FILE=/run/secrets/bos_master
export BOS_DATA_DIR=/srv/bos/company BOS_BIND=0.0.0.0 BOS_PORT=8443
export BOS_RECOVERY_FILE=/run/secrets/bos_recovery
export BOS_RELEASE_PIN=''' + pin + '''
cd /opt/bos
ulimit -c 0
if /usr/bin/setpriv --reuid 1000 --regid 1000 --clear-groups --no-new-privs node /check.mjs; then
  echo 'BOS LINUX PASS'
else
  echo 'BOS LINUX FAIL'
fi
/busybox poweroff -f
''').encode())

# SVR4 ASCII newc, the in-memory filesystem is discarded at poweroff.
with open('release.initrd', 'xb') as stream:
    def pad(size=4):
        stream.write(bytes((-stream.tell()) % size))
    def emit(n, name, mode, uid, gid, data):
        path = name.encode() + b'\0'
        fields = (n, mode, uid, gid, 1, 0, len(data), 0, 0, 0, 0, len(path), 0)
        stream.write(b'070701' + ''.join('%08x' % f for f in fields).encode())
        stream.write(path)
        pad()
        stream.write(data)
        pad()
    for n, path in enumerate(sorted(entries, key=lambda p: (p.count('/'), p)), 1):
        emit(n, path, *entries[path])
    emit(len(entries)+1, 'TRAILER!!!', 0, 0, 0, b'')
    pad(512)
    print('Prepared',len(entries),'guest files,',stream.tell(),'bytes')
