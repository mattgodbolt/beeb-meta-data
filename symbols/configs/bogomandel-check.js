/** Bogomandel's moments for tools/symbols/check-memory.js on a Master: the screen setup program as it loads, the instructions waiting for a key, then the Mandelbrot program rendering. */

import { BBC } from "jsbeeb/src/keymap.js";
import { pressKey, runScript, runSeconds } from "../../tools/symbols/check-memory.js";

const SetupSecs = 60;
const InstructionsSecs = 20;
const DrawSecs = 30;

const Main = ["program/main"];

export const machines = { play: { model: "Master" } };

export const scenarios = {
    async play({ session, address, shots, check }) {
        await session.runUntilAddress(address("program", "setscrn", "setscreen_start"), SetupSecs);
        check("the screen setup", ["program/setscrn"]);
        await runSeconds(session, InstructionsSecs);
        check("the instructions", Main);
        await pressKey(session, BBC.SPACE, 5);
        await session.runUntilAddress(address("program", "main", "main_program_start"), SetupSecs);
        check("the main program's entry", Main);
        await runSeconds(session, DrawSecs);
        check("rendering", Main);
        await runScript(session, ["shot rendering"], { shots });
    },
};
