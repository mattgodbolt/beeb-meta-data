/**
 * Gets a 64tass source at the commit its config names and assembles it the importer's way: in a copy of the
 * checkout, with `-L` for the listing, which gives each line's address and bytes and where it came from,
 * and `-o` with the set's output section for the ROM's bytes. The listing also gives every name a source
 * defines, by the file and line, with its value on the same line, so there is no separate symbol list to read.
 * The text of a line is the source's own, from the checkout, not the listing's copy of it.
 */

import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { checkCommit, cloneCommit } from "./baron-build.js";
import { Mnemonics } from "./baron-listing.js";
import { evaluate } from "./import-baron.js";

export const TassOptions = { source: { type: "string" }, tass: { type: "string" } };
export const TassUsage = "[--source <checkout>] [--tass <path>]";

const MinimumVersion = [1, 59];
const VersionLine = /64tass Turbo Assembler Macro V(\d+)\.(\d+)/;
const GitDir = ".git";
const FileMarker = /^:\d+\t;\*{6} {2}(?:Processing input file|Processing file|Return to file): (.*)$/;
const ListingAddress = /^([.>=])(.*)$/;
const Definition = /^([A-Za-z_]\w*)(?=[\s:=;]|$)/;
const Assignment = /^\s*=/;
const Constant = /^(?:\$([0-9a-f]+)|(\d+))$/i;
const ByteRun = /^[0-9a-f]{2}(?: [0-9a-f]{2})*(?= |$)/;

const isMnemonic = (word) => Mnemonics.has(word.toUpperCase());

const TabWidth = 8;

/** A line with its tabs expanded to tab stops, which is how the listing lays its columns out. */
function expandTabs(line) {
    let out = "";
    for (const char of line) out += char === "\t" ? " ".repeat(TabWidth - (out.length % TabWidth)) : char;
    return out;
}

/**
 * What a 64tass listing (`-L`, with `--line-numbers --verbose-list`) says: the statements that have bytes, with
 * their file and line; and the names the sources define at the start of a line, each with its value, as a label
 * (the address on its line) or with `=` (a number). Data that the listing wraps onto following lines
 * (`>addr bytes`) is part of the statement before it.
 *
 * Only the columns before the source are read from the listing (line, offset and hex start at the columns of its
 * header, whatever the widths after them), since the listing's own copy of a source line can't be told from its
 * padding where the source has tabs. Each line's text is the source's, which `sourceText` gives by file and line.
 * @param {string} listing
 * @param {(file: string, line: number) => string} sourceText
 * @returns {{statements: {address: number, data: number[], text: string, file: string, line: number, code: boolean}[],
 *     definitions: {name: string, value: number, label: boolean, file: string, line: number}[]}}
 */
export function parseListing(listing, sourceText) {
    const lines = listing.split(/\r\n|\r|\n/);
    const header = lines.find((line) => line.startsWith(";Line"));
    if (header === undefined) throw new Error("The listing has no column header");
    const expandedHeader = expandTabs(header);
    const offsetAt = expandedHeader.indexOf(";Offset");
    const hexAt = expandedHeader.indexOf(";Hex");
    if (offsetAt < 0 || hexAt < 0) throw new Error("The listing's header is odd");
    const statements = [];
    const definitions = [];
    let file = null;
    for (const raw of lines) {
        const marker = FileMarker.exec(raw);
        if (marker) {
            file = marker[1];
            continue;
        }
        const line = expandTabs(raw);
        const address = ListingAddress.exec(line.slice(offsetAt, hexAt).trim());
        if (!address) continue;
        const [, kind, rest] = address;
        const number = line.slice(0, offsetAt).trim();
        const bytes = ByteRun.exec(line.slice(hexAt))?.[0].trim() ?? "";
        if (number === "") {
            const last = statements.at(-1);
            if (kind === ">" && last && bytes !== "")
                last.data.push(...bytes.split(" ").map((byte) => parseInt(byte, 16)));
            continue;
        }
        const text = sourceText(file, Number(number));
        if (kind !== "=" && bytes !== "") {
            statements.push({
                address: parseInt(rest, 16),
                data: bytes.split(" ").map((byte) => parseInt(byte, 16)),
                text,
                file,
                line: Number(number),
                code: kind === ".",
            });
        }
        const name = Definition.exec(text)?.[1];
        if (name === undefined || isMnemonic(name)) continue;
        const constant = Constant.exec(rest);
        const value =
            kind === "=" ? (constant?.[1] ? parseInt(constant[1], 16) : Number(constant?.[2])) : parseInt(rest, 16);
        if (Number.isNaN(value)) continue;
        const label = kind !== "=" && !Assignment.test(text.slice(name.length));
        definitions.push({ name, value, label, file, line: Number(number) });
    }
    return { statements, definitions };
}

