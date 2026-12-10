/**
 * Gets a beebasm title's source at the commit its config names and assembles it the importer's way, so
 * the source repository needs no build rules for jsbeeb: one run of beebasm on the config's main source,
 * in a copy of the checkout, with `-v` for the listing, `-dd -labels` for the labels, and a wrapper that
 * INCLUDEs the source and then PRINTs each name it assigns with `=`, since beebasm dumps no `=` names.
 */

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { checkAssembler, checkSourceCommit, cloneSource, fromDisc } from "./baron-build.js";
import { Mnemonics } from "./baron-listing.js";
import { UnnamedScope } from "./beebasm-listing.js";

export const BuildOptions = { source: { type: "string" }, beebasm: { type: "string" } };
export const BuildUsage = "[--source <checkout>] [--beebasm <path>]";

/** What starts a line of the listing that the wrapper's PRINTs wrote. */
export const PrintPrefix = "@jsbeeb-symbol";
/** What starts a line of output that a PRINT markedSource added wrote. */
export const PlacePrefix = "@jsbeeb-place";
export const Beebasm = "beebasm";
const ListingBytesMost = 1 << 30;
const MinimumVersion = [1, 11];
const Wrapper = "jsbeeb-symbols.asm";
const DefaultOutputFile = "jsbeeb-symbols.out";
const LabelsFile = "labels.txt";
const MarkedCopy = "marked";
const MarkedBuild = "marked-build";
const GitDir = ".git";
const Including = /^Including file (.*)$/gm;
const SavingFile = /^Saving file '(.*)'$/gm;
const Assignment = /(?:^|:)[ \t]*([A-Za-z_]\w*)[ \t]*=/gm;
const QuotedOrCharacter = /"(?:[^"]|"")*"|'.'/g;
const Comment = /[;\\].*$/;
const Definition = /^[ \t]*(?:\.([*^]?)([A-Za-z_]\w*)|([A-Za-z_]\w*)[ \t]*=(?!=))/;
const Braces = /[{}]/g;
const LoneLabel = /^[ \t]*\.[*^]?([A-Za-z_]\w*)[ \t]*$/;
const CommentStart = /[;\\]/;
const VersionLine = /^beebasm (\d+)\.(\d+)/;
const AssembledPlace = new RegExp(String.raw`^${PlacePrefix}:(.*?)\s*$`, "gm");
const UnwritableSave = /^Error: (.*): Could not open object file for writing\.$/m;
const UnreadablePut = /: error: Error opening file\.\s*\n\s*PUT(?:FILE|BASIC|TEXT)\s+"((?:[^"]|"")*)"/;
const CmosMemoryMnemonics = ["STZ", "TRB", "TSB"];
const MemoryOperandName = new RegExp(
    String.raw`(?:^|[\s:])(?:${[...Mnemonics, ...CmosMemoryMnemonics].join("|")})[ \t]+\(?[ \t]*([A-Za-z_]\w*)`,
    "gim",
);

/**
 * The first line of beebasm's `--help`, which names its version; refuses one older than the importer
 * reads, or one that can't be run.
 */
export function beebasmVersion(beebasm) {
    const { stdout, error } = spawnSync(beebasm, ["--help"], { encoding: "utf8" });
    const version = stdout?.split("\n")[0].trim() ?? "";
    const match = VersionLine.exec(version);
    if (error || !match)
        throw new Error(`Can't run beebasm as ${beebasm}: give --beebasm, or set BEEBASM`, { cause: error });
    const [major, minor] = [parseInt(match[1]), parseInt(match[2])];
    if (major < MinimumVersion[0] || (major === MinimumVersion[0] && minor < MinimumVersion[1]))
        throw new Error(
            `${beebasm} is ${version}, and the importer needs beebasm ${MinimumVersion.join(".")} or later`,
        );
    return version;
}

/** Every name a source assigns with `=`, in any scope: those not assigned at the top level are weeded out later. */
export function assignedNames(text) {
    return [...text.matchAll(Assignment)].map(([, name]) => name);
}

/**
 * Each label (`.name`, `.^name`, or `.*name`, which beebasm `exported` to the top level) and `=` name a
 * source defines, with the line it's on, from 1: every statement of a line, outside its strings and its comment.
 * A name inside braces is qualified as beebasm's label dump has it, with the label of each enclosing
 * pair's own statement just before its `{` (`routine.loop`). A pair with no such label is named after its
 * first label if that's exported, as labelName names it, and otherwise gets a part no dumped name has.
 * @returns {{name: string, line: number, exported: boolean}[]}
 */
