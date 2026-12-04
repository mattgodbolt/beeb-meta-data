import { describe, expect, it } from "vitest";

import { PrintPrefix } from "../../tools/symbols/beebasm-build.js";
import { checkSet, readMosSets } from "../../tools/symbols/build-index.js";
import { romKey } from "../../tools/symbols/rom-images.js";
import {
    beebasmBuild,
    blockStatements,
    discFilesOf,
    importBeebasm,
    osBlockTargets,
    savedStart,
    systemAddresses,
} from "../../tools/symbols/import-beebasm.js";

const BytesWidth = 11;
const hex2 = (byte) => byte.toString(16).toUpperCase().padStart(2, "0");
const hex4 = (address) => address.toString(16).toUpperCase().padStart(4, "0");
const instruction = (address, bytes, text) =>
    `     ${hex4(address)}   ${bytes.map(hex2).join(" ").padEnd(BytesWidth)}${text}`;
const data = (address, bytes) => `     ${hex4(address)}   ${bytes.map(hex2).join(" ")}`;
const printed = (name, value) => `${PrintPrefix}:${name}:${value} `;

// PROG at &1900, then OVER assembled over PROG's last bytes (after a CLEAR) and saved from there.
const prog = [
    0xa9, 0x05, 0x85, 0x70, 0x20, 0xee, 0xff, 0xa2, 0x18, 0xa0, 0x19, 0x8d, 0x17, 0x19, 0x4c, 0x16, 0x19, 0x60, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x48, 0x45, 0x4c, 0x4c, 0x4f, 0x00, 0x00, 0x00,
];
const over = [0xa0, 0x07, 0x88, 0xd0, 0xfd, 0x60];
const listing = [
    ".start",
    instruction(0x1900, [0xa9, 0x05], "LDA #&05"),
    instruction(0x1902, [0x85, 0x70], "STA &70"),
    ".loop",
    instruction(0x1904, [0x20, 0xee, 0xff], "JSR &FFEE"),
    instruction(0x1907, [0xa2, 0x18], "LDX #&18"),
    instruction(0x1909, [0xa0, 0x19], "LDY #&19"),
    instruction(0x190b, [0x8d, 0x17, 0x19], "STA &1917"),
    instruction(0x190e, [0x4c, 0x16, 0x19], "JMP &1916"),
    ".inner",
    instruction(0x1911, [0x60], "RTS"),
    ".pad",
    ".block",
    data(0x1918, [0x01]),
    data(0x1919, [0x02]),
    ".text",
    "     191A   48 45 4C ...",
    ".work",
    "     191F",
    ".prog_end",
    "Saving file 'PROG'",
    ".over",
    instruction(0x191a, [0xa0, 0x07], "LDY #&07"),
    instruction(0x191c, [0x88], "DEY"),
    instruction(0x191d, [0xd0, 0xfd], "BNE &191C"),
    instruction(0x191f, [0x60], "RTS"),
    "Saving file 'out/OVER'",
    printed("ptr", 112),
    printed("ALIAS", 112),
    printed("buf", 6423),
    printed("jump_to", 6422),
    printed("OSWRCH", 65518),
    printed("KEY", 16),
    `${PrintPrefix}:greeting:hi`,
    `${PrintPrefix}:blank: `,
].join("\n");
const dump =
    "[{'.start':6400L,'.start.loop':6404L,'._3.inner':6417L,'.pad':6422L,'.block':6424L,'.text':6426L,'.work':6431L," +
    "'.prog_end':6434L,'.over':6426L}]";
