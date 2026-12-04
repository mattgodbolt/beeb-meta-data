#!/usr/bin/env node
/**
 * Makes a title's symbol sets from its beebasm build (beebasm-build.js): the listing, the label dump,
 * the values of its `=` names and the files it SAVEs. A curator's config under symbols/configs/ says which
 * saved files make a set and where each is cut into regions, in the source's own names;
 * docs/symbol-importers.md says how the names and anchors are chosen.
 *
 * Usage: node tools/symbols/import-beebasm.js --config symbols/configs/nevryon.json
 *            [--source <checkout>] [--beebasm <path>] [--out symbols/sets] [--verbose]
 *
 * Fetches the config's commit of its repository, or takes `--source`, a clean checkout of it, and
 * assembles it with `--beebasm`, else $BEEBASM, else `beebasm` on the PATH. Writes <config id>-<set id>.json
 * for each set, then `node tools/symbols/build-index.js` remakes the index. Refuses to write anything
 * if a region can't be anchored, its anchors match another of the build's images, or a set fails the
 * index's checks.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { chooseAnchors, ownedIfStored, storesIn } from "./anchor-chooser.js";
import { BuildOptions, BuildUsage, PrintPrefix, withBeebasmBuild } from "./beebasm-build.js";
import { exportedScopeNames, labelName, parseBeebasmListing, parseLabelDump } from "./beebasm-listing.js";
import { readSystemSets, SymbolsDir } from "./build-index.js";
import { placedFiles } from "./placed-files.js";
import { otherRomsThan, romImages, romKey } from "./rom-images.js";
import { evaluate, isOnGitHub, onePlaceEach, setJson, writeTitle } from "./import-baron.js";

const AddressLimit = 0x10000;
const OpcodeLdxImmediate = 0xa2;
const OpcodeLdyImmediate = 0xa0;
const SetsDir = path.join(SymbolsDir, "sets");

const hex = (address) => `&${address.toString(16).toUpperCase().padStart(4, "0")}`;
const range = (from, to) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);

/** The last index in `sorted` whose key is at most `key`, or -1. */
function lastAtMost(sorted, key, keyOf) {
    let low = 0;
    let high = sorted.length - 1;
    let found = -1;
    while (low <= high) {
        const mid = (low + high) >> 1;
        if (keyOf(sorted[mid]) <= key) {
            found = mid;
            low = mid + 1;
        } else high = mid - 1;
    }
    return found;
}

/**
 * The statements in memory when a SAVE runs: of those listed before it, each that nothing listed later
 * has assembled over. An EQUS, INCBIN or SKIP, whose bytes the listing doesn't all show, reaches the next
 * statement listed.
 */
function statementsInMemory(statements, before) {
    const owner = new Map();
    statements.forEach((statement, i) => {
        if (statement.order > before) return;
        const next = statements[i + 1];
        const reach =
            (statement.truncated || statement.skip) && next?.address > statement.address
                ? next.address - statement.address
                : Math.max(1, statement.bytes.length);
        for (let at = 0; at < reach; at++) owner.set(statement.address + at, statement);
    });
    return [...new Set(owner.values())]
        .filter((statement) => owner.get(statement.address) === statement)
        .sort((a, b) => a.address - b.address);
}

const agrees = (statement, data, start) =>
    statement.bytes.every((byte, i) => {
        const offset = statement.address - start + i;
        return offset >= data.length || data[offset] === byte;
    });

/**
 * Where a saved file starts, which the listing doesn't say: the address, of a statement or label listed
 * before its SAVE, from which the file agrees with every statement it covers and covers the most that
 * show bytes; null if it agrees with none.
 */
export function savedStart(name, data, inMemory, labelAddresses) {
    const starts = [...new Set([...inMemory.map((s) => s.address), ...labelAddresses])].sort((a, b) => a - b);
    let best = [];
    let bestCount = 0;
    for (const start of starts) {
        const first = lastAtMost(inMemory, start - 1, (s) => s.address) + 1;
        const last = lastAtMost(inMemory, start + data.length - 1, (s) => s.address);
        const covered = inMemory.slice(first, last + 1);
        const count = covered.filter((statement) => statement.bytes.length).length;
        if (!count || !covered.every((statement) => agrees(statement, data, start))) continue;
        if (count > bestCount) {
            best = [start];
            bestCount = count;
        } else if (count === bestCount) best.push(start);
    }
    if (!best.length) return null;
    if (best.length > 1) throw new Error(`${name} could start at any of ${best.map(hex).join(", ")}`);
    return best[0];
}

