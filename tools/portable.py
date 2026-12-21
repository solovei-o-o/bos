"""Mac release assembled by tools/release.mjs. The pin must come from the trusted build log."""
from pathlib import Path
import gzip, hashlib, json, os, re, shutil, subprocess, sys, tarfile, tempfile

if not __debug__ or len(sys.argv)!=3 or not re.fullmatch('[a-f0-9]{64}',sys.argv[2]):
    raise SystemExit('Use python3 tools/portable.py RELEASE_FOLDER TRUSTED_SHA256_OF_SHA256SUMS (no -O)')
os.umask(0o077)
src=Path(sys.argv[1]).resolve(strict=True)
releases=src.parent
repo=Path(__file__).resolve().parent.parent
def hashfile(path):
    digest=hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda:f.read(262144),b''):
            digest.update(block)
    return digest.hexdigest()
sums=src/'SHA256SUMS'
assert not sums.is_symlink() and hashfile(sums)==sys.argv[2], 'Untrusted release list'
index={n:d for d,n in (line.split('  ',1) for line in sums.read_text().splitlines())}
index['SHA256SUMS']=hashfile(sums)
assert 'BUILD.json' in index and 'Developer/bOS.bundle' in index
assert not (src/'BUILD.json').is_symlink() and hashfile(src/'BUILD.json')==index['BUILD.json']
meta=json.loads((src/'BUILD.json').read_bytes())
version=meta['version']
assert re.fullmatch(r'\d+[.]\d+[.]\d+',version) and meta['channel']=='local'
label='bOS-'+version
assert meta['macOS']['path'] in index
commit=meta['commit']
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=repo).decode().strip()==commit
epoch=int(subprocess.check_output(['git','show','-s','--format=%ct',commit],cwd=repo))
files=set(index.keys())
dirs={str(p) for f in index for p in Path(f).parents}
archive=releases/('bOS-'+version+'-local.tar.gz')
proof=releases/(archive.name+'.sha256')
attestation=releases/(archive.name+'.proof.json')
verifier=releases/(label+'-verify.mjs')
assert not any(os.path.lexists(p) for p in [archive,proof,attestation,verifier])
with tempfile.TemporaryDirectory(prefix='bos-roundtrip-',dir=releases) as work:
    work=Path(work)
    part=work/archive.name
    with part.open('xb') as raw,gzip.GzipFile(mode='wb',filename='',mtime=epoch,fileobj=raw,compresslevel=6) as compressed,tarfile.open(fileobj=compressed,mode='w|') as out:
        for name in sorted(dirs)+sorted(files):
            rel=Path(name)
            file=src/rel
            assert ''!=name and not rel.is_absolute() and '..' not in rel.parts and not file.is_symlink()
            assert not any(x.startswith('.') and x not in {'.agents','.app.json','.codex-plugin'} for x in rel.parts)
            info=tarfile.TarInfo((Path(label)/rel).as_posix())
            info.uid=info.gid=0
            info.mtime=epoch
            if name in dirs:
                assert file.is_dir()
                info.type=tarfile.DIRTYPE
                info.mode=0o700
                out.addfile(info)
            else:
                assert file.is_file() and hashfile(file)==index[name]
                info.size=file.stat().st_size
                info.mode=0o700 if file.stat().st_mode&0o111 else 0o600
                with file.open('rb') as f:out.addfile(info,f)
    subprocess.check_call(['/usr/bin/tar','-xzf',part.name],cwd=work)
    copy=work/label
    assert {p.relative_to(copy).as_posix() for p in copy.rglob('*') if p.is_file()}==files
    assert hashfile(copy/'SHA256SUMS')==index['SHA256SUMS']
    subprocess.check_call(['/usr/bin/shasum','-a','256','-c','SHA256SUMS'],cwd=copy,stdout=subprocess.DEVNULL)
    for folder in ('Company','Developer'):
        subprocess.check_call(['/usr/bin/shasum','-a','256','-c','SHA256SUMS'],cwd=copy/folder,stdout=subprocess.DEVNULL)
    subprocess.check_call(['/usr/bin/codesign','--verify','--deep','--strict',str(copy/'Mac/Workspace bOS.app')])
    assert meta['demo']['path']=='Mac/bOS Demo.app' and meta['demo']['data']=='synthetic'
    subprocess.check_call(['/usr/bin/codesign','--verify','--deep','--strict',str(copy/'Mac/bOS Demo.app')])
    subprocess.check_call(['/usr/bin/hdiutil','verify',str(copy/meta['macOS']['path'])],stdout=subprocess.DEVNULL)
    subprocess.check_call(['git','bundle','verify',str(copy/'Developer/bOS.bundle')],cwd=repo,stdout=subprocess.DEVNULL)
    assert subprocess.check_output(['git','bundle','list-heads',str(copy/'Developer/bOS.bundle'),'refs/heads/main'],cwd=repo).decode().strip()==commit+' refs/heads/main'
    sha=hashfile(part)
    print('Restored local release, all',len(files),'files in place',part.stat().st_size,'bytes')
    print(sha)
    checksum=work/proof.name
    with checksum.open('x') as out:out.write(sha+'  '+archive.name+'\n')
    signed=work/attestation.name
    tool=work/verifier.name
    # Inline the reviewed helpers, so the verifier never needs files from the archive.
    template=(repo/'tools/verify-kit.mjs').read_text()
    check_runtime=(repo/'engine/verify.mjs').read_text()
    marker="import {binary,fingerprint,supported} from '../engine/verify.mjs'\nexport {fingerprint,supported}"
    start,end='// Begin standalone verification helpers\n','// End standalone verification helpers\n'
    assert template.count(marker)==1 and check_runtime.count(start)==check_runtime.count(end)==1
    shared=check_runtime.split(start)[1].split(end)[0]
    assert 'import' not in shared and shared.count('export ')==3
    tool.write_text(template.replace(marker,shared))
    pin=subprocess.check_output(['node',str(repo/'tools/attest.mjs'),str(copy),str(part),str(signed),sys.argv[2]],cwd=work).decode().strip()
    assert re.fullmatch('[a-f0-9]{64}',pin)
    check=['node',str(tool),'--pin',pin,'--proof',str(signed)]
    subprocess.check_call(check+['--archive',str(part)],cwd=work)
    subprocess.check_call(check+['--folder',str(src)],cwd=work)
    for folder in ('Company','Developer','Mac','Website'):
        subprocess.check_call(check+['--folder',str(copy/folder),folder],cwd=work)
    subprocess.check_call(check+['--file',str(copy/meta['macOS']['path']),meta['macOS']['path']],cwd=work)
    subprocess.check_call(['/usr/bin/shasum','-a','256','-c',checksum.name],cwd=work)
    produced=[]
    try:
        for source,destination in [(part,archive),(checksum,proof),(signed,attestation),(tool,verifier)]:
            os.link(source,destination)
            produced.append(destination)
    except BaseException:
        for path in produced:path.unlink()
        raise
    print('ML-DSA-65 delivery pin',pin)
    print('SHA-256 verifier',hashfile(tool))