const made = (operandNames = ["ptr", "buf", "OSWRCH", "jump_to"]) => ({
    listing,
    dump,
    saved: new Map([
        ["PROG", Uint8Array.from(prog)],
        ["out/OVER", Uint8Array.from(over)],
    ]),
    names: ["ptr", "ALIAS", "buf", "jump_to", "OSWRCH", "KEY", "greeting", "blank"],
    operandNames: new Map(operandNames.map((name) => [name, new Set(["src/prog.asm"])])),
    definitions: new Map([
        ["start", ["src/prog.asm#L3"]],
        ["loop", ["src/prog.asm#L6"]],
        ["pad", ["src/prog.asm#L12"]],
        ["block", ["src/prog.asm#L13"]],
        ["text", ["src/prog.asm#L15"]],
        ["work", ["src/prog.asm#L16"]],
        ["ptr", ["src/zp.asm#L1"]],
        ["buf", ["src/zp.asm#L2", "src/other.asm#L9"]],
    ]),
});

const config = (regions = [{ name: "main", file: "PROG" }]) => ({
    id: "demo",
    licence: "CC0-1.0",
    source: { repository: "https://example.com/demo", commit: "0123abc", assembler: "beebasm" },
    bytesPerAnchor: 2048,
    spreadAnchors: 4,
    sets: [{ id: "prog", title: "Demo", regions }],
});
const system = new Set([0xffee]);

describe("beebasmBuild", () => {
    const build = beebasmBuild(made());
    const progFile = build.files.get("PROG");
    const overFile = build.files.get("out/OVER");

    it("finds where each saved file starts, and keeps its SAVE's name", () => {
        expect([progFile.start, progFile.end]).toEqual([0x1900, 0x1922]);
        expect([overFile.start, overFile.end]).toEqual([0x191a, 0x1920]);
    });

    it("gives each file the statements in memory when it was saved", () => {
        expect(progFile.statements.map((s) => s.address)).toEqual([
            0x1900, 0x1902, 0x1904, 0x1907, 0x1909, 0x190b, 0x190e, 0x1911, 0x1918, 0x1919, 0x191a, 0x191f,
        ]);
        expect(overFile.statements.map((s) => s.address)).toEqual([0x191a, 0x191c, 0x191d, 0x191f]);
        expect(overFile.statements.every((s) => s.section === overFile)).toBe(true);
    });

    it("takes the bytes the listing cuts short from the file, up to the next statement or label", () => {
        const text = progFile.statements.find((s) => s.address === 0x191a);
        expect(text.data).toEqual([0x48, 0x45, 0x4c, 0x4c, 0x4f]);
        const work = progFile.statements.find((s) => s.address === 0x191f);
        expect(work).toMatchObject({ skip: true, data: [0, 0, 0] });
    });

    it("puts each label in the file whose statement follows it, or ends with it", () => {
        expect(progFile.labels.map(({ name }) => name)).toEqual([
            "start",
            "start.loop",
            "_3.inner",
            "pad",
            "block",
            "text",
            "work",
        ]);
        expect(overFile.labels.map(({ name }) => name)).toEqual(["over"]);
    });

    it("keeps the `=` names whose values are numbers", () => {
        expect([...build.constants]).toEqual([
            ["ptr", 0x70],
            ["ALIAS", 0x70],
            ["buf", 0x1917],
            ["jump_to", 0x1916],
            ["OSWRCH", 0xffee],
            ["KEY", 0x10],
        ]);
    });

    it("drops a statement an EQUS listed later covers past the bytes the listing shows", () => {
        const overlaid = {
            ...made(),
            listing: [
                instruction(0x2000, [0xa9, 0x05], "LDA #&05"),
                instruction(0x2002, [0x85, 0x70], "STA &70"),
                instruction(0x2004, [0x60], "RTS"),
                "     2000   48 45 4C ...",
                data(0x2005, [0x00]),
                "Saving file 'TEXT'",
            ].join("\n"),
            dump: "[{}]",
            saved: new Map([["TEXT", Uint8Array.from([0x48, 0x45, 0x4c, 0x4c, 0x4f, 0x00])]]),
        };
        const file = beebasmBuild(overlaid).files.get("TEXT");
        expect(file.start).toBe(0x2000);
        expect(file.statements.map((s) => s.address)).toEqual([0x2000, 0x2005]);
    });

    it("drops a statement a SKIP listed later reaches over, up to the next statement listed", () => {
        const skipped = {
            ...made(),
            listing: [
                instruction(0x2000, [0xa9, 0x05], "LDA #&05"),
                instruction(0x2002, [0x85, 0x70], "STA &70"),
                "     2000",
                instruction(0x2004, [0x60], "RTS"),
                "Saving file 'WORK'",
            ].join("\n"),
            dump: "[{}]",
            saved: new Map([["WORK", Uint8Array.from([0, 0, 0, 0, 0x60])]]),
        };
        const file = beebasmBuild(skipped).files.get("WORK");
        expect(file.start).toBe(0x2000);
        expect(file.statements.map((s) => s.address)).toEqual([0x2000, 0x2004]);
    });

    it("leaves a file it can't place out of its files, with why, for a region that names it to fail on", () => {
        const withData = {
            ...made(),
            listing: `${listing}\nSaving file 'DATA'`,
            saved: new Map([...made().saved, ["DATA", Uint8Array.from([9, 9, 9])]]),
        };
        const placed = beebasmBuild(withData);
        expect([...placed.files.keys()]).toEqual(["PROG", "out/OVER"]);
        expect(placed.unplaced).toEqual(new Map([["DATA", "DATA agrees with no statement listed before it's saved"]]));
        expect(importBeebasm(config(), placed, { system }).errors).toEqual([]);
        const naming = config([{ name: "data", file: "DATA" }]);
        expect(() => importBeebasm(naming, placed, { system })).toThrow("DATA agrees with no statement");
    });

    it("refuses a dump that doesn't agree with the listing's labels", () => {
        expect(() => beebasmBuild({ ...made(), dump: dump.replace("'.block'", "'.blob'") })).toThrow("is .blob");
        expect(() => beebasmBuild({ ...made(), dump: "[{'.start':6400L}]" })).toThrow("labels");
    });
});

