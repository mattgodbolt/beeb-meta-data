/**
 * The Master MOS set's moments for tools/symbols/check-memory.js: MOS 3.20 on jsbeeb's Master in the VDU driver, since
 * &C000-&DFFF reads as RAM at BASIC's prompt; and on a B, where it matches nowhere.
 */

const Mos320 = ["3.20/main", "3.20/top-page"];

export const machines = {
    master: { model: "Master", autoboot: false },
    dfs12: { model: "B-DFS1.2", autoboot: false },
};

export const scenarios = {
    async master({ session, address, check }) {
        session.keyDown("KeyA");
        try {
            await session.runUntilAddress(address("3.20", "main", "outputToVDU"));
        } finally {
            session.keyUp("KeyA");
        }
        check("the VDU driver, echoing a key", Mos320);
    },
    async dfs12({ check }) {
        check("BASIC's prompt", []);
    },
};
