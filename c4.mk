# c4.mk -- neatvi's part of c4's Makefile. c4 includes it from ports/neatvi/c4.mk,
# its submodule, and runs it from c4's root, with c4's tools and variables
# (ports/README.md in c4). Without it, c4 builds everything else, and
# test-neatvi says it was skipped.

# vi is upstream's units, as they are, compiled by c4lc against C4IX's libc and
# linked with it by c4-images.sh: /bin/vi, and /bin/ex, the same program by
# another name (vi.c's main looks at its name).
NVI       := ports/neatvi
NVI_UNITS := vi ex lbuf mot sbuf ren dir syn reg led uc term rset rstr regex cmd tag conf lsp json
NVI_HDRS  := $(wildcard $(NVI)/*.h) $(wildcard src/c4ix/libc/include/*.h src/c4ix/libc/include/sys/*.h)
NVI_CC    := $(call lc32,-c 400000) -O $(IMG_G) -conforming -fno-builtin -c -I src/c4ix/libc/include

.neatvi/%.c4o: $(NVI)/%.c $(NVI_HDRS) $(C4LC_LISP) .img_g | $(LC32_BIN)
	@mkdir -p .neatvi
	$(NVI_CC) $< $@ > /dev/null
	@rm -f .neatvi/$*.pp.c
neatvi-objs: $(NVI_UNITS:%=.neatvi/%.c4o)
PORT_OBJS += neatvi-objs
PHONY += neatvi-objs

# ... and by gcc for the host, the reference test-neatvi holds C4IX's to:
# 32-bit, as c4 is
.neatvi/host/vi: $(NVI_UNITS:%=$(NVI)/%.c) $(wildcard $(NVI)/*.h)
	@mkdir -p .neatvi/host
	gcc -m32 -O1 -w -o $@ $(NVI_UNITS:%=$(NVI)/%.c)
neatvi-host: .neatvi/host/vi
PHONY += neatvi-host

# test-neatvi: c4/tests/test-neatvi.mjs (c4/tests/README.md). The same keys,
# from c4/tests/script.mjs, to gcc's build under a pty and to C4IX's vi in each
# of C4IX's terminals -- the page's console (libjs, panels.js's Terminal), the
# desktop's Terminal (textgrid.c, vi started from its Go menu entry) and the
# c4pc console (c4pc-host, vterm.h) -- whose screens must be gcc's at each
# checkpoint, and whose edited files must be gcc's byte for byte.
test-neatvi: neatvi-host c4bb-images c4pc-host
	node $(NVI)/c4/tests/test-neatvi.mjs
PORT_TESTS += test-neatvi
PHONY += test-neatvi