/**
 * A beebasm build as the importer reads it: each saved file where it runs, with its statements and
 * labels, every label, and the `=` names that hold numbers. A file that agrees with no statement (data a
 * SAVE writes after a CLEAR, which the listing doesn't show) is in `unplaced` instead, with why, and only
 * fails the import if a region or the ROM is that file.
 * @param {ReturnType<typeof import("./beebasm-build.js").assemble>} build
 */
export function beebasmBuild({ listing, dump, saved, names, operandNames, definitions, exported = new Set() }) {
    const parsed = parseBeebasmListing(listing, PrintPrefix);
    const dumped = parseLabelDump(dump);
    if (dumped.length !== parsed.labels.length)
        throw new Error(`The listing shows ${parsed.labels.length} labels and the dump ${dumped.length}`);
    const labelled = new Set(dumped.map(({ identifier }) => identifier));
    const scopeNames = exportedScopeNames(
        dumped.map(({ identifier }) => identifier),
        labelled,
        exported,
    );
    const labels = parsed.labels.map(({ order, name, inMacro }, i) => {
        const { identifier, address } = dumped[i];
        const qualified = labelName(identifier, labelled, exported, scopeNames);
        if (qualified.name.split(".").at(-1) !== name)
            throw new Error(`The listing's label ${i}, ${name}, is ${identifier} in the dump`);
        return { order, address, inMacro, ...qualified };
    });
    const constants = new Map();
    for (const name of names) {
        const text = parsed.printed.get(name) ?? "";
        const value = Number(text);
        if (text !== "" && Number.isInteger(value)) constants.set(name, value);
    }
    const { statements } = parsed;
    const files = new Map();
    const unplaced = new Map();
    for (const { order, file } of parsed.saves) {
        const data = saved.get(file);
        const inMemory = statementsInMemory(statements, order);
        const listedBefore = labels.filter((label) => label.order < order);
        const start = savedStart(
            file,
            data,
            inMemory,
            listedBefore.map(({ address }) => address),
        );
        if (start === null) {
            unplaced.set(file, `${file} agrees with no statement listed before it's saved`);
            continue;
        }
        files.set(file, savedFile(file, data, start, inMemory, listedBefore, statements));
    }
    return { files, unplaced, labels, statements, constants, operandNames, definitions };
}

/** One saved file: where it runs, its bytes, and its statements and labels. */
function savedFile(name, data, start, inMemory, labels, allStatements) {
    const end = start + data.length;
    const file = { name, start, end, data, statements: [], labels: [] };
    const listed = inMemory.filter((s) => s.address >= start && s.address < end);
    const held = new Set(listed);
    for (const label of labels) {
        const before = lastAtMost(allStatements, label.order, (s) => s.order);
        const next = allStatements[before + 1];
        const previous = allStatements[before];
        const inFile =
            (next && next.address === label.address && held.has(next)) ||
            (previous && held.has(previous) && label.address >= start && label.address < end);
        if (inFile) file.labels.push(label);
    }
    const boundaries = [...new Set([...listed.map((s) => s.address), ...file.labels.map((l) => l.address), end])].sort(
        (a, b) => a - b,
    );
    file.statements = listed.map((statement) => {
        const fullyListed = !statement.truncated && !statement.skip;
        const until = fullyListed
            ? Math.min(statement.address + statement.bytes.length, end)
            : boundaries[lastAtMost(boundaries, statement.address, (a) => a) + 1];
        return {
            address: statement.address,
            data: [...data.subarray(statement.address - start, until - start)],
            code: statement.code,
            skip: statement.skip,
            section: file,
            mnemonic: statement.mnemonic,
            target: statement.target,
        };
    });
    return file;
}

/**
 * The statements of a block assembled at its run address and copied into a saved file (`copyblock`),
 * which the listing doesn't show and a CLEAR then evicts: those listed around the label `order` at
 * `[start, end)`, in rising addresses, from where the run before it stops rising or leaves the range.
 */
