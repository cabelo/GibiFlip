EMXX ?= em++
HOSTCXX ?= c++
NODE ?= node
CXXFLAGS := -std=c++17 -O3 -Wall -Wextra -fno-exceptions -fno-rtti
EMFLAGS := --no-entry -sMODULARIZE=1 -sEXPORT_NAME=GibiFlipWasm -sENVIRONMENT=web \
           -sMIN_WEBGL_VERSION=2 -sMAX_WEBGL_VERSION=2 -sFILESYSTEM=0 \
           -sALLOW_MEMORY_GROWTH=1 -sEXIT_RUNTIME=0 -sASSERTIONS=0
.PHONY: all compile test test-webgl clean
all: compile
	$(NODE) build.mjs

compile: src/engine.cpp src/paper.hpp Makefile
	mkdir -p build
	$(EMXX) $(CXXFLAGS) $(EMFLAGS) src/engine.cpp -o build/gibiflip.js

test: all
	$(HOSTCXX) -O2 -std=c++17 -Wall -Wextra -Isrc tests/paper.cpp -o build/paper-test
	./build/paper-test
	$(NODE) tests/module.mjs

test-webgl: all
	ANGLE_DEFAULT_PLATFORM=swiftshader $(NODE) tests/webgl.cjs

clean:
	rm -rf build