export function definitionsIn(text) {
    const scopes = [];
    const unnamed = [];
    let loneLabel = null;
    return text.split(/\r\n|\r|\n/).flatMap((line, i) =>
        line
            .replace(QuotedOrCharacter, '""')
            .replace(Comment, "")
            .split(":")
            .flatMap((statement) => {
                if (!statement.trim()) return [];
                const match = Definition.exec(statement);
                const found = [];
                if (match) {
                    const name = match[2] ?? match[3];
                    const exported = match[1] === "*";
                    found.push({ name: [...scopes, name].join("."), line: i + 1, exported });
                    const top = scopes.length - 1;
                    if (match[2] !== undefined && unnamed[top]) {
                        if (exported) scopes[top] = name;
                        unnamed[top] = false;
                    }
                }
                const braces = statement.match(Braces) ?? [];
                for (const brace of braces) {
                    if (brace === "{") {
                        scopes.push(loneLabel ?? UnnamedScope);
                        unnamed.push(loneLabel === null);
                    } else {
                        scopes.pop();
                        unnamed.pop();
                    }
                    loneLabel = null;
                }
                if (!braces.length) loneLabel = LoneLabel.exec(statement)?.[1] ?? null;
                return found;
            }),
    );
}

/**
 * `text` with a PRINT of `PlacePrefix:place#L<line>` after each statement that defines a name on each of `lines`
 * (from 1), so that the output of a run of beebasm says which of those lines it assembled. A line counts if any
 * of its definitions is assembled, so an IF on the line itself only counts when nothing after it is a definition.
 */
export function markedSource(text, lines, place) {
    const marked = new Set(lines);
    return text
        .split(/\r\n|\r|\n/)
        .map((line, i) => {
            if (!marked.has(i + 1)) return line;
            const blanked = line.replace(QuotedOrCharacter, (quoted) => " ".repeat(quoted.length));
            const comment = blanked.search(CommentStart);
            const code = comment < 0 ? blanked : blanked.slice(0, comment);
            const print = `:PRINT "${PlacePrefix}:${place.replaceAll('"', '""')}#L${i + 1}"`;
            const ends = [...code.matchAll(/:/g)].map(({ index }) => index).concat(code.length);
            const after = ends.filter((end, j) => Definition.test(code.slice(j ? ends[j - 1] + 1 : 0, end)));
            return after.reduceRight((out, end) => `${out.slice(0, end)}${print}${out.slice(end)}`, line);
        })
        .join("\n");
}

/** definitionsIn's names with their lines. */
export const definitionLines = (text) => definitionsIn(text).map(({ name, line }) => [name, line]);

/** Every name a source writes first in an instruction's operand, other than after `#`. */
export function memoryOperandNames(text) {
    return [...text.matchAll(MemoryOperandName)].map(([, name]) => name);
}

/** A source that assembles `main` and then PRINTs each of `names` as `PREFIX:name:value`. */
export function wrapperSource(main, names, defines = {}) {
    const quoted = (text) => `"${text.replaceAll('"', '""')}"`;
    for (const [name, value] of Object.entries(defines))
        if (!/^[A-Za-z_]\w*$/.test(name) || /[\r\n:]/.test(value))
            throw new Error(`The config's define ${name} isn't a name and a one-statement expression`);
    return [
        ...Object.entries(defines).map(([name, value]) => `${name} = ${value}`),
        `INCLUDE ${quoted(main)}`,
        ...names.map((name) => `PRINT ${quoted(`${PrintPrefix}:${name}:`)}, ${name}`),
        "",
    ].join("\n");
}

/** The line of the wrapper that a run stopped at because the name it PRINTs isn't a top-level one. */
function undefinedAt(output, wrapper) {
    for (const line of output.split("\n")) {
        if (!line.startsWith(`${wrapper}:`)) continue;
        const match = /^:(\d+): error: Symbol not defined/.exec(line.slice(wrapper.length));
        if (match) return parseInt(match[1]);
    }
    return null;
}

/**
 * Runs beebasm on the wrapper in `runDir` until every name it PRINTs is one the source assigns at the top
 * level, dropping each that isn't. A file in `workDir` that a PUTFILE, PUTBASIC or PUTTEXT can't open (one the
 * source's own build generates) gets an empty stand-in, since only a disc image, which this build doesn't make,
 * would hold it.
 * @returns {{stdout: string, stderr: string, names: string[]}}
 */
