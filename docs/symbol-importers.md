# Symbol set importers

The sets under `symbols/sets/` are made from each title's source by an importer, driven by a curator's config in
`symbols/configs/`. This is how to get from a source repository to a set in the format "Symbol sets" in
[the media registry proposal](media-registry-proposal.md#symbol-sets) describes.

The source repository never changes for us and needs no build rules. The importer fetches it at the config's commit
and builds it itself: baron with `--symbols` and `-vv` for a baron title, beebasm with `-v` and `-dd` for a beebasm one,
the control script under py8dis for a py8dis disassembly. The config holds what only a curator knows, which is which
programs make a set, where a program's memory changes while it runs (so where its regions are cut), and anything the
anchor chooser needs told. Every importer feeds the same anchor chooser (`tools/symbols/anchor-chooser.js`) and the
index's checks.

## Running it

Each importer writes `<id>-<set id>.json` for every set in the config, then `build-index.js` checks them all and
rewrites `symbols/index.json`.

```sh
node tools/symbols/import-baron.js --config symbols/configs/pipeline.json
node tools/symbols/import-beebasm.js --config symbols/configs/nevryon.json
node tools/symbols/import-py8dis.js --config symbols/configs/repton2.json
node tools/symbols/import-acornaeology.js --config symbols/configs/bbc-basic.json
node tools/symbols/import-acme.js --config symbols/configs/<title>.json
node tools/symbols/import-tass.js --config symbols/configs/<title>.json
node tools/symbols/build-index.js
```

`npm run reimport-all` runs every config's importer, the system sets' first, and `build-index.js`, and lists the sets
that changed; with `--check` it exits 1 if any did. It needs every importer's tools and the network.

Every Monday, [the weekly refresh](../.github/workflows/refresh.yml) runs `tools/symbols/refresh.js`, which moves each
config's pins to their latest: a `commit` to the head of its `branch`, or of the repository's default branch if the
config doesn't name one, and a level7 config's `sha256` to what its page hashes to now. It remakes the sets each move
changes and runs the checks below on every title whose sets changed (the in-memory check where the config has one,
and the corpus check for all but acornaeology, ACME and 64tass configs), and keeps a move only if all of that passes.
The system sets move last and remake every config but a level7 one whose page changed and whose move failed (every one,
even when the run names only some). A source whose root `LICENSE`, `LICENCE` or `COPYING`, or the config's
`licenceFile`, changed isn't moved, since its `notice` has to be read again. The refresh opens a pull request with
what it kept, saying what moved and what didn't and why, and a refused or failed move fails the run, so it shows in
the Actions list. It does nothing while an earlier refresh's pull request is open. It runs locally too, with the tools
above, and leaves what it kept in the working tree: `node tools/symbols/refresh.js [CONFIG...]`.

Then the two checks, for any title but a ROM:

```sh
node tools/symbols/corpus-check.js --config symbols/configs/pipeline.json --corpus .registry-corpus/sth-disc
node tools/symbols/check-memory.js --config symbols/configs/pipeline.json
```

`tools/registry/fetch-corpus.js` downloads the corpus into `.registry-corpus/`.

The importers fetch the config's commit into a temporary directory, or take `--source`, a clean checkout of it. Every
importer takes `--verbose`, which lists each name left out and why, and each anchor added to tell another image apart;
all but acornaeology's take `--out` for somewhere other than `symbols/sets`, where a system set needn't be in
`mos-sets.json` yet. They write nothing if a region can't be anchored, if its anchors all match another image in the
build, if a set fails the index's checks, or if the checkout isn't of the config's commit or has changes.

The tools each importer needs, and where it looks for them:

| Importer                 | Needs                 | Found from                                    |
| ------------------------ | --------------------- | --------------------------------------------- |
| `import-baron.js`        | baron 0.5.0 or later  | `--baron`, `$BARON`, else `baron`             |
| `import-beebasm.js`      | beebasm 1.11 or later | `--beebasm`, `$BEEBASM`, else `beebasm`       |
| `import-py8dis.js`       | Python 3, and py8dis  | `--python`, `$PYTHON`, else `python3`         |
| `import-acornaeology.js` | the network           | jsbeeb's ROMs come from `node_modules/jsbeeb` |
| `import-acme.js`         | ACME 0.97 or later    | `--acme`, `$ACME`, else `acme`                |
| `import-tass.js`         | 64tass 1.59 or later  | `--tass`, `$TASS`, else `64tass`              |
| `import-level7.js`       | the network           | `--source`, a copy of the disassembly         |

Getting them, if they aren't on the `PATH` already. A title only needs its own importer's; an importer change needs
them all, since every set has to regenerate unchanged (`npm run reimport-all -- --check`).

- baron: clone [waitingforvsync/baron](https://github.com/waitingforvsync/baron) with `--recurse-submodules`, then
  `cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release && cmake --build build` (CMake, Ninja and a C17 compiler). It's
  `build/src/baron`. The sets here were made with 0.6.0, at `e282549`.
- beebasm: clone [stardot/beebasm](https://github.com/stardot/beebasm), check out `ca2cc5f`, and `make code` in its
  `src`. It's `beebasm` at the top of the checkout.
- ACME: Debian's and Ubuntu's `acme` package is 0.97.
- 64tass: Debian's and Ubuntu's `64tass` package is 1.59.
- py8dis: nothing to get, since the importer fetches the commit the config names; Python 3 runs it.

Build them outside the repository and pass them as `$BARON`, `$BEEBASM`, `$ACME` and `$TASS`, rather than trusting
whatever `baron` or `beebasm` is on the `PATH`; Ubuntu's snap beebasm is too old.

Baron before 0.5.0 wrote a flat symbol dump, which the importer refuses. The in-memory check doesn't read the dumps,
so any baron that builds the source does for that. For beebasm, the sets here were made with
[stardot/beebasm](https://github.com/stardot/beebasm) at `ca2cc5f`; Ubuntu's snap of 1.10 can't write under `/tmp`,
where the build runs. The corpus check and the in-memory check take the same `--source`, `--baron`, `--beebasm`,
`--py8dis` and `--python` as the importers, since they build the title the same way (`tools/symbols/title-build.js`
picks the importer from the config). The py8dis importer fetches py8dis at the config's commit, or takes `--py8dis`, a
clean checkout of it. The in-memory check also takes scenario names to run only those, and `--shots DIR` to save the
screenshots a scenario asks for.

## A title's config

`symbols/configs/<title>.json` names the title's sets and says where each is cut, in the source's own names. Nothing
in it is an address list; the names come from the build. This is a baron title's; the
[beebasm](#beebasm-titles), [py8dis](#py8dis-disassemblies) and [acornaeology](#acornaeologys-roms) sections say how
theirs differ.

- `id` is the prefix of the title's set files.
- `name` is the title's name in [the titles list](../symbols/titles.md), which a config with more than one set needs;
  one with a single set is listed under its set's `title`. Every importer's config can have it.
- `licence`, `notice`, `madeFrom`, and `home` if the author has a page of their own for the work, are copied into
  every set. A `notice` doesn't name the pinned commit, since each set's `source` links what was read at it: a link
  there would make every move of the pin rewrite the whole notice.
- `source` says where the source is and what of it to assemble.
  - `assembler` is `baron` unless it says `beebasm`.
  - `repository` and `commit` pin the source. Each set's `source` links the tree there, or the file `link` names
    where the work is one file of a bigger repository, and for a repository on GitHub each name links to the line
    that defines it at that commit. `branch` names the branch the weekly refresh moves `commit` along, if it isn't
    the repository's default.
  - `assemble` is globs, from the repository's root, of every source to assemble, not only those that make a set,
    since the anchors are chosen against everything the title puts in memory.
  - `defines` predefines symbols, name to a baron expression, passed as `-D name=expression`. This is for what the
    title's own build passes (a build stamp the code prints, say), without which the source wouldn't rebuild the disc.
    A value can instead be `{ "file": "$.!BOOT", "after": "*| GAME " }`, the text in that file of `disc` after
    `after` to the end of its line, as a string (refused if it holds a quote): a stamp the disc's `!BOOT` prints,
    which changes with every disc.
  - `disc` is the original disc in the repository, the one the source rebuilds, and the disc the in-memory check
    boots. Where the config lists `madeFrom`, its image key has to be one of them; where it doesn't, its key is the
    sets' `madeFrom`, which suits a disc the repository rebuilds as it changes.
- `rom`, for a sideways ROM, is `{"file": ...}`, the file the build makes that is the ROM (its SECTION's `filename`).
  Its key replaces any `madeFrom` in the config and is the sets' `madeFrom`. The anchors tell it apart from every ROM
  jsbeeb has (a copy of it among them is the same image, so isn't one to tell apart), and the in-memory check puts it
  in sideways RAM. Its
  sets keep no globals, since jsbeeb shows a set's globals whenever the ROM is merely paged in (jsbeeb#1252): what
  would be one is left out, which `--verbose` says.
- `leftToSystemSets` lists INCLUDEd files whose names the MOS's set already gives as globals. The listing doesn't mark
  where an INCLUDE ends, so these are the `=` names shown straight after the INCLUDE line.
- `bytesPerAnchor` and `spreadAnchors` ask for at least one anchor per that many bytes of a region, up to that many,
  before the anchors that tell other programs apart.
- `check` is the module of scenarios for the in-memory check, `<title>-check.js` beside the config.
- `sets` each have an `id`, a `title`, the `sources` that make it, and its `regions`, and can also have
  - `stripScope`, a scope that wraps the whole program, left off its names;
  - `tableSizes`, tables written with an index, by name, with how far the index goes (an expression);
  - `moves`, labels of the copies that put the program in place, whose stores don't keep anchors off what they copy.
    A label takes the store it's on, and if a loop in its section branches back to it, the loop's indexed stores up
    to the last branch back;
  - `globalsSections`, sections whose labels are the program's globals (zero page, say, which holds no code and which
    every program writes, so couldn't be anchored).
- A region is a SECTION (`section`, plus `source` if it's not in the set's first), or the part of one between `from`
  and `to`, expressions in the source's names (`pl.encrypted - 1`, `menu_screen + &700`). It can also have
  `overwritten`, for run-once code that something else writes over when it's done, so only its own stores keep
  anchors off its bytes; and `avoid`, `[from, to)` ranges no anchor may cover beyond what the chooser finds itself.

## Names

How the baron importer picks names. Every label in the listing has to agree with the symbol dump, or the import stops;
the dump is what baron resolved, and the listing is where the scopes, sections and bytes come from.

- Labels go to the region of the section they're assembled in, qualified with their scopes
  (`select_sprite.down_not_0f`), less the set's `stripScope`. A label at a section's exclusive end (`main_code_end`) is
  in no region and is left out, as is anything in an anonymous scope (baron's `@` names).
- A virtual section's labels (`SECTION zero_page, org=&00, virtual=TRUE`) are globals, since the section keeps no
  bytes. A program can include another's layout just to reckon offsets from it, so a label no instruction uses as a
  memory operand is kept only if some statement mentions it (`EQUW slot_28`, `LDA #LO(io_maps)`, but not a `=` line
  or a string) and a statement reserving space (a SKIP, or an EQUW that keeps no bytes) starts at it.
- `=` names count as addresses when an instruction uses them as a memory operand: the operand's first name, not after
  `#`, not a FUNCTION's result, and not one `leftToSystemSets` covers. Such a name goes to the region it points into
  if only that region's code uses it, and is a global otherwise.
- A region or the globals give an address one name. In a region, a baron scope's own name wins over the labels
  inside it (`pl` over `pl.start`), then the label written last, nearest the bytes (`tune` over `sound_data`). In
  the globals it's the `=` name or virtual section label the most instructions use as a memory operand; a label of a
  `globalsSections` section, or a virtual one only data mentions, counts as used by none.
- Where the globals name an address outside every region more than one way, the name most instructions use stays
  the global. Each other name whose uses are all in the set's regions goes in the region's scopes instead, one for
  each routine that uses it, a caller setting a routine's parameters included. That's baron's `ZA_AUTO`, which gives
  routines that never run together the same zero page. A routine is the outermost baron scope under `stripScope`, if
  it has a name, or else the one instruction. A routine using two names for one address keeps the
  one it uses most, and where that's the global's, leaves the address to the globals.
- Each name's place is the file and line the symbol dump says defines it (`src/game.6502#L120`), which goes in the
  set's `places` for a GitHub repository. There, a name the dump gives no place stops the import. A `defines` entry
  (Scorched Earth's `BUILD`) has no line, so it's never a name in a set.

Every importer links names back to the author's own work where it can, with the set's `home`, `nameLink` and
`places`. Source on GitHub links to the line at the pinned commit; an acornaeology disassembly links to its per-address
anchors. Where the author has no site of their own, `source` is the only link.

The level7, beebasm, acornaeology and ACME importers leave a title's name for an address a system set's globals name to
the system set (its workspace names, which name only the MOS's own code, leave the address free), unless the address is
in zero page or page 3 and the code in the set's regions stores to it (`ownedIfStored` in `anchor-chooser.js`). `&F4`
and `&FC` don't count, since games write them in the MOS's sense (the paged ROM copy and the IRQ's saved A). The baron
and py8dis importers have no such rule: baron leaves names from INCLUDEd OS files by `leftToSystemSets`, and py8dis
always leaves out `acorn.py`'s.

## Anchors

Candidates are runs of 4 to 8 bytes of the region's own statements: whole instructions from an instruction's start
(aiming for 6 bytes), or data from any byte. A candidate is out if any of its bytes is

- reached by a store whose target the instruction gives (an indexed store reaches 256 bytes, or all of zero page,
  unless `tableSizes` says otherwise), except that a run-once region only minds its own stores, and the copies in
  `moves` don't count;
- in a block the code hands the OS (`LDX #LO(block)`), which OSWORD, OSFILE and OSGBPB write results into, from its
  label to the next one that starts code or another block, 18 bytes at most;
- SKIP or SKIPTO padding, or under a label with `unused`, `leftover`, `junk`, `spare` or `stray` as a word of any of
  its scopes, up to the next label;
- in a BASIC program (a section saved to run at `&8023`), its first line, any line's CR, number and length, or a REM's
  text (but not code in the REM);
- in `&FC00-&FEFF`, or in an `avoid` range;

or if the run calls into the MOS (`JSR` or `JMP` to `&C000` up), has two NOPs together (where cheats poke), has fewer
than four different bytes, or appears twice in the region.

From those it picks about one anchor per `bytesPerAnchor` of the region (`spreadAnchors` at most), spread over it,
preferring a label, then code, then the most different bytes. Then it looks at every other image of the region's
addresses in the build (every section of every source where it runs, every file where it loads). An image that holds
all the anchors and agrees with them gets another anchor where it differs, or the import fails. Another program's
image of any part of the region gets an anchor inside that part where it differs, if there is one, so that a
leftover stops matching once part of it is overwritten; when there isn't one the importer prints a note.

## The checks

The corpus check places every complete DFS file on every disc in the corpus at its load address and lists, for each
region, every title whose files hold all its anchors, with how much of the region they hold and how much of that is
identical. 90% identical or more is the same code (a crack, a compilation); anything less is a collision, and the check
exits 1. Since files sit at their load addresses, code a program moves to where it runs is only compared with other
titles' files that load there.

The in-memory check boots the title's disc in a headless jsbeeb (a B with DFS 1.2 unless the scenarios' `machines` names
another model, a second processor, or no SHIFT+BREAK, or for an assembled title another `disc` or `rom` of its checkout)
and, at each moment a scenario picks, lists the regions whose anchors all match, in whatever is paged in or in the
sideways bank the moment names (`bank`), or a Master's shadow or main RAM (`shadow: true` or `false`). A moment fails
unless that's exactly the regions expected, or if two matching regions overlap (of one set or two), since the debugger
then shows neither. A config (an assembled title's too) can name a UEF `tape` as it names a `disc`, by the zip's URL, the image in it and its tape
key. The check runs its first program with `*TAPE` and `CHAIN""` when the config has no disc, or the scenario's
`machines` entry says `tape: true`; otherwise it boots the disc.

The corpus check doesn't take an acornaeology or ACME config. For a ROM, the importer's own comparison against every ROM
jsbeeb has stands in for it, and `tests/symbols/test-shipped-rom-sets.js` checks the set against those ROMs.

## What the baron importer gets wrong

- A name for an address the globals name another way is lost if any of its uses is outside the set's regions, since
  scopes only cover code in them, or if it's a label of a `globalsSections` section, which no instruction counts as
  using.
- The operand rule misses `=` names the code reaches only through an immediate's `LO()`/`HI()`, a FUNCTION or a table
  of addresses, and takes a name used only in dead code as readily as any other.
- Stores through a pointer, or by the OS into a block it wasn't passed with `LDX #LO(...)`, aren't seen. The
  `LDX #LO(...)` rule also over-blocks OSCLI strings, which the OS only reads.
- The config's hand-written knowledge (where to cut, table sizes, moving copies) is by name, so a change to the code
  needs the config looked at; a misspelt name stops the import.
- The "another program's image" rule adds anchors for meetings that never happen: PIPELINE's MISSION gets one in
  TITLE's unpacker page and one in the game's loader, which no route through the menu puts beside it.
- Data anchors in text land wherever the spread puts them.

The importer reads operands back out of the `-vv` listing's text, which is why it can't follow a FUNCTION, until
baron gives the symbol each operand was written with ([baron#14](https://github.com/waitingforvsync/baron/issues/14)).

## beebasm titles

A beebasm title's config differs from a baron title's in a few ways.

- `source.assemble` is the one main source, and `source.directory` is where beebasm runs (the repository's root if
  none), since beebasm finds an INCLUDE from where it runs rather than from the file that INCLUDEs it.
- A region names a saved file, `file`, as its SAVE writes it (`"../build/CODE"`), instead of a section, and can be cut
  with `from` and `to`. beebasm has no sections; a SAVE writes whatever is in memory between two addresses.
- `rom`, for a sideways ROM, is `{"file": ...}`, the saved file that is the ROM. Its key is the sets' `madeFrom`, the
  anchors tell it apart from every ROM jsbeeb has, and the in-memory check puts it in sideways RAM.
- A region can instead be code the saved file holds where it loads but its loader copies to run, assembled at its run
  address and copied into the file with `copyblock`, which the listing doesn't show and a CLEAR then evicts. It has
  `file`, `from` and `to` (where the bytes are in the saved file), `runsAt` (where they run), and `block`, any
  (non-internal) label in it, which says which of the blocks assembled at that address it is. Its names, statements and
  anchors are the listing's at `runsAt`, and its statements are checked against the file's bytes; data the listing
  doesn't show as a statement isn't. The region's `start` and `end` are run addresses, so it can't be cut with `from`
  and `to` again. Each block is its own image, named by its file, `from`, `to` and `runsAt`, so a block is told apart
  from another assembled at the same address. An error names the region, not the set.
- A set's `moves` are labels of copy loops, as in the baron importer, though not tied to a section: their indexed
  stores don't keep anchors off what they copy. Stores are read from the code of the files the set's regions cover, so
  a loader whose own code isn't in a region keeps nothing off. A move that names no label, or matches no copy loop or
  store in the set's regions, is an error.
- A `SAVE` with no filename saves as `jsbeeb-symbols.out`, the default output file the importer gives beebasm (in the
  copy of the checkout it runs in), so a region names it as its `file`.
- `source.allowMnemonicMacros: true` runs beebasm with `-w`, for a source whose macros are named like mnemonics
  (`macro incw`), as its Makefile does.
- `source.defines` is a map from a name to a beebasm expression (`"MUSIC": "1"`), assigned in the wrapper before the
  source is INCLUDEd, which is what `-D name=value` does; a title whose Makefile assembles each program with its own
  flags gets a config per program. There's no `stripScope`, `tableSizes`, `globalsSections` or `leftToSystemSets` yet,
  as nothing has needed them.

The build copies the checkout (a SAVE writes wherever its source says) and runs beebasm with `-v -dd -labels` on a
wrapper that INCLUDEs the main source and then PRINTs each name the sources assign with `=`, since beebasm's dumps
hold labels only. A name the wrapper can't PRINT, because it was assigned inside braces or a loop, is dropped and the
build run again. A file a PUTFILE, PUTBASIC or PUTTEXT can't open (one the source's own build generates, like
Frogman's maps) gets an empty stand-in, since only the disc image would hold it.

Names and anchors come out much as for baron, with these differences.

- beebasm doesn't say where a saved file starts, so the importer takes the address, among those listed before its
  SAVE, from which the file agrees with every statement it covers and covers the most. Its statements are those in
  memory when it was saved, so a block assembled over another after a CLEAR belongs to the files saved after it, and
  only statements that show bytes count. SKIPTO and ALIGN padding never anchors. A file that agrees with no statement
  (one a SAVE writes after a CLEAR from INCBINned data, which the listing doesn't show) is left out, and only stops
  the import if a region or the ROM is that file; its labels are then treated as `=` names.
- A label in a scope with no label of its own (a FOR loop's pass, a macro's call) is left out, as baron's `@` scopes
  are, and so is any label a macro makes. A label exported with `.*name` is named alone, as the source calls it, and
  braces with no label whose first label is exported (`{ .*routine ...}`) take its name for the labels inside.
- A label no saved file holds (zero page workspace laid out with `ORG 0` and SKIPs) is treated as a `=` name.
- A `=` name counts as an address when a source that defines one of the set's labels writes it first in a
  non-immediate operand (`LDA ptr`, `STA (vec),Y`), an instruction of the set's files uses its value as a memory
  operand, the MOS set doesn't name that address, no label of the set's regions is at it, and no other name passing
  the same tests has the same value. Names that share a value are all left out, since the listing's operands are
  numbers and which name an instruction was written with is never known. A ROM's set keeps no globals, since jsbeeb
  shows them whenever the ROM is merely paged in; `leaveOut` is regular expressions for names to leave out.
- An OS block is an `LDX #lo` beside an `LDY #hi` that make a label's address.
- The original disc's files, where its catalogue loads them, are among the images the anchors are chosen to tell
  apart.
- Each name's place is the line of an INCLUDEd file that defines it, as a label (`.name`, or `.^name`, which keeps its braces' scope as beebasm's label dump does) or with `=`,
  outside strings and comments. A scoped name (`start.loop`) is found by following the braces, else by its last part.
  Where more than one line defines a name, beebasm runs again on a copy of the source with a PRINT after each
  definition on those lines, and the name keeps the lines that printed, so a name an IF and its ELSE both define is
  linked to the branch taken. A line prints if any definition on it is assembled. A name that no line, or still more
  than one, defines stops the import.

What it gets wrong, beyond the baron importer's list: names shared by code that doesn't run together (a sound driver's
and a title screen's workspace at one zero page address) are left out; a `=` name used only in an expression's later
term (`LDA base + ptr`) or a macro's argument isn't seen as an operand, and the text search takes a name in a comment
as readily as one in code; a label in braces that don't start at it (`.routine LDA #0 : {`) loses its scope's name, and
every label inside is left out, as are a routine's private labels in braces that start with a plain label; and a file
loaded in one place and run in another is only compared with the corpus where it loads, so the corpus check never sees
Nevryon's CODE (loaded at `&0E00`, run at `&1100`).

## py8dis disassemblies

A [py8dis](https://github.com/ZornsLemma/py8dis) disassembly is a control script that loads a binary, says where
pieces of it are `move()`d to run, and names addresses. `py8dis-dump.py` runs the script under py8dis, lets it trace
and classify the binary as it would to emit assembly, and prints what py8dis then holds as JSON: each piece where it
runs, every instruction and data line with its bytes, and every name with the move it was given in. So the names and
anchors never come from py8dis's assembly output. The importer runs Python with `-I` and `-B` from a directory of its
own, so neither checkout's files get imported by accident or gain any.

The config differs from a baron title's in these.

- `source.script` is the control script, from the repository's root. `source.directory`, if given, is where it runs
  (and so where the paths it loads from start); otherwise it runs in its own directory.
- `source.assembly` is the assembly the repository holds (`repton2.s`), if any. On GitHub, each name links to the line
  that starts with it, as a label (`name:` or `.name`) or a constant (`name =`), and a name that no line, or more than
  one, starts stops the import.
- `py8dis` gives the `repository` and `commit` of the py8dis to run it under, and a `branch` as `source` can.
- `disc` is the disc the in-memory check boots, when the repository has none: the `url` of a zip, the `image`'s path
  in it, and its `key`.
- A region is `from` an address `to` another (the end of `from`'s piece if not given), expressions in the script's
  names. It has to lie in one piece: the one running at `from`, else the one holding the name `piece` gives, where two
  run at the same address (`from` is then the piece's start if not given). With `loaded`, it's the binary where it
  loads instead, as a ROM sits in memory.
- `rom`, for a ROM, is its file under jsbeeb's `public/roms/`, or for one jsbeeb doesn't have, the `url` of a copy
  and its `key`, which the in-memory check fetches and puts in sideways RAM. The binary has to be that ROM, which gives
  the sets' `madeFrom`, and the anchors tell it apart from every other ROM jsbeeb has and from their own copies of the
  code it moves (the same Tube host at `&0400`, say), found by the runs of 8 bytes they share.
- `leaveOut` is regular expressions for names to leave out, such as a script's placeholders (`XXX` in DFS 2.26's).
- `moves` and `tableSizes` are expressions too, since a script names few of the instructions it traces
  (`boot_relocate_0380_loop + 3`). A table is the store's operand exactly, so `STA table+1,X` is `table + 1`. A move
  can name a copy loop's first instruction; the loop is the one in the piece with an instruction there, or in any
  piece if none or several have one.

A name goes to the region holding its address in its move's piece, or in the binary as loaded for a name no move gave.
One in a piece no region holds (a loader the disassembly added) is left out; one outside every piece is a global. The
first name the script gives an address wins. A name given two addresses stops the import, since a config expression
using it couldn't say which it means. The names py8dis makes up (`l0070`, `sub_c1234`), expressions (`zp_ptr+1`),
constants, and `acorn.py`'s OS and hardware names are left out.

For anchors, nothing marks the blocks code hands the OS, py8dis has no SKIP, and every store counts, the
disassembly's own loader included, unless `moves` says it's a copy.

Control scripts written in September 2021 import `trace6502` and call `acorn.add_standard_labels()`, which py8dis has
since renamed; `py8dis-dump.py` puts them back so such a script runs unchanged.

## acornaeology's ROMs

[acornaeology](https://github.com/acornaeology) publishes annotated disassemblies of Acorn's ROMs, each version with a
JSON file (dasmos's schema 4) of every statement with its bytes and labels, plus `external_labels` for addresses outside
the ROM. `import-acornaeology.js` makes a set per version from those, one config per repository.

A config has `"importer": "acornaeology"` and

- `licence`, and `source`, with the `repository`, the `commit` and the `licenceFile` whose text becomes the sets'
  notice;
- `globals`, the ranges whose `external_labels` become each set's globals, and `bytesPerAnchor` and `spreadAnchors`, as
  for baron;
- `otherRoms`, by `url` and `key`, copies the anchors must tell apart beside jsbeeb's own (other variants of the ROMs);
- `check`, the in-memory check's scenarios;
- `sets`, one per version, each with an `id` (its set's file name), a `title`, the
  `disassembly` JSON's path, `home`, its page on acornaeology's site, and
  - `rom`, its file under jsbeeb's `public/roms/`, or the `url` of a copy and its `key`; the importer refuses a JSON
    whose bytes aren't that ROM's;
  - `regions`, each a `name`, `start` and `end`. A sideways ROM is cut at `&9000` and `&B000`, for the reason the
    proposal gives. A region's `sameCodeIn` names other ROMs' images (as the importer's messages do,
    `b/DFS-1.2.rom bank 0`) that hold the same code, with a few bytes changed; its anchors keep off those bytes, so it
    matches there too, and the importer refuses an image that differs in more than a tenth of the region. A name on a
    statement such an image changes is left out, and the importer notes it;
  - `globals`, if the version's differ from the config's.

Each statement's label goes to the region holding it, and so do the labels dasmos puts inside an item (`sub_labels`).
Where an item has more than one label, the first wins. Code the ROM copies elsewhere to run (an item with a
`binary_addr`) has no region yet, so its labels are left out. A name outside the ROM is a global if it's in a `globals`
range and no system set names its address, so the MOS's names for its vectors stay the MOS's; where two share an
address, the one the JSON's `memory_map` describes wins. Constants and comments are never read. Each name links to its
address's anchor on the version's page (`id="addr-800E"`), or a name inside an item to the item's; the page only has
anchors inside the ROM, so globals get no links, and a name in the ROM with no anchor stops the import.

For anchors, the whole ROM is one section with no stores. Every bank the ROM's size of every ROM jsbeeb has, the other
versions' ROMs and `otherRoms` are images to tell it apart from. Then every set is matched against each of those ROMs,
and every bank of every ROM jsbeeb has, as if it were paged in where the disassembly runs, and the import fails if any
ROM matches two regions over the same addresses; the importer prints what each ROM matches. The in-memory check puts the
version a scenario's machine names in `sideways` into sideways RAM.

The sets aren't `system`, so BASIC's workspace names only name BASIC's own code's operands, and a game run from BASIC
keeps its own names for the zero page they share. But the address column shows a matching set's globals for any
address no other matching set names, and a ROM's set matches whenever the ROM is paged in, not only while its code
runs. A filing system's ROM stays paged in while a game runs from disc, so its globals would land on the game's memory;
such a ROM's set has none until the client can scope them (jsbeeb#1252).

The Master Compact's PMFS 136 (`pmfs.json`) is the pointer and mouse driver from the Welcome disc, an 8 KB sideways ROM
that is only code up to about `&8C00`, so it has one region, `&8000-&9000`, and no globals. Its in-memory check runs it
in sideways RAM on a Master (jsbeeb has no Compact) and stops where it decodes a `*MOUSE`, since a plain `*HELP` never
reaches it. Its names are acornaeology's own reverse engineering, under the repository's MIT licence (copyright Acornaeology); its
references to Tom Seddon's Master MOS disassembly are for the OS calls it relies on.

acornaeology's other disassemblies have no sets. ADFS 1.30 (jsbeeb's `b1770/zADFS.ROM`) took its first names from
Dominic Beesley's ADFS-multi-target, converted by a script in the repository, and its workspace names from that
reassembly's `workspace.inc`; neither that nor Hoglet's ADFS130 has a licence, and which names acornaeology chose
itself can't be told from the history. The 6502 Tube client runs in the second processor, whose memory jsbeeb's
debugger doesn't show; the Econet bridge isn't a BBC Micro; and the Voltmace drivers are disc software.

## ACME sources

`import-acme.js` makes a set per version of a ROM from [ACME](https://sourceforge.net/projects/acme-crossass/) sources,
one config per repository, such as TobyLobster's MOS reassemblies. Ubuntu's `acme` package is 0.97.

The build assembles each version's source in a copy of the checkout with `-r` for the report, which gives each line's
address and bytes, and `-l` for the symbol list. ACME lists only global symbols, and the names in such a source are
mostly local (`.name`), so the copy it assembles has a global alias after each line that starts by defining a name.

A config has `"importer": "acme"`, an `id`, and

- `licence`, `notice` and `home`, copied into every set, and `system` for the MOS's sets;
- `source`, the `repository` and `commit`;
- `globals`, the ranges whose `=` names can be globals, `workspace`, for a system set, the ranges whose `=` names
  are its workspace instead (no range in both), and `bytesPerAnchor`, `spreadAnchors`, `otherRoms` and `leaveOut`
  as for acornaeology and py8dis;
- `check`, the in-memory check's scenarios;
- `sets`, one per version, each with an `id`, a `title`, the source to `assemble`, its `rom` (jsbeeb's file, or a `url`
  and `key`), its `regions`, each a `name`, `from` and `to` (expressions, as for baron) and optionally a `sameCodeIn`
  as for acornaeology, and optionally its own `home`, `pages`, `globals` and `workspace`.

The source has to assemble to the ROM's bytes in every region. Each label assembled into a region is named there, the
last written winning where two share an address. A `=` name is a global if an instruction uses it first in a
non-immediate operand, its address is in a `globals` range, and the system sets' globals don't name it (unless the set
is one of them); where several share an address, the one the most instructions use wins. One in a `workspace` range is a
workspace name in the same way. Each name links to the line that defines it, or, for a version with `pages` (a
`directory` of the checkout and the `url` it's published at), to the paragraph anchor (`id="SP21"`) before the line of
those HTML pages that defines it. A name defined in more than one place, or in none of the pages, stops the import.
Anchors are chosen and every ROM is matched as for acornaeology.

Only the names in the source the config names are read, not those of files it includes, and a source of a program loaded
from disc has no config of this kind yet. A read register and a write register at one address get one name, the one the
most instructions use.

## 64tass sources

`import-tass.js` makes a set per version of a ROM from [64tass](https://sourceforge.net/projects/tass64/) sources, one
config per repository, and is `import-acme.js` with a different build: it takes the sets, anchors, globals and links
from it, and reads a source as below. Debian's and Ubuntu's `64tass` package is 1.59.

The build assembles each version's source in a copy of the checkout with `-L` for the listing (and `--line-numbers
--verbose-list`, so every line has its bytes and its file), and `-o` with the version's `section` for the ROM. The
listing says, for each line, which file and line it came from (so a name defined in an included file links to that
file), a label's address, a constant's value (`=` its value) and the bytes. It does not say its source line reliably
where that has tabs, so the text of a line is the source's own, read from the checkout by that file and line. The
listing's columns after the first few are as wide as its widest line, so the bytes are read from where the header puts
them. It keeps the statements whose bytes are the ROM's, since other sections may share its addresses.

A config has `"importer": "tass"` and what an ACME config has, with these differences:

- `tassOptions`, 64tass's options for every version (`--m65c02`, `--nostart` and `--case-sensitive`, say);
- each set has `assemble`, `section` (the output section that is its ROM; a source with no sections omits it and gives
  its default output), `base` (where it runs, `"&C000"`), `rom` and `romOffset` (where the ROM starts in that file,
  `"&0"` if omitted; a Master's MOS is the first 16K of its image);
- a set can have `romFrom`, where its ROM image starts when that is only the end of what the source assembles (the 2K
  ROM jsbeeb has of the second processor's 4K source);
- there are no `pages`; names link to their line in the file that defines them.

A name that is defined more than once, as a block's own `loop` or `done` are, or a macro's label each time it's used,
is left out, since a symbol set holds one address for a name. A name not at the start of a line isn't seen. Names that
are placeholders (`LC000`) are for the config's `leaveOut`. A section that overlaps another's addresses is checked only
where its bytes agree with the ROM's, and its labels aren't filtered, so a clashing name there is the config's
`leaveOut` to remove. No statement in the ROM at all is an error.

## The MOS

`symbols/configs/bbc-b-mos.json` makes the B's MOS sets, `bbc-b-mos-1.20` (the one jsbeeb's B runs), `1.20-us`,
`1.20-de` and `0.10`, and `bbc-bplus-mos.json` the B+'s `bbc-bplus-mos-2.00`, from Toby Nelson's reassemblies, each
against the ROM jsbeeb has. 1.20 is built from `docs/mos/os120_acme.a`, the source of the annotated pages its names link
to. 2.00's source fills `&FC00-&FEFF`, which jsbeeb's copy of the ROM leaves as `&FF` and no region covers.

The German MOS differs from 1.20 in its boot message, at `&C303-&C30F`, and one byte at `&DB6D`, where its offset is
loaded. So 1.20's set is cut there into `low` (to `&C310`, since the font before the message is the same in every other
MOS jsbeeb has and can't be anchored on its own), `middle`, `boot` (`&DB67-&DB6E`), `high` and `top-page`, and its
`middle`, `high` and `top-page` have `sameCodeIn` the German ROM, matching it too. The German set is only `low` and
`boot`, with no globals, which 1.20's give it.

Each MOS keeps as globals the names any program means the MOS's way: page 2's vectors and OS variables, page `&D`, the
I/O, and the zero page other code is meant to read: the keys last and first pressed at `&EC-&ED`, which games poll, the
OSBYTE and OSWORD registers a sideways ROM is handed at `&EF-&F1`, the command line pointer at `&F2-&F3`, the paged ROM
copy at `&F4`, the ROM filing system's ROM number and pointer at `&F5-&F7`, the IRQ's saved A at `&FC`, the BRK pointer
at `&FD-&FE` and the Escape flag at `&FF`. The rest of its zero page from `&D0`, the VDU, keyboard and tape workspace,
and page 3, the VDU and filing system variables, are its workspace, which a game that takes over the machine reuses:
cassette Elite's own variables are at `&D1-&E1` and its commander data in page 3. 0.10 lays its zero page out
differently, so its ranges are its own: its keys are at `&D7` and `&ED`, its saved A is at `&DE`, and it has no paged
ROM.

`bbc-master-mos.json` makes the Master's `bbc-master-mos-3.20` from [Tom Seddon's disassembly](https://github.com/tom-seddon/acorn_mos_disassembly),
assembled with 64tass from `mos320.s65` into the first 16K of jsbeeb's `master/mos3.20`, byte for byte. Its names are
mostly Tom's own, and its `licence` is CC-BY-NC-4.0 for the names of Toby's and Robert's it also holds; the `notice`
says who agreed to what. Its placeholders (`LC000`) and the names that end in `rts` and an address (`rtsC035`) are left out. Its
in-memory check stops in the VDU driver, since `&C000-&DFFF` reads as RAM at BASIC's prompt. The set's top page differs
from the Compact's OS 5.1 in 32 bytes, so does not match it too.

jsbeeb has no model with the US, German, 0.10 or B+ MOS, so their in-memory checks only show them matching nowhere
else; `tests/symbols/test-shipped-rom-sets.js` puts each ROM at `&C000` and checks which sets it matches.

## NFS and ANFS

`symbols/configs/nfs.json` makes a set for each of the fourteen versions in
[acorn-nfs](https://github.com/acornaeology/acorn-nfs), `nfs-3.34` to `nfs-3.65` (8K) and `anfs-4.08.53` to `anfs-4.26`
(16K). jsbeeb has ANFS 4.25; the others come from mdfs.net, whose copies are byte for byte the repository's, except NFS
3.35D, which mdfs.net doesn't have, and NFS 3.62, where mdfs.net has another variant. Those two come from the repository
at the config's commit; the BBC Micro ROM Library lists both by the same SHA-1. MAME's `bbc_rom.xml` agrees for 3.34,
3.34B and ANFS 4.08 to 4.25; its NFS 3.60 is another dump, with a different SHA-1.

jsbeeb's `b/DFS-1.2.rom` is DNFS 1.20, whose first 8K is NFS 3.60 with a few bytes changed, and `us/USDNFS.rom` is DNFS
1.00, holding NFS 3.40 the same way. So those two versions' `low` and `high` regions have `sameCodeIn` the DNFS, and
`high` stops where DNFS's DFS starts, with the rest of the NFS a region of its own, `tail`. The names on the statements
DNFS changes (`title`, `cmd_net_str`, `service_handler` and `return_2`) are left out. On jsbeeb's B with DFS 1.2, NFS
3.60's names show whenever the ROM is paged in.

NFS 3.62 differs from 3.60 in its version number (in two places), two bytes at `&8C57` and a routine written into the
padding at `&9FB5`. ANFS 4.26 differs from 4.25 in six bytes below `&9500`, the OSWORD 14 routine at `&A89A-&A931`, and
a routine in the padding at `&BFF7`. Where the two are the same bytes, two sets' regions would both match and the
debugger would show neither, so the older version's region names them in both: 3.62's set is its `low` region and its
`patch`, with 3.60's `high` and `tail` matching it too, and 4.26's is `low`, `middle` and `patch`, with 4.25's `high`
(cut at `&BFF7`, before the padding) matching it.

The sets have no globals, for the reason above: on jsbeeb's B with DFS 1.2, DNFS is paged in while a game runs from
disc.

`otherRoms` are mdfs.net's Electron NFS 3.35E, whose second half 3.35D's anchors otherwise matched, and the B's ANFS
4.21. mdfs.net's ANFS 4.25a (one byte fixed) and its NFS 3.62 match their versions' sets, rightly.

The in-memory check puts each version in sideways RAM, on a B with the 1770 DFS, or a Master for ANFS 4.21 and later,
and stops at its service entry during `*HELP` (`*HELP NET` on the Master, where a plain `*HELP` never reaches it);
then on a B with DFS 1.2, NFS 3.60 matches in DNFS. The NFS and ANFS code each copies to the Tube host pages and zero
page has no region; DFS 2.26's `tube` set already matches DNFS's page 5.

## PIPELINE

`symbols/configs/pipeline.json` makes one set per program from
[pipeline-disasm](https://github.com/mattgodbolt/pipeline-disasm). Each program runs on its own with its own zero page,
so a set per program keeps the game's `&70` (`cell_x`) apart from the Graphics Designer's (`sprite_width`) and the
GRAPHIC stub's (`sectors_this_read`). A stub and the program it loads are often in memory together, but not always,
so they're separate sets; the three stubs are one source assembled three times, told apart by their anchor at
`read_whole_run`. WDATA, which the Level Designer loads at its start and keeps, is a region of the Level Designer's
set. IO, LEVEL1 and DEFAULT come in as their programs' globals, and the other data files are pictures or `*EXEC` text.
MENU and MISSION are BASIC, but each holds labelled machine code (MENU's scroller, MISSION's scrambler in a REM), so
each has a set.

Where the regions are cut:

- The game has its loader (H.GAME as loaded at `&3000`, `overwritten` by IO) and the four pieces it copies, each where
  it runs. `main_code` is cut at `SWAP_START` and `SWAP_END`, which `load_mission` swaps into the screen while IO
  loads, and `game_start` is a region of its own, since the level's objects are copied over it once it has run.
  `tableSizes` gives the four indexed tables in zero page and the stack page; at 256 bytes each their stores would
  leave `event_handler` nothing to anchor on.
- The Level Designer has `main`; `startup` (`entry` and the stored zero page, low code and font), which the level being
  edited fills; the low code and font where `entry` moves them (the two `moves`); and WDATA. Its zero page section is
  in `globalsSections`.
- TITLE is the file as loaded, which the picture unpacks over, and `unpack`, the part it moves to `&2F18` to run.
- PL is the decryptor, the encrypted bytes, and the cheat they decrypt to. The decryptor's last byte, a BMI opcode, is
  also the cheat's first instruction, so the decryptor is cut one byte early; otherwise both regions match there once
  PL has run, and the debugger would show neither.
- MENU is the BASIC program, the scroller and its message (C%), and the menu screen (S%), whose leftovers past its end
  are `avoid`ed.

## Scorched Earth

`symbols/configs/scorched-earth.json` makes one set, the game, from
[beeb-scorched-earth](https://github.com/mattgodbolt/beeb-scorched-earth). INTRO, the BASIC that `!BOOT` chains, has
no names and no set; the in-memory check makes sure nothing matches while it runs.

- The game prints a build stamp its Makefile passes as `-D BUILD=...`, so `defines` reads the shipped disc's stamp
  from its `!BOOT`. Without it the code after the stamp would move.
- SCORCH loads at `&1900` and copies the game down to `&0E00`, over where it was loaded, so the loader region is only
  its own code from `loader`. As loaded, it would match beside the game it copied down.
- `startup` runs once from `skyrow` and `dirtrow`, which the first round fills. Before calling the game it copies five
  tables into holes below `&0E00` (the bottom of the stack page, the cassette workspace, the printer buffer, the
  user-defined characters and the NMI area), each a region of its own. Its copy loops, and the loader's, are `moves`.
- `tableSizes` keeps the per-player and per-shell arrays from reaching over the low tables beside them and the start
  of the code. `profile`'s runs up to `fall_x`, since napalm's `liquid` is the same address and runs over three tables.
- The workspace sections are `globalsSections`, and `defs.6502`'s OS and hardware names are left to the MOS set.
- `avoid` keeps anchors off the talk lines, which are Wendell Hicken's, not the MIT licence's.

## Chuckie Egg 2

`symbols/configs/chuckie-egg-2.json` makes two sets, MENU and the game, from
[chuckie-egg-2-beeb](https://github.com/mattgodbolt/chuckie-egg-2-beeb). Its disc holds two editions of the game:
CE2, which keeps the rooms in sideways RAM, and CE2S, which streams them from the disc for a Model B without any.
These sets are CE2's; CE2S is the same source assembled with `-D STREAM=1`, and has no set yet. Nor does the code a
Master keeps in HAZEL (`MasterReset`).

- `defines` reads the shipped disc's build stamp from its `!BOOT`. MENU and CE2DATA carry it too, and `MB_STREAM`'s
  address depends on its length.
- MENU loads CE2DATA at `&3000` and copies it into the highest free sideways bank, where it's the game's `data`
  region at `&8000`: the state the game and MENU pass between them, then the rooms.
- CE2 loads at `&1900` and copies the game down to `&0E00` (`copy_down`, the one `moves`). Its loader runs on into
  the screen at `&5000`, which the first room clears, so `startup` is cut there; the part below, `loader`, is never
  overwritten, and matches until CE2S loads over it, or MENU loads CE2DATA at `&3000` again.
- The stack page's tables have no region: `copy_os_pages`'s indexed store reaches all of it, and most of what's
  there is A&F's.
- The workspace sections are `globalsSections`, and `defs.6502`'s OS and hardware names are left to the MOS set.
- `avoid` keeps anchors off A&F's game, which the port's licence leaves out: everything that comes from `src/data/`
  (the rooms, graphics, text, records and music), and the original's own numbers and words in the code (the life-lost
  tune, the object names, the hopper and lift rooms, Harry's two starting templates).

## Repton 2

`symbols/configs/repton2.json` makes one set from George Foot's
[repton2disassembly](https://github.com/gfoot/repton2disassembly), whose `repton2.bin` is the game's code as it sits in
memory once loaded, with a loader of his own appended. The repository doesn't say which py8dis made `repton2.s`, and
none from around when it was committed remakes it; the config's py8dis (`2a60463`) runs the script, with the two names
`py8dis-dump.py` puts back, and gives every name at the address `repton2.s` has it.

The regions are where the game runs: `main` (`&0D00-&5FFF`, up to the screen), and the two pieces the loader moves,
`music` to `&0380` and `page8` to `&0880`. The loader at `&70A0` is the disassembly's, not the game's, so it has no
region; its copies are `moves`, or their indexed stores would leave the two pieces nothing to anchor on. The disc is
Stairway to Hell's `Superior/Repton2.zip`, whose `D.REPB` is the game encrypted; once its loader has run, the three
regions hold `repton2.bin`'s bytes exactly.

## DFS 2.26

`symbols/configs/dfs-2.26.json` makes two sets from py8dis's own example, `examples/python/dfs226.py`, whose binary is
jsbeeb's `b1770/dfs1770.rom` (and `bp/dfs.rom`, the same bytes). `rom` is the ROM, cut at `&9000` and `&B000`, and
the two NMI handlers it copies to `&0D00` that can be anchored: the read handler, and the one its 8271 compatibility
mode (Z+BREAK) reads with. The write handler copies 14 bytes over the read handler's middle; its only bytes that
differ from the Master's DFS 2.24 are three the 4 byte minimum can't reach, so it has no region, and the read handler
has an anchor there so as not to match while it's in place. `tube` is the Tube host at `&0400` and `&0500`, a set of
its own since DFS 1.2 installs the same page 5, which it rightly matches. The zero page part of the Tube host has no
region, since every `STA zp,X` of the ROM reaches it. `tableSizes` gives the NMI handler's address operands, which the
ROM stores into with X of 0 or 3.

The in-memory check runs disc commands on a B1770, with and without a second processor, and checks DFS 1.2's and a
Master's machines match nothing but DFS 1.2's page 5. It holds Z through a power-on reset for the 8271 mode: through
a soft BREAK, the DFS puts its saved workspace back over the OSBYTE hook the mode has just made, and the next OSBYTE
meets a BRK. Its scenarios say which machine they want with `machines`.

## Plan B

`symbols/configs/planb.json` makes one set, `game`, from py8dis's example `examples/python/planb.py`, TobyLobster's
disassembly of Bug Byte's game: one region over the binary, which runs where it loads. The disc is Stairway to Hell's
`BugByte/PlanB.zip`, whose `PLANB` differs from the example's binary in two operands of one OSBYTE call at
`title_and_game_loop`, which no anchor covers. TobyLobster's own PlanB repository has no licence, so the set comes
from py8dis's copy, under py8dis's.

## Chuckie Egg

`symbols/configs/chuckie-egg.json` makes one set, `game`, from py8dis's example `examples/python/chuckie.py`, which
carries Rich Talbot-Watkins' labels, constants and comments from [his disassembly on
StarDot](https://stardot.org.uk/forums/viewtopic.php?p=220229#p220229), so the set comes from py8dis's copy, under
py8dis's licence. `low` is the code `initialise` copies to `&0900` (`copyloop`, the config's `moves`), `main` the game
up to `entrypoint`, and `front` the title, high scores and start of a game from there to `&3000`. The example's binary
is the tape release; Stairway to Hell's `AnF/ChuckieEgg.zip` has the same code but for `initialise`'s first OSBYTE,
which selects the disc rather than the tape, and no anchor covers it. The cheat discs in `Cheats` keep the game byte for
byte but change the front end from `entrypoint` on, so `front` keeps its anchors off the few bytes they share: they
match `main` and `low`, and only the original and the Extra Colours cheat match `front`.

## LISP 4.06

`symbols/configs/lisp-4.06.json` makes one set, `rom`, from py8dis's example `examples/python/lisp406.py`,
TobyLobster's disassembly with Acornsoft's own label names, cut at `&9000` and `&B000`. jsbeeb doesn't have the ROM.
The example's binary is byte for byte the `LISP406` on mdfs.net, whose SHA-1 MAME's `bbc_rom.xml` also lists for LISP
4.06, so the config names that copy. The in-memory check puts it in sideways RAM on a B, and checks it matches only
while LISP is paged in. Stairway to Hell's `Lisp_B` tape is an earlier version that loads into RAM, and shares little
with it.

## Nevryon

`symbols/configs/nevryon.json` makes one set, `game`, from [nevryon](https://github.com/waitingforvsync/nevryon)'s
disassembly, from the four files its master source saves (CODE, CODE2, CODE3 and GRAPHIX), each where the loader puts
it. The repository's disc is Stairway to Hell's `4thDimension/Nevryon.zip`, byte for byte. GRAPHIX starts 16 bytes in,
because CODE3 ends 16 bytes into it and LOADER3 loads CODE3 after Loader2 has loaded GRAPHIX. The loader's menu, which
shows a picture over where GRAPHIX goes, matches nothing; the game's own title screen and play match all four.

## Daredevil Demis

`symbols/configs/daredevil-demis.json` makes one set, `game`, from
[daredevil-demis](https://github.com/mattgodbolt/daredevil-demis): one region over its one saved file, which runs where
it loads. The repository's disc, the one jsbeeb's GitHub disc list serves, is what the source builds. Its modules
share zero page workspace (`strp`, `sfx_ptr` and `ttl_str` are all `&90`), so those addresses go unnamed.

## Frogman

`symbols/configs/frogman.json` makes two sets from [frogman](https://github.com/mattgodbolt/frogman), Matt's and Rich's
1993 game. `game` is the engine (FastI/O, up to `music_data`, which each level's tune loads over) and Gcode, each where
it runs. `setup` is the title screen loader the rebuilt disc runs from `&0900`, a set of its own since its zero page
isn't the game's. `leaveOut` drops the source's `OS_MODE` and `OS_CHARS_ROW`, which name `&0258` and `&0262` wrongly
(they're OSBYTE `&C8`'s and `&D2`'s). The source rebuilds `frogman_rebuilt.ssd`, the disc jsbeeb's GitHub list serves;
the original `frogman.ssd` decrypts its own loader and Gcode at run time and leaves the same engine and game in memory.
The in-memory check plays both levels of the rebuilt disc on a Master and a B, and the original on a Master. Stairway to
Hell's `Unreleased/Frogman-demo.zip` is the original disc byte for byte; its FastI/O differs from the source's in ten
bytes the code writes, so the corpus check finds it 99% identical.

## XMOS

`symbols/configs/xmos.json` and `xmos-1992.json` each make one set, `rom`, from
[xmos](https://github.com/mattgodbolt/xmos), Rich's and Matt's Master ROM, cut at `&9000` and `&B000`. The source has
been fixed and improved since 1992, so `xmos-rom` names the ROM main builds, and `xmos-1992-rom` the original, from the
`original-licensed` branch (the `original` tag with main's licence), which rebuilds `original.rom` byte for byte.
Neither keeps globals: XMOS is paged in at BASIC's prompt, and jsbeeb shows a ROM set's globals whenever the ROM is
paged in. The in-memory check puts each ROM in a Master's sideways RAM, checks no other bank matches, and runs several
commands, with both sets loaded, so each set matches nothing while the other's ROM is in.

## Teletext Canvas

`symbols/configs/teletext-canvas.json` makes one set, `viewer`, from
[teletext-canvas](https://github.com/kieranhj/teletext-canvas), Kieran Connell's viewer for a MODE 7 picture taller
than the screen: one region over `canvas`, the file its SAVE writes, up to the picture it INCBINs. The picture (Steve's castle, the history says)
isn't the viewer's own work, so it has neither names nor anchors. The repository's `canvas.ssd` is what the source
builds. The in-memory check watches the picture scroll down and back, then scrolls it with the cursor keys.

## Stipple 256

`symbols/configs/stipple-256.json` makes one set, `intro`, from [stipple-256](https://github.com/kieranhj/stipple-256),
Kieran Connell's 256-byte intro for the Master: one region over MONASTP, the whole intro, with its zero page as
globals. The repository's `bbc/stipple256.ssd` is what the source builds, and the release disc,
`submission/mona-stipple.ssd`, holds the same MONASTP. `bbc/stipple.ssd`, the larger player the intro was cut down
from, has no set. The in-memory check runs it on a Master until the picture is done.

## VGM Player

`symbols/configs/vgmplay.json` makes one set, `player`, from [vgmplay](https://github.com/kieranhj/vgmplay), Kieran
Connell's 2016 VGM player (an exomizer-packed tune played through the SN76489), under his MIT licence: one region over
MyCode, the whole program. The repository's `vgmplay.ssd` is what `vgmplay.6502` builds. The in-memory check runs it on a
Model B to its main loop and a few seconds into the tune. The source includes Magnus Lind's Exomizer decruncher, with
no licence text in the file, so `leaveOut` drops its names (the 33 in the file's decruncher, its zero page and tables).

## Rocket BBC

`symbols/configs/rocket-beeb.json` makes one set, `demo`, from [rocket-beeb](https://github.com/kieranhj/rocket-beeb),
Kieran Connell's demo of the Rocket sync editor with a VGM music player, under his MIT licence: one region over Main, the whole program. Its music
player (`lib/vgcplayer.asm` and its headers) is Simon Morris's [vgm-player-bbc](https://github.com/simondotm/vgm-player-bbc),
also MIT, so the notice quotes both (`rocket-beeb.asm` keeps Simon's header too). The repository's `rocket-beeb.ssd` is what the source builds. The disc only
installs the player, so the in-memory check types `CALL &2003` (its play entry) at the BASIC prompt and runs to the first
music update and a few seconds beyond.

## TeleTexel

`symbols/configs/teletexel.json` makes one set, `visualiser`, from
[mode7-sprites](https://github.com/kieranhj/mode7-sprites), Kieran Connell's TeleTexel, under his MIT licence. Its header
calls it a MODE 7 music visualiser (a 76 x 75 pixel canvas), but the committed source plays no music: it draws a scroller,
stars and raster bars. Two regions cover M7Plot either side of the two `RND` star tables (`&292A-&2957`), which differ
in every build. The repository's `m7plot.ssd` is built from the same source and differs from a fresh build only in
those bytes; with them in a region, the anchors couldn't tell the disc from the set. The two star tables' names are
left out with them. The font labels come from `Charset_Digital.PNG`, whose origin the repository doesn't state; the set
holds no glyph data. The in-memory check runs it on a Model B to its main loop and a few seconds on.

## Raster FX

`symbols/configs/raster-fx.json` makes one set, `demo`, from [raster-fx](https://github.com/kieranhj/raster-fx), Kieran
Connell's raster effects framework, under his MIT licence: one region over MyFX, the whole program. The repository's
`raster-fx.ssd` is what the source builds. The in-memory check runs it on a Model B to its main loop and a few seconds
into the effect.

## California Games

`symbols/configs/california-games-*.json` make one set each for the programs of [California-Games-for-BBC-Micro](https://github.com/huppy/California-Games-for-BBC-Micro),
Nathan Huppatz's port, under his MIT licence. The licence covers the port's own source; the repository's README says
Epyx Games, LLC owns the game's design, graphics, music, sounds, text and data, and that the port uses them with its
permission. The sets hold names for the port's code only, and each `notice` says so.

The Makefile assembles each program on its own with its own flags, so there is a config per program, each with
`source.defines` (`-D MUSIC=1`, and so on) as its command line has them. `front` is the front end (`MUSIC=1`,
`DOUBLE_SIDED=0`, as the single-sided disc is built), `main` Half Pipe (`HAND_PLANT_ASSIST=0`, `MUSIC=1`), `footbag`,
`surfing`, `surfing-judges` and `trophy` the rest of the first disc, and `flydisk`, `bmx` and `skating` (`MODE2=0`,
`SKY_COLOUR=4`) the second. The repository's `CALGAMES.ssd` and `CALGAMES2.ssd` are what the source builds.

- Surfing's `once` region is its start-up code, which the top band's file loads over, so it matches only during the
  load and the check does not expect it.
- Roller Skating's file holds code its loader copies to run, so its regions are `copyblock` regions at their run
  addresses. The loader and the rest of the file, in screen memory or without an anchor, have none.
- Each region is cut where the program's file would reach into screen memory (BMX stops at `program_end`).
- The data files (poses, pictures, tunes) have no regions, apart from Half Pipe's, Foot Bag's and Surfing's small code
  and data files.

The in-memory checks boot the disc, press a key at the title, choose Practice from the menu and the event, and play with
random keys. Surfing's judges are reached by playing a one-event competition out, and the trophy program by running it
from the BASIC prompt, since the game only shows it to a winner.

## Voltmace Delta 14B

`symbols/configs/voltmace-keypad.json` and `voltmace-joystik.json` make one set each, `keypad` and `joystik`, from
[voltmace-delta14b-driver](https://github.com/acornaeology/voltmace-delta14b-driver), acornaeology's disassembly of
the driver software for Voltmace's Delta 14B handset interface, under its MIT licence. The original software is
(c) 1983 Custom Video Productions; the sets hold names from the annotated disassembly only. The repository's
`voltmace-delta-14b-driver.ssd` is the disc the checks boot, with `*RUN KEYPAD` or `*RUN JOYSTIK` typed at the
prompt.

The disassemblies end with a `save` that names no file, so a region names the importer's default output,
`jsbeeb-symbols.out`, as its `file`. KEYPAD's loader runs in place at `&3900` and moves the image down: its `driver`
region is a `copyblock` region, the first page of the file assembled to run at `&0A00`. JOYSTIK has the loader only:
its two driver variants are stored encoded and BASIC patches the one it picks, so they have no region. Both loaders
are `overwritten` regions, since the programs wipe them (KEYPAD's soft key 10 zeroes `&C00` to `&3A80`, JOYSTIK's finish
wipes `&1902` to `&5000`). The in-memory checks stop at
each loader's entry, and KEYPAD's goes on to its editor with the driver in place.

## Bogomandel

`symbols/configs/bogomandel.json` makes one set, `program`, from [bogomandel](https://github.com/davidgiven/bogomandel),
David Given's Mandelbrot and Julia explorer for the Master 128, under its two-clause BSD licence (COPYING and the
README). The README credits Andrew Jenner (reenigne) with the Mandelbrot kernel and Ben Harris with extending it.
`mandel.ssd` is the disc the check boots; it differs from a fresh build only in catalogue bytes.

Two regions: `main`, the `mandel` file, and `setscrn`, the screen setup program, an `overwritten` region since `mandel`
loads over it at `&2000`. The in-memory check stops in the setup program, in the instructions screen, at `mandel`'s
entry and while it renders.

## Shadow RAM demo

`symbols/configs/bbc-shadow-ram.json` makes one set, `demo`, from [bbc-shadow-ram](https://github.com/simondotm/bbc-shadow-ram),
Simon Morris's Master 128 double-buffering prototype, under his MIT licence: one region over `Main`, the whole program,
which runs at `&0E00` and so isn't touched by the shadow paging it demonstrates. The repository's `shadow.ssd` is what
`shadow.asm` builds. The in-memory check runs `*RUN Main` on a Master and presses a few keys.

## b-tracker

`symbols/configs/btracker.json` makes one set, `program`, from [btracker](https://github.com/davidgiven/btracker),
David Given's chiptune tracker for the BBC Micro (SN76489), under its two-clause BSD licence (COPYING). One region over
`btrack`, the program. The source's macros are named like mnemonics (`macro incw`), so the config sets
`allowMnemonicMacros`, as the Makefile's `-w` does. The four names in `player_routine`'s inner scope (`loop`, `next`,
`drum`, `exit`) are `leaveOut`: the importer reads them from the source as `player_routine.{}.loop` (a bare `{` inside
the routine), but beebasm's dump names them `player_routine.loop`, so it finds no place for them. `btracker.ssd` is the disc the check boots, to the editor and through its three screens.

## Karateka

`symbols/configs/karateka.json` makes one set, `demo`, from [beeb-karateka](https://github.com/simondotm/beeb-karateka),
Simon M's Master 128 demo for NOVA 2020: one region over Main, its one program, which runs where it loads, up to the
tune it INCBINs at its end. The frames it plays are in BANK1 to BANK3, data the source only PUTFILEs into sideways RAM,
so they have no region. The repository's `karateka.ssd` is what the source builds. The in-memory check runs it on a
Master, which it needs, while it loads its banks and as the animation plays.

## Beeb-Step

`symbols/configs/beeb-step.json` makes one set, `demo`, from [beeb-step](https://github.com/bitshifters/beeb-step),
Bitshifters' 2019 demo ("code by Henley and Kieran", its scroller says): one region over Main, which runs where
it loads. The tune, TMM12's SMStep, is in Bank0 to Bank3, which the source SAVEs after a CLEAR from data it INCBINs,
so the importer can't place them and they have no region; the teletext page, Page, has none either. `leaveOut` drops the source's names for the user VIA's registers, which belong to the hardware rather than the demo. The repository's
`beebstep.ssd` is what the source builds. The in-memory check runs it on a Master, for its sideways RAM, while it loads
the tune and as the effects play.

## VideoNuLA Gallery

`symbols/configs/nula-gallery.json` makes one set, `gallery`, from [bbc-nula](https://github.com/bitshifters/bbc-nula),
Simon M's slide show for the VideoNuLA palette board: one region over !Boot, the gallery program each volume's disc
runs, up to the logo it INCBINs. The three volumes assemble the same program with a different list of pictures, and
the config builds volume 1, whose `bbcnula1.ssd` is what the source builds, as is volume 2's !Boot. Volume 3's disc
holds an older build of it, which the set doesn't name. The in-memory check runs each volume on a Master, for its
sideways and shadow RAM.

## Teletext Slojd

`symbols/configs/teletext-slojd.json` makes one set, `editor`, from
[teletext-slojd](https://github.com/kieranhj/teletext-slojd), Kieran Connell's MODE 7 canvas editor that records each
keystroke to play the drawing back: one region over TTSLOJD, with its zero page as globals. The canvas and the keystroke
buffer above it are workspace, and raq2 and raq3 are recordings, so none has a region. The repository's
`teletext-slojd.ssd` is what the source builds. `copy_canvas_to_screen` is written twice, under an `IF` and its
`ELSE`, and links to the one assembled. The in-memory check draws on the canvas with a few keys.

## Bad Apple (MODE 7 video player)

`symbols/configs/mode7-video.json` makes one set, `player`, from [mode7-video](https://github.com/kieranhj/mode7-video),
Kieran Connell's and Simon Morris's 2016 player that streams Bad Apple from disc as MODE 7 graphics: one region over
M7VPLAY, which runs where it loads. The repository's discs are put together by another tool from the player and the
encoded video, so the config boots `badappl/disks/badappl_disk1.ssd`, whose M7VPLAY is what the source builds. The
video has no region. The in-memory check plays the first part of it.

## Dunjunz

`symbols/configs/dunjunz.json` makes two sets from [acornaeology's Dunjunz](https://github.com/acornaeology/dunjunz)
disassembly of the official disc's Model B side, whose listing saves `Dun1`, the whole game, with the level
loader `Coder` inside it. `upper` (`&2000-&2FFF`) and `heroes` (`&6E80-&7FFF`) run where they load. `core` is
`&3000-&473F` of the file, which Coder copies to `&08C0-&1FFF`, so it's a relocated region (`runsAt`, and `block`, a
label inside it). Page `&04-&07` holds one of two images, and the `images` region is the part of them (`&0400-&0704`)
that is the same, since a region for the keyboard image would match the joystick image too and neither would be
shown; the `joystick` set is only its handler (`&0780-&07FF`). The images' menu text, Coder, which runs in screen RAM,
and the other programs on the disc have no names yet. `leaveOut` drops `mos_row_offsets_lo`, a table in MOS 1.20's
ROM that other OS versions don't have. The licence is the author's own statements (on StarDot, and in a message to the
maintainer that asks only for credit), quoted in the `notice`, since the repository has no LICENSE file.

The config boots Stairway to Hell's `BugByte/Dunjunz.zip`, whose Model B side has the same files, loads and lengths as
the repository's. jsbeeb reads a centred joystick, so the in-memory check has the game load its joystick image: it goes
from the title screen through the load to the hero menu and on into random play of four heroes. The corpus check finds
this code in the Master disc, the sideways RAM hack and the Master disc's Model B side, at the anchors for `upper` and
`heroes`, which are the same game bar a few bytes in the Master's; `core` was 87% identical to the Master's `Dunj4` until `bytesPerAnchor` asked for
more anchors, which put some in the part that differs.

`dunjunz-master.json` and `dunjunz-tape.json` name the code of two other releases that differs from the Model B
disc's, as sets of their own. The Master side's game is nine files that each run where they load. Its `core-b`
(`Dunj4`, `&0E00-&1FFF`) and its four files in HAZEL (`&C500-&D8FF`: the joystick handler, `Table`, the music and the
sprite plotter's copy) are the set. `Dunj3`'s plotter is left out, since the game overwrites it with a jump to the HAZEL
copy before the first level, and `Coder`'s hero menu has no names yet. `Dunj5` is the Model B game's `upper`, and `Dunj2` its
`heroes` apart from 22 bytes (the bell removed from `fire_missile` at `&6F45`, a few bytes at `&7D71`, and
`wrch_handler` at `&7F8F`, which is a bare jump to the MOS here), so the Master's check lists those two sets too and
their names are wrong at those bytes. `Coder`, the loaders, `Editor` and `Default` have no names. It boots and anchors on the repository's own
`Dunjunz_D1S1` image of the Master side, since Stairway to Hell's disc is only the Model B side. The cassette's
`Dunjunz4` is the disc's `core` with other level loading code, and its `DUNK` the images; its `Dunjunz3` and `Dunjunz5`
are the Model B game's `heroes` and `upper` byte for byte. The check boots Stairway to Hell's tape to the hero menu,
which takes over twelve minutes of emulated time and a few minutes to run. Ole's crack of the cassette and the
sideways RAM hack have no sets of their own, and need none: their game is the cassette's code at the same addresses
once it is running (the crack's `DUNJ4` stores it `&2000` higher and copies it down; the two differ from each other in
287 of 15744 bytes, in the level loading and a few leftovers). Run on the hack's disc, in jsbeeb with the check's
machinery, the disc's `upper` and `heroes` and the cassette's `core` and `images` all match at the hero menu and in the
first level, so every name is already there; a set of the hack's own over `load_level`, the one routine that differs
in substance, only overlaps the cassette's `core` and names the same address the same way.

## The second processor OS

`symbols/configs/copro-os.json` makes the 6502 second processor's `6502-1.10` and the Master Turbo's `master-1.20`
from [Tom Seddon's disassembly](https://github.com/tom-seddon/acorn_6502_copro_os_disassembly), each against the 2K
ROM jsbeeb ships (`tube/6502Tube.rom`, `tube/65C102Tube.rom`), which is the top half of the 4K image the source
assembles at `&F000` (its lower half is `&FF` fill, so `romFrom` is `&F800`). The names are the OS's entry points, its
Tube protocol handlers and eight zero page names (`&EE-&FF`) as globals. The vectors and the two zero page names the
host's MOS sets also name (`&F4`, `&FC`) are left out, since a name a system set already gives is dropped. `leaveOut` drops the placeholders (`LF8C0`) and
`locret_` names. The ROM is in the second processor, so jsbeeb's host memory never shows it, and the in-memory check
only shows the sets matching nowhere on a host; `tests/symbols/test-shipped-rom-sets.js` checks each set against its
ROM. 1.10 on the Master Turbo and 1.20 on the 6502 are not in jsbeeb, so they have no set.

## The Electron OS

`symbols/configs/electron-os.json` makes the Electron's `1.00` and Slogger's `3.00` (the OS ROM of its Master RAM Board)
from [Tom Seddon's disassembly](https://github.com/tom-seddon/electron_os_disassembly), a work in progress whose labels are
mostly addresses, so each set has about 150 names in `&C000-&FC00` and 26 in the top page. jsbeeb has no Electron and no
Electron ROM, so the config names them by URL and key: 1.00 is mdfs.net's `ELK100`, which is Tom's `orig/elk100.rom` except in the
I/O page `&FC00-&FEFF`, where it has almost only `&FF` and Tom's has code and text, so the regions stop there, and 3.00 is Tom's own `orig/os300.rom`
at the pinned commit. Tom's other two ROMs (unreleased, from Slogger's old stock) have no sets. `leaveOut` drops the
placeholders, including the `_300` ones. The importer checks each set against every ROM jsbeeb has and the other
version, and the in-memory check, on a B and a Master, only shows the sets matching nowhere.

## level7's disassemblies

[level7](https://www.level7.org.uk/miscellany/) has disassemblies of many games as plain text, by an author who doesn't
give their name. Each says the author "imposes no additional copyright restrictions beyond those already present on the
game itself" and that it's "provided for educational purposes only"; Matt agreed to use them on that basis, borrowing
the names and linking back. So a set's `licence` is `LicenseRef-level7-educational`, and its `notice` quotes that
paragraph from the file, which the importer refuses a file without.

`level7-text.js` reads a file. A statement is a line of its address and bytes, and an instruction if a mnemonic follows
(`&1400 a9 13 LDA #&13`); a label is a line of its own before its statement (`; entry_point`); and an instruction's
operand is often followed by the name of what it addresses (`STA &8f ; code_address_high`). A heading (`Game
disassembly`, underlined) or a file's header (`; HOPPER` and then `; ff0e00 ff8023 000800`) starts a part. Code the
program moves is listed where it runs, after a note that says so, and the importer takes the note's copying instruction
as a move (`# &0585 - &059a is copied to &0100 - &0115 at &0568`), when it is a store or starts a copy loop; a copy
through a pointer needs none. An instruction followed by `# actually` or `# or` changes as the program runs, so its
bytes never anchor. An instruction whose bytes don't fit its operand (`STA &01A`, `LDA &....`) is read as data.

A config has `"importer": "level7"`, and differs from a py8dis title's in these.

- `source` is the file's `disassembly` URL and the `sha256` of what was fetched. `--source` takes a copy instead.
- A set can name its `part`, by its file's name or its heading, and so can a region; where two files have the same
  name, `heading/name` picks one. A region is `from` and `to`, in label names or addresses, and needs a part when more
  than one part has statements there. Regions mustn't overlap.
- A region's `leaveOut` names pieces of its part, by the address they start at, that aren't where it runs: a
  disassembly sometimes lists a routine "used unrelocated" at its load address amid the relocated code.
- Two statements that disagree at an address are a typo in one address, and neither is kept. Where a data row and
  code agree over the same bytes, the code is kept, and a labelled statement always is.

Names come from labels in the set's regions: the last before a statement wins, and a name the file gives several
addresses (`leave`, `unused`) is left out. Globals are the names the set's own instructions give addresses outside its
regions, below `&8000`, unless a label or the MOS's set has them; an address with several takes the one most
instructions use. There are no anchors in a text file, so a name's place is a [text
fragment](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment/Text_fragments): the name and as many of
the words after it as make the label line the first match
(`hopper-disassembly.txt#:~:text=update_object,-%23%20Called`), else the statement's address and the words after it; a
global's is the first instruction of the set's that uses it, at its address. The files are often of the tape version.

### Adding a title

`tools/symbols/level7-compare.js` starts one. Given the file's URL with `--disassembly`, a disc's path in Stairway to
Hell's archive with `--disc` (`Superior/Kix`), the seconds the game takes to load with `--seconds`, and the keys that
start a game with `--keys` (and `--wait`, the seconds after each), it boots the disc and says how much of each run of
statements memory holds once loaded and once the keys are pressed, and where the PC spends its time at each. With
`--draft ID` it writes `ID.json` and `ID-check.js` from that: a region for each stretch of a part memory holds, `main`
the biggest, `overwritten` where it's only held before a game, and an `avoid` for each run of bytes the disc's version
differs in; and a check that waits for `update_player` or `main_game_loop` if the set has one, else for a routine the
PC was only in after the keys. A region that overlaps a bigger one by a few bytes at one end loses those bytes; one
that overlaps it more is left out. Run with `--config` and the sets made, it also lists the anchors memory disagrees
with. level7's server drops some connections when several fetches start at once, so run drafts one at a time.

`--tape` takes a zip's path in Stairway to Hell's tape images instead of `--disc` (`Robico/TheHuntSearchForShauna_B`),
for a disassembly of the tape version; with `--config`, `--boot-tape` boots the config's tape rather than its disc.
`--model` boots another jsbeeb model (`Master`), and the draft's check asks for it in `machines`. With `--model Master`,
`--shadow` measures shadow RAM at &3000 to &7FFF, for code a game keeps there, rather than whatever is paged in; the
PC's labels still come from what's paged in, and the anchors of a region in main RAM at those addresses won't match. A
draft can't use it, since a draft's check never asks for shadow RAM. A key in `--keys`, and in `playScenario`'s `start` and
`typedScenario`'s `keys`, can be held: `RETURN:2` for two seconds, for a loader that misses a short press, or
`SPACE:&1F00` until the PC reaches `&1F00`. `typedScenario`'s `afterKeys` are pressed once `keysSecs` have passed, for
a game that wants RETURN after a long load. For anything else, `--script` takes
`check-memory.js`'s script commands separated by `;` (`key Space 100`, `down ShiftLeft`, `hold Space &1F00`, `until
&1F00`, `type TEXT`, `shot NAME` with `--shots`), and `report` says how much of each run memory holds at that point. A
script can't be drafted from, since a check's start is keys.

A draft is a start. What's left to the curator, title by title:

- the keys. The draft's moment after them is only right if they start a game, so look at the check's screenshots
  (`--shots`): demonstration modes, intros that need a minute, options pages and a key the title wants first
  (Dare Devil Denis wants SPACE then a difficulty) all fool it;
- the routine to wait for, when the main loop has another name or runs before a game;
- regions that hold little: a table of one or two names, or one the importer can't anchor, is better left out.

A text adventure's check is `typedScenario` (in `title-scenario.js`): it presses the keys that get past its pages, then
types commands, waiting each time for a routine that only runs on what was typed. A routine that also runs when the
game's turn times out stops the typing early.

Monsters, Cyborg Warriors, Kix, Frak, Zalaga, Dare Devil Denis, Bug Eyes II, Omega Orb, Myorem, Project Thesius, The
Last Ninja, The Sentinel, Contraption, Skirmish, Elixir, Future Shock, Kissin' Kousins, Eagle's Wing, Nightshade, Sabre
Wulf, Sphere of Destiny, Psycastria, Wizadore, Twin Kingdom Valley, Yie Ar Kung Fu, By Fair Means or Foul, XOR, Robotron
2084, Jet Set Willy, Boffin, Spy vs Spy, Impossible Mission, Bruce Lee, Exile, 3D Pool, Atic Atac, Bonecruncher, Castle
Quest, Citadel, Codename Droid, Doctor Who and the Mines of Terror, Doctor Who and the Warlord, Escape from Enthar
Seven, Firetrack, Fortress, Killer Gorilla, Knight Lore, Lode Runner, Moon Raider, Palace of Magic, Ravenskull, Rick
Hanson, Shark, Sim, Space Agent Zelda Meets the Bug Eyes, Space Hi-way, Spy Hunter, Star Wars, Starquake, Stryker's Run,
The Hunt, The Way of the Exploding Fist, Vindaloo, Quest, Spellbinder and Warlord were added that way, with Hopper,
Super Invaders, Arcadians, Starship Command and Syncron before them. Where a set's file loads where it runs, the corpus
check meets it on its own disc, its cheat discs and compilations (Fab Four, Smash 7, the Rick Hanson Trilogy). Last
Ninja 2's disc holds the half of The Last Ninja's `page9` that is pixel tables, identically, so that region's anchor
`avoid`s that half and sits in the weapon tables, which Last Ninja 2 doesn't share. Zalaga has no region for its
run-once loader, which a cheat disc patches by a tenth while keeping its anchors.

The enhanced versions of By Fair Means or Foul and Stryker's Run, and Castle Quest, are checked on a Master: the
first two want its shadow and sideways RAM, and Castle Quest's loader stops with an error on a B. Each enhanced set
names only its `main`, which is all that differs from the standard version, and its check plays the standard version
too. By Fair Means or Foul's enhanced version has a second set, `shadow`, for its match information screen's code in
shadow RAM, which its check reads with `shadow: true`. Citadel's loader misses a key pressed for less than a second
or two, so its check holds each for two. The Hunt's file is of the tape version, whose code below &350A the
disc version has moved, so that part (`page4`) is checked on the tape, and the disc holds only `main`. Escape from
Enthar Seven's added code begins with Rick Hanson's, byte for byte, so its anchor `avoid`s that.

Spellbinder's loader asks for five keys and then "ARE YOU SURE ? (Y/N)", which takes a key still held from the fifth as
N and starts again, so its check presses the fifth briefly (`RETURN:0.1`) and then Y. Its `page3` is the code that moves
the screen into place, which the loader copies there with an indexed store, so the set names that copy in `moves`; the
text and sprites after it are left out, since the file's sprite labels carry a word after the name
(`; enemy_4_frame_0_sprite WATCHER`), which `level7-text.js` doesn't read as a label, and the `unused` label before
them then covers them all.

Warlord's file is of the two Acorn User discs, August's with overlays 1 to 3 and September's with 4 to 6. Stairway to
Hell has only August's (its Games Disc, on the second side), so the config boots that, from the disc's menu, and has a
set for each of its overlays, which all load at &1B00. `W.I1` holds a copy of overlay 1 that differs from `W.S1` only
where both are `unused`, so `overlay1` is two regions that leave those out and match either. The check walks to the
western gatehouse for overlay 2 and back for overlay 1, then sets `cubix_state` (&04B6) to 2 and walks into the Cubix
for overlay 3: opening it fairly takes most of the first part of the game.

In the first five, each `main` stops where the screen starts, and run-once loader code (Hopper's `startup`, Arcadians'
`relocate`, Starship Command's `entry`) has a region of its own. Arcadians' main leaves out the pieces the file lists
unrelocated in the middle of it.

level7 has Exile in three files, so it has three configs: the supervisor (the menu), and the standard and enhanced
games, which F0 and then N or Y start. All three are decrypted as they load, so the corpus check meets none of them.
Both games' `main` starts at `&0206`, leaving page 1 to the stack and `&0204` to the MOS's `IRQ1V`.
