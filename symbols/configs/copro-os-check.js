/**
 * The second processor OS's sets' moments for tools/symbols/check-memory.js: jsbeeb's host memory only, where they
 * match nowhere, since the ROM is in the second processor; tests/symbols/test-shipped-rom-sets.js checks them against
 * the ROMs jsbeeb ships.
 */

export const machines = {
    b: { model: "B-DFS1.2", tube: true, autoboot: false },
    master: { model: "Master", tube: true, autoboot: false },
};

const nowhere = async ({ check }) => check("the prompt", []);

export const scenarios = { b: nowhere, master: nowhere };
