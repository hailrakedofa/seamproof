# Seamproof

Seamproof is an offline UTF-8 text diff for reviewing line endings and invisible whitespace. Import two files, separate real content edits from CRLF/LF/CR and stray characters, and share a diagnostic report without sending the source text.

[![Seamproof shows a mixed line-ending change in its interactive seam map](docs/seamproof.webp)](docs/seamproof.webp)

**Try it:** the fictional café handoff has seven changed rows. Only one changes what staff should do: opening moves from **07:30 to 07:00**. The other six are formatting changes, including a Unicode nonbreaking space and a missing final newline. Click a lime seam to see the actual change.

## Quick start

1. Open [**Seamproof.html**](Seamproof.html) on GitHub, choose **Download raw file**, then open the downloaded HTML in a modern browser. No install, server, or connection is needed.
2. Use the demo or choose **Open before file** and **Open after file**. Selecting a seam or index row shows both versions with explicit line-ending markers.
3. **Download JSON report** shares counts, line numbers, and categories only. **Download text copy** turns the after file’s existing line endings into LF or CRLF without changing other characters.

## Preview a clean copy

Use **Prepare a clean copy** below the Line index to choose line-ending conversion, add or remove a UTF-8 BOM, add a missing final newline or remove one, and trim trailing ASCII spaces and tabs. Every option starts untouched. The preview shows the exact input/output byte count and the lines affected by trimming or conversion. If the bytes will not change, there is nothing to download.

- Only the downloaded copy changes; the After input, results, and content-free report stay as they are. A new text edit requires Compare before exporting again.
- Trimming preserves indentation on nonblank lines, nonbreaking spaces, and other Unicode characters. Trailing whitespace can be meaningful even on nonblank lines (Markdown hard breaks, for example), so use the preview before applying it.
- If retaining mixed endings would fuse a bare CR and LF after trimming the only whitespace between them, choose LF or CRLF. If trimming an unterminated whitespace-only last line exposes a final newline, choose whether to keep that exposed newline (**Add if missing**) or remove it (**Remove one**).
- **Remove one** removes one terminal CR, LF, or CRLF sequence, not every blank line. **Add if missing** leaves an empty body empty; otherwise it uses the selected conversion style, the last existing ending, or LF. BOM removal only strips the leading UTF-8 marker, not embedded U+FEFF characters.

## How to interpret it

- File import preserves exact CRLF, LF, CR, UTF-8 BOM, and a missing final newline. Pasted or edited text follows your browser’s newline normalization; reopen the file to restore exact bytes.
- The lime format-only status recognizes spacing and marked controls as well as line endings. Format-only does not mean safe to ignore: whitespace can change the meaning of code, tabular data, or configuration. There is no language parser.
- Rows align against whitespace-collapsed lines, then compare original text. Unmatched runs are compared in order. Moves aren't detected separately; repeated or extensively rewritten blocks can align differently from a word diff.
- The report omits names, hashes, transcripts, and raw lines. Structural details such as changed line numbers and byte counts remain; review them before sharing.
- Each input must be valid UTF-8, non-binary, no more than 256 KiB and 1,200 lines. File data stays in the current tab until you close it or clear it. No storage, telemetry, or external scripts.

## Verification

```sh
node --test test/core.test.cjs
node build.mjs --check
CHROMIUM=/path/to/chromium python test/browser.py ./Seamproof.html --axe /path/to/axe.min.js
CHROMIUM=/path/to/chromium python test/clean-browser.py ./Seamproof.html --axe /path/to/axe.min.js
```

The Node suite includes deterministic cases for alignment, byte-preserving normalization, and the clean copy plan. The cleanup browser suite verifies downloads against literal UTF-8 bytes, including BOM, CRLF, Unicode, blank lines, and optional trimming. Both browser suites use Python Playwright and local axe-core to test downloads, narrow widths, offline use, keyboard, and emulated touch. Headless Chromium was tested; Safari, Firefox, and physical mobile devices were not.

**Share:** Seamproof helps you find invisible differences in two text files, export a content-free diagnostic, or fix mixed line endings in a copy. It runs entirely offline in one HTML file.
