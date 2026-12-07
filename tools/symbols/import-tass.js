#!/usr/bin/env node
/**
 * Makes ROMs' symbol sets from 64tass sources (tass-build.js): for each version a curator's config under
 * symbols/configs/ lists, the labels the source assembles into the ROM, in regions anchored on it, and the
 * `=` names its instructions use as memory operands in the config's `globals` and `workspace` ranges. It
 * takes a version's names and anchors as import-acme.js does, and differs in how a source is assembled and
 * read. docs/symbol-importers.md says how the names are chosen.
 *
 * Usage: node tools/symbols/import-tass.js --config symbols/configs/<title>.json [--source <checkout>]
 *            [--tass <path>] [--out symbols/sets] [--verbose] && node tools/symbols/build-index.js
 *
 * Fetches the config's commit of its repository, or takes `--source`, a clean checkout of it, and assembles
 * each version's source with `--tass`, else $TASS, else `64tass` on the PATH. Each version gives `assemble`, the
 * source; `section`, the output section that is its ROM; `base`, where that ROM runs (`"&C000"`); and `rom`,
 * the ROM it is anchored on, with `romOffset` where the ROM starts in that file when it isn't at its start
 * (a Master's MOS is the first 16K of jsbeeb's image). The config's `tassOptions` are 64tass's options for every
 * version. Writes <config id>-<set id>.json for each set, or nothing where import-acme.js writes nothing.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { parseSet } from "jsbeeb/src/symbol-sets.js";
import { SymbolsDir, systemGlobals } from "./build-index.js";
import { importAcme } from "./import-acme.js";
import { romMatches, romName } from "./import-acornaeology.js";
import { evaluate, writeTitle } from "./import-baron.js";
import { fetchRom, otherRomsThan, romBanks, romOf } from "./rom-images.js";
import { TassOptions, TassUsage, withTassBuild } from "./tass-build.js";

const Importer = "tass";

/**
 * The builds with each version's source cut to the part its ROM image holds, where the spec's `romFrom` says the
 * image starts (a 2K image of a ROM whose source assembles 4K), keeping the statements and definitions in it.
 */
export function cropBuilds(config, builds) {
    const cropped = new Map(builds);
    for (const spec of config.sets) {
        if (spec.romFrom === undefined) continue;
        const from = evaluate(spec.romFrom, () => undefined);
        const build = builds.get(spec.assemble);
        const { base, binary } = build;
        if (from < base || from >= base + binary.length)
            throw new Error(`${spec.id}: romFrom ${spec.romFrom} isn't inside ${spec.assemble}'s ROM`);
        const end = base + binary.length;
        cropped.set(spec.assemble, {
            base: from,
            binary: binary.subarray(from - base),
            statements: build.statements.filter(({ address, data }) => address >= from && address + data.length <= end),
            definitions: build.definitions,
        });
    }
    return cropped;
}

/** The ROM of each version: its file's bytes from `romOffset`, as many as the version's source assembles. */
export function romsOf(config, files, builds) {
    return config.sets.map((spec, i) => {
        const offset = evaluate(spec.romOffset ?? "0", () => undefined);
        const { binary } = builds.get(spec.assemble);
        const rom = files[i].subarray(offset, offset + binary.length);
        if (rom.length !== binary.length)
            throw new Error(`${spec.id}: ${romName(spec.rom)} has no ${binary.length} bytes from ${offset}`);
        return rom;
    });
}

async function main() {
    const { values } = parseArgs({
        options: {
            config: { type: "string" },
            ...TassOptions,
            out: { type: "string", default: path.join(SymbolsDir, "sets") },
            verbose: { type: "boolean", short: "v", default: false },
        },
    });
    if (!values.config) throw new Error(`Usage: import-tass.js --config <file> ${TassUsage}`);
    const config = JSON.parse(readFileSync(values.config, "utf8"));
    if (config.importer !== Importer) throw new Error(`${values.config} isn't a config for the ${Importer} importer`);
    const files = await Promise.all(config.sets.map(({ rom }) => romOf(rom)));
    const copies = await Promise.all(
        (config.otherRoms ?? []).map(async (rom) => ({ name: romName(rom), bytes: await fetchRom(rom) })),
    );
    const jsbeebRoms = otherRomsThan(null, 1);
    return withTassBuild(config, values, async ({ builds: assembled, tass }) => {
        console.log(`Assembled ${assembled.size} sources with ${tass}`);
        const builds = cropBuilds(config, assembled);
        const roms = romsOf(config, files, builds);
        const imported = importAcme(config, builds, roms, [...jsbeebRoms, ...copies], {
            system: config.system ? new Map() : systemGlobals(),
        });
        const bases = new Set(config.sets.map((spec) => builds.get(spec.assemble).base));
        if (bases.size !== 1) throw new Error("The versions' ROMs don't all run at one address");
        const [base] = bases;
        if (!imported.errors.length) {
            const sets = Object.fromEntries(imported.sets.map(({ file, json }) => [file, parseSet(json)]));
            const size = Math.max(...roms.map((rom) => rom.length));
            const versions = config.sets.map((spec, i) => ({ name: romName(spec.rom), bytes: roms[i] }));
            const everyRom = [
                ...versions,
                ...copies,
                ...romBanks(
                    jsbeebRoms.filter(({ name }) => !versions.some((version) => version.name === name)),
                    size,
                ),
            ];
            for (const { name, found, overlaps } of romMatches(sets, everyRom, base)) {
                if (found.length) console.log(`${name} matches ${found.join(", ")}`);
                imported.errors.push(...overlaps.map((pair) => `${name} matches ${pair}, which overlap`));
            }
        }
        return writeTitle(config, imported, values);
    });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().then(
        (code) => process.exit(code),
        (error) => {
            console.error(error.message);
            process.exit(1);
        },
    );
}