export function blockStatements(statements, order, start, end) {
    const next = statements.findIndex((statement) => statement.order > order);
    const after = next === -1 ? statements.length : next;
    let first = after;
    while (
        first > 0 &&
        statements[first - 1].address >= start &&
        statements[first - 1].address < end &&
        (first === statements.length || statements[first - 1].address < statements[first].address)
    )
        first--;
    let last = after;
    while (
        last < statements.length &&
        statements[last].address >= start &&
        statements[last].address < end &&
        (last === first || statements[last].address > statements[last - 1].address)
    )
        last++;
    return statements.slice(first, last);
}

/**
 * Blocks a file hands the OS, found as an `LDX #lo` next to an `LDY #hi` (in either order) that make
 * a label's address, as `LDX #LO(block): LDY #HI(block)` assembles.
 */
export function osBlockTargets(file, labelAddresses) {
    const out = new Set();
    const code = file.statements.filter((s) => s.code);
    code.forEach((statement, i) => {
        const following = code[i + 1];
        if (!following || following.address !== statement.address + statement.data.length) return;
        const pair = [statement, following];
        const low = pair.find((s) => s.data[0] === OpcodeLdxImmediate);
        const high = pair.find((s) => s.data[0] === OpcodeLdyImmediate);
        if (!low || !high) return;
        const address = low.data[1] | (high.data[1] << 8);
        if (labelAddresses.has(address)) out.add(address);
    });
    return out;
}

/** Every address a system set (the MOS's) names in its globals or regions, which a title's `=` names are left to. */
export function systemAddresses(dir = SymbolsDir) {
    const out = new Set();
    for (const set of readSystemSets(dir)) {
        for (const address of set.globals.keys()) out.add(address);
        for (const region of set.regions) for (const address of region.symbols.keys()) out.add(address);
    }
    return out;
}

const byRankDescending = (a, b) => b.rank[0] - a.rank[0] || b.rank[1] - a.rank[1];

class Importer {
    /**
     * @param {{name: string, data: Uint8Array}[]} discFiles - the original disc's files, placed where they load
     * @param {Set<number>} system - addresses a system set names
     * @param {{name: string, bytes: Uint8Array}[] | undefined} otherRoms - for a ROM's config, the ROMs its
     *     anchors tell it apart from: every one jsbeeb has, unless given
     */
    constructor(config, build, discFiles, system, otherRoms) {
        this.build = build;
        const rom = config.rom === undefined ? null : this.file(config.rom.file);
        this.config = rom ? { ...config, madeFrom: [romKey(rom.data)] } : config;
        this.system = system;
        this.errors = [];
        this.notes = [];
        this.reasons = [];
        this.blocks = new Map();
        this.labelAddresses = new Set(build.labels.map(({ address }) => address));
        this.written = new Map(build.labels.map(({ name, written }) => [name, written]));
        const saved = new Set([...build.files.values()].flatMap((file) => file.labels));
        this.unsavedLabels = build.labels.filter((label) => !label.internal && !label.inMacro && !saved.has(label));
        const programFiles = new Set(config.sets.flatMap((spec) => spec.regions.map((r) => r.file)));
        this.images = [
            ...[...build.files.values()].map((file) => ({
                name: `file ${file.name}`,
                memory: new Map([...file.data].map((byte, i) => [file.start + i, byte])),
                program: programFiles.has(file.name),
            })),
            ...discFiles.map(({ name, load, data }) => ({
                name: `disc ${name}`,
                memory: new Map([...data].map((byte, i) => [load + i, byte])),
                program: false,
            })),
            ...(rom ? romImages(otherRoms ?? otherRomsThan(null, rom.data.length), rom.start, rom.data.length) : []),
        ];
    }

    /** Where a name is defined: where the source's scopes say, else wherever its last part is. */
    placesOf(name) {
        for (const written of [this.written.get(name), name]) {
            const exact = this.build.definitions.get(written) ?? [];
            if (exact.length === 1) return exact;
        }
        const last = name.split(".").at(-1);
        return [...this.build.definitions]
            .filter(([defined]) => defined.split(".").at(-1) === last)
            .flatMap(([, places]) => places);
    }

    lookup(name) {
        const label = this.build.labels.find((l) => !l.internal && l.name === name);
        return label?.address ?? this.build.constants.get(name);
    }

