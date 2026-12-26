NODE ?= node
PYTHON ?= python3
.PHONY: all html wasm test
all: wasm

html:
	mkdir -p build
	$(NODE) build.mjs build/GibiFlip-HTML-GET.html

wasm: html
	$(MAKE) -C wasm
	cd wasm && $(NODE) build.mjs --site
	cp dist/wasm/GibiFlip-WASM.html build/GibiFlip-WASM-GET.html

test: all
	$(NODE) tests/enderecos.mjs
	$(PYTHON) -B tests/servidor_test.py
	$(MAKE) -C wasm test
