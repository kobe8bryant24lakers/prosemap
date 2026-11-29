import { isDesktopRuntime } from './ai-client';
import type { ModelProfiles } from './model-profiles';

export type ModelConfigStorage = 'system' | 'memory';

// The local and shared workspaces can stay mounted together. Notify just these
// in-process consumers after a successful device-side change.
type ProfileChange = { settings: ModelProfiles; storage: ModelConfigStorage } | { id: string };
const listeners = new Set<(change: ProfileChange) => void>();
export function onModelProfileChange(listener: (change: ProfileChange) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export async function modelConfigStorage(): Promise<ModelConfigStorage> {
  if (!(await isDesktopRuntime())) return 'memory';
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<ModelConfigStorage>('model_config_storage');
}

export async function saveModelProfiles(settings: ModelProfiles): Promise<ModelConfigStorage> {
  if (!(await isDesktopRuntime())) return 'memory';
  const { invoke } = await import('@tauri-apps/api/core');
  const storage = await invoke<ModelConfigStorage>('save_model_profiles', { settings });
  for (const notify of listeners) notify({ settings, storage });
  return storage;
}

export async function loadModelProfiles(): Promise<ModelProfiles | null> {
  if (!(await isDesktopRuntime())) return null;
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<ModelProfiles | null>('load_model_profiles');
}

export async function selectModelProfile(id: string): Promise<void> {
  if (!(await isDesktopRuntime())) return;
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('select_model_profile', { id });
  for (const notify of listeners) notify({ id });
}
