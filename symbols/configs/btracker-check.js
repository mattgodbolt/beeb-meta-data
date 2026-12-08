/** b-tracker's moments for tools/symbols/check-memory.js: the editor after the disc boots, then each of its screens with a few random keys pressed. */

import { BBC } from "jsbeeb/src/keymap.js";
import { pressKey, pressRandomKeys, runSeconds, seededRandom } from "../../tools/symbols/check-memory.js";

const BootSecs = 10;
const ScreenSecs = 3;
const RandomFrames = 300;
const RandomKeys = [BBC.A, BBC.S, BBC.D, BBC.UP, BBC.DOWN, BBC.LEFT, BBC.RIGHT];

const Main = ["program/main"];

export const machines = { play: { model: "B" } };

export const scenarios = {
    async play({ session, check }) {
        await runSeconds(session, BootSecs);
        check("the file screen", Main);
        for (const key of [BBC.F2, BBC.F3, BBC.F1]) {
            await pressKey(session, key, 5);
            await runSeconds(session, ScreenSecs);
            check("a screen", Main);
        }
        await pressRandomKeys(session, RandomKeys, seededRandom(1), RandomFrames);
        check("random keys", Main);
    },
};
