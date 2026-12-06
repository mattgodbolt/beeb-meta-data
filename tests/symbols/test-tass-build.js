import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { assemble, parseListing, readBuild, tassVersion } from "../../tools/symbols/tass-build.js";

// What 64tass 1.59 lists for the source below: the hex column is as wide as the widest line, here three bytes.
const Listing = [
    "",
    "; 64tass Turbo Assembler Macro V1.59.3120 listing file",
    ";Line\t;Offset\t;Hex\t\t;Monitor\t;Source",
    "",
    ":1\t;******  Processing input file: main.s65",
    "",
    "1\t=$fe40\t\t\t\t\t\tport = $fe40",
    "2\t=16\t\t\t\t\t\tdelay=1<<4",
    "3\t=false\t\t\t\t\t\tflag=false",
    "4\t\t\t\t\t\t        * = $c000",
    "5\t.c000\t\t\t\t\t\tstart:",
    "6\t.c000\ta9 01\t\tlda #$01\t        lda #1",
    "7\t.c002\t8d 40 fe\tsta $fe40\t        sta port",
    "8\t.c005\t\t\t\t\t\tab",
    '9\t\t\t\t\t\t        .include "inc.s65"',
    "",
    ":2\t;******  Processing file: inc.s65",
    "",
    "1\t.c005\tea\t\tnop\t\tincluded: nop",
    '2\t>c006\t41 42 43\t\t\t        .text "ABCDEFGH"',
    "\t>c009\t44 45 46\t",
    "3\t.c00c\t\t\t\t\t\tlda: nop",
    "",
    ":1\t;******  Return to file: main.s65",
    "",
    "10\t.c00c\t60\t\trts\t\tafter:  rts",
].join("\n");

describe("parseListing", () => {
    const { statements, definitions } = parseListing(Listing);

    it("reads each statement's address, bytes, source and where it is, joining data the listing wraps", () => {
        expect(
            statements.map(({ address, data, text, file, line, code }) => [address, data, text, file, line, code]),
        ).toEqual([
            [0xc000, [0xa9, 0x01], "        lda #1", "main.s65", 6, true],
            [0xc002, [0x8d, 0x40, 0xfe], "        sta port", "main.s65", 7, true],
            [0xc005, [0xea], "included: nop", "inc.s65", 1, true],
            [0xc006, [0x41, 0x42, 0x43, 0x44, 0x45, 0x46], '        .text "ABCDEFGH"', "inc.s65", 2, false],
            [0xc00c, [0x60], "after:  rts", "main.s65", 10, true],
        ]);
    });

    it("reads the names a source defines at the start of a line, with their values and files, as labels or constants", () => {
        expect(definitions).toEqual([
            { name: "port", value: 0xfe40, label: false, file: "main.s65", line: 1 },
            { name: "delay", value: 16, label: false, file: "main.s65", line: 2 },
            { name: "start", value: 0xc000, label: true, file: "main.s65", line: 5 },
            { name: "ab", value: 0xc005, label: true, file: "main.s65", line: 8 },
            { name: "included", value: 0xc005, label: true, file: "inc.s65", line: 1 },
            { name: "after", value: 0xc00c, label: true, file: "main.s65", line: 10 },
        ]);
    });

    it("leaves out a constant that isn't a number, and a name that is a mnemonic", () => {
        expect(definitions.some(({ name }) => name === "flag" || name === "lda")).toBe(false);
    });

    it("lists a name once, though a macro lists its line again", () => {
        const twice = `${Listing}\n:1\t;******  Processing file: m.s65\n7\t.c010\t\t\t\t\t\tagain:\n7\t.c020\t\t\t\t\t\tagain:\n`;
        expect(parseListing(twice).definitions.filter(({ name }) => name === "again")).toHaveLength(1);
    });
});

describe("readBuild", () => {
    const base = 0xc000;
    const binary = Uint8Array.from([0xa9, 0x01, 0x8d, 0x40, 0xfe, 0xea, 0x41, 0x42, 0x43, 0x44, 0x45, 0x46, 0x60]);

    it("keeps the statements whose bytes are the ROM's, and the names defined once", () => {
        const extra = `${Listing}\n11\t.c000\t\t\t\t\t\tstart:\n12\t.8000\tea\t\tnop\t\t        nop\n13\t.c001\t99\t\tnop\t\t        sta`;
        const { statements, definitions } = readBuild({ listing: extra, binary, base });
        expect(statements.map(({ address }) => address)).toEqual([0xc000, 0xc002, 0xc005, 0xc006, 0xc00c]);
        expect(definitions.map(({ name }) => name)).not.toContain("start");
        expect(definitions.map(({ name }) => name)).toContain("after");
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
const Main = [
    "port = $fe40",
    "        * = $8000",
    "        .dsection other",
    "        * = $c000",
    "        .dsection mos",
    "        .section other",
    "        nop",
    "        .endsection",
    "        .section mos",
    "start:  lda #1",
    "        sta port",
    '        .include "inc.s65"',
    "after:  rts",
    "        .endsection",
    "",
].join("\n");

describe.skipIf(!hasTass)("assemble, with 64tass (set TASS to run it)", () => {
    it("gives the section's bytes, the statements in it from each file, and the names defined", () => {
        const dir = mkdtempSync(path.join(tmpdir(), "symbols-tass-test-"));
        try {
            writeFileSync(path.join(dir, "main.s65"), Main);
            writeFileSync(path.join(dir, "inc.s65"), "included: nop\n        nop\n");
            const built = assemble(dir, { assemble: "main.s65", section: "mos", base: 0xc000 }, ["--nostart"], Tass);
            expect(built.binary).toEqual(Uint8Array.from([0xa9, 0x01, 0x8d, 0x40, 0xfe, 0xea, 0xea, 0x60]));
            expect(built.statements.map(({ address, file, line }) => [address, file, line])).toEqual([
                [0xc000, "main.s65", 10],
                [0xc002, "main.s65", 11],
                [0xc005, "inc.s65", 1],
                [0xc006, "inc.s65", 2],
                [0xc007, "main.s65", 13],
            ]);
            expect(built.definitions.map(({ name, value, file }) => [name, value, file])).toEqual([
                ["port", 0xfe40, "main.s65"],
                ["start", 0xc000, "main.s65"],
                ["included", 0xc005, "inc.s65"],
                ["after", 0xc007, "main.s65"],
            ]);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it("says what 64tass says when a source doesn't assemble", () => {
        const dir = mkdtempSync(path.join(tmpdir(), "symbols-tass-test-"));
        try {
            writeFileSync(path.join(dir, "main.s65"), "        lda nothing\n");
            expect(() => assemble(dir, { assemble: "main.s65", section: "mos", base: 0xc000 }, [], Tass)).toThrow(
                /64tass failed on main.s65: .*nothing/s,
            );
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
