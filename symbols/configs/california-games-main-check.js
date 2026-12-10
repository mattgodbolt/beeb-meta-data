/** California Games' Half Pipe for tools/symbols/check-memory.js on the port's first disc: practising Half Pipe from the front end's menu, and random play. */

import { BBC } from "jsbeeb/src/keymap.js";
import { pressKey, pressRandomKeys, runScript, runSeconds, seededRandom } from "../../tools/symbols/check-memory.js";

const TitleSecs = 20;
const MenuSecs = 5;
const LoadSecs = 20;
const PlayMoments = 8;
const PlayFramesPerMoment = 150;
const PlaySeed = 1;

const HalfPipe = ["halfpipe/halfpip", "halfpipe/hpdata", "halfpipe/hpmusic"];
const PlayKeys = [BBC.Z, BBC.X, BBC.COLON_STAR, BBC.SLASH];

export const scenarios = {
    async play({ session, shots, check }) {
        await runSeconds(session, TitleSecs);
        await pressKey(session, BBC.SPACE, 5);
        await runSeconds(session, MenuSecs);
        await pressKey(session, BBC.K4, 5);
        await runSeconds(session, MenuSecs);
        await pressKey(session, BBC.K1, 5);
        await runSeconds(session, MenuSecs);
        await pressKey(session, BBC.RETURN, 5);
        await runSeconds(session, LoadSecs);
        check("Half Pipe loaded", HalfPipe);
        await pressKey(session, BBC.SPACE, 5);
        const random = seededRandom(PlaySeed);
        for (let moment = 1; moment <= PlayMoments; moment++) {
            await pressRandomKeys(session, PlayKeys, random, PlayFramesPerMoment);
            check(`random play, moment ${moment}`, HalfPipe);
        }
        await runScript(session, ["shot play"], { shots });
    },
};
