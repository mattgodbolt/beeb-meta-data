/** California Games' front end for tools/symbols/check-memory.js on the port's disc: the front end's title, then its event menu. */

import { BBC } from "jsbeeb/src/keymap.js";
import { pressKey, runScript, runSeconds } from "../../tools/symbols/check-memory.js";

const TitleSecs = 20;
const MenuSecs = 10;

const Front = ["front/front"];

export const scenarios = {
    async play({ session, shots, check }) {
        await runSeconds(session, TitleSecs);
        check("the title", Front);
        await runScript(session, ["shot title"], { shots });
        await pressKey(session, BBC.SPACE, 5);
        await runSeconds(session, MenuSecs);
        check("after a key", Front);
        await runScript(session, ["shot menu"], { shots });
    },
};
