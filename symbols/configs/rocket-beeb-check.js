/** Rocket BBC's moments for tools/symbols/check-memory.js: the music player's first update, and a few seconds of play, once the BASIC prompt has called the player's play entry. */

import { runScript, runSeconds } from "../../tools/symbols/check-memory.js";

const PlayingSecs = 3;

const Demo = ["demo/code"];

export const scenarios = {
    async play({ session, address, shots, check }) {
        await runScript(session, ["wait 1", "type CALL &2003"]);
        await session.runUntilAddress(address("demo", "code", "vgm_update"));
        check("the first music update", Demo);
        await runSeconds(session, PlayingSecs);
        check("playing", Demo);
        await runScript(session, ["shot playing"], { shots });
    },
};