describe("savedStart", () => {
    const statement = (address, bytes) => ({ address, bytes });
    const inMemory = [statement(0x2000, [1, 2]), statement(0x2002, [3, 4]), statement(0x2004, [5, 6])];

    it("is the start that agrees with and covers the most statements", () => {
        expect(savedStart("F", Uint8Array.from([1, 2, 3, 4, 5, 6]), inMemory, [])).toBe(0x2000);
        expect(savedStart("F", Uint8Array.from([3, 4, 5, 6]), inMemory, [])).toBe(0x2002);
        expect(savedStart("F", Uint8Array.from([0, 0, 1, 2]), inMemory, [0x1ffe])).toBe(0x1ffe);
    });

    it("counts only statements that show bytes, so workspace SKIPs can't outvote a file's code", () => {
        const skips = [0, 1, 2, 3].map((address) => statement(address, []));
        expect(savedStart("F", Uint8Array.from([1, 2, 3, 4]), [...skips, ...inMemory], [])).toBe(0x2000);
    });

    it("is null for a file that agrees with nothing, and refuses one that could start in more than one place", () => {
        expect(savedStart("F", Uint8Array.from([9, 9]), inMemory, [])).toBeNull();
        const repeated = [statement(0x2000, [1, 2]), statement(0x2002, [1, 2])];
        expect(() => savedStart("F", Uint8Array.from([1, 2]), repeated, [])).toThrow("could start at any of");
    });
});

describe("osBlockTargets", () => {
    it("takes an LDX #lo and LDY #hi together, in either order, that make a label's address", () => {
        const file = beebasmBuild(made()).files.get("PROG");
        expect(osBlockTargets(file, new Set([0x1918]))).toEqual(new Set([0x1918]));
        expect(osBlockTargets(file, new Set([0x1919]))).toEqual(new Set());
        const swapped = {
            statements: [
                { address: 0x2000, code: true, data: [0xa0, 0x19] },
                { address: 0x2002, code: true, data: [0xa2, 0x18] },
            ],
        };
        expect(osBlockTargets(swapped, new Set([0x1918]))).toEqual(new Set([0x1918]));
    });
});

