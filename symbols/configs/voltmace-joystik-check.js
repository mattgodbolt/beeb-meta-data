/** The Voltmace Delta 14B JOYSTIK program's moment for tools/symbols/check-memory.js: *RUN JOYSTIK at its loader. */

import { runScript } from "../../tools/symbols/check-memory.js";

export const machines = { play: { autoboot: false } };

export const scenarios = {
    async play({ session, address, check }) {
        await runScript(session, ["wait 1", "type *RUN JOYSTIK"]);
        await session.runUntilAddress(address("joystik", "loader", "main"));
        check("the loader", ["joystik/loader"]);
    },
};
