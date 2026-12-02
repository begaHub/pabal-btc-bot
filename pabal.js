// Pabal request verification.
// TODO: implement EXACTLY as specified in https://app.pabal.ai/build.md
// (signature scheme, headers, and the signer check against PABAL_BROKER_ADDRESS).
// This stub FAILS CLOSED so an unfinished server can't be called by anyone.
export function verifyPabal(_req /* req.body is the raw Buffer */) {
  if (process.env.ALLOW_UNSIGNED_DEV === "1") return true;
  return false;
}