describe("importBeebasm", () => {
    const imported = (options = {}) =>
        importBeebasm(config(options.regions), beebasmBuild(made(options.operandNames)), { system });

    it("names a region from its file's labels, leaving out those in scopes beebasm named", () => {
        const { sets, errors } = imported();
        expect(errors).toEqual([]);
        const { json, dropped } = sets[0];
        expect(json.regions.main.symbols).toEqual({
            start: "0x1900",
            "start.loop": "0x1904",
            pad: "0x1916",
            buf: "0x1917",
            block: "0x1918",
            text: "0x191a",
            work: "0x191f",
        });
        expect(dropped).toContainEqual(["_3.inner", 0x1911, "in a scope beebasm names itself"]);
    });

    it("takes a `=` name the source writes as a memory operand whose value the set's code uses", () => {
        const { json, dropped } = imported().sets[0];
        expect(json.globals).toEqual({ ptr: "0x0070" });
        expect(json.regions.main.symbols.buf).toBe("0x1917");
        expect(dropped).toContainEqual(["OSWRCH", 0xffee, "left to the MOS set"]);
        expect(dropped).toContainEqual(["jump_to", 0x1916, "a label names its address"]);
        expect(dropped.map(([name]) => name)).not.toContain("KEY");
    });

    it("keeps a name for zero page the MOS set also names when the set's code stores to it", () => {
        const build = beebasmBuild(made());
        expect(importBeebasm(config(), build, { system: new Set([0xffee, 0x70]) }).sets[0].json.globals).toEqual({
            ptr: "0x0070",
        });
    });

    it("takes such a name only from a source that defines one of the set's labels", () => {
        const build = beebasmBuild(made());
        build.operandNames.set("ptr", new Set(["src/elsewhere.asm"]));
        expect(importBeebasm(config(), build, { system }).sets[0].json.globals).toEqual({});
    });

    it("puts a `=` name in the globals when code outside its region uses it", () => {
        const regions = [
            { name: "code", file: "PROG", to: "pad" },
            { name: "data", file: "PROG", from: "pad" },
        ];
        const { json } = imported({ regions, operandNames: ["ptr", "buf"] }).sets[0];
        expect(json.globals).toEqual({ ptr: "0x0070", buf: "0x1917" });
        expect(json.regions.data.symbols.buf).toBeUndefined();
    });

    it("leaves out every name of a value two such names share", () => {
        const { json, dropped } = imported({ operandNames: ["ptr", "ALIAS", "buf"] }).sets[0];
        expect(json.globals).toEqual({});
        expect(dropped).toContainEqual(["ALIAS", 0x70, "ptr, ALIAS have the same value"]);
    });

    it("cuts a region with expressions in the source's names", () => {
        const { json } = imported({ regions: [{ name: "code", file: "PROG", to: "block" }] }).sets[0];
        expect([json.regions.code.start, json.regions.code.end]).toEqual(["0x1900", "0x1918"]);
        expect(json.regions.code.symbols).toEqual({
            start: "0x1900",
            "start.loop": "0x1904",
            pad: "0x1916",
            buf: "0x1917",
        });
    });

    it("makes a set the index's checks accept, anchored away from its OS block", () => {
        const { json, regions } = imported().sets[0];
        expect(checkSet(json, { file: "sets/demo-prog.json", mosSets: readMosSets() })).toEqual([]);
        const covered = regions[0].anchors.flatMap(({ at, data }) => data.map((_, i) => at + i));
        expect(covered).not.toContain(0x1918);
        expect(covered).not.toContain(0x1919);
    });

    it("refuses a region outside its file, and a file nothing saves", () => {
        expect(() => imported({ regions: [{ name: "x", file: "PROG", to: "prog_end + 1" }] })).toThrow("isn't inside");
        expect(() => imported({ regions: [{ name: "x", file: "NOPE" }] })).toThrow("Nothing is saved as NOPE");
    });

    it("adds an anchor where a file of the original disc that holds the others differs", () => {
        const plain = imported().sets[0].regions[0].anchors;
        const covered = new Set(plain.flatMap(({ at, data }) => data.map((_, i) => at + i)));
        const changed = 0x190f;
        expect(covered.has(changed)).toBe(false);
        const disc = Uint8Array.from(prog);
        disc[changed - 0x1900] ^= 0xff;
        const discFiles = [{ name: "d.ssd:$.PROG", load: 0x1900, data: disc }];
        const { sets, reasons } = importBeebasm(config(), beebasmBuild(made()), { discFiles, system });
        const anchors = sets[0].regions[0].anchors;
        expect(anchors).toHaveLength(plain.length + 1);
        expect(anchors.some(({ at, data }) => changed >= at && changed < at + data.length)).toBe(true);
        expect(reasons).toEqual([expect.stringContaining("for disc d.ssd:$.PROG")]);
        const same = [{ name: "d.ssd:$.PROG", load: 0x1900, data: Uint8Array.from(prog) }];
        expect(importBeebasm(config(), beebasmBuild(made()), { discFiles: same, system }).reasons).toEqual([]);
    });

    describe("for a repository on GitHub", () => {
        const onGitHub = {
            ...config(),
            source: { ...config().source, repository: "https://github.com/someone/demo" },
        };
        const placed = () => {
            const build = beebasmBuild(made());
            build.definitions.set("buf", ["src/zp.asm#L2"]);
            return importBeebasm(onGitHub, build, { system });
        };

        it("links each name to the line that defines it, a scoped one by its label", () => {
            const { sets, errors } = placed();
            expect(errors).toEqual([]);
            const [{ file, json }] = sets;
            expect(checkSet(json, { file: `sets/${file}`, mosSets: readMosSets() })).toEqual([]);
            expect(json.nameLink).toBe("https://github.com/someone/demo/blob/0123abc/{place}");
            expect(json.places).toEqual({
                block: "src/prog.asm#L13",
                buf: "src/zp.asm#L2",
                pad: "src/prog.asm#L12",
                ptr: "src/zp.asm#L1",
                start: "src/prog.asm#L3",
                "start.loop": "src/prog.asm#L6",
                text: "src/prog.asm#L15",
                work: "src/prog.asm#L16",
            });
        });

        it("finds a name's place by the source's braces where its last part is defined twice", () => {
            const twoFalls = {
                listing: [
                    ".grav",
                    instruction(0x2000, [0xa9, 0x05], "LDA #&05"),
                    ".fall",
                    instruction(0x2002, [0x85, 0x70], "STA &70"),
                    ".other",
                    instruction(0x2004, [0xe6, 0x71], "INC &71"),
                    ".fall",
                    instruction(0x2006, [0x8d, 0x00, 0x30], "STA &3000"),
                    instruction(0x2009, [0x60], "RTS"),
                    "Saving file 'CODE'",
                ].join("\n"),
                dump: "[{'.grav':8192L,'.grav.fall':8194L,'.other':8196L,'.other.fall':8198L}]",
                saved: new Map([["CODE", Uint8Array.from([0xa9, 5, 0x85, 0x70, 0xe6, 0x71, 0x8d, 0, 0x30, 0x60])]]),
                names: [],
                operandNames: new Map(),
                definitions: new Map([
                    ["grav", ["src/a.asm#L1"]],
                    ["grav.fall", ["src/a.asm#L3"]],
                    ["other", ["src/a.asm#L5"]],
                    ["other.fall", ["src/a.asm#L7"]],
                ]),
                exported: new Set(["grav.fall"]),
            };
            const regions = [{ name: "code", file: "CODE" }];
            const { sets, errors } = importBeebasm(
                { ...onGitHub, ...config(regions), source: onGitHub.source },
                beebasmBuild(twoFalls),
                {
                    system,
                },
            );
            expect(errors).toEqual([]);
            expect(sets[0].json.places).toMatchObject({ fall: "src/a.asm#L3", "other.fall": "src/a.asm#L7" });
        });

        it("fails a set with a name defined in more than one place", () => {
            expect(importBeebasm(onGitHub, beebasmBuild(made()), { system }).errors).toEqual([
                "prog: no one place to link for buf",
            ]);
        });
    });

    it("links no names for a repository not on GitHub", () => {
        const { json } = imported().sets[0];
        expect(json.nameLink).toBeUndefined();
        expect(json.places).toBeUndefined();
    });

    it("makes no sets from a config with no licence", () => {
        const { licence: _licence, ...unlicensed } = config();
        expect(() => importBeebasm(unlicensed, beebasmBuild(made()), { system })).toThrow("gives no licence");
    });
});

