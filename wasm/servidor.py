#!/usr/bin/env python3
"""Servidor local de gibis. Requer Python 3.9+ e usa somente a biblioteca padrão."""
import argparse
import os
import shutil
import sys
from email.utils import formatdate
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlencode, urlsplit

DIST = Path(__file__).resolve().parent / "dist"
HTML = "text/html; charset=utf-8"
STATIC = {
    "/": ("index.html", HTML),
    "/index.html": ("index.html", HTML),
    "/wasm/": ("wasm/index.html", HTML),
    "/wasm/index.html": ("wasm/index.html", HTML),
    "/wasm/gibiflip.wasm": ("wasm/gibiflip.wasm", "application/wasm"),
    "/Cabelo.webp": ("Cabelo.webp", "image/webp"),
    "/GibiFlip-Cabelo.zip": ("GibiFlip-Cabelo.zip", "application/zip"),
    "/wasm/GibiFlip-WASM.html": ("wasm/GibiFlip-WASM.html", HTML),
}
FORMATS = {".cbz": "application/vnd.comicbook+zip", ".cbr": "application/vnd.comicbook-rar"}
LOCAL_META = b'<head>\n<meta name="gibiflip-local" content="1">'


def resolve_comic(root, raw):
    """Aceita nomes relativos e caminhos absolutos dentro da pasta escolhida."""
    if not raw or any(ord(c) < 32 for c in raw):
        raise ValueError
    raw = raw.replace("\\", "/")
    if raw.startswith("//") or ".." in raw.split("/"):
        raise ValueError
    # Os prefixos virtuais abaixo funcionam com o mesmo link do site estático.
    if raw.startswith(("/gibis/", "gibis/", "./gibis/")):
        raw = raw.split("gibis/", 1)[1]
        if Path(raw).anchor:
            raise ValueError
    if sys.platform == "win32":
        if ":" in raw[2:] or (len(raw) > 1 and raw[1] == ":" and not Path(raw).is_absolute()):
            raise ValueError
    if Path(raw).suffix.lower() not in FORMATS:
        raise ValueError
    top = root.resolve(strict=True)
    target = (top / raw).resolve(strict=True)
    if not target.is_relative_to(top) or not target.is_file() or target.suffix.lower() not in FORMATS:
        raise ValueError
    return target


class Leitor(BaseHTTPRequestHandler):
    server_version = "GibiFlip"
    sys_version = ""

    def log_message(self, *args):
        # Evita registrar caminhos privados e parâmetros dos links.
        pass

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_HEAD(self):
        self.serve(False)

    def do_GET(self):
        self.serve(True)

    def serve(self, body):
        port = self.server.server_port
        hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        if port == 80:
            hosts.update(("127.0.0.1", "localhost"))
        host = self.headers.get("Host", "").lower()
        if host not in hosts or len(self.headers.get_all("Host", [])) != 1:
            self.send_error(403)
            return
        try:
            request = urlsplit(self.path)
            if request.scheme or request.netloc:
                raise ValueError
            route = unquote(request.path, errors="strict")
            if route == "/wasm":
                self.send_response(302)
                self.send_header("Location", "/wasm/" + ("?" + request.query if request.query else ""))
                self.end_headers()
                return
            if route in STATIC:
                name, mime = STATIC[route]
                path = DIST / name
            elif route == "/_gibi" or route.startswith("/gibis/"):
                origin = self.headers.get("Origin")
                if ((origin and origin != "http://" + host)
                        or self.headers.get("Sec-Fetch-Site") not in (None, "none", "same-origin")):
                    self.send_error(403)
                    return
                if route == "/_gibi":
                    args = parse_qs(request.query, strict_parsing=True, errors="strict", max_num_fields=1)
                    raw = args["caminho"][0]
                else:
                    raw = route
                path = resolve_comic(self.server.pasta, raw)
                mime = FORMATS[path.suffix.lower()]
            else:
                raise ValueError
            fp = path.open("rb")
        except (OSError, RuntimeError, ValueError, KeyError, IndexError, UnicodeError):
            self.send_error(404)
            return
        try:
            with fp:
                info = os.fstat(fp.fileno())
                # Marca exclusivamente as páginas servidas pelo servidor deste pacote.
                if mime == HTML:
                    data = fp.read().replace(b"<head>", LOCAL_META, 1)
                    length = len(data)
                else:
                    data = None
                    length = info.st_size
                self.send_response(200)
                self.send_header("Content-Type", mime)
                self.send_header("Content-Length", str(length))
                self.send_header("Last-Modified", formatdate(info.st_mtime, usegmt=True))
                self.end_headers()
                if body:
                    if data is not None:
                        self.wfile.write(data)
                    else:
                        shutil.copyfileobj(fp, self.wfile, 256 * 1024)
        except (BrokenPipeError, ConnectionResetError):
            pass


def main():
    parser = argparse.ArgumentParser(description="Sirva o GibiFlip somente neste computador.")
    parser.add_argument("--pasta", type=Path, default=DIST / "gibis",
                        help="Pasta de CBR e CBZ. O padrão é dist/gibis.")
    parser.add_argument("--porta", type=int, default=8080)
    args = parser.parse_args()
    root = args.pasta.expanduser().resolve()
    if not root.is_dir() or root == root.parent:
        parser.error("Escolha uma pasta de gibis existente, diferente da raiz do disco.")
    if not (DIST / "index.html").is_file():
        parser.error("Extraia a pasta dist junto com servidor.py.")
    if not 1 <= args.porta <= 65535:
        parser.error("Use uma porta entre 1 e 65535.")
    try:
        httpd = ThreadingHTTPServer(("127.0.0.1", args.porta), Leitor)
    except OSError as exc:
        parser.error(f"Não foi possível iniciar o servidor ({exc}). Tente --porta 9090.")
    with httpd:
        httpd.pasta = root
        base = f"http://127.0.0.1:{httpd.server_port}/"
        print(f"Pasta de gibis  {root}\nHTML  {base}\nWASM  {base}wasm/")
        example = next((p for p in root.iterdir() if p.is_file() and p.suffix.lower() in FORMATS), None)
        if example:
            param = "?" + urlencode({"gibi":example.name})
            print(f"HTML com gibi  {base}{param}\nWASM com gibi  {base}wasm/{param}")
        print("Pressione Ctrl+C para encerrar.", flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nLeitor encerrado.")


if __name__ == "__main__":
    main()