/** The first line of `64tass --version`; refuses a 64tass older than the importer reads, or one that can't be run. */
export function tassVersion(tass) {
    const { stdout, error } = spawnSync(tass, ["--version"], { encoding: "utf8" });
    const version = stdout?.split("\n")[0].trim() ?? "";
    const match = VersionLine.exec(version);
    if (error || !match) throw new Error(`Can't run 64tass as ${tass}: give --tass, or set TASS`, { cause: error });
    const [major, minor] = [parseInt(match[1]), parseInt(match[2])];
    if (major < MinimumVersion[0] || (major === MinimumVersion[0] && minor < MinimumVersion[1]))
        throw new Error(`${tass} is ${version}, and the importer needs 64tass ${MinimumVersion.join(".")} or later`);
    return version;
}

/**
 * What one source's run gave, as the importer reads it: the ROM at `base` and the statements whose bytes are in it
 * (the listing covers every output section, and others may share its addresses), and the names defined once: a
 * name that blocks each define for themselves (`loop`) names no one address, so it is left out.
 * @param {{listing: string, binary: Uint8Array, base: number}} run
 * @param {(file: string, line: number) => string} sourceText - a source's line, as parseListing takes it
 * @returns {{base: number, binary: Uint8Array, statements: object[], definitions: object[]}}
 */
export function readBuild({ listing, binary, base }, sourceText) {
    const parsed = parseListing(listing, sourceText);
    const statements = parsed.statements.filter(
        ({ address, data }) =>
            address >= base &&
            address + data.length <= base + binary.length &&
            data.every((byte, i) => byte === binary[address - base + i]),
    );
    if (statements.length === 0)
        throw new Error(
            `No statement of the listing is in the ROM at ${base.toString(16)}: is the section and base right?`,
        );
    const times = new Map();
    for (const { name } of parsed.definitions) times.set(name, (times.get(name) ?? 0) + 1);
    return { base, binary, statements, definitions: parsed.definitions.filter(({ name }) => times.get(name) === 1) };
}

/**
 * Assembles one source of the work directory, its path from the root, as the config's options say, from the
 * root, and reads the ROM that the set's `section` outputs (the default output, if it names none), at its `base`.
 * @param {string} workDir
 * @param {{assemble: string, section?: string, base: number}} spec
 * @param {string[]} options - the config's `tassOptions`
 */
export function assemble(workDir, { assemble: source, section, base }, options, tass) {
    const listing = path.join(workDir, `${source}.jsbeeb.lst`);
    const output = path.join(workDir, `${source}.jsbeeb.bin`);
    const run = spawnSync(
        tass,
        [
            ...options,
            "--line-numbers",
            "--verbose-list",
            "-q",
            source,
            `-L${listing}`,
            ...(section === undefined ? [] : ["--output-section", section]),
            "-o",
            output,
        ],
        { cwd: workDir, encoding: "utf8" },
    );
    if (run.error || run.status !== 0)
        throw new Error(`64tass failed on ${source}: ${run.stderr?.trim() || run.error?.message}`, {
            cause: run.error,
        });
    const texts = new Map();
    const sourceText = (file, line) => {
        if (!texts.has(file)) texts.set(file, readFileSync(path.join(workDir, file), "latin1").split(/\r\n|\r|\n/));
        return texts.get(file)[line - 1] ?? "";
    };
    return readBuild(
        {
            listing: readFileSync(listing, "latin1"),
            binary: new Uint8Array(readFileSync(output)),
            base,
        },
        sourceText,
    );
}

/**
 * Runs `use` with the config's checkout and each of its sets' sources assembled, by the source's path, in a
 * temporary directory removed afterwards.
 * @param {{source?: string, tass?: string}} options - an existing checkout of the config's commit to assemble
 *     instead of fetching one, and the 64tass to run (else TASS, else `64tass` on the PATH)
 */
export async function withTassBuild(config, { source, tass } = {}, use) {
    const named = tass ?? process.env.TASS ?? "64tass";
    const tassPath = path.basename(named) === named ? named : path.resolve(named);
    const version = tassVersion(tassPath);
    const temp = mkdtempSync(path.join(tmpdir(), "symbols-tass-"));
    try {
        const sourceDir = source ?? path.join(temp, "source");
        if (source === undefined) cloneCommit(config.source, sourceDir);
        checkCommit(config.source, sourceDir);
        const workDir = path.join(temp, "work");
        cpSync(sourceDir, workDir, { recursive: true, filter: (from) => path.basename(from) !== GitDir });
        const sections = new Map();
        for (const { assemble: source, section, base } of config.sets) {
            const asked = `${section} at ${base}`;
            if (sections.get(source) !== undefined && sections.get(source) !== asked)
                throw new Error(`${source} is assembled as ${sections.get(source)} and as ${asked}`);
            sections.set(source, asked);
        }
        const builds = new Map(
            config.sets.map((spec) => [
                spec.assemble,
                assemble(
                    workDir,
                    { ...spec, base: evaluate(spec.base, () => undefined) },
                    config.tassOptions ?? [],
                    tassPath,
                ),
            ]),
        );
        return await use({ sourceDir, builds, tass: version });
    } finally {
        rmSync(temp, { recursive: true, force: true });
    }
}
