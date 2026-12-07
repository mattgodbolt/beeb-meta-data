/** Raster FX's moments for tools/symbols/check-memory.js: its main loop, and a few seconds into the effect. */

import { runScript, runSeconds } from "../../tools/symbols/check-memory.js";

const RunningSecs = 3;

const Demo = ["demo/code"];

export const scenarios = {
    async effect({ session, address, shots, check }) {
        await session.runUntilAddress(address("demo", "code", "main.main_loop"));
        check("the main loop starting", Demo);
        await runSeconds(session, RunningSecs);
        check("the effect running", Demo);
        await runScript(session, ["shot effect"], { shots });
    },
};
