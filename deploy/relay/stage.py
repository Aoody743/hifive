import os, tempfile, hashlib, secrets, threading, shutil, queue, re, json, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
secret=os.environ['PULL_KEY']
jobs={}
lock=threading.Lock()
events=queue.Queue(32)
root=os.environ['STATE_DIRECTORY']
import hmac
cache={}
slots=threading.BoundedSemaphore(4)
def prune(extra=0):
    for d,(fd,n,expiry) in list(cache.items()):
        if expiry<time.time() or sum(x[1] for x in cache.values())+extra>4000000000 or shutil.disk_usage(root).free<8200000000 or len(cache)>=950:
            os.close(fd)
            del cache[d]
def sweep():
    while True:
        time.sleep(30)
        with lock:prune()
threading.Thread(target=sweep,daemon=True).start()
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*args): pass
 def setup(self):
    super().setup()
    self.connection.settimeout(30)
 def reply(self,status,data=b''):
    self.send_response(status)
    self.send_header('Content-Length',str(len(data)))
    self.end_headers()
    if data: self.wfile.write(data)
 def do_PUT(self):
    ticket=self.headers.get('X-Upload-Ticket','')
    length=self.headers.get('Content-Length','')
    if self.path!='/v1/blob' or not re.fullmatch('[0-9a-f]{64}',ticket) or not re.fullmatch('[0-9]{1,8}',length): return self.reply(400)
    n=int(length)
    if not 29<=n<=52428828:return self.reply(413)
    h=hashlib.sha256(ticket.encode()).hexdigest()
    with lock:
        reserved=sum(j['n'] for j in jobs.values())+n
        if len(jobs)>=3 or reserved>4000000000 or shutil.disk_usage(root).free-reserved<8000000000 or h in jobs:return self.reply(503)
        j=jobs[h]=dict(n=n,nonce=secrets.token_hex(16),ack=queue.Queue(),ready=False)
    try:
        def ask(stage,timeout):
            events.put_nowait((h,j['nonce'],n,stage))
            try:return j['ack'].get(timeout=timeout)==stage
            except queue.Empty:return False
        if not ask('check',5):return self.reply(403)
        with tempfile.TemporaryFile(dir=root) as f:
            start=time.monotonic()
            digest=hashlib.sha256()
            while f.tell()<n:
                chunk=self.rfile.read(min(131072,n-f.tell()))
                if not chunk or time.monotonic()-start>110 or shutil.disk_usage(root).free<8000000000+len(chunk):return self.reply(503)
                digest.update(chunk)
                f.write(chunk)
            f.flush()
            f.seek(0)
            j.update(file=f,digest=digest.hexdigest(),ready=True)
            if not ask('save',32):return self.reply(503)
            with lock:
                prune(n)
                if j['digest'] not in cache and shutil.disk_usage(root).free>8200000000:
                    cache[j['digest']]=(os.dup(f.fileno()),n,time.time()+86400)
            self.reply(204)
    finally:
        with lock:jobs.pop(h,None)
 def download(self):
    token=self.headers.get('X-Cache-Ticket','')
    if not re.fullmatch(r'[0-9a-f]{64}\.[0-9]{10}\.[0-9a-f]{64}',token):return self.reply(403)
    d,expire,sig=token.split('.')
    expected=hmac.new(os.environ['HFI_CACHE_SECRET'].encode(),(d+'.'+expire).encode(),'sha256').hexdigest()
    if not secrets.compare_digest(expected,sig) or int(expire)<time.time():return self.reply(403)
    if not slots.acquire(False):return self.reply(503)
    try:
        with lock:
            if d not in cache or cache[d][2]<time.time():return self.reply(404)
            cache[d]=cache.pop(d)
            fd,n,_=cache[d]
            copy=os.dup(fd)
        try:
            self.send_response(200)
            self.send_header('Content-Length',str(n))
            self.end_headers()
            for i in range(0,n,131072):self.wfile.write(os.pread(copy,131072,i))
        finally:os.close(copy)
    finally:slots.release()
 def do_GET(self):
    if self.path=='/v1/cache':return self.download()
    if not secrets.compare_digest(self.headers.get('X-Pull','').encode(),secret.encode()):return self.reply(403)
    if self.path=='/pull':
        try:return self.reply(200,json.dumps(events.get(timeout=20)).encode())
        except queue.Empty:return self.reply(204)
    h=self.headers.get('X-Id')
    with lock:
        j=jobs.get(h)
        if not j or j['nonce']!=self.headers.get('X-Nonce'):return self.reply(404)
        if self.path=='/ack':
            j['ack'].put(self.headers.get('X-Stage'))
            return self.reply(204)
        if self.path!='/data' or not j['ready']:return self.reply(404)
        fd=os.dup(j['file'].fileno())
    with os.fdopen(fd,'rb') as f:
        self.send_response(200)
        self.send_header('Content-Length',str(j['n']))
        self.send_header('X-Digest',j['digest'])
        self.end_headers()
        shutil.copyfileobj(f,self.wfile)
ThreadingHTTPServer(('127.0.0.1',18762),Handler).serve_forever()
