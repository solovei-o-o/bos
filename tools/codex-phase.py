"""One-way local phase indicator. Never read a transcript or log hook input."""
from hashlib import sha256
import json
import os
from pathlib import Path
import sys
import tempfile
import time

PHASES = dict(UserPromptSubmit='thinking', PreModelRequest='thinking', PreToolUse='acting',
              PostToolUse='checking', PermissionRequest='waiting', Stop='finished',
              SessionEnd='finished', Interrupt='stopped')

def emit(event, directory):
    phase = PHASES.get(event.get('hook_event_name'))
    session = event.get('session_id')
    if not phase or not isinstance(session, str) or not session or event.get('agent_id'):
        return
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    tag = sha256(session.encode()).hexdigest()[:12]
    path = directory / ('thread-' + tag + '.bos')
    with tempfile.NamedTemporaryFile(mode='w', dir=directory, delete=False) as out:
        json.dump({'phase':phase,'at':int(time.time()*1000)}, out)
    os.replace(out.name, path)
    return path

if __name__ == '__main__':
    try:
        # Never delay a turn or return content to the model on IO failure.
        emit(json.load(sys.stdin), Path.home() / 'Documents' / 'bOS' / 'Live')
    except Exception:
        pass
