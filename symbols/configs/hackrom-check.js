/** HackROM's moments for tools/symbols/check-memory.js: in sideways RAM on a B with DFS, at BASIC's prompt and in its service entry during *HELP. */

const SidewaysRamBank = 7;
const BankMask = 0x0f;
const MostStops = 10000;
// Enough to run past the instruction a stop is at.
const StepCycles = 10;
const Regions = ["1.19/low", "1.19/middle", "1.19/high"];

const inSidewaysRam = (session) => (session.pagingState().romsel & BankMask) === SidewaysRamBank;

/** Types a *HELP, stopping where the service entry first runs: other ROMs have code at that address too. */
async function helpUntil(session, address) {
    const id = session.addBreakpoint("execute", address);
    try {
        await session.type("*HELP");
    } finally {
        session.removeBreakpoint(id);
    }
    for (let stop = 0; stop < MostStops; stop++) {
        if (session.registers().pc === address && inSidewaysRam(session)) return;
        await session.runFor(StepCycles);
        await session.runUntilAddress(address);
    }
    throw new Error(`*HELP never ran sideways RAM's code at ${address.toString(16)}`);
}

export const machines = {
    1.19: { model: "B1770", sideways: "1.19", autoboot: false },
};

export const scenarios = {
    async 1.19({ address, check, session }) {
        check("BASIC's prompt", []);
        await helpUntil(session, address("1.19", "low", "service"));
        check("*HELP, in HackROM's service entry", Regions);
    },
};
