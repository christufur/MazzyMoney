// One number for "has anything in the database changed?". Every cached value remembers the number
// it was built at and is thrown away as soon as the number moves.
//
// shortcut: one counter for the whole server, so any write empties the cache for everyone. That is
// right for a household; split it per user if many people share one server.
let version = 0;

export const dataVersion = () => version;
export const dataChanged = () => { version++; };
