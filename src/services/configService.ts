export interface AppCredentialsConfig {
  hereApiKey?: string;
  firebaseApiKey?: string;
  firebaseProjectId?: string;
  firebaseStorageBucket?: string;
}

const runtimeConfig: AppCredentialsConfig = {};

function cleanValue(val?: string | null): string | undefined {
  const trimmed = val?.trim();
  if (!trimmed) return undefined;
  if (
    trimmed === 'your_here_api_key_here' ||
    trimmed === 'your_firebase_key_here'
  ) {
    return undefined;
  }
  return trimmed;
}

export function setRuntimeCredentials(next: AppCredentialsConfig): void {
  runtimeConfig.hereApiKey = cleanValue(next.hereApiKey);
  runtimeConfig.firebaseApiKey = cleanValue(next.firebaseApiKey);
  runtimeConfig.firebaseProjectId = cleanValue(next.firebaseProjectId);
  runtimeConfig.firebaseStorageBucket = cleanValue(next.firebaseStorageBucket);
}

export function getEffectiveHereApiKey(): string | undefined {
  return (
    cleanValue(runtimeConfig.hereApiKey) ??
    cleanValue(process.env.EXPO_PUBLIC_HERE_API_KEY)
  );
}

export function isHereRoutingConfigured(): boolean {
  return Boolean(getEffectiveHereApiKey());
}

export function getEffectiveFirebaseConfig(): {
  apiKey?: string;
  projectId?: string;
  storageBucket?: string;
} {
  return {
    apiKey:
      cleanValue(runtimeConfig.firebaseApiKey) ??
      cleanValue(process.env.EXPO_PUBLIC_FIREBASE_API_KEY),
    projectId:
      cleanValue(runtimeConfig.firebaseProjectId) ??
      cleanValue(process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID),
    storageBucket:
      cleanValue(runtimeConfig.firebaseStorageBucket) ??
      cleanValue(process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET),
  };
}
