/** California Games' BMX for tools/symbols/check-memory.js on the port's second disc: practising BMX from the front end's menu, and random play. */

import { BBC } from "jsbeeb/src/keymap.js";
import { pressKey, pressRandomKeys, runScript, runSeconds, seededRandom } from "../../tools/symbols/check-memory.js";

const TitleSecs = 20;
const MenuSecs = 5;
const LoadSecs = 20;
const PlayMoments = 8;
const PlayFramesPerMoment = 150;
const PlaySeed = 1;

const BMX = ["bmx/bmx"];
const PlayKeys = [BBC.Z, BBC.X, BBC.COLON_STAR, BBC.SLASH];

export const scenarios = {
    async play({ session, shots, check }) {
        await runSeconds(session, TitleSecs);
        await pressKey(session, BBC.SPACE, 5);
        await runSeconds(session, MenuSecs);
        await pressKey(session, BBC.K4, 5);
        await runSeconds(session, MenuSecs);
        await pressKey(session, BBC.K5, 5);
        await runSeconds(session, MenuSecs);
        await pressKey(session, BBC.RETURN, 5);
        await runSeconds(session, LoadSecs);
        check("BMX loaded", BMX);
        await pressKey(session, BBC.SPACE, 5);
        const random = seededRandom(PlaySeed);
        for (let moment = 1; moment <= PlayMoments; moment++) {
            await pressRandomKeys(session, PlayKeys, random, PlayFramesPerMoment);
            check(`random play, moment ${moment}`, BMX);
        }
        await runScript(session, ["shot play"], { shots });
    },
};