function runWrapped(beebasm, workDir, runDir, buildDir, main, names, defines = {}, extraArguments = []) {
    const wrapper = path.join(buildDir, Wrapper);
    const labels = path.join(buildDir, LabelsFile);
    let kept = [...names];
    for (;;) {
        writeFileSync(wrapper, wrapperSource(main, kept, defines));
        const { stdout, stderr, status, error } = spawnSync(
            beebasm,
            ["-i", wrapper, "-v", "-dd", "-labels", labels, "-o", DefaultOutputFile, ...extraArguments],
            {
                cwd: runDir,
                encoding: "latin1",
                maxBuffer: ListingBytesMost,
            },
        );
        if (error) throw new Error(`Couldn't run ${beebasm}`, { cause: error });
        if (status === 0) return { stdout, stderr, names: kept };
        const output = `${stdout}\n${stderr}`;
        const unwritable = UnwritableSave.exec(output)?.[1];
        if (unwritable !== undefined) {
            const dir = path.dirname(path.resolve(runDir, unwritable));
            if (existsSync(dir)) throw new Error(`beebasm can't write ${unwritable}, though ${dir} is there`);
            mkdirSync(dir, { recursive: true });
            continue;
        }
        const missing = UnreadablePut.exec(output)?.[1].replaceAll('""', '"');
        if (missing !== undefined) {
            const file = path.resolve(runDir, missing);
            if (existsSync(file) || path.relative(workDir, file).startsWith(".."))
                throw new Error(`beebasm can't read ${missing}, which the importer won't stand in for`);
            mkdirSync(path.dirname(file), { recursive: true });
            writeFileSync(file, "");
            continue;
        }
        const line = undefinedAt(output, wrapper);
        // The wrapper's defines come first, then its INCLUDE, then its PRINTs.
        const name = line === null ? undefined : kept[line - 2 - Object.keys(defines).length];
        if (name === undefined) {
            const errors = output.split("\n").filter((text) => /error/i.test(text));
            throw new Error(`beebasm failed on ${main}: ${errors.join("\n") || output.trim()}`);
        }
        kept = kept.filter((other) => other !== name);
    }
}

/**
 * Narrows each name defined on more than one line to the lines beebasm assembles, so that a name an IF and
 * its ELSE both define keeps the place of the branch taken: a run of the source in a copy of `workDir` with a
 * PRINT on each of those lines (markedSource).
 */
function narrowToAssembled(definitions, beebasm, workDir, runDir, buildDir, main, defines, extraArguments) {
    const ambiguous = [...definitions].filter(([, places]) => places.length > 1);
    if (!ambiguous.length) return;
    const linesByFile = new Map();
    for (const [, places] of ambiguous)
        for (const place of places) {
            const [file, line] = place.split("#L");
            if (!linesByFile.has(file)) linesByFile.set(file, []);
            linesByFile.get(file).push(parseInt(line));
        }
    const markedDir = path.join(buildDir, MarkedCopy);
    cpSync(workDir, markedDir, { recursive: true });
    for (const [file, lines] of linesByFile) {
        const at = path.join(markedDir, ...file.split("/"));
        writeFileSync(at, markedSource(readFileSync(at, "latin1"), lines, file), "latin1");
    }
    const marked = (inWork) => path.join(markedDir, path.relative(workDir, inWork));
    const markedBuild = path.join(buildDir, MarkedBuild);
    mkdirSync(markedBuild, { recursive: true });
    const { stdout } = runWrapped(
        beebasm,
        markedDir,
        marked(runDir),
        markedBuild,
        marked(main),
        [],
        defines,
        extraArguments,
    );
    const assembled = new Set([...stdout.matchAll(AssembledPlace)].map(([, place]) => place));
    for (const [name, places] of ambiguous) {
        const kept = places.filter((place) => assembled.has(place));
        definitions.set(name, kept);
    }
}