    file(name) {
        const file = this.build.files.get(name);
        if (file) return file;
        throw new Error(this.build.unplaced.get(name) ?? `Nothing is saved as ${name}`);
    }

    /**
     * A block a saved file holds where it loads but its loader copies to `runsAt` to run, as a file of its
     * own there: the bytes from `from` to `to` in the saved file, with the statements and labels the source
     * assembled at `runsAt` around the label `block`, any label in it.
     */
    relocated(regionSpec, find) {
        const source = this.file(regionSpec.file);
        const [from, to, runsAt] = ["from", "to", "runsAt"].map((key) => {
            if (regionSpec[key] === undefined) throw new Error(`${regionSpec.name}: a relocated region needs ${key}`);
            return evaluate(regionSpec[key], find);
        });
        const key = `${source.name}:${from}-${to}@${runsAt}`;
        if (this.blocks.has(key)) return this.blocks.get(key);
        if (from < source.start || to > source.end || from >= to)
            throw new Error(`${regionSpec.name}: ${hex(from)}-${hex(to)} isn't inside ${source.name}`);
        if (runsAt + (to - from) > AddressLimit)
            throw new Error(`${regionSpec.name}: ${hex(runsAt)} is too high to hold ${hex(to - from)} bytes`);
        const first = this.build.labels.find((l) => !l.internal && l.name === regionSpec.block);
        if (!first) throw new Error(`${regionSpec.name}: no label ${regionSpec.block} to start its block at`);
        const end = runsAt + (to - from);
        const data = source.data.subarray(from - source.start, to - source.start);
        const statements = blockStatements(this.build.statements, first.order, runsAt, end);
        if (statements.length === 0)
            throw new Error(
                `${regionSpec.name}: the listing has no statements at ${hex(runsAt)} around ${regionSpec.block}`,
            );
        if (!statements.every((statement) => agrees(statement, data, runsAt)))
            throw new Error(`${regionSpec.name}: ${regionSpec.block}'s statements differ from ${source.name}`);
        const before = this.build.statements.indexOf(statements[0]) - 1;
        const firstOrder = before >= 0 ? this.build.statements[before].order + 1 : 0;
        const lastOrder = Math.max(first.order, statements.at(-1)?.order ?? first.order);
        const labels = this.build.labels.filter(
            (l) => l.order >= firstOrder && l.order <= lastOrder && l.address >= runsAt && l.address < end,
        );
        const file = savedFile(
            `${source.name}:${hex(from)}-${hex(to)}@${hex(runsAt)}`,
            data,
            runsAt,
            statements,
            labels,
            this.build.statements,
        );
        this.images.push({
            name: `file ${file.name}`,
            memory: new Map([...data].map((byte, i) => [runsAt + i, byte])),
            program: true,
        });
        this.blocks.set(key, file);
        return file;
    }

    region(spec, regionSpec) {
        const find = (name) => this.lookup(name);
        const relocated = regionSpec.runsAt !== undefined;
        const file = relocated ? this.relocated(regionSpec, find) : this.file(regionSpec.file);
        const start = relocated || regionSpec.from === undefined ? file.start : evaluate(regionSpec.from, find);
        const end = relocated || regionSpec.to === undefined ? file.end : evaluate(regionSpec.to, find);
        if (start < file.start || end > file.end || start >= end)
            throw new Error(`${spec.id}/${regionSpec.name}: ${hex(start)}-${hex(end)} isn't inside ${file.name}`);
        return {
            name: regionSpec.name,
            fullName: `${spec.id}/${regionSpec.name}`,
            imageName: `file ${file.name}`,
            file,
            section: file,
            sectionInfo: {
                org: file.start,
                end: file.end,
                exec: null,
                statements: file.statements,
                labels: file.labels,
            },
            start,
            end,
            overwritten: regionSpec.overwritten === true,
            avoid: (regionSpec.avoid ?? []).map(([from, to]) => [evaluate(from, find), evaluate(to, find)]),
            osBlocks: osBlockTargets(file, this.labelAddresses),
            memory: new Map(range(start, end).map((address) => [address, file.data[address - file.start]])),
            symbols: new Map(),
            anchors: [],
        };
    }

