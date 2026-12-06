/**
 * Gets a 64tass source at the commit its config names and assembles it the importer's way: in a copy of the
 * checkout, with `-L` for the listing, which gives each line's address and bytes and where it came from,
 * and `-o` with the set's output section for the ROM's bytes. The listing also gives every name a source
 * defines, by the file and line, with its value on the same line, so there is no separate symbol list to read.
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
const ByteList = /^[0-9a-f]{2}(?: [0-9a-f]{2})*$/;

const isMnemonic = (word) => Mnemonics.has(word.toUpperCase());

/**
 * What a 64tass listing (`-L`, with `--line-numbers --verbose-list`) says: the statements that have bytes, with
 * their file and line and the source text; and the names the sources define at the start of a line, each
 * with its value, as a label (the address on its line) or with `=` (a number). Data that the listing wraps onto
 * following lines (`>addr bytes`) is part of the statement before it.
 * @returns {{statements: {address: number, data: number[], text: string, file: string, line: number, code: boolean}[],
 *     definitions: {name: string, value: number, label: boolean, file: string, line: number}[]}}
 */
export function parseListing(listing) {
    const statements = [];
    const definitions = [];
    const defined = new Set();
    let file = null;
    for (const raw of listing.split(/\r\n|\r|\n/)) {
        const marker = FileMarker.exec(raw);
        if (marker) {
            file = marker[1];
            continue;
        }
        const fields = raw.split("\t");
        const address = ListingAddress.exec(fields[1] ?? "");
        if (!address) continue;
        const [, kind, rest] = address;
        const text = fields.at(-1);
        // The hex column's width follows the widest line, so the bytes are the first field after the address,
        // and never the last, which is the source.
        const bytes = fields.slice(2, -1).find((field) => field !== "") ?? "";
        const isBytes = ByteList.test(bytes);
        if (fields[0] === "") {
            const last = statements.at(-1);
            const continued = fields.slice(2).find((field) => field !== "") ?? "";
            if (kind === ">" && last && ByteList.test(continued))
                last.data.push(...continued.split(" ").map((byte) => parseInt(byte, 16)));
            continue;
        }
        const line = Number(fields[0]);
        if (kind !== "=" && isBytes) {
            statements.push({
                address: parseInt(rest, 16),
                data: bytes.split(" ").map((byte) => parseInt(byte, 16)),
                text,
                file,
                line,
                code: kind === ".",
            });
        }
        const name = Definition.exec(text)?.[1];
        if (name === undefined || isMnemonic(name)) continue;
        const label = !Assignment.test(text.slice(name.length));
        const constant = Constant.exec(rest);
        const value =
            kind === "="
                ? constant
                    ? constant[1]
                        ? parseInt(constant[1], 16)
                        : Number(constant[2])
                    : NaN
                : parseInt(rest, 16);
        const key = `${name}\0${file}\0${line}`;
        if (Number.isNaN(value) || defined.has(key)) continue;
        defined.add(key);
        definitions.push({ name, value, label: kind !== "=" && label, file, line });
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
 * @returns {{base: number, binary: Uint8Array, statements: object[], definitions: object[]}}
 */
export function readBuild({ listing, binary, base }) {
    const parsed = parseListing(listing);
    const statements = parsed.statements.filter(
        ({ address, data }) =>
            address >= base &&
            address + data.length <= base + binary.length &&
            data.every((byte, i) => byte === binary[address - base + i]),
    );
    const times = new Map();
    for (const { name } of parsed.definitions) times.set(name, (times.get(name) ?? 0) + 1);
    return { base, binary, statements, definitions: parsed.definitions.filter(({ name }) => times.get(name) === 1) };
}

/**
 * Assembles one source of the work directory, its path from the root, as the config's options say, from the
 * root, and reads the ROM that the set's `section` outputs, at its `base`.
 * @param {string} workDir
 * @param {{assemble: string, section: string, base: number}} spec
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
            "--output-section",
            section,
            "-o",
            output,
        ],
        { cwd: workDir, encoding: "utf8" },
    );
    if (run.error || run.status !== 0)
        throw new Error(`64tass failed on ${source}: ${run.stderr?.trim() || run.error?.message}`, {
            cause: run.error,
        });
    return readBuild({
        listing: readFileSync(listing, "latin1"),
        binary: new Uint8Array(readFileSync(output)),
        base,
    });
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
