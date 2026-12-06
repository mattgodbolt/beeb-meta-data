import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { assemble, parseListing, readBuild, tassVersion, withTassBuild } from "../../tools/symbols/tass-build.js";

// What 64tass 1.59 lists, with --line-numbers --verbose-list, for the two sources below. They have what a listing
// can't tell from its padding: a tab inside a line, a macro that defines a label twice, and data wrapped over lines.
const Listing = [
    "",
    "",
    ";Line\t;Offset\t;Hex\t\t;Monitor\t;Source",
    "",
    ":1\t;******  Processing input file: t.s65",
    "",
    "1\t=$fe40\t\t\t\t\tport = $fe40",
    "2\t=16\t\t\t\t\tdelay = 1<<4",
    "3\t=false\t\t\t\t\tflag = false",
    "4\t\t\t\t\t\t\t* = $c000",
    "5\t\t\t\t\t\t\t.dsection mos",
    "6\t\t\t\t\t\tm\t.macro",
    "8\t\t\t\t\t\t\t.endm",
    "9\t\t\t\t\t\t\t.section mos",
    "10\t.c000\ta9 01\t\tlda #$01\tstart:\tlda #1",
    "11\t.c002\t8d 40 fe\tsta $fe40\t\tsta port",
    "7\t.c005\tea\t\tnop\t\tl\tnop",
    "7\t.c006\tea\t\tnop\t\tl\tnop",
    '14\t>c007\t41 42 43 44 45 46 47 48\t\ttext\t.text "ABCDEFGHIJKLMNOPQRSTUVWXYZ"',
    "\t>c00f\t49 4a 4b 4c 4d 4e 4f 50 51 52 53 54 55 56 57 58",
    "\t>c01f\t59 5a",
    "15\t.c021\t\t\t\t\tab",
    '16\t\t\t\t\t\t\t.include "inc.s65"',
    "",
    ":2\t;******  Processing file: inc.s65",
    "",
    "1\t.c021\tea\t\tnop\t\tincluded: nop",
    "",
    ":1\t;******  Return to file: t.s65",
    "",
    "17\t.c022\t60\t\trts\t\tafter:\trts",
    "18\t\t\t\t\t\t\t.endsection",
    "",
    ";******  End of listing",
    "",
].join("\n");
const Sources = new Map([
    [
        "t.s65",
        [
            "port = $fe40",
            "delay = 1<<4",
            "flag = false",
            "\t* = $c000",
            "\t.dsection mos",
            "m\t.macro",
            "l\tnop",
            "\t.endm",
            "\t.section mos",
            "start:\tlda #1",
            "\tsta port",
            "\t.m",
            "\t.m",
            'text\t.text "ABCDEFGHIJKLMNOPQRSTUVWXYZ"',
            "ab",
            '\t.include "inc.s65"',
            "after:\trts",
            "\t.endsection",
        ],
    ],
    ["inc.s65", ["included: nop"]],
]);
const sourceText = (file, line) => Sources.get(file)[line - 1];