    /** One set: its regions with their names and anchors, its globals, and the names left out. */
    set(spec) {
        const regions = spec.regions.map((regionSpec) => this.region(spec, regionSpec));
        const files = [...new Set(regions.map((region) => region.file))];
        const named = new Map(regions.map((region) => [region, new Map()]));
        const globalsNamed = new Map();
        const dropped = [];
        const add = (names, address, entry) => {
            if (!names.has(address)) names.set(address, []);
            names.get(address).push(entry);
        };
        const holds = (region, address) => address >= region.start && address < region.end;
        const leaveOut = (this.config.leaveOut ?? []).map((pattern) => new RegExp(pattern));
        const leftOut = (name) => leaveOut.some((pattern) => pattern.test(name));

        for (const file of files) {
            for (const label of file.labels) {
                if (label.internal) {
                    dropped.push([label.name, label.address, "in a scope beebasm names itself"]);
                    continue;
                }
                if (label.inMacro) {
                    dropped.push([label.name, label.address, "made by a macro"]);
                    continue;
                }
                if (leftOut(label.name)) {
                    dropped.push([label.name, label.address, "the config leaves it out"]);
                    continue;
                }
                const homes = regions.filter((region) => region.file === file && holds(region, label.address));
                if (homes.length !== 1) {
                    dropped.push([label.name, label.address, "in no region"]);
                    continue;
                }
                add(named.get(homes[0]), label.address, { name: label.name, rank: [-label.scope.length, label.order] });
            }
        }

        const code = files.flatMap((file) => file.statements.filter((s) => s.code && s.target !== null));
        const stored = ownedIfStored(
            files.flatMap((file) =>
                file.statements.filter((s) => regions.some((r) => r.file === file && holds(r, s.address))),
            ),
        );
        const sources = new Set(
            regions
                .flatMap((region) => [...named.get(region).values()].flat())
                .flatMap(({ name }) => this.placesOf(name))
                .map((place) => place.split("#")[0]),
        );
        const writtenAsOperand = (name) => {
            const files = this.build.operandNames.get(name.split(".").at(-1));
            return files !== undefined && (!sources.size || [...files].some((file) => sources.has(file)));
        };
        const byValue = new Map();
        const valued = [...this.build.constants, ...this.unsavedLabels.map(({ name, address }) => [name, address])];
        for (const [name, value] of valued) {
            if (value < 0 || value >= AddressLimit || !writtenAsOperand(name)) continue;
            if (leftOut(name)) {
                dropped.push([name, value, "the config leaves it out"]);
                continue;
            }
            if (!byValue.has(value)) byValue.set(value, []);
            byValue.get(value).push(name);
        }
        const order = new Map(valued.map(([name], i) => [name, i]));
        const labelled = new Set(regions.flatMap((region) => [...named.get(region).keys()]));
        for (const [value, names] of byValue) {
            const uses = code.filter((statement) => statement.target === value);
            if (!uses.length) continue;
            const why =
                this.system.has(value) && !stored.has(value)
                    ? "left to the MOS set"
                    : labelled.has(value)
                      ? "a label names its address"
                      : names.length > 1
                        ? `${names.join(", ")} have the same value`
                        : null;
            if (why) {
                for (const name of names) dropped.push([name, value, why]);
                continue;
            }
            const [name] = names;
            const inside = regions.filter((region) => holds(region, value));
            const runs = (region, statement) => statement.section === region.file && holds(region, statement.address);
            if (inside.length === 1 && uses.every((statement) => runs(inside[0], statement)))
                add(named.get(inside[0]), value, { name, rank: [1, order.get(name)] });
            // jsbeeb shows a ROM set's globals whenever the ROM is merely paged in (jsbeeb#1252).
            else if (this.config.rom) dropped.push([name, value, "a ROM's set keeps no globals"]);
            else add(globalsNamed, value, { name, rank: [uses.length, order.get(name)] });
        }

        const repeated = new Set();
        const choose = (names, chosen, saying) => {
            for (const [address, entries] of names) {
                entries.sort(byRankDescending);
                if (chosen.has(entries[0].name)) repeated.add(entries[0].name);
                chosen.set(entries[0].name, address);
                for (const { name } of entries.slice(1)) dropped.push([name, address, `${saying} ${entries[0].name}`]);
            }
        };
        for (const region of regions) choose(named.get(region), region.symbols, `${region.name} calls it`);
        const globals = new Map();
        choose(globalsNamed, globals, "the globals call it");
        const every = [...regions.flatMap((region) => [...region.symbols.keys()]), ...globals.keys()];
        const twice = [...new Set([...repeated, ...every.filter((name, i) => every.indexOf(name) !== i)])].sort();
        if (twice.length) throw new Error(`${spec.id}: names given twice: ${twice.join(", ")}`);
        const definitions = new Map(every.map((name) => [name, this.placesOf(name)]));
        const places = isOnGitHub(this.config) ? onePlaceEach(spec.id, every, definitions, this.errors) : null;

        const moves = new Map(
            (spec.moves ?? []).map((name) => {
                const address = this.lookup(name);
                if (address === undefined) throw new Error(`${spec.id}: a move names no label: ${name}`);
                return [address, null];
            }),
        );
        const { stores, used } = storesIn(
            files.flatMap((file) => file.statements),
            { tableSizes: new Map(), moves },
        );
        const unused = [...moves.keys()].filter((address) => !used.has(address));
        if (unused.length) throw new Error(`${spec.id}: a move matches no copy loop or store in its regions`);
        const spread = { bytesPerAnchor: this.config.bytesPerAnchor, spreadAnchors: this.config.spreadAnchors };
        for (const region of regions) {
            const { anchors, errors, notes, reasons } = chooseAnchors(region, stores, this.images, spread);
            region.anchors = anchors;
            this.errors.push(...errors);
            this.notes.push(...notes);
            this.reasons.push(...reasons);
        }
        const madeFrom = spec.madeFrom ?? this.config.madeFrom;
        return { json: setJson({ ...this.config, madeFrom }, spec, regions, globals, places), regions, dropped };
    }
}

