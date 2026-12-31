"""Verify portable ownership, metadata and path inventory using Python 3."""
import sys
import tarfile
from pathlib import Path, PurePosixPath


def check(file):
    seen = set()
    with tarfile.open(file, 'r|gz') as archive:
        for record in archive:
            path = PurePosixPath(record.name)
            if (not path.parts or path.is_absolute() or '..' in path.parts or
                    record.name in seen or not (record.isdir() or record.isfile()) or
                    any(p.startswith('._') or p == '.DS_Store' for p in path.parts)):
                raise ValueError(f'Unexpected file in {file.name}')
            if (record.uid or record.gid or record.uname not in ('', 'root') or
                    record.gname not in ('', 'root') or record.mode & 0o7000 or
                    set(record.pax_headers) - {'path', 'size', 'mtime'}):
                raise ValueError(f'Host metadata in {file.name}')
            seen.add(record.name)
    if not seen:
        raise ValueError(f'Empty archive {file.name}')
    print(f'{file.name}: {len(seen)} portable entries')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit('Pass the generated .tar.gz files')
    for argument in sys.argv[1:]:
        check(Path(argument))
