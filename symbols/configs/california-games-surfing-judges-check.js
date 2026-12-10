/** California Games' surfing judges for tools/symbols/check-memory.js on the port's first disc: a one-event competition in Surfing, played out until the judges score the run. */

import { BBC } from "jsbeeb/src/keymap.js";
import { pressKey, runScript, runSeconds } from "../../tools/symbols/check-memory.js";

const TitleSecs = 20;
const MenuSecs = 5;
const LoadSecs = 20;
const JudgesSecs = 240;

const Judges = ["judges/surfjdg"];

export const scenarios = {
    async play({ session, address, shots, check }) {
        await runSeconds(session, TitleSecs);
        await pressKey(session, BBC.SPACE, 5);
        await runSeconds(session, MenuSecs);
        await pressKey(session, BBC.K3, 5);
        await runSeconds(session, MenuSecs);
        await pressKey(session, BBC.A, 5);
        for (const key of [BBC.RETURN, BBC.RETURN, BBC.RETURN, BBC.RETURN, BBC.K3, BBC.RETURN]) {
            await pressKey(session, key, 5);
            await runSeconds(session, MenuSecs);
        }
        await runSeconds(session, LoadSecs);
        await pressKey(session, BBC.SPACE, 5);
        await session.runUntilAddress(address("judges", "surfjdg", "start"), JudgesSecs);
        check("the judges", Judges);
        await runSeconds(session, MenuSecs);
        await runScript(session, ["shot judges"], { shots });
    },
};