/**
 * Assembles the config's main source (`source.assemble`) in `workDir`, a copy of the checkout, running
 * beebasm in `source.directory` (the root if it names none), as source INCLUDEs are found from there.
 * @returns {{listing: string, dump: string, saved: Map<string, Uint8Array>, names: string[],
 *     operandNames: Map<string, Set<string>>, definitions: Map<string, string[]>, exported: Set<string>}} the
 *     listing, the label dump, each SAVEd file by the name its SAVE gave, the `=` names PRINTed, the names the
 *     sources write as an instruction's memory operand with the files (from the root) that do, every place
 *     (`<file>#L<line>`, from the root) each name is defined, narrowed to those beebasm assembles where there
 *     are more (narrowToAssembled), and the labels written `.*name`, each as
 *     definitionsIn qualifies it
 */
export function assemble(config, workDir, buildDir, beebasm) {
    const runDir = path.join(workDir, config.source.directory ?? ".");
    const main = path.join(workDir, config.source.assemble);
    mkdirSync(buildDir, { recursive: true });
    const { defines, allowMnemonicMacros } = config.source;
    const extraArguments = allowMnemonicMacros ? ["-w"] : [];
    const first = runWrapped(beebasm, workDir, runDir, buildDir, main, [], defines, extraArguments);
    const wrapperFile = path.resolve(buildDir, Wrapper);
    const sources = new Set(
        [...first.stderr.matchAll(Including)]
            .map(([, file]) => path.resolve(runDir, file))
            .filter((file) => file !== wrapperFile),
    );
    const texts = [...sources].map((file) => readFileSync(file, "latin1"));
    const definitions = new Map();
    const exported = new Set();
    const operandNames = new Map();
    [...sources].forEach((file, i) => {
        const fromRoot = path.relative(workDir, file).split(path.sep);
        for (const name of memoryOperandNames(texts[i])) {
            if (!operandNames.has(name)) operandNames.set(name, new Set());
            operandNames.get(name).add(fromRoot.join("/"));
        }
        if (fromRoot[0] === "..") return;
        for (const { name, line, exported: isExported } of definitionsIn(texts[i])) {
            if (!definitions.has(name)) definitions.set(name, []);
            const place = `${fromRoot.join("/")}#L${line}`;
            if (!definitions.get(name).includes(place)) definitions.get(name).push(place);
            if (isExported) exported.add(name);
        }
    });
    const names = [...new Set(texts.flatMap(assignedNames))];
    const { stdout, names: kept } = runWrapped(
        beebasm,
        workDir,
        runDir,
        buildDir,
        main,
        names,
        defines,
        extraArguments,
    );
    const saved = new Map();
    for (const [, file] of stdout.matchAll(SavingFile)) {
        if (saved.has(file)) throw new Error(`${config.source.assemble} saves ${file} twice`);
        saved.set(file, readFileSync(path.resolve(runDir, file)));
    }
    narrowToAssembled(definitions, beebasm, workDir, runDir, buildDir, main, defines, extraArguments);
    return {
        listing: stdout,
        dump: readFileSync(path.join(buildDir, LabelsFile), "latin1"),
        saved,
        names: kept,
        operandNames,
        definitions,
        exported,
    };
}

/**
 * Runs `use` with the config's source and its beebasm build, in a temporary directory removed afterwards.
 * The build runs in a copy of the checkout, since a SAVE writes wherever its source says.
 * @param {{source?: string, beebasm?: string}} options - an existing checkout of the config's commit to
 *     assemble instead of fetching one, and the beebasm to run (else BEEBASM, else `beebasm` on the PATH)
 * @param {(build: {config: Object, sourceDir: string, build: ReturnType<typeof assemble>, beebasm: string}) => any} use
 *     - given the config as fromDisc fills it in
 */
export async function withBeebasmBuild(config, { source, beebasm } = {}, use) {
    checkAssembler(config, Beebasm);
    const named = beebasm ?? process.env.BEEBASM ?? "beebasm";
    const beebasmPath = path.basename(named) === named ? named : path.resolve(named);
    const version = beebasmVersion(beebasmPath);
    const temp = mkdtempSync(path.join(tmpdir(), "symbols-beebasm-"));
    try {
        const sourceDir = source ?? path.join(temp, "source");
        if (source === undefined) cloneSource(config, sourceDir);
        checkSourceCommit(config, sourceDir);
        const filled = fromDisc(config, sourceDir);
        const workDir = path.join(temp, "work");
        cpSync(sourceDir, workDir, { recursive: true, filter: (from) => path.basename(from) !== GitDir });
        const build = assemble(filled, workDir, path.join(temp, "build"), beebasmPath);
        return await use({ config: filled, sourceDir, build, beebasm: version });
    } finally {
        rmSync(temp, { recursive: true, force: true });
    }
}
