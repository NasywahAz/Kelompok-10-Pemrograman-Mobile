export function assertDifferentChatParticipants(
  currentProfileId: string,
  recipientProfileId: string,
): void {
  if (currentProfileId === recipientProfileId) {
    throw new Error("Anda tidak dapat memulai percakapan dengan akun sendiri.");
  }
}
