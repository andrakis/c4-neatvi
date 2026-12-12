// script.mjs -- test-neatvi's keys (README.md here): vi, started with no
// file, makes nv.c, a few lines of C, and edits it with the commands people use
// most. Each step is a checkpoint, where C4IX's screen must be gcc's.
// No Ctrl-C, Ctrl-D or Backspace: c4pc-host -i takes those itself.
const ESC = '\x1b';
export const FILE = 'nv.c';
export const steps = [
  { what: 'a new file', keys: `:e ${FILE}\n` },
  { what: 'typed in, tabs and all', keys: 'i/* nv.c: a file vi made */\n#include <stdio.h>\n\nint main(void)\n{\n\tint fruit = 3;\n' +
      '\tprintf("%d apples\\n", fruit);\n\treturn fruit;\n}\n' + ESC },
  { what: 'gg, 2j, dd, p: a line moved', keys: 'gg2jddp' },
  { what: '/ and cw: a word changed', keys: `/fruit\ncwapple${ESC}` },
  { what: ':s over the file', keys: ':%s/apple/pear/g\n' },
  { what: 'u: undone', keys: 'u' },
  { what: 'G, o, yy, P, x and .', keys: `Go/* the end */${ESC}yyPx..` },
  { what: ':r !: a command\'s output read in (fork, pipe, poll)', keys: ':r !echo piped through sh\n' },
  { what: 'a long line, past the right edge', keys: `o${'0123456789'.repeat(10)}${ESC}` },
  { what: '0, J and A', keys: `0kJA;${ESC}` },
  { what: ':w', keys: ':w\n' },
];
// ... then the Terminal's window made smaller (test-neatvi.mjs: RESIZE),
// and :q. After it the shell's screen is as it was.
export const QUIT = ':q\n';
