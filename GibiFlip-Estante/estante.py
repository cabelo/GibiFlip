#!/usr/bin/env python3
"""Estante de gibis. Python 3.9+, Pillow e libarchive (para RAR/CBR).

    python3 estante.py "/dados/Gibis"
    python3 estante.py "/dados/Gibis" --servir --abrir

O HTML e as miniaturas ficam na pasta da coleção. Execute novamente para
atualizar. Capas e títulos abrem flip.html?gibi= seguido do caminho do gibi.
O botão de download aponta diretamente para o arquivo original.
"""
from __future__ import annotations

import argparse
import ctypes as ct
import ctypes.util
import functools
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import sys
import tempfile
import unicodedata
import urllib.parse
import warnings
import webbrowser
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

try:
    from PIL import Image, ImageOps
except ImportError:
    sys.exit("Instale o Pillow no seu ambiente Python: python3 -m pip install Pillow")

FORMATOS = {".cbz", ".cbr", ".rar"}
IMAGENS = {".jpg", ".jpeg", ".jfif", ".png", ".webp", ".gif", ".bmp",
           ".tif", ".tiff", ".avif", ".jxl"}
MAX_BYTES = 64 * 1024 * 1024
MAX_PIXELS = 60_000_000
CACHE = ".gibiestante"
HTML = "estante.html"
LEITOR = "flip.html"
MARCA = "<!doctype html><!-- GibiEstante v1 -->"


def natural(nome):
    """Ordena nomes por componente do caminho e valor numérico."""
    nome = unicodedata.normalize("NFC", nome).casefold().replace("\\", "/")
    return tuple(tuple((len(p.lstrip("0")), p.lstrip("0")) if i % 2 else p
                       for i, p in enumerate(re.split(r"([0-9]+)", parte)))
                 for parte in nome.split("/"))


def pagina(nome):
    partes = nome.replace("\\", "/").split("/")
    return (not any(p.startswith(".") and p != "." or p.lower() == "__macosx"
                    for p in partes)
            and Path(partes[-1]).suffix.lower() in IMAGENS)


def primeira_zip(arquivo):
    with zipfile.ZipFile(arquivo) as z:
        entradas = (e for e in z.infolist() if not e.is_dir() and pagina(e.filename))
        item = min(entradas, key=lambda e: natural(e.filename), default=None)
        if item is None:
            raise ValueError("sem páginas de imagem")
        if item.file_size > MAX_BYTES:
            raise ValueError("primeira página maior que 64 MiB")
        with z.open(item) as f:
            return f.read(MAX_BYTES + 1)


@functools.lru_cache(maxsize=1)
def libarchive():
    """Interface mínima da libarchive. Nenhuma entrada é gravada no disco."""
    lib = None
    for nome in (ctypes.util.find_library("archive"), "libarchive.so.13",
                 "libarchive.dylib", "archive.dll", "libarchive.dll"):
        if nome:
            try:
                lib = ct.CDLL(nome)
                break
            except OSError:
                pass
    if lib is None:
        return None
    ptr, string, num = ct.c_void_p, ct.c_char_p, ct.c_int
    def registrar(nome, saida, *args):
        f = getattr(lib, "archive_" + nome)
        f.argtypes = args
        f.restype = saida

    registrar("read_new", ptr)
    for formato in ("rar", "rar5"):
        if hasattr(lib, "archive_read_support_format_" + formato):
            registrar("read_support_format_" + formato, num, ptr)
    registrar("read_open_filename", num, ptr, string, ct.c_size_t)
    registrar("read_next_header", num, ptr, ct.POINTER(ptr))
    registrar("entry_pathname_utf8", string, ptr)
    registrar("entry_pathname", string, ptr)
    registrar("entry_filetype", ct.c_uint, ptr)
    registrar("entry_size", ct.c_int64, ptr)
    registrar("read_data", ct.c_ssize_t, ptr, ptr, ct.c_size_t)
    registrar("error_string", string, ptr)
    registrar("read_free", num, ptr)
    return lib


