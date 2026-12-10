/**
 * The Electron OS sets' moments for tools/symbols/check-memory.js: jsbeeb has no Electron, so these only show the sets
 * matching nowhere on a B or a Master; the importer checks them against the OS ROMs jsbeeb has and each other.
 */

export const machines = {
    b: { model: "B-DFS1.2", autoboot: false },
    master: { model: "Master", autoboot: false },
};

const nowhere = async ({ check }) => check("BASIC's prompt", []);

export const scenarios = { b: nowhere, master: nowhere };
