// Pabal call verification, per https://app.pabal.ai/build.md §2.
// Signature = personal_sign( keyId \n timestamp \n agentId \n sha256(rawBody) )
import crypto from "node:crypto";
import { verifyMessage } from "ethers";

export function verifyPabalRequest({ headers, rawBody, agentId, brokerAddress, toleranceSec = 300 }) {
  const keyId = headers["x-pabal-key-id"];
  const signature = headers["x-pabal-signature"];
  const timestamp = Number(headers["x-pabal-timestamp"]);
  if (!keyId || !signature || !Number.isSafeInteger(timestamp)) return { ok: false, reason: "missing_signature_headers" };
  if (Math.abs(Math.floor(Date.now() / 1000) - timestamp) > toleranceSec) return { ok: false, reason: "timestamp_out_of_range" };
  // Pin the expected signer; without this anyone could sign with their own wallet.
  if (!brokerAddress) return { ok: false, reason: "broker_not_configured" };
  if (String(brokerAddress).toLowerCase() !== String(keyId).toLowerCase()) return { ok: false, reason: "unknown_key_id" };

  const bodyHash = crypto.createHash("sha256").update(rawBody).digest("hex");
  const payload = `${String(keyId).toLowerCase()}\n${timestamp}\n${Number(agentId)}\n${bodyHash}`;
  let signer;
  try { signer = verifyMessage(payload, signature); } catch { return { ok: false, reason: "bad_signature" }; }
  if (signer.toLowerCase() !== String(keyId).toLowerCase()) return { ok: false, reason: "signer_mismatch" };
  return { ok: true, signer };
}
