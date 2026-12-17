// The engine's gate: the page is open on the Mac, so everyone passes at once. The training app's sync replaces this
// file with its Firebase gate of the same shape: pass() resolves { email, signOut } for a coach (signOut a function
// that signs out), and sends anyone else to sign in without resolving. boot.js loads the Studio only after it passes.
export async function pass() { return { email: null, signOut: null }; }
