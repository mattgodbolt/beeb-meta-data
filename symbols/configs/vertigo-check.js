/**
 * Vertigo's moments for tools/symbols/check-memory.js on the Master disc, in its demo: the PC at routines the demo runs
 * often. The code above &3000 shares addresses with the shadow screen, so it matches only while shadow RAM isn't
 * paged in over it (ACCCON bit X, which the sprite routines set).
 */

import { runSeconds } from "../../tools/symbols/check-memory.js";

const DemoSecs = 15;
const MomentSecs = 20;

const Low = ["master/low"];
const Both = ["master/high", "master/low"];

export const machines = { play: { model: "Master" } };

export const scenarios = {
    async play({ session, address, check }) {
        await runSeconds(session, DemoSecs);
        for (const [region, name, expected] of [
            ["low", "b_sprite", Low],
            ["high", "C_is_clear", Both],
            ["low", "db_loop2", Both],
            ["high", "ch_loop1", Both],
            ["low", "vloop2", Low],
        ]) {
            await session.runUntilAddress(address("master", region, name), MomentSecs);
            check(`${name} in ${region}`, expected);
        }
    },
};
