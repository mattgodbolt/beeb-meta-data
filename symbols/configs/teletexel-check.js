/** TeleTexel's moments for tools/symbols/check-memory.js: its main loop, and a few seconds of the visualiser. */

import { runScript, runSeconds } from "../../tools/symbols/check-memory.js";

const RunningSecs = 3;

const Visualiser = ["visualiser/code", "visualiser/tables"];

export const scenarios = {
    async run({ session, address, shots, check }) {
        await session.runUntilAddress(address("visualiser", "code", "main.loop"));
        check("the main loop starting", Visualiser);
        await runSeconds(session, RunningSecs);
        check("running", Visualiser);
        await runScript(session, ["shot running"], { shots });
    },
};