/**
 * A title's sets from its beebasm build, as its config describes them. For a ROM's config, whose `rom`
 * names the saved `file` that is the ROM, that gives the sets' `madeFrom`, and the anchors tell it apart
 * from other ROMs.
 * @param {ReturnType<typeof beebasmBuild>} build
 * @param {{discFiles?: {name: string, load: number, data: Uint8Array}[], system?: Set<number>,
 *     otherRoms?: {name: string, bytes: Uint8Array}[]}} context
 */
export function importBeebasm(config, build, { discFiles = [], system = systemAddresses(), otherRoms } = {}) {
    if (config.licence === undefined) throw new Error(`${config.id}: the config gives no licence, so it makes no sets`);
    const importer = new Importer(config, build, discFiles, system, otherRoms);
    for (const regionSpec of config.sets.flatMap((spec) => spec.regions))
        if (regionSpec.runsAt !== undefined) importer.relocated(regionSpec, (name) => importer.lookup(name));
    const sets = config.sets.map((spec) => ({
        id: spec.id,
        file: `${config.id}-${spec.id}.json`,
        ...importer.set(spec),
    }));
    return { sets, errors: importer.errors, notes: importer.notes, reasons: importer.reasons };
}

/** The original disc's files where they load, for the anchors to tell apart. */
export function discFilesOf(config, sourceDir) {
    if (config.source.disc === undefined) return [];
    return placedFiles({ [config.source.disc]: readFileSync(path.join(sourceDir, config.source.disc)) });
}

/**
 * Runs `use` with a curator's config and its title's beebasm build, made from the commit the config names.
 * @param {{source?: string, beebasm?: string}} options - as withBeebasmBuild takes them
 */
export function withTitle(configPath, options, use) {
    const config = JSON.parse(readFileSync(configPath, "utf8"));
    return withBeebasmBuild(config, options, (made) =>
        use({ ...made, build: beebasmBuild(made.build), discFiles: discFilesOf(config, made.sourceDir) }),
    );
}

async function main() {
    const { values } = parseArgs({
        options: {
            config: { type: "string" },
            ...BuildOptions,
            out: { type: "string", default: SetsDir },
            verbose: { type: "boolean", short: "v", default: false },
        },
    });
    if (!values.config) throw new Error(`Usage: import-beebasm.js --config <file> ${BuildUsage}`);
    return withTitle(values.config, values, ({ config, build, discFiles, beebasm }) => {
        console.log(`Assembled ${config.source.assemble} with ${beebasm}`);
        return writeTitle(config, importBeebasm(config, build, { discFiles }), values);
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