describe("importBeebasm on a program with workspace it doesn't save, a macro, and a ROM", () => {
    const code = [0x85, 0x70, 0xe6, 0x70, 0xa9, 0x01, 0x8d, 0x00, 0x30, 0xa2, 0x42, 0x60];
    const small = {
        listing: [
            ".count",
            "     0070",
            ".entry",
            instruction(0x8000, [0x85, 0x70], "STA &70"),
            instruction(0x8002, [0xe6, 0x70], "INC &70"),
            instruction(0x8004, [0xa9, 0x01], "LDA #&01"),
            instruction(0x8006, [0x8d, 0x00, 0x30], "STA &3000"),
            "Macro LOADX:",
            ".inside",
            instruction(0x8009, [0xa2, 0x42], "LDX #&42"),
            "End macro LOADX",
            instruction(0x800b, [0x60], "RTS"),
            "Saving file 'ROM'",
        ].join("\n"),
        dump: "[{'.count':112L,'.entry':32768L,'.entry.inside':32777L}]",
        saved: new Map([["ROM", Uint8Array.from(code)]]),
        names: [],
        operandNames: new Map([["count", new Set(["rom.asm"])]]),
        definitions: new Map(),
    };
    const romConfig = {
        ...config([{ name: "rom", file: "ROM" }]),
        rom: { file: "ROM" },
        bytesPerAnchor: 4,
        spreadAnchors: 1,
    };

    it("makes a label no saved file holds a global, and leaves out a macro's labels", () => {
        const notRom = { ...romConfig, rom: undefined };
        const { json, dropped } = importBeebasm(notRom, beebasmBuild(small), { system }).sets[0];
        expect(json.globals).toEqual({ count: "0x0070" });
        expect(json.regions.rom.symbols).toEqual({ entry: "0x8000" });
        expect(dropped).toContainEqual(["entry.inside", 0x8009, "made by a macro"]);
    });

    it("leaves out what the config's leaveOut matches", () => {
        const leaving = { ...romConfig, rom: undefined, leaveOut: ["^count$"] };
        const { json, dropped } = importBeebasm(leaving, beebasmBuild(small), { system }).sets[0];
        expect(json.globals).toEqual({});
        expect(dropped).toContainEqual(["count", 0x70, "the config leaves it out"]);
    });

    it("keeps no globals in a ROM's set, and takes a set's own madeFrom", () => {
        const { sets } = importBeebasm(romConfig, beebasmBuild(small), { system, otherRoms: [] });
        expect(sets[0].json.globals).toEqual({});
        expect(sets[0].dropped).toContainEqual(["count", 0x70, "a ROM's set keeps no globals"]);
        const own = { ...romConfig, rom: undefined, madeFrom: ["a".repeat(32)] };
        own.sets = [{ ...own.sets[0], madeFrom: ["b".repeat(32)] }];
        expect(importBeebasm(own, beebasmBuild(small), { system }).sets[0].json.madeFrom).toEqual(["b".repeat(32)]);
    });

    it("gives a ROM's set the ROM's key, and tells it apart from other ROMs", () => {
        const rom = Uint8Array.from(code);
        const { sets, errors } = importBeebasm(romConfig, beebasmBuild(small), { system, otherRoms: [] });
        expect(errors).toEqual([]);
        expect(sets[0].json.madeFrom).toEqual([romKey(rom)]);
        const [anchor] = sets[0].regions[0].anchors;
        const outside = code.findIndex(
            (_, i) => i < anchor.at - 0x8000 || i >= anchor.at - 0x8000 + anchor.data.length,
        );
        const copy = Uint8Array.from(rom);
        copy[outside] ^= 0xff;
        const withCopy = importBeebasm(romConfig, beebasmBuild(small), {
            system,
            otherRoms: [{ name: "copy.rom", bytes: copy }],
        });
        expect(withCopy.reasons).toEqual([expect.stringContaining("copy.rom")]);
    });
});

