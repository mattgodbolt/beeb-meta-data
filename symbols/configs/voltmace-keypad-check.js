/** The Voltmace Delta 14B KEYPAD program's moments for tools/symbols/check-memory.js: *RUN KEYPAD at its loader, then the editor once the driver has been moved down to &0A00. */

import { runScript, runSeconds } from "../../tools/symbols/check-memory.js";

const EditorSecs = 10;

export const machines = { play: { autoboot: false } };

export const scenarios = {
    async play({ session, address, shots, check }) {
        await runScript(session, ["wait 1", "type *RUN KEYPAD"]);
        await session.runUntilAddress(address("keypad", "loader", "main"));
        check("the loader", ["keypad/loader"]);
        await runSeconds(session, EditorSecs);
        check("the editor", ["keypad/driver", "keypad/loader"]);
        await runScript(session, ["shot editor"], { shots });
    },
};
