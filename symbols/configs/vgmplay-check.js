/** VGM Player's moments for tools/symbols/check-memory.js: the main loop, and a few seconds of playing. */

import { runScript, runSeconds } from "../../tools/symbols/check-memory.js";

const PlayingSecs = 3;

const Player = ["player/code"];

export const scenarios = {
    async play({ session, address, shots, check }) {
        await session.runUntilAddress(address("player", "code", "main.main_loop"));
        check("the main loop starting", Player);
        await runSeconds(session, PlayingSecs);
        check("playing", Player);
        await runScript(session, ["shot playing"], { shots });
    },
};
