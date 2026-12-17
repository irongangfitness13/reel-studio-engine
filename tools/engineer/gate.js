// The engine's gate: the page is open on the Mac, so everyone passes at once. The training app's sync replaces this
// file with its Firebase gate of the same shape: pass() resolves { email, signOut, api } for a coach (signOut a function
// that signs out), and sends anyone else to sign in without resolving. boot.js loads the Studio only after it passes.
// `api` is null here, on the Mac: there is no server to analyse a set. In the app it is an object:
//   review(payload) -> Promise<{ review, fit, engineVersion }>, athletes() -> Promise<[{ uid, name }]>,
//   saveSession(id, doc, clipDocs) -> Promise<string> (writes at the phone's session id, so a retry rewrites it),
//   updateSession(id, patch, clipDocs = []) -> Promise<void> (writes the clip docs it is given).
export async function pass() { return { email: null, signOut: null, api: null }; }
