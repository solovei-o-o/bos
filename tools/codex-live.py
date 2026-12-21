"""One-way status adapter for bOS. No prompts, commands or results.

Each Codex thread registers itself via a private Unix socket. Only the
owner can subscribe through the private office. The office cannot register
a path or execute any local action. No transcript is sent or copied.
"""
import datetime
import fcntl
import hashlib
import http.client
import json
import mmap
import os
from pathlib import Path
import re
import ssl
import socket
import socketserver
import stat
import subprocess
import sys
import threading
import time
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
FOLDER = Path.home() / '.codex' / 'sessions'
UUID = re.compile(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}')
KEY = re.compile(r'[a-f0-9]{32}')
# Only read event headers from *new* records. Never deserialize payloads.
HEADER = re.compile(rb'^\{"timestamp":"([0-9TZ:.\-]{20,30})",(?:\"ordinal\":\d{1,20},)?"type":"(event_msg|response_item)","payload":\{"type":"([a-z_]{1,48})"')
STAGES = {
    b'event_msg': {
        b'task_started':'thinking', b'turn_started':'thinking', b'user_message':'thinking',
        b'exec_command_begin':'acting', b'mcp_tool_call_begin':'acting', b'patch_apply_begin':'acting',
        b'exec_command_end':'checking', b'mcp_tool_call_end':'checking', b'patch_apply_end':'checking',
        b'exec_approval_request':'waiting', b'apply_patch_approval_request':'waiting',
        b'task_complete':'finished', b'turn_complete':'finished', b'turn_aborted':'stopped',
    },
    b'response_item': {
        b'function_call':'acting', b'custom_tool_call':'acting', b'web_search_call':'acting',
        b'function_call_output':'checking', b'custom_tool_call_output':'checking',
        b'reasoning':'thinking',
    },
}

def now():
    return int(time.time()*1000)

def session_file(sid, folder):
    if not UUID.fullmatch(sid):
        raise ValueError()
    # Codex IDs carry the thread creation time. Allow a local date boundary.
    stamp = datetime.datetime.utcfromtimestamp(int(sid.replace('-','')[:12],16)/1000)
    for delta in (0,-1,1):
        parent = folder/(stamp+datetime.timedelta(days=delta)).strftime('%Y/%m/%d')
        for path in parent.glob('rollout-*-'+sid+'.jsonl'):
            info = path.lstat()
            if stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and path.resolve()==path:
                return path
    raise FileNotFoundError()