// MAIN at &1900: a loader that copies the block stored at &1A00 to &0800, where it runs. The block was
// assembled at &0800 and copied into the file (copyblock), so nothing saved lists it.
const loaderBytes = [0xa2, 0x00, 0xbd, 0x00, 0x1a, 0x9d, 0x00, 0x08, 0xe8, 0xd0, 0xf7, 0x60];
const blockBytes = [0xa9, 0x05, 0x85, 0x70, 0xa2, 0x10, 0xca, 0xd0, 0xfd, 0xa9, 0x07, 0x85, 0x71, 0x60];
const mainBytes = [...loaderBytes, ...new Array(0x100 - loaderBytes.length).fill(0), ...blockBytes];
const blockListing = [
    ".loader",
    instruction(0x1900, [0xa2, 0x00], "LDX #&00"),
    ".copy",
    instruction(0x1902, [0xbd, 0x00, 0x1a], "LDA &1A00,X"),
    instruction(0x1905, [0x9d, 0x00, 0x08], "STA &0800,X"),
    instruction(0x1908, [0xe8], "INX"),
    instruction(0x1909, [0xd0, 0xf7], "BNE &1902"),
    instruction(0x190b, [0x60], "RTS"),
    ".core",
    instruction(0x0800, [0xa9, 0x05], "LDA #&05"),
    instruction(0x0802, [0x85, 0x70], "STA &70"),
    ".core_loop",
    instruction(0x0804, [0xa2, 0x10], "LDX #&10"),
    instruction(0x0806, [0xca], "DEX"),
    instruction(0x0807, [0xd0, 0xfd], "BNE &0806"),
    instruction(0x0809, [0xa9, 0x07], "LDA #&07"),
    instruction(0x080b, [0x85, 0x71], "STA &71"),
    instruction(0x080d, [0x60], "RTS"),
    "Saving file 'MAIN'",
].join("\n");
const blockBuild = () =>
    beebasmBuild({
        listing: blockListing,
        dump: "[{'.loader':6400L,'.copy':6402L,'.core':2048L,'.core_loop':2052L}]",
        saved: new Map([["MAIN", Uint8Array.from(mainBytes)]]),
        names: [],
        operandNames: new Map(),
        definitions: new Map(),
    });