def primeira_rar(arquivo):
    lib = libarchive()
    if lib is None:
        raise RuntimeError("falta a libarchive para RAR/CBR (openSUSE: libarchive13)")
    # Duas passagens evitam descompactar na memória todas as páginas para
    # descobrir qual vem primeiro. O índice também distingue nomes repetidos.
    def percorrer(alvo=None):
        handle = lib.archive_read_new()
        if not handle:
            raise MemoryError("libarchive sem memória")

        def erro():
            msg = lib.archive_error_string(handle) or b"RAR ilegivel"
            return ValueError(msg.decode("utf-8", "replace"))

        try:
            for formato in ("rar", "rar5"):
                ativar = getattr(lib, "archive_read_support_format_" + formato, None)
                if ativar:
                    ativar(handle)
            if lib.archive_read_open_filename(handle, os.fsencode(arquivo), 65536) < 0:
                raise erro()
            entrada = ct.c_void_p()
            melhor = None
            indice = 0
            while True:
                ret = lib.archive_read_next_header(handle, ct.byref(entrada))
                if ret == 1:  # ARCHIVE_EOF
                    break
                if ret not in (0, -20) or not entrada.value:  # OK ou WARN
                    raise erro()
                if alvo == indice:
                    if lib.archive_entry_size(entrada) > MAX_BYTES:
                        raise ValueError("primeira página maior que 64 MiB")
                    buffer = ct.create_string_buffer(65536)
                    dados = bytearray()
                    while len(dados) <= MAX_BYTES:
                        n = lib.archive_read_data(handle, buffer, len(buffer))
                        if n < 0:
                            raise erro()
                        if n == 0:
                            return dados
                        dados.extend(buffer.raw[:n])
                    raise ValueError("primeira página maior que 64 MiB")
                if alvo is None and lib.archive_entry_filetype(entrada) == 0o100000:
                    nome = (lib.archive_entry_pathname_utf8(entrada) or
                            lib.archive_entry_pathname(entrada) or b"").decode("utf8", "replace")
                    if pagina(nome):
                        candidato = (natural(nome), indice)
                        if melhor is None or candidato < melhor:
                            melhor = candidato
                indice += 1
            if melhor is None:
                raise ValueError("sem páginas de imagem legíveis no RAR")
            return melhor[1]
        finally:
            lib.archive_read_free(handle)
    indice = percorrer()
    return percorrer(indice)


def miniatura(arquivo):
    with arquivo.open("rb") as f:
        marca = f.read(8)
    if marca.startswith(b"Rar!\x1a\x07"):
        dados = primeira_rar(arquivo)
    elif zipfile.is_zipfile(arquivo):
        dados = primeira_zip(arquivo)
    else:
        raise ValueError("arquivo danificado ou formato desconhecido")
    if len(dados) > MAX_BYTES:
        raise ValueError("primeira página maior que 64 MiB")
    with warnings.catch_warnings():
        warnings.simplefilter("error", Image.DecompressionBombWarning)
        with Image.open(io.BytesIO(dados)) as im:
            if im.width * im.height > MAX_PIXELS:
                raise ValueError("primeira página maior que 60 megapixels")
            im.thumbnail((460, 650), getattr(Image, "Resampling", Image).LANCZOS)
            img = ImageOps.exif_transpose(im)
            if "A" in img.getbands() or "transparency" in img.info:
                rgba = img.convert("RGBA")
                img = Image.new("RGB", rgba.size, "white")
                img.paste(rgba, mask=rgba.getchannel("A"))
            saida = io.BytesIO()
            img.convert("RGB").save(saida, "JPEG", quality=87, optimize=True)
            return saida.getvalue()


def gravar(destino, dados):
    # Nunca substituir um arquivo por uma gravação incompleta.
    with tempfile.NamedTemporaryFile(dir=destino.parent, delete=False) as f:
        tmp = Path(f.name)
        try:
            f.write(dados)
            f.close()
            tmp.replace(destino)
        finally:
            tmp.unlink(missing_ok=True)


def catalogar(raiz, refazer):
    cache = raiz / CACHE
    if cache.is_symlink():
        raise ValueError("a pasta de miniaturas não pode ser um link simbólico")
    cache.mkdir(exist_ok=True)
    itens, arquivos = [], {}
    geradas = reutilizadas = falhas = 0

    def aviso(exc):
        print(f"Aviso: {exc}", file=sys.stderr)

    for pasta, dirs, nomes in os.walk(raiz, onerror=aviso):
        base = Path(pasta)
        dirs[:] = sorted(d for d in dirs if d != CACHE and not (base/d).is_symlink())
        for nome in sorted(nomes):
            arq = base / nome
            ext = arq.suffix.lower()
            if ext not in FORMATOS or arq.is_symlink() or not arq.is_file():
                continue
            rel = arq.relative_to(raiz).as_posix()
            pasta_rel = base.relative_to(raiz).as_posix()
            foto, data = "", 0
            try:
                st = arq.stat()
                data = int(st.st_mtime)
                chave = f"v1|{rel}|{st.st_size}|{st.st_mtime_ns}"
                foto = CACHE + "/" + hashlib.sha256(os.fsencode(chave)).hexdigest() + ".jpg"
                destino = raiz / foto
                if (refazer or destino.is_symlink() or not destino.is_file()
                        or not destino.stat().st_size):
                    gravar(destino, miniatura(arq))
                    geradas += 1
                else:
                    reutilizadas += 1
                arquivos[foto] = destino
            except Exception as exc:
                falhas += 1
                foto = ""
                aviso(f"{rel} — {exc}")
            arquivos[rel] = arq
            itens.append(dict(t=arq.stem, f="" if pasta_rel == "." else pasta_rel,
                              x=ext[1:].upper(), c=foto, d=data,
                              u="./" + urllib.parse.quote(rel, safe="/", errors="surrogateescape")))
            if len(itens) % 100 == 0:
                print(f"{len(itens)} gibis catalogados…", flush=True)
    print(f"{len(itens)} gibis | {geradas} capas geradas | {reutilizadas} em cache | {falhas} sem capa")
    return itens, arquivos


