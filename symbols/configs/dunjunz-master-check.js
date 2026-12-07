/**
 * Dunjunz's moments for tools/symbols/check-memory.js on the Master 128 side: the title screen, the hero menu and
 * the first level, on a Master, where the Model B game's sets match the code the two sides share.
 */

import { BBC } from "jsbeeb/src/keymap.js";
import { holdUntil, pressKey, runSeconds } from "../../tools/symbols/check-memory.js";

const TitleSecs = 30;
const LoadSecs = 10;
const MenuSecs = 60;

const Shared = ["dunjunz-game/upper", "dunjunz-game/heroes"];
const Master = ["game/core-b", "game/hazel-code", "game/hazel-table", "game/hazel-music", "game/hazel-plot"];

export const titles = ["dunjunz"];
export const machines = { play: { model: "Master" } };

export const scenarios = {
    async play({ session, address, check }) {
        await runSeconds(session, TitleSecs);
        check("the readme", []);
        await pressKey(session, BBC.SPACE, 5);
        await runSeconds(session, LoadSecs);
        await pressKey(session, BBC.SPACE, 5);
        await session.runUntilAddress(address("dunjunz-game", "images", "hero_menu"), MenuSecs);
        check("the hero menu", [...Shared, ...Master]);
        await holdUntil(session, BBC.SPACE, address("game", "core-b", "play_level"));
        check("the first level", [...Shared, ...Master]);
    },
};
