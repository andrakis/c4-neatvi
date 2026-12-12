# test-neatvi

`make test-neatvi`, from c4's root (c4 includes this repository's `c4.mk` from
`ports/neatvi`), holds C4IX's vi to gcc's build of the same source.

| file | what it is |
|---|---|
| `script.mjs` | the keys: vi started with no file makes `nv.c` and edits it, a step a checkpoint |
| `hostvi.py` | gcc's vi (`.neatvi/host/vi`) under a pty with `TERM=c4ix`, the keys typed a step at a time, its output and where each step's ended |
| `test-neatvi.mjs` | the runner |

gcc's output is drawn by the page's terminal (`src/c4bb/web/panels.js`'s
`Terminal`, in node) at each step, at the size the terminal under test has. Then
C4IX's `/bin/vi` gets the same keys in each of C4IX's terminals, and after each
step its screen's text must be that one:

- **page**: the page's console. C4IX on libjs in node; what it writes goes
  through panels.js's `Terminal`, 25 by 80. Then `ex nv.c` (`/bin/ex`, the same
  program, starts in ex's mode by its name) must print what gcc's ex prints.
- **desktop**: the desktop's Terminal (`src/winkit/textgrid.c`). vi is started
  from Go > Accessories > Text Editor (vi), in a Terminal of its own, whose grid
  is read back from the text the desktop draws. Before `:q` the window is made
  10 columns narrower and 5 rows shorter: vi gets SIGWINCH and must draw gcc's
  screen at 20 by 70 (gcc's vi had its pty resized at that step).
- **c4pc**: the c4pc console. C4IX on c4pc-host, `-i` for the keys, with
  `--vt-live` writing its `vterm.h` screen as it changes.

In each, `:q` must leave the shell's screen as it was (vi runs on the alternate
screen), and `crc32 nv.c` must give the CRC and size of the file gcc's vi wrote.

A failing step leaves both screens in `.neatvi/t` (`NAME-STEP.want`,
`NAME-STEP.got`), with gcc's runs (`*.host.json`). `node
ports/neatvi/c4/tests/test-neatvi.mjs page` runs one terminal.

Not here yet: vi over ssh with `TERM=xterm` (c4's test-ssh would start it).
