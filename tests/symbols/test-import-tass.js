import { describe, expect, it } from "vitest";

import { cropBuilds, romsOf } from "../../tools/symbols/import-tass.js";

const Sources = { binary: Uint8Array.of(1, 2, 3, 4) };

describe("romsOf", () => {
    const file = Uint8Array.of(9, 9, 1, 2, 3, 4, 8, 8);
    const config = (romOffset) => ({ sets: [{ id: "a", assemble: "a.s65", rom: "master/mos", romOffset }] });
    const builds = new Map([["a.s65", Sources]]);

    it("takes as many bytes of each version's ROM file as it assembles, from its offset, which defaults to the start", () => {
        expect(romsOf(config("&2"), [file], builds)).toEqual([Uint8Array.of(1, 2, 3, 4)]);
        expect(romsOf(config(undefined), [file], builds)).toEqual([Uint8Array.of(9, 9, 1, 2)]);
    });

    it("refuses a ROM file that is too short for the source", () => {
        expect(() => romsOf(config("&6"), [file], builds)).toThrow("a: master/mos has no 4 bytes from 6");
    });
});

describe("cropBuilds", () => {
    const build = {
        base: 0xf000,
        binary: Uint8Array.of(1, 2, 3, 4),
        statements: [
            { address: 0xf000, data: [1, 2] },
            { address: 0xf002, data: [3, 4] },
        ],
        definitions: [{ name: "x", value: 0xf003 }],
    };
    const config = (romFrom) => ({
        sets: [
            { id: "a", assemble: "a.s65", romFrom },
            { id: "b", assemble: "b.s65" },
        ],
    });
    const builds = new Map([
        ["a.s65", build],
        ["b.s65", build],
    ]);

    it("cuts a version's build to where its ROM image starts, and leaves the others", () => {
        const cropped = cropBuilds(config("&F002"), builds);
        expect(cropped.get("a.s65")).toEqual({
            base: 0xf002,
            binary: Uint8Array.of(3, 4),
            statements: [{ address: 0xf002, data: [3, 4] }],
            definitions: build.definitions,
        });
        expect(cropped.get("b.s65")).toBe(build);
    });

    it("refuses a start outside the ROM", () => {
        expect(() => cropBuilds(config("&F004"), builds)).toThrow("a: romFrom &F004 isn't inside a.s65's ROM");
    });
});
