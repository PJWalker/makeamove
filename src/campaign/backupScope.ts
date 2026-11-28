//@ backend dafny
/*
 * Campaign isolation for backup imports: decides whether a document `(kind, guid)`
 * may belong to `campaignId`, so a backup file can't write into another campaign
 * or cross the vault boundary. Proved with LemmaScript.
 */

export function isBackupDocKind(kind: string): boolean {
  //@ verify
  //@ ensures \result <==> kind === "campaign" || kind === "scene" || kind === "note" || kind === "chat" || kind === "vault" || kind === "vault-note"
  return (
    kind === "campaign" ||
    kind === "scene" ||
    kind === "note" ||
    kind === "chat" ||
    kind === "vault" ||
    kind === "vault-note"
  );
}

/** Whether a document `(kind, guid)` may belong to `campaignId`. */
export function belongsToCampaign(campaignId: string, kind: string, guid: string): boolean {
  //@ verify
  //@ ensures \result ==> isBackupDocKind(kind)
  //@ ensures kind === "campaign" ==> (\result <==> guid === campaignId)
  //@ ensures kind === "vault" ==> (\result <==> guid === campaignId + "/vault")
  //@ ensures (kind === "scene" || kind === "note" || kind === "chat" || kind === "vault-note") ==> (\result <==> guid.startsWith(campaignId + "/") && guid !== campaignId + "/vault")
  //@ ensures \result && kind !== "campaign" ==> guid !== campaignId
  //@ ensures \result && kind !== "vault" ==> guid !== campaignId + "/vault"
  if (!isBackupDocKind(kind)) return false;
  const vault = `${campaignId}/vault`;
  if (kind === "campaign") return guid === campaignId;
  if (kind === "vault") return guid === vault;
  return guid.startsWith(`${campaignId}/`) && guid !== vault;
}
