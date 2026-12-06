import { describe, expect, it } from "vitest";

import { romsOf } from "../../tools/symbols/import-tass.js";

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
