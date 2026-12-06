/**
 * Dunjunz's moments for tools/symbols/check-memory.js on the cassette: the game loading from tape to the hero menu,
 * with the Model B game's sets for the code the cassette shares with the disc.
 */

const TapeLoadSecs = 3000;

const Cassette = ["dunjunz-game/upper", "dunjunz-game/heroes", "game/images", "game/core"];

export const titles = ["dunjunz"];

export const scenarios = {
    async play({ session, address, check }) {
        await session.runUntilAddress(address("game", "images", "hero_menu"), TapeLoadSecs);
        check("the hero menu", Cassette);
    },
};