def construir(itens, titulo):
    # Isolar os nomes do acervo tanto do HTML quanto do código JavaScript.
    dados = json.dumps([titulo, itens], ensure_ascii=True, separators=(",", ":"))
    dados = dados.replace("<", r"\u003c").replace(">", r"\u003e").replace("&", r"\u0026")
    return (MARCA + "\n" + MODELO.replace("@@DADOS@@", dados)).encode("utf-8")


def servir(raiz, html, arquivos, porta, leitor, abrir):
    """Servidor local com rotas explícitas, sem listagem de diretórios."""
    if leitor:
        print(f"Leitor: {leitor}")

    class Servidor(BaseHTTPRequestHandler):
        def do_HEAD(self):
            self.responder(False)

        def do_GET(self):
            self.responder(True)

        def responder(self, corpo):
            if self.headers.get("Host", "").lower() not in {
                f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}"
            } and not (self.server.server_port == 80 and
                       self.headers.get("Host", "").lower() in {"127.0.0.1", "localhost"}):
                self.send_error(403)
                return
            rota = urllib.parse.unquote(self.path.split("?", 1)[0],
                                        errors="surrogateescape").removeprefix("/")
            if rota in ("", HTML):
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(html)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                if corpo:
                    self.wfile.write(html)
                return
            if leitor and rota in (LEITOR, "_gibiflip.html"):
                alvo, tipo = leitor, "text/html; charset=utf-8"
            else:
                alvo = arquivos.get(rota)
                if not alvo or alvo.is_symlink() or not alvo.resolve().is_relative_to(raiz):
                    self.send_error(404)
                    return
                tipo = "image/jpeg" if rota.startswith(CACHE + "/") else "application/octet-stream"
            try:
                f = alvo.open("rb")
            except OSError:
                self.send_error(404)
                return
            with f:
                self.send_response(200)
                self.send_header("Content-Type", tipo)
                self.send_header("X-Content-Type-Options", "nosniff")
                self.send_header("Content-Length", str(os.fstat(f.fileno()).st_size))
                if tipo == "application/octet-stream":
                    self.send_header("Content-Disposition", "attachment; filename*=UTF-8''" +
                                     urllib.parse.quote(alvo.name, errors="surrogateescape"))
                self.end_headers()
                if corpo:
                    try:
                        shutil.copyfileobj(f, self.wfile)
                    except (BrokenPipeError, ConnectionResetError):
                        pass

        def log_message(self, formato, *args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", porta), Servidor) as srv:
        url = f"http://127.0.0.1:{srv.server_port}/"
        print(f"Estante em {url} • Ctrl+C encerra o servidor.", flush=True)
        if abrir:
            webbrowser.open(url)
        srv.serve_forever()


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("pasta", type=Path, nargs="?", default=Path.cwd(), help="pasta dos gibis")
    p.add_argument("--titulo", default="Minha estante", help="título da página")
    p.add_argument("--refazer", action="store_true", help="gerar novamente todas as capas")
    p.add_argument("--abrir", action="store_true", help="abrir no navegador")
    p.add_argument("--servir", action="store_true", help="iniciar servidor local")
    p.add_argument("--porta", type=int, default=8080, help="porta local (padrão 8080)")
    p.add_argument("--leitor", type=Path, help="HTML do GibiFlip GET (ativa o servidor)")
    args = p.parse_args()
    raiz = args.pasta.expanduser().resolve()
    if not raiz.is_dir():
        p.error(f"pasta inválida: {raiz}")
    if not 0 <= args.porta <= 65535:
        p.error("porta inválida")
    pasta_script = Path(__file__).resolve().parent
    local = raiz / LEITOR
    if args.leitor:
        leitor = args.leitor.expanduser().resolve()
        if not leitor.is_file():
            p.error(f"leitor não encontrado: {leitor}")
    else:
        opcoes = (local, pasta_script / LEITOR, pasta_script / "GibiFlip-WASM-GET.html")
        leitor = next((x for x in opcoes if x.is_file() and not x.is_symlink()), None)
    saida = raiz / HTML
    if saida.is_symlink():
        p.error(f"{saida} é um link simbólico")
    if saida.exists():
        with saida.open("rb") as f:
            if f.read(len(MARCA)) != MARCA.encode():
                p.error(f"já existe outro arquivo {saida}. Renomeie-o antes de continuar.")
    itens, arquivos = catalogar(raiz, args.refazer)
    html = construir(itens, args.titulo)
    gravar(saida, html)
    print(f"Estante criada em {saida}")
    if not leitor:
        print(f"Aviso: coloque o GibiFlip como {local} para abrir as capas.", file=sys.stderr)
    elif not args.servir and not args.leitor and leitor != local:
        # Uma estante estática precisa do leitor ao lado do HTML.
        # A criação exclusiva preserva versões personalizadas já instaladas.
        with leitor.open("rb") as origem, local.open("xb") as destino:
            shutil.copyfileobj(origem, destino)
        print(f"Leitor copiado para {local}")
    if args.servir or args.leitor:
        servir(raiz, html, arquivos, args.porta, leitor, args.abrir)
    elif args.abrir:
        webbrowser.open(saida.as_uri())


MODELO = r'''
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>GibiFlip · Estante</title>
<style>
*{box-sizing:border-box}
:root{color-scheme:dark;--yellow:#ffcf46;--ink:#101116;--faint:#a7a9b4;--edge:#34353c;
 --paper:#212228;--gap:clamp(21px,2.6vw,44px);--side:clamp(18px,4.8vw,80px)}
body{margin:0;background:radial-gradient(ellipse 85% 600px at 50% 0,#24252e,transparent),
 #111217;color:#f6f4ed;font:15px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;min-height:100vh}
svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;
 stroke-linejoin:round;flex-shrink:0;vertical-align:middle}
button,select,input{font:inherit;color:inherit;background:none;border:0;min-width:0}
button,a,select{cursor:pointer;-webkit-tap-highlight-color:transparent}
button,a{transition:color .15s,background-color .15s,transform .18s}
a{color:inherit;text-decoration:none}
button:focus-visible,a:focus-visible,select:focus-visible,input:focus-visible{outline:3px solid var(--yellow);outline-offset:3px}
button,.flex,.field,.search,.logo,.top,.bar,.tools,.meta,.actions{display:flex;align-items:center}
button{justify-content:center}
[hidden]{display:none!important}
.wrap{max-width:1650px;padding:0 var(--side);margin:auto}
header{background:#101116ed;border-bottom:1px solid #ffffff13}
.top{gap:24px;min-height:84px}
.logo{font-size:29px;letter-spacing:-1.5px;font-weight:950;font-style:italic;line-height:1;user-select:none}
.logo span{color:var(--yellow)}
.logo svg{width:47px;height:43px;color:var(--yellow);margin-right:8px}
.search,.field,.toggle,.density{background:var(--paper);border-radius:10px;border:1px solid var(--edge);height:42px}
.search{margin-left:auto;flex:0 1 450px;min-width:160px;padding:0 13px;gap:10px;color:var(--faint)}
.search:focus-within{border-color:var(--yellow)}
input[type=search]{width:100%;height:100%;outline:0;color:#fff;font-size:14px}
input::placeholder{color:#aaacb7}
kbd{border:1px solid #ffffff29;line-height:19px;min-width:20px;text-align:center;border-radius:5px;color:#b6b7c1}
.toggle{gap:9px;padding:0 15px;background:none;font-size:14px;font-weight:600}
.toggle svg{width:18px}
.toggle[aria-pressed=true]{color:var(--yellow);border-color:#faca4877;background:#ffcf4612}
[aria-pressed=true] .heart{fill:currentColor;color:var(--yellow)}
#nFav{font-size:12px;min-width:20px;border-radius:6px;padding:1px 4px;background:#ffffff13}
.bar{margin:36px 0 30px;justify-content:space-between;gap:18px;flex-wrap:wrap}
.heading{display:flex;align-items:center;gap:15px;min-width:0}
h1{font-size:clamp(29px,2.6vw,42px);line-height:1.2;letter-spacing:-1.5px;font-weight:800;margin:0;overflow-wrap:anywhere}
#total{font-size:13px;color:var(--yellow);background:#ffcf4614;padding:4px 10px;border-radius:8px;font-weight:650;white-space:nowrap}
.tools{gap:12px}
.field{position:relative;gap:8px;max-width:230px;color:#dcdde5;background:#1b1c22;height:39px}
.field>*:not(select){pointer-events:none;position:absolute;width:17px}
.field svg:first-child{left:13px;color:#b6b8c3}
.field svg:last-child{right:11px;width:15px}
select{appearance:none;max-width:100%;height:100%;padding:0 34px 0 39px;border-radius:9px;text-overflow:ellipsis;font-size:13px;font-weight:550}
option{background:#1b1c22}
.density{display:flex;padding:3px;gap:2px;background:#1b1c22;height:39px}
.density button{border-radius:7px;width:36px;color:#a8aab6}
.density svg{width:17px}
.density button[aria-pressed=true]{background:#ffcf4621;color:var(--yellow)}
.toggle:hover,.field:hover,.density:hover{border-color:#64656d}
#shelves{--pad:clamp(13px,1.7vw,30px);--cols:5;--w:calc((100% - (var(--cols) - 1) * var(--gap))/var(--cols))}
.row{position:relative;isolation:isolate;display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr));gap:var(--gap);
 padding:0 var(--pad);margin:0 0 42px;--ledge:15px}
.row:before{content:"";position:absolute;inset:-24px 0 73px;z-index:-2;
 background:radial-gradient(ellipse at 50% 100%,#edb77917,transparent 72%);pointer-events:none}
.shelf{position:absolute;left:0;right:0;bottom:76px;height:var(--ledge);z-index:-1;border-radius:1px 1px 4px 4px;
 box-shadow:0 1px 0 #24180f,0 4px 4px #0006,0 12px 20px #0009,inset 0 1px 0 #f2bd86,inset 0 -2px 2px #3e211acc;
 background:repeating-linear-gradient(0deg,#3f231815 0 1px,#e0a46c19 1px 2px,transparent 2px 5px),
 linear-gradient(94deg,#563626,#936140 16%,#71472e 32%,#a26c48 54%,#714933 73%,#936043 88%,#593926)}
.shelf:before{content:"";display:block;position:absolute;bottom:100%;left:0;right:0;height:10px;
 clip-path:polygon(1% 0,99% 0,100% 100%,0 100%);background:linear-gradient(#573827,#c0895a)}
.book{min-width:0;display:flex;flex-direction:column;justify-content:end}
.art{position:relative;display:flex;align-items:flex-end;justify-content:center;aspect-ratio: .68;
 width:100%;margin-bottom:calc(var(--ledge) + 5px);outline-offset:5px;flex-shrink:0}
.cover{display:block;position:absolute;bottom:0;width:min(100%,calc(100% * var(--r,.68) / .68));aspect-ratio:var(--r,.68);max-height:100%;border-radius:3px 5px 4px 2px;
 box-shadow:0 4px 4px #000b,-3px 4px 9px #0006,4px 9px 16px #0008;background:#262735;
 transition:transform .25s,box-shadow .25s;transform-origin:50% 100%}
.cover:after{content:"";position:absolute;inset:0;pointer-events:none;border-radius:inherit;
 background:linear-gradient(90deg,#0007,#fff2 1.3%,#0003 2.7%,#ffffff17 4%,transparent 7%),
 linear-gradient(120deg,#fff1,transparent 32%);box-shadow:inset 0 0 0 1px #ffffff23}
.cover img{display:block;width:100%;height:100%;border-radius:inherit;object-fit:contain}
.blank{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;width:100%;height:100%;
 padding:15px;gap:15px;overflow:hidden;overflow-wrap:anywhere;background:radial-gradient(#ffffff10 1px,transparent 1px) 0 0/6px 6px,linear-gradient(145deg,#423941,#242534)}
.blank b{font-weight:850;font-size:clamp(15px,1.5vw,23px);line-height:1.2;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.blank svg{width:32px;height:32px;color:var(--yellow)}
.blank small{color:#ccc}
.info{height:76px;padding-top:14px}
.title{display:block;font-weight:670;letter-spacing:-.25px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:15px}
.meta{margin-top:5px;gap:7px;height:23px;color:var(--faint);font-size:12px}
.folder{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.badge{flex-shrink:0;font:bold 10px/17px system-ui;letter-spacing:.4px;border-radius:4px;padding:0 5px;background:#87b2ff20;color:#9dc5ff}
.CBZ{background:#53dbb520;color:#79e2c6}
.RAR{background:#bc95ff20;color:#cbb3ff}
.actions{margin-left:auto;gap:4px}
.actions>*{padding:3px;display:grid;place-items:center}
.actions svg{height:17px;width:17px}
.actions button{color:var(--faint)}
.actions>*:hover,.title:hover,.density button:hover{color:var(--yellow)}
@media(hover:hover) and (prefers-reduced-motion:no-preference){
.art:hover .cover,.art:focus-visible .cover{transform:translateY(-7px) rotate(-1deg);box-shadow:0 12px 22px #000b,0 0 0 2px #ffcf4699}
}
#empty{text-align:center;padding:75px 0;color:var(--faint)}
#empty svg{width:43px;height:43px;color:var(--yellow)}
#empty h2{color:#f5f4ec;margin:12px auto 0}
#reset,#more{background:var(--yellow);border-radius:9px;color:#191a21;font-weight:700;margin:20px auto 40px;padding:10px 22px}
footer{display:flex;justify-content:space-between;align-items:center;gap:20px;font-size:13px;color:var(--faint);padding:18px 0 28px;border-top:1px solid #ffffff15}
footer a{color:var(--yellow)}
@media(max-width:850px){
 .top{gap:14px}.toggle{padding:0 11px}.bar{margin:26px 0 23px}.tools{width:100%}.density{margin-left:auto}
 .field{max-width:38%}.row{margin-bottom:31px}.title{font-size:14px}
}
@media(max-width:640px){
 :root{--side:14px;--gap:20px}.top{flex-wrap:wrap;padding:15px 0 16px;gap:13px}
 .logo{font-size:25px}.logo svg{width:38px;height:35px;margin-right:5px}
 .toggle{margin-left:auto;height:36px;gap:6px;font-size:13px}
 .search{flex:1 0 100%;order:3;height:41px}kbd{display:none}input[type=search]{font-size:16px}
 .tools{gap:7px}.bar{gap:17px;margin:22px 0}.heading{gap:12px}
 .field{flex:1;max-width:none;min-width:0}.field svg:first-child{display:none}
 select{width:100%;padding:0 23px 0 9px;font-size:12px}.field svg:last-child{right:6px;width:13px}
 .density button{width:28px}.density svg{width:15px}
 .row{--ledge:10px;margin-bottom:24px}.shelf:before{height:7px}
 .info{padding-top:12px}.meta{font-size:11px;gap:5px}.actions{gap:0}.actions>*{padding:5px 4px}
 .actions svg{width:16px;height:16px}.title{font-size:14px}
 #shelves.tight .folder{display:none}#shelves.tight .badge{font-size:9px;padding:0 3px}
 #shelves.tight{--gap:12px;--pad:6px}#shelves.tight .title{font-size:12px}
}
@media(max-width:365px){.toggle span:first-of-type{display:none}.density{display:none}.folder{display:none}}
</style>
</head>
<body id="inicio">
<svg aria-hidden="true" style="display:none" xmlns="http://www.w3.org/2000/svg">
 <symbol id="book" viewBox="0 0 24 24"><path d="M12 6Q7 3 2 5v15q5-2 10 0 5-2 10 0V5q-5-2-10 1v14"/></symbol>
 <symbol id="heart" viewBox="0 0 24 24"><path d="M12 21 3.6 12.4C-1.7 6.7 5.5-.7 11 4.9l1 1 1-1c5.5-5.6 12.7 1.8 7.4 7.5Z"/></symbol>
 <symbol id="search" viewBox="0 0 24 24"><circle cx="10" cy="10" r="7.5"/><path d="m16 16 5 5"/></symbol>
 <symbol id="folder" viewBox="0 0 24 24"><path d="M2 18V6q0-2 2-2h6l2 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z"/></symbol>
 <symbol id="down" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></symbol>
 <symbol id="sort" viewBox="0 0 24 24"><path d="M3 5h12M3 11h8M3 17h4M18 9v12m-4-4 4 4 4-4"/></symbol>
 <symbol id="download" viewBox="0 0 24 24"><path d="M12 2v13m-5-5 5 5 5-5M3 15v5q0 1 1 1h16q1 0 1-1v-5"/></symbol>
 <symbol id="grid" viewBox="0 0 20 20" fill="currentColor" stroke="none"><rect x="1" y="1" width="7.5" height="7.5" rx="1.6"/><rect x="11.5" y="1" width="7.5" height="7.5" rx="1.6"/><rect x="1" y="11.5" width="7.5" height="7.5" rx="1.6"/><rect x="11.5" y="11.5" width="7.5" height="7.5" rx="1.6"/></symbol>
 <symbol id="dense" viewBox="0 0 20 20" fill="currentColor" stroke="none"><path d="M1 1h4.5v4.5H1zM7.75 1h4.5v4.5h-4.5zM14.5 1H19v4.5h-4.5zM1 7.75h4.5v4.5H1zM7.75 7.75h4.5v4.5h-4.5zM14.5 7.75H19v4.5h-4.5zM1 14.5h4.5V19H1zM7.75 14.5h4.5V19h-4.5zM14.5 14.5H19V19h-4.5z"/></symbol>
</svg>
<header><div class="top wrap">
 <div class="logo"><svg viewBox="0 0 52 45" aria-hidden="true" stroke="none" fill="currentColor">
 <path fill="currentColor" stroke="none" d="M10 5Q20 4 28 11L23 39Q17 33 5 33L7 24H0l1-3h13l1-3H4l1-3h12l1-3H8Z"/>
 <path fill="currentColor" stroke="none" d="M31 11Q40 4 51 5L46 33Q34 33 26 39Zm1 9-1 3q6-4 13-5l.6-3q-6 0-12.6 5m-1 6-1 3q6-4 13-5l.6-3q-6 0-12.6 5" fill-rule="evenodd"/>
 </svg>Gibi<span>Flip</span></div>
 <label class="search"><svg><use href="#search"/></svg><input id="q" type="search" placeholder="Buscar por título ou pasta" aria-label="Buscar por título ou pasta"><kbd>/</kbd></label>
 <button id="fav" class="toggle" aria-pressed="false" aria-label="Mostrar apenas favoritos"><svg class="heart"><use href="#heart"/></svg><span>Favoritos</span><span id="nFav">0</span></button>
</div></header>
<main class="wrap">
 <div class="bar">
  <div class="heading"><h1 id="heading"></h1><span id="total" aria-live="polite"></span></div>
  <div class="tools">
   <label class="field"><svg><use href="#folder"/></svg><select id="folders" aria-label="Filtrar por pasta"><option value="*">Todas as pastas</option></select><svg><use href="#down"/></svg></label>
   <label class="field"><svg><use href="#sort"/></svg><select id="sortBy" aria-label="Ordenar gibis">
   <option value="az">Título A–Z</option><option value="za">Título Z–A</option><option value="recent">Mais recentes</option><option value="dir">Por pasta</option></select><svg><use href="#down"/></svg></label>
   <div class="density"><button id="large" title="Capas grandes" aria-label="Capas grandes" aria-pressed="true"><svg><use href="#grid"/></svg></button>
   <button id="small" title="Capas pequenas" aria-label="Capas pequenas" aria-pressed="false"><svg><use href="#dense"/></svg></button></div>
  </div>
 </div>
 <div id="shelves"></div>
 <div id="empty" hidden><svg><use href="#book"/></svg><h2 id="emptyTitle"></h2><p id="tip"></p><button id="reset">Limpar filtros</button></div>
 <button id="more" hidden>Mostrar mais</button>
 <footer><span id="progress"></span><a href="#inicio">Voltar ao topo ↑</a></footer>
</main>
<template id="card">
 <article class="book">
  <a class="art"><span class="cover"><img alt="" loading="lazy" decoding="async"></span></a>
  <div class="info"><a class="title"></a>
   <div class="meta"><span class="badge"></span><span class="folder"></span>
    <div class="actions"><a download><svg><use href="#download"/></svg></a><button><svg class="heart"><use href="#heart"/></svg></button></div>
   </div>
  </div>
 </article>
</template>
<script id="catalog" type="application/json">@@DADOS@@</script>
<script>
'use strict';
const $=id=>document.getElementById(id);
const [title,books]=JSON.parse($('catalog').textContent);
const plain=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const compare=new Intl.Collator('pt-BR',{numeric:true,sensitivity:'base'}).compare;
const list=$('shelves'),folders=$('folders'),search=$('q'),order=$('sortBy');
const storageKey='GibiEstante:1:'+location.pathname;
const read=(k,d)=>{try{return JSON.parse(localStorage.getItem(storageKey+k))??d}catch{return d}};
const save=(k,v)=>{try{localStorage.setItem(storageKey+k,JSON.stringify(v))}catch{}};
let likes=new Set(read(':fav',[])),only=false,compact=read(':compact',false),limit=96,cols=0,shown=[];
const groups=new Set();
for(const b of books){
 b.key=plain(b.t+' '+b.f+' '+b.x);
 if(!b.f)groups.add('');
 else{const parts=b.f.split('/');parts.forEach((p,i)=>groups.add(parts.slice(0,i+1).join('/')))}
}
for(const name of [...groups].sort(compare))folders.add(new Option(name||'Pasta principal','/'+name));
$('heading').textContent=title; document.title=title+' · GibiFlip';
function mark(btn,v){btn.setAttribute('aria-pressed',String(v))}
function summary(){
 $('nFav').textContent=books.reduce((n,b)=>n+Number(likes.has(b.u)),0);
 mark($('fav'),only);
}
function makeBook(b){
 const node=$('card').content.firstElementChild.cloneNode(true);
 const get=selector=>node.querySelector(selector),a=get('.art'),name=get('.title'),img=get('img');
 // O caminho já é uma URL relativa. Proteja os escapes ao passá-lo
 // dentro da consulta para que o leitor receba a URL original intacta.
 const path=location.protocol==='file:' ? new URL(b.u,location.href).href : b.u.replace(/^\.\//,'');
 const url='flip.html?gibi='+encodeURIComponent(path).replace(/%2F/gi,'/');
 a.href=name.href=url; name.textContent=b.t;
 a.title=name.title='Ler '+b.t+' · '+(b.f||'Pasta principal');
 a.setAttribute('aria-label',a.title);
 function missing(){
  const box=get('.cover'); box.classList.add('blank');
  box.innerHTML='<svg><use href="#book"/></svg><b></b><small>Sem capa</small>';
  box.querySelector('b').textContent=b.t;
 }
 if(b.c){
  img.onload=()=>img.parentElement.style.setProperty('--r',img.naturalWidth/img.naturalHeight);
  img.onerror=missing;img.src=b.c;
 }else missing();
 get('.folder').textContent=get('.folder').title=b.f||'Pasta principal';
 get('.badge').textContent=b.x;get('.badge').classList.add(b.x);
 const download=get('[download]');download.href=b.u;
 download.title='Baixar '+b.t+'.'+b.x.toLowerCase();download.setAttribute('aria-label',download.title);
 const heart=get('button');
 function refresh(){
  const yes=likes.has(b.u);mark(heart,yes);
  heart.title=(yes?'Remover dos favoritos: ':'Favoritar: ')+b.t;
  heart.setAttribute('aria-label',heart.title);
 }
 refresh();
 heart.onclick=()=>{
  if(likes.has(b.u))likes.delete(b.u);else likes.add(b.u);
  save(':fav',[...likes]);refresh();summary();if(only)filter(false);
 };
 return node;
}
function columns(){
 const w=list.clientWidth;
 return Math.max(compact&&w>340?3:2,Math.min(compact?10:7,Math.floor((w+20)/(compact?151:209))));
}
function render(){
 cols=columns();list.style.setProperty('--cols',cols);list.classList.toggle('tight',compact);
 mark($('large'),!compact);mark($('small'),compact);
 const n=shown.length,end=Math.min(n,Math.ceil(limit/cols)*cols);
 const frag=document.createDocumentFragment();
 for(let i=0;i<end;i+=cols){
  const row=document.createElement('section');row.className='row';
  row.innerHTML='<div class="shelf" aria-hidden="true"></div>';
  for(let j=i;j<Math.min(i+cols,end);j++)row.append(makeBook(shown[j]));
  frag.append(row);
 }
 list.replaceChildren(frag);
 $('total').textContent=n.toLocaleString('pt-BR')+(n===1?' gibi':' gibis');
 $('progress').textContent=end+' de '+n+(n===1?' gibi':' gibis');
 $('empty').hidden=!!n;$('more').hidden=end>=n;$('reset').hidden=!books.length;
 $('emptyTitle').textContent=books.length?'Nenhum gibi encontrado':'Sua estante está vazia';
 $('tip').textContent=!books.length?'Adicione arquivos CBR, CBZ ou RAR e execute o script novamente.':
   only&&!Number($('nFav').textContent)?'Clique no coração de um gibi para adicioná-lo aos favoritos.':'Tente outro título ou selecione outra pasta.';
}
function filter(reset=true){
 if(reset)limit=96;summary();
 const terms=plain(search.value.trim()).split(/\s+/),f=folders.value.slice(1);
 shown=books.filter(b=>(!only||likes.has(b.u))&&terms.every(t=>b.key.includes(t))&&
   (folders.value==='*'||b.f===f||(f&&b.f.startsWith(f+'/'))));
 const az=(a,b)=>compare(a.t,b.t)||compare(a.f,b.f);
 shown.sort(({az,za:(a,b)=>az(b,a),recent:(a,b)=>b.d-a.d||az(a,b),dir:(a,b)=>compare(a.f,b.f)||az(a,b)})[order.value]);
 render();
}
$('fav').onclick=()=>{only=!only;filter()};
$('reset').onclick=()=>{search.value='';folders.value='*';only=false;filter()};
$('more').onclick=()=>{limit+=96;render()};
for(const id of ['small','large'])$(id).onclick=()=>{compact=id==='small';save(':compact',compact);render()};
for(const el of [folders,order])el.onchange=()=>filter();
let delay;
search.oninput=()=>{clearTimeout(delay);delay=setTimeout(filter,100)};
window.addEventListener('keydown',e=>{
 if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&document.activeElement!==search){e.preventDefault();search.focus()}
});
window.addEventListener('resize',()=>{if(columns()!==cols)render()});
filter();
</script>
</body></html>
'''

if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nEncerrado.")
    except (OSError, ValueError) as exc:
        sys.exit(f"Erro: {exc}")