describe("parseListing", () => {
    const { statements, definitions } = parseListing(Listing, sourceText);

    it("reads each statement's address, bytes, source and where it is, joining data the listing wraps", () => {
        const summary = statements.map(({ address, data, text, file, line, code }) => [
            address,
            data.length,
            text,
            file,
            line,
            code,
        ]);
        expect(summary).toEqual([
            [0xc000, 2, "start:\tlda #1", "t.s65", 10, true],
            [0xc002, 3, "\tsta port", "t.s65", 11, true],
            [0xc005, 1, "l\tnop", "t.s65", 7, true],
            [0xc006, 1, "l\tnop", "t.s65", 7, true],
            [0xc007, 26, 'text\t.text "ABCDEFGHIJKLMNOPQRSTUVWXYZ"', "t.s65", 14, false],
            [0xc021, 1, "included: nop", "inc.s65", 1, true],
            [0xc022, 1, "after:\trts", "t.s65", 17, true],
        ]);
        expect(statements[4].data.slice(0, 3)).toEqual([0x41, 0x42, 0x43]);
        expect(statements[4].data.at(-1)).toBe(0x5a);
    });

    it("reads each name a source defines at the start of a line, with its value and file, though a tab follows it", () => {
        expect(definitions).toEqual([
            { name: "port", value: 0xfe40, label: false, file: "t.s65", line: 1 },
            { name: "delay", value: 16, label: false, file: "t.s65", line: 2 },
            { name: "start", value: 0xc000, label: true, file: "t.s65", line: 10 },
            { name: "l", value: 0xc005, label: true, file: "t.s65", line: 7 },
            { name: "l", value: 0xc006, label: true, file: "t.s65", line: 7 },
            { name: "text", value: 0xc007, label: true, file: "t.s65", line: 14 },
            { name: "ab", value: 0xc021, label: true, file: "t.s65", line: 15 },
            { name: "included", value: 0xc021, label: true, file: "inc.s65", line: 1 },
            { name: "after", value: 0xc022, label: true, file: "t.s65", line: 17 },
        ]);
    });

    it("leaves out a constant that isn't a number, and a line with no address", () => {
        expect(definitions.some(({ name }) => name === "flag" || name === "m")).toBe(false);
    });

    it("refuses a listing with no column header", () => {
        expect(() => parseListing("1\t.c000\ta9 01\t\tlda #$01\tlda #1", sourceText)).toThrow("no column header");
    });
});

describe("readBuild", () => {
    const base = 0xc000;
    const binary = Uint8Array.from([
        0xa9,
        0x01,
        0x8d,
        0x40,
        0xfe,
        0xea,
        0xea,
        ...Buffer.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ"),
        0xea,
        0x60,
    ]);

    it("keeps the statements whose bytes are the ROM's, and the names defined once, not a macro's two", () => {
        const { statements, definitions } = readBuild({ listing: Listing, binary, base }, sourceText);
        const addresses = [0xc000, 0xc002, 0xc005, 0xc006, 0xc007, 0xc021, 0xc022];
        expect(statements.map(({ address }) => address)).toEqual(addresses);
        expect(definitions.map(({ name }) => name)).toEqual([
            "port",
            "delay",
            "start",
            "text",
            "ab",
            "included",
            "after",
        ]);
    });

    it("drops a statement the ROM doesn't have, whether it differs from the ROM's bytes or is outside it", () => {
        const wrong = Uint8Array.from(binary);
        wrong[0] ^= 0xff;
        const differs = readBuild({ listing: Listing, binary: wrong, base }, sourceText);
        expect(differs.statements[0].address).toBe(0xc002);
        const short = readBuild({ listing: Listing, binary: binary.subarray(0, 10), base }, sourceText);
        expect(short.statements.map(({ address }) => address)).toEqual([0xc000, 0xc002, 0xc005, 0xc006]);
    });
});

describe("readBuild with nothing in the ROM", () => {
    it("refuses a base or a section that none of the listing's statements are in", () => {
        const binary = Uint8Array.from([0xa9, 0x01]);
        expect(() => readBuild({ listing: Listing, binary, base: 0x8000 }, sourceText)).toThrow(
            /is the section and base right/,
        );
    });
});

