/** PMFS 136's moments for tools/symbols/check-memory.js: in sideways RAM on a Master, at BASIC's prompt and in its service entry when it decodes a *MOUSE. */

import { typeUntil } from "../../tools/symbols/check-memory.js";

const SidewaysRamBank = 7;
const BankMask = 0x0f;

export const machines = {
    "pmfs-136": { model: "Master", sideways: "pmfs-136", autoboot: false },
};

export const scenarios = {
    async "pmfs-136"({ address, check, session }) {
        check("BASIC's prompt", []);
        await typeUntil(session, "*MOUSE", address("pmfs-136", "rom", "service_command"));
        if ((session.pagingState().romsel & BankMask) !== SidewaysRamBank)
            throw new Error("*MOUSE stopped in a ROM that isn't sideways RAM");
        check("*MOUSE, in PMFS's command decoder", ["pmfs-136/rom"]);
    },
};