const loaderRegion = { name: "loader", file: "MAIN", from: "&1900", to: "&190c" };
const relocatedRegion = {
    name: "core",
    file: "MAIN",
    from: "&1a00",
    to: "&1a0e",
    runsAt: "&0800",
    block: "core_loop",
};

describe("importBeebasm on a block a loader copies to where it runs", () => {
    const imported = (spec = {}) => {
        const demo = config([loaderRegion, relocatedRegion]);
        demo.sets[0] = { ...demo.sets[0], ...spec };
        return importBeebasm(demo, blockBuild(), { system });
    };

    it("names the block at its run address from the statements the listing shows there", () => {
        const { sets, errors } = imported({ moves: ["copy"] });
        expect(errors).toEqual([]);
        const { regions } = sets[0].json;
        expect(regions.loader.symbols).toEqual({ loader: "0x1900", copy: "0x1902" });
        expect(regions.core.start).toBe("0x0800");
        expect(regions.core.end).toBe("0x080e");
        expect(regions.core.symbols).toEqual({ core: "0x0800", core_loop: "0x0804" });
        expect(regions.core.anchors.every(({ at }) => parseInt(at, 16) < 0x80e)).toBe(true);
    });

    it("lets a move's copy loop keep the indexed stores that fill the block from vetoing its anchors", () => {
        const without = imported().errors;
        expect(without.length).toBeGreaterThan(0);
        expect(without.join("\n")).toMatch(/core/);
        expect(imported({ moves: ["copy"] }).errors).toEqual([]);
    });

    it("refuses a move that names no label or matches no loop", () => {
        expect(() => imported({ moves: ["nowhere"] })).toThrow(/a move names no label: nowhere/);
        expect(() => imported({ moves: ["core"] })).toThrow(/matches no copy loop/);
    });

    describe("refuses a relocated region that", () => {
        const refused = (changes) => {
            const demo = config([loaderRegion, { ...relocatedRegion, ...changes }]);
            return () => importBeebasm(demo, blockBuild(), { system });
        };

        it("is missing any of file, from, to, runsAt or block", () => {
            for (const key of ["from", "to"]) expect(refused({ [key]: undefined })).toThrow(`needs ${key}`);
            expect(refused({ block: undefined })).toThrow(/no label undefined/);
        });

        it("reaches outside the saved file, or runs past &FFFF", () => {
            expect(refused({ from: "&18ff" })).toThrow(/isn't inside/);
            expect(refused({ runsAt: "&fff8" })).toThrow(/too high to hold/);
        });

        it("has statements that differ from the file's bytes", () => {
            expect(refused({ from: "&1a01", to: "&1a0e" })).toThrow(/statements differ from MAIN/);
        });

        it("names a label that isn't there, or has no statements at its run address", () => {
            expect(refused({ block: "nothing" })).toThrow(/no label nothing/);
            expect(refused({ runsAt: "&0900" })).toThrow(/no statements at &0900 around core_loop/);
        });
    });
});

describe("blockStatements", () => {
    // Two images assembled at &0800 one after the other, with a statement at &1900 listed before, between and after.
    const at = (order, address) => ({ order, address });
    const statements = [
        at(1, 0x1900),
        at(3, 0x0800),
        at(4, 0x0803),
        at(5, 0x0806),
        at(7, 0x1a00),
        at(9, 0x0800),
        at(10, 0x0804),
        at(11, 0x0807),
        at(13, 0x1a40),
    ];
    const addresses = (order) =>
        blockStatements(statements, order, 0x0800, 0x0900).map((statement) => statement.address);

    it("takes the rising run of statements around a label, from the first one at its start", () => {
        expect(addresses(4)).toEqual([0x0800, 0x0803, 0x0806]);
        expect(addresses(10)).toEqual([0x0800, 0x0804, 0x0807]);
    });

    it("takes nothing from a range the label's neighbours aren't in", () => {
        expect(blockStatements(statements, 4, 0x0900, 0x0a00)).toEqual([]);
        expect(blockStatements(statements, 4, 0x0100, 0x0200)).toEqual([]);
    });

    it("doesn't take the previous block's end for a label that starts its block", () => {
        expect(addresses(8)).toEqual([0x0800, 0x0804, 0x0807]);
    });
});

describe("discFilesOf", () => {
    it("has nothing for a config that names no disc", () => {
        expect(discFilesOf(config(), "/nowhere")).toEqual([]);
    });
});

describe("systemAddresses", () => {
    it("holds what the MOS set names, but not its workspace", () => {
        const addresses = systemAddresses();
        expect(addresses.has(0xffee)).toBe(true);
        expect(addresses.has(0xfe40)).toBe(true);
        expect(addresses.has(0xd1)).toBe(false);
    });
});
