# Symbol sets

The sets, in the format "Symbol sets" in [the registry proposal](../docs/media-registry-proposal.md#symbol-sets)
describes. None of this data is under this repository's GPL; each set has its own `licence`, `source` and any
`notice` its licence asks copies to keep.

- `sets/`: the sets, one JSON file each.
- `configs/`: each title's config, from which its importer remakes its sets, and the title's in-memory check.
- `mos-sets.json`: the sets that may be marked `"system": true`. Only a MOS's set belongs on it.
- `index.json`: made from the sets by `npm run build-index`, never by hand. The pre-commit hook remakes it when a set
  is added or changed (not removed), and CI fails if it's stale.
- `titles.md`: the list of titles, made by `npm run build-index` with the index, from the configs and sets, and
  checked the same way.

## Where each set comes from

| Sets                                          | Source                                                                                            | Importer                 |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------ |
| `bbc-b-mos-*.json`, `bbc-bplus-mos-2.00.json` | [TobyLobster's MOS reassemblies](https://github.com/TobyLobster/mos)                              | `import-acme.js`         |
| `bbc-master-mos-*.json`                       | [Tom Seddon's Master MOS](https://github.com/tom-seddon/acorn_mos_disassembly)                    | `import-tass.js`         |
| `copro-os-*.json`                             | [Tom Seddon's second processor OS](https://github.com/tom-seddon/acorn_6502_copro_os_disassembly) | `import-tass.js`         |
| `bbc-basic-2.json`                            | [acornaeology's BBC BASIC II](https://github.com/acornaeology/bbc-basic)                          | `import-acornaeology.js` |
| `nfs-*.json`, `anfs-*.json`                   | [acornaeology's NFS and ANFS](https://github.com/acornaeology/acorn-nfs)                          | `import-acornaeology.js` |
| `pmfs-136.json`                               | [acornaeology's Compact mouse driver](https://github.com/acornaeology/acorn-compact-mouse-driver) | `import-acornaeology.js` |
| `hackrom-1.19.json`                           | [Tom Seddon's HackROM](https://github.com/tom-seddon/hackrom)                                     | `import-tass.js`         |
| `pipeline-*.json`                             | [PIPELINE's source](https://github.com/mattgodbolt/pipeline-disasm)                               | `import-baron.js`        |
| `scorched-earth-game.json`                    | [Scorched Earth's source](https://github.com/mattgodbolt/beeb-scorched-earth)                     | `import-baron.js`        |
| `nevryon-game.json`                           | [Nevryon's disassembly](https://github.com/waitingforvsync/nevryon)                               | `import-beebasm.js`      |
| `daredevil-demis-game.json`                   | [Daredevil Demis's source](https://github.com/mattgodbolt/daredevil-demis)                        | `import-beebasm.js`      |
| `frogman-*.json`                              | [Frogman's source](https://github.com/mattgodbolt/frogman)                                        | `import-beebasm.js`      |
| `xmos-rom.json`                               | [XMOS's source](https://github.com/mattgodbolt/xmos)                                              | `import-beebasm.js`      |
| `xmos-1992-rom.json`                          | [XMOS's source](https://github.com/mattgodbolt/xmos), its 1992 branch                             | `import-beebasm.js`      |
| `teletext-canvas-viewer.json`                 | [Teletext Canvas's source](https://github.com/kieranhj/teletext-canvas)                           | `import-beebasm.js`      |
| `rocket-beeb-demo.json`                       | [rocket-beeb's source](https://github.com/kieranhj/rocket-beeb)                                   | `import-beebasm.js`      |
| `teletexel-visualiser.json`                   | [mode7-sprites' source](https://github.com/kieranhj/mode7-sprites)                                | `import-beebasm.js`      |
| `vgmplay-player.json`                         | [vgmplay's source](https://github.com/kieranhj/vgmplay)                                           | `import-beebasm.js`      |
| `raster-fx-demo.json`                         | [Raster FX's source](https://github.com/kieranhj/raster-fx)                                       | `import-beebasm.js`      |
| `california-games-front.json`                 | [California Games' front end](https://github.com/huppy/California-Games-for-BBC-Micro)            | `import-beebasm.js`      |
| `california-games-main.json`                  | [California Games' Half Pipe](https://github.com/huppy/California-Games-for-BBC-Micro)            | `import-beebasm.js`      |
| `california-games-footbag.json`               | [California Games' Foot Bag](https://github.com/huppy/California-Games-for-BBC-Micro)             | `import-beebasm.js`      |
| `california-games-surfing.json`               | [California Games' Surfing](https://github.com/huppy/California-Games-for-BBC-Micro)              | `import-beebasm.js`      |
| `california-games-surfing-judges.json`        | [California Games' Surfing judges](https://github.com/huppy/California-Games-for-BBC-Micro)       | `import-beebasm.js`      |
| `california-games-trophy.json`                | [California Games' trophy ceremony](https://github.com/huppy/California-Games-for-BBC-Micro)      | `import-beebasm.js`      |
| `california-games-flydisk.json`               | [California Games' Flying Disk](https://github.com/huppy/California-Games-for-BBC-Micro)          | `import-beebasm.js`      |
| `california-games-bmx.json`                   | [California Games' BMX](https://github.com/huppy/California-Games-for-BBC-Micro)                  | `import-beebasm.js`      |
| `california-games-skating.json`               | [California Games' Roller Skating](https://github.com/huppy/California-Games-for-BBC-Micro)       | `import-beebasm.js`      |
| `voltmace-keypad.json`                        | [Voltmace Delta 14B's KEYPAD source](https://github.com/acornaeology/voltmace-delta14b-driver)    | `import-beebasm.js`      |
| `voltmace-joystik.json`                       | [Voltmace Delta 14B's JOYSTIK source](https://github.com/acornaeology/voltmace-delta14b-driver)   | `import-beebasm.js`      |
| `bogomandel.json`                             | [Bogomandel's source](https://github.com/davidgiven/bogomandel)                                   | `import-beebasm.js`      |
| `bbc-shadow-ram.json`                         | [bbc-shadow-ram's source](https://github.com/simondotm/bbc-shadow-ram)                            | `import-beebasm.js`      |
| `btracker.json`                               | [b-tracker's source](https://github.com/davidgiven/btracker)                                      | `import-beebasm.js`      |
| `stipple-256-intro.json`                      | [Stipple 256's source](https://github.com/kieranhj/stipple-256)                                   | `import-beebasm.js`      |
| `karateka-demo.json`                          | [Karateka's source](https://github.com/simondotm/beeb-karateka)                                   | `import-beebasm.js`      |
| `beeb-step-demo.json`                         | [Beeb-Step's source](https://github.com/bitshifters/beeb-step)                                    | `import-beebasm.js`      |
| `nula-gallery-gallery.json`                   | [The VideoNuLA Gallery's source](https://github.com/bitshifters/bbc-nula)                         | `import-beebasm.js`      |
| `teletext-slojd-editor.json`                  | [Teletext Slojd's source](https://github.com/kieranhj/teletext-slojd)                             | `import-beebasm.js`      |
| `mode7-video-player.json`                     | [The MODE 7 video player's source](https://github.com/kieranhj/mode7-video)                       | `import-beebasm.js`      |
| `dunjunz-*.json`                              | [Dunjunz's disassembly](https://github.com/acornaeology/dunjunz)                                  | `import-beebasm.js`      |
| `repton2-game.json`                           | [Repton 2's disassembly](https://github.com/gfoot/repton2disassembly)                             | `import-py8dis.js`       |
| `dfs-2.26-*.json`                             | [py8dis's DFS 2.26 example](https://github.com/ZornsLemma/py8dis)                                 | `import-py8dis.js`       |
| `planb-game.json`                             | [py8dis's Plan B example](https://github.com/ZornsLemma/py8dis)                                   | `import-py8dis.js`       |
| `chuckie-egg-game.json`                       | [py8dis's Chuckie Egg example](https://github.com/ZornsLemma/py8dis)                              | `import-py8dis.js`       |
| `lisp-4.06-rom.json`                          | [py8dis's LISP 4.06 example](https://github.com/ZornsLemma/py8dis)                                | `import-py8dis.js`       |
| the level7 titles' sets                       | [level7's disassemblies](https://www.level7.org.uk/miscellany/)                                   | `import-level7.js`       |

The importers are under `tools/symbols/`, and each config pins its source's commit.
[The importers' doc](../docs/symbol-importers.md) says how to remake and check each set.
