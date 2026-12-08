/** California Games' trophy ceremony for tools/symbols/check-memory.js on the port's first disc: TROPHY run from the BASIC prompt, since the game only shows it to a winner of a whole competition. */

import { runScript } from "../../tools/symbols/check-memory.js";

const RunSecs = 20;

const Trophy = ["trophy/trophy"];

export const machines = { play: { autoboot: false } };

export const scenarios = {
    async play({ session, address, shots, check }) {
        await runScript(session, ["wait 1", "type *RUN TROPHY"]);
        await session.runUntilAddress(address("trophy", "trophy", "start"), RunSecs);
        check("the trophy ceremony", Trophy);
        await runScript(session, ["shot trophy"], { shots });
    },
};
