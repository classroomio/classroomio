/** Whether uploaded video can be transcribed: AssemblyAI is the only provider, so this is its key being set. */
export function isTranscriptionConfigured(env: Record<string, string | undefined>): boolean {
  return Boolean(env.ASSEMBLYAI_API_KEY);
}
