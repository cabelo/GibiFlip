"""Exercita o handler HTTP com requisições reais em memória, sem escutar uma porta."""
import sys
import tempfile
import unittest
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import urlencode, quote

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from servidor import Leitor, DIST  # noqa


class Canal:
    def __init__(self, request):
        self.input = BytesIO(request)
        self.output = BytesIO()

    def makefile(self, *args):
        return self.input

    def sendall(self, data):
        self.output.write(data)


class TesteLocal(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / 'minhas HQs'
        self.root.mkdir()
        self.server = SimpleNamespace(pasta=self.root,server_port=8080)
        self.name = 'Ação #2 & +.cbz'
        self.book = self.root / self.name
        self.book.write_bytes(b'PK\x03\x04 Teste local CBZ')
        self.secret = self.root.parent / 'fora.cbz'
        self.secret.write_bytes(b'fora')
        (self.root / 'arquivo.txt').write_text('outro')

    def send(self,url,status=200,method='GET',host='127.0.0.1:8080',extra=''):
        channel=Canal(f'{method} {url} HTTP/1.1\r\nHost: {host}\r\n{extra}\r\n'.encode())
        Leitor(channel,('127.0.0.1',56000),self.server)
        headers,body=channel.output.getvalue().split(b'\r\n\r\n',1)
        self.assertEqual(int(headers.split()[1]),status,headers)
        if method=='HEAD':
            self.assertFalse(body)
        return body

    def path(self,name,code=200,**kwargs):
        return self.send('/_gibi?'+urlencode({'caminho':str(name)}),code,**kwargs)

    def test_disk(self):
        for value in (self.name,self.book,'/gibis/'+self.name,'gibis/'+self.name):
            self.assertEqual(self.path(value),self.book.read_bytes())
        self.assertEqual(self.send('/gibis/'+quote(self.name)),self.book.read_bytes())
        self.path(self.book,method='HEAD')
        (self.root / 'volume').mkdir()
        issue=self.root/'volume/02.CBR'
        issue.write_bytes(b'Rar!\x1a\x07\x00Teste')
        self.assertEqual(self.path('volume/02.CBR'),issue.read_bytes())
        self.assertEqual(self.path('volume\\02.CBR'),issue.read_bytes())

    def test_scope(self):
        for name in ('../fora.cbz','/etc/passwd',self.secret,'arquivo.txt','nada.cbz','//servidor/livro.cbr'):
            self.path(name,404)
        for url in ('/../servidor.py','/_gibi','/gibis/..%2Ffora.cbz','/src/reader.js','/gibis/'):
            self.send(url,404)
        self.path(self.name,403,host='example.org')
        self.path(self.name,403,extra='Origin: https://outro.example\r\n')
        self.path(self.name,403,extra='Sec-Fetch-Site: cross-site\r\n')
        try:
            (self.root / 'atalho.cbz').symlink_to(self.secret)
        except OSError:
            return
        self.path('atalho.cbz',404)

    def test_site(self):
        for path in ('/','/index.html','/wasm/','/wasm/index.html'):
            page=self.send(path+'?gibi=teste.cbz')
            self.assertIn(b'<meta name="gibiflip-local" content="1">',page)
            self.assertIn(b'initialComic()',page)
        self.assertEqual(self.send('/wasm/gibiflip.wasm')[:4],b'\0asm')
        self.send('/wasm?gibi=volume.cbz',302)
        self.server.pasta=DIST/'gibis'
        real=self.server.pasta/'Cabelo-contra-a-IA-de-Aluguel.cbz'
        self.assertEqual(self.path(real),real.read_bytes())


if __name__=='__main__':
    unittest.main(verbosity=2)
