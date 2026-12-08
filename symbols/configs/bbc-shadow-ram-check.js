/** The shadow RAM demo's moments for tools/symbols/check-memory.js on a Master: the program once run, and after a few keys flip its buffers. */

import { BBC } from "jsbeeb/src/keymap.js";
import { pressKey, runSeconds } from "../../tools/symbols/check-memory.js";

const RunSecs = 5;
const Keys = [BBC.SPACE, BBC.SPACE, BBC.SPACE];

const Main = ["demo/main"];

export const machines = { play: { model: "Master", autoboot: false } };

export const scenarios = {
    async play({ session, check }) {
        await session.type("*RUN Main");
        await runSeconds(session, RunSecs);
        check("waiting for a key", Main);
        for (const key of Keys) {
            await pressKey(session, key, 5);
            await runSeconds(session, 1);
            check("after a key", Main);
        }
    },
};