describe("tassVersion", () => {
    const fake = (output) => {
        const dir = mkdtempSync(path.join(tmpdir(), "symbols-tass-test-"));
        const file = path.join(dir, "64tass");
        writeFileSync(file, `#!/bin/sh\necho "${output}"\n`);
        chmodSync(file, 0o755);
        return { dir, file };
    };

    it("takes a 64tass at or after 1.59, and refuses an older one or none", () => {
        const current = fake("64tass Turbo Assembler Macro V1.59.3120");
        const old = fake("64tass Turbo Assembler Macro V1.58.2900");
        try {
            expect(tassVersion(current.file)).toMatch(/V1\.59/);
            expect(() => tassVersion(old.file)).toThrow(/needs 64tass 1\.59 or later/);
            expect(() => tassVersion(path.join(current.dir, "nothing"))).toThrow(/Can't run 64tass/);
        } finally {
            rmSync(current.dir, { recursive: true, force: true });
            rmSync(old.dir, { recursive: true, force: true });
        }
    });
});

const Tass = process.env.TASS ?? "64tass";
const hasTass = !spawnSync(Tass, ["--version"]).error;
const Main = [...Sources.get("t.s65"), ""].join("\n");
const Inc = [...Sources.get("inc.s65"), ""].join("\n");
const Spec = { assemble: "t.s65", section: "mos", base: 0xc000 };

/** Runs `use` with a directory holding the sources, as a git checkout if asked, and its commit. */
async function withSources(use, { commit = false } = {}) {
    const dir = mkdtempSync(path.join(tmpdir(), "symbols-tass-test-"));
    try {
        writeFileSync(path.join(dir, "t.s65"), Main);
        writeFileSync(path.join(dir, "inc.s65"), Inc);
        if (!commit) return await use(dir);
        const git = (...args) =>
            spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: dir, encoding: "utf8" });
        git("init", "-q");
        git("add", ".");
        git("commit", "-q", "-m", "x");
        return await use(dir, git("rev-parse", "HEAD").stdout.trim());
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

describe.skipIf(!hasTass)("assemble and withTassBuild, with 64tass (set TASS to run it)", () => {
    it("gives the section's bytes, the statements in it from each file, and the names defined once", async () => {
        await withSources((dir) => {
            const built = assemble(dir, Spec, ["--nostart", "--case-sensitive"], Tass);
            expect(built.binary).toHaveLength(2 + 3 + 1 + 1 + 26 + 1 + 1);
            expect(built.statements.map(({ address, file, line }) => [address, file, line])).toEqual([
                [0xc000, "t.s65", 10],
                [0xc002, "t.s65", 11],
                [0xc005, "t.s65", 7],
                [0xc006, "t.s65", 7],
                [0xc007, "t.s65", 14],
                [0xc021, "inc.s65", 1],
                [0xc022, "t.s65", 17],
            ]);
            expect(built.definitions.map(({ name, value, file }) => [name, value, file])).toEqual([
                ["port", 0xfe40, "t.s65"],
                ["delay", 16, "t.s65"],
                ["start", 0xc000, "t.s65"],
                ["text", 0xc007, "t.s65"],
                ["ab", 0xc021, "t.s65"],
                ["included", 0xc021, "inc.s65"],
                ["after", 0xc022, "t.s65"],
            ]);
        });
    });

    it("takes the default output of a source with no section", async () => {
        await withSources((dir) => {
            writeFileSync(path.join(dir, "t.s65"), "*=$f000\n        .byte 1, 2\nend:      rts\n");
            const built = assemble(dir, { assemble: "t.s65", base: 0xf000 }, ["--nostart", "--case-sensitive"], Tass);
            expect(Array.from(built.binary)).toEqual([1, 2, 0x60]);
            expect(built.definitions.map(({ name, value }) => [name, value])).toEqual([["end", 0xf002]]);
        });
    });

    it("says what 64tass says when a source doesn't assemble", async () => {
        await withSources((dir) => {
            writeFileSync(path.join(dir, "t.s65"), "        lda nothing\n");
            expect(() => assemble(dir, Spec, [], Tass)).toThrow(/64tass failed on t.s65: .*nothing/s);
        });
    });

    it("assembles each set of a config in a copy of a checkout at the commit it names, and refuses another", async () => {
        await withSources(
            async (dir, commit) => {
                const config = {
                    source: { repository: "https://example.com/t", commit },
                    tassOptions: ["--nostart", "--case-sensitive"],
                    sets: [{ id: "a", ...Spec, base: "&C000" }],
                };
                const builds = await withTassBuild(config, { source: dir, tass: Tass }, (built) => built.builds);
                expect(builds.get("t.s65").base).toBe(0xc000);
                expect(builds.get("t.s65").statements).toHaveLength(7);
                const other = { ...config, source: { ...config.source, commit: "0".repeat(40) } };
                await expect(withTassBuild(other, { source: dir, tass: Tass }, () => 0)).rejects.toThrow(
                    /config names/,
                );
                const twice = { ...config, sets: [...config.sets, { id: "b", ...Spec, base: "&8000" }] };
                await expect(withTassBuild(twice, { source: dir, tass: Tass }, () => 0)).rejects.toThrow(
                    /assembled as mos at &C000 and as mos at &8000/,
                );
            },
            { commit: true },
        );
    });
});