class Feed:
    def __init__(self, path):
        self.path = path
        self.lock = threading.Lock()
        with path.open('rb') as f:
            s = os.fstat(f.fileno())
            self.position, self.file = s.st_size, (s.st_dev, s.st_ino)
            self.partial = self.position and os.pread(f.fileno(),1,self.position-1)!=b'\n'
        self.last = {'phase':'ready', 'at':now()}
        self.seen = time.monotonic()

    def read(self, after=None):
        with self.lock:
            self.seen = time.monotonic()
            fd = os.open(self.path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
            try:
                s = os.fstat(fd)
                if self.file!=(s.st_dev,s.st_ino) or s.st_size < self.position:
                    raise OSError()
                if self.position==s.st_size:
                    return self.last
                # A large binary/image result need not be copied or decoded.
                start = max(self.position, s.st_size-2*1024*1024)
                cut = start - start % mmap.ALLOCATIONGRANULARITY
                started = None
                with mmap.mmap(fd,s.st_size-cut,access=mmap.ACCESS_READ,offset=cut) as buf:
                    pos = start-cut
                    if start!=self.position:
                        self.partial = start>0 and os.pread(fd,1,start-1)!=b'\n'
                    while pos<len(buf):
                        end = buf.find(b'\n',pos)
                        if end<0:
                            break
                        if not self.partial:
                            header = HEADER.match(buf[pos:min(pos+160,end)])
                            if header:
                                ts,kind,tag = header.groups()
                                phase = STAGES[kind].get(tag)
                                if phase:
                                    try:
                                        at = int(datetime.datetime.fromisoformat(ts.decode('ascii').replace('Z','+00:00')).timestamp()*1000)
                                    except ValueError:
                                        at = 0
                                    if self.last['at']-1000<=at<=now()+5000:
                                        self.last = {'phase':phase,'at':at}
                                        if phase!='checking':
                                            started = self.last if phase=='acting' else None
                        self.partial = False
                        pos = end+1
                    self.position = cut+pos
                # A fast tool can start and return within a single poll.
                # Show one original start before the corresponding return.
                # Keep the latest state for the next poll and never queue
                # frames behind a permission request, stop or completion.
                if (after is not None and started and self.last['phase']=='checking'
                        and after<started['at']<self.last['at']
                        and now()-started['at']<1000):
                    return started
                return self.last
            finally:
                os.close(fd)

def channel(sid):
    return hashlib.sha256(('bos-local-v1/'+sid).encode()).hexdigest()[:32]

class Registry:
    def __init__(self, origin, folder=FOLDER):
        self.origin, self.folder = origin, folder
        self.feeds, self.lock = {},threading.Lock()
        self.seen = time.monotonic()
        self.wake = threading.Event()
        self.opening = None

    def register(self, sid):
        path = session_file(sid,self.folder)
        key = channel(sid)
        with self.lock:
            self.seen = time.monotonic()
            if key not in self.feeds or self.feeds[key].path!=path:
                if len(self.feeds)>=128:
                    del self.feeds[min(self.feeds,key=lambda k:self.feeds[k].seen)]
                self.feeds[key] = Feed(path)
            self.opening = key
            self.wake.set()
            return key

    def get(self, key, after=None):
        with self.lock:
            f = self.feeds.get(key)
            if not f:
                return None
            self.seen = time.monotonic()
        return f.read(after)

class Publisher:
    """Sign tiny, fixed-schema updates. No inbound TCP server, no redirects."""
    def __init__(self, host):
        self.host = host
        self.tls = ssl.create_default_context()
        self.conn = None

    def send(self, events):
        timestamp = now()
        body = json.dumps({'at':timestamp,'events':events},separators=(',',':')).encode()
        sig = subprocess.check_output([str(ROOT/'status-key'),'sign'],input=body,
              timeout=4,stderr=subprocess.DEVNULL).decode('ascii').strip()
        if not self.conn:
            self.conn = http.client.HTTPSConnection(self.host,timeout=6,context=self.tls)
        try:
            self.conn.request('POST','/v1/codex',body,{'Content-Type':'application/json',
                      'User-Agent':'bOS-Live/1','X-bOS-Signature':sig})
            r = self.conn.getresponse()
            raw = r.read(4097)
            if r.status!=200 or len(raw)>4096:
                raise ValueError()
            value = json.loads(raw)
            watch = value.get('watch') if isinstance(value,dict) else None
            if (not isinstance(watch,list) or len(watch)>32 or
                not all(isinstance(k,str) and KEY.fullmatch(k) for k in watch)):
                raise ValueError()
            return set(watch)
        except Exception:
            self.conn.close()
            self.conn = None
            raise

def pending(reg, watch, sent):
    rows = []
    for key in watch:
        try:
            stamp = now()
            status = reg.get(key,after=sent.get(key,0))
        except (ValueError,OSError):
            continue
        if not status:
            continue
        last = sent.get(key,0)
        if status['at']>last and stamp-120000<=status['at']<=stamp+5000:
            rows.append([key,status['phase'],status['at']])
        elif status['at']<stamp-120000 and stamp-last>=90000:
            # A tab can return after its short subscription expired. Confirm
            # this Mac is available without replaying an obsolete action.
            rows.append([key,'ready',stamp])
    return rows

def pump(reg, publisher):
    watch, sent = set(),{}
    backoff, next_check = 1,0
    opening_until = 0
    while True:
        if reg.wake.is_set():
            reg.wake.clear()
            next_check,backoff = 0,1
            opening_until = time.monotonic()+12
        rows = pending(reg,watch,sent)
        if rows or time.monotonic()>=next_check:
            try:
                subscribed = publisher.send(rows)
                with reg.lock:
                    watch = subscribed.intersection(reg.feeds)
                    awaiting = reg.opening not in watch and time.monotonic()<opening_until
                sent.update({k:at for k,phase,at in rows if k in watch})
                sent = {k:v for k,v in sent.items() if k in watch}
                if awaiting:
                    # The desktop opens the panel *after* registration, even
                    # when a different thread is already on screen.
                    next_check = time.monotonic()+1
                elif watch:
                    backoff = 1
                    next_check = time.monotonic()+7
                else:
                    next_check = time.monotonic()+backoff
                    backoff = min(backoff*1.6,20)
            except Exception:
                watch,sent = set(),{}
                next_check = time.monotonic()+backoff
                backoff = min(backoff*2,30)
        delay = .34 if watch else max(.1,next_check-time.monotonic())
        reg.wake.wait(delay)

class Control(socketserver.StreamRequestHandler):
    def handle(self):
        self.request.settimeout(1)
        try:
            sid = self.rfile.readline(42).decode('ascii').strip()
            key = self.server.registry.register(sid)
            self.wfile.write(key.encode())
        except (OSError,ValueError,OverflowError):
            pass

def serve(origin):
    sock = ROOT/'link.sock'
    with (ROOT/'live.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        reg = Registry(origin)
        sock.unlink(missing_ok=True)
        host = (ROOT/'worker.txt').read_text().strip()
        if not re.fullmatch(r'[a-z0-9-]+[.][a-z0-9-]+[.]workers[.]dev',host):
            raise ValueError()
        with socketserver.UnixStreamServer(str(sock),Control) as local:
            local.registry = reg
            threading.Thread(target=pump,args=(reg,Publisher(host)),daemon=True).start()
            local.timeout = 10
            try:
                while time.monotonic()-reg.seen<3600:
                    local.handle_request()
            finally:
                sock.unlink(missing_ok=True)

def attach(origin,sid):
    if not UUID.fullmatch(sid):
        raise ValueError()
    for i in range(24):
        try:
            with socket.socket(socket.AF_UNIX) as s:
                s.settimeout(1.0)
                s.connect(str(ROOT/'link.sock'))
                s.sendall((sid+'\n').encode())
                key = s.makefile('rb').read(32).decode()
                if key==channel(sid):
                    return origin+'/crm?view=plan&companion=codex#bos-live='+key
        except (ConnectionRefusedError,FileNotFoundError):
            if i==0:
                subprocess.Popen([sys.executable,'-I',str(Path(__file__).resolve()),'serve'],
                    stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
                    start_new_session=True,cwd=ROOT,env={'HOME':str(Path.home()),'PATH':'/usr/bin:/bin'})
        time.sleep(.09)
    raise RuntimeError()

if __name__=='__main__':
    os.umask(0o077)
    try:
        if ROOT.stat().st_uid!=os.getuid() or ROOT.stat().st_mode&0o077:
            raise PermissionError()
        origin = (ROOT/'origin.txt').read_text().strip()
        if not re.fullmatch(r'https://[a-z0-9.-]+',origin) or not urlsplit(origin).hostname:
            raise ValueError()
        if sys.argv[1:]==['serve']:
            serve(origin)
        elif sys.argv[1:]==['open']:
            print(attach(origin,os.environ.get('CODEX_THREAD_ID','')))
        else:
            raise ValueError()
    except Exception:
        sys.exit('bOS Live is unavailable for this local thread.')
