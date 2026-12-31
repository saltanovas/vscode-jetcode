// Providers own the commands. Only the extension host handles command IDs.
const slots = ['run', 'debug', 'choose', 'configure', 'parameters'];

function createRegistry(render) {
    const providers = new Map();
    function refresh() {
        // Stable registration order. A background refresh must not steal the launcher.
        render([...providers.values()].find(Boolean));
    }
    function registerLaunchProvider(id) {
        if (!id || providers.has(id)) throw new Error('Expected a unique launch provider ID');
        let disposed = false;
        providers.set(id, undefined);
        return {
            update(state) {
                if (disposed) return;
                if (
                    state &&
                    (typeof state.label !== 'string' ||
                        !state.run ||
                        !state.debug ||
                        slots.some((slot) => state[slot] !== undefined && typeof state[slot] !== 'string'))
                ) {
                    throw new TypeError('Expected a label and Run/Debug command IDs');
                }
                providers.set(id, state && { ...state });
                refresh();
            },
            dispose() {
                if (disposed) return;
                disposed = true;
                providers.delete(id);
                refresh();
            },
        };
    }
    return { registerLaunchProvider, refresh };
}

module.exports = { createRegistry };
