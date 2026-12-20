// Android only: the Capacitor plugins behind the web features a WebView lacks
// (file sharing, haptics, keeping the screen on, files received from other apps).
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { KeepAwake } from '@capacitor-community/keep-awake';
import { Share } from '@capacitor/share';

/** android/app/src/main/java/.../SharedFilePlugin.java */
interface SharedFilePlugin {
  take(): Promise<{ path?: string; name?: string; type?: string }>;
  addListener(event: 'received', cb: () => void): Promise<PluginListenerHandle>;
}
const SharedFile = registerPlugin<SharedFilePlugin>('SharedFile');

function base64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).slice(String(r.result).indexOf(',') + 1));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

/** Opens Android's share sheet with the file (WhatsApp, Teams, Drive, save…). */
export async function shareFile(file: File): Promise<'shared' | 'cancelled'> {
  const { uri } = await Filesystem.writeFile({
    path: file.name,
    data: await base64(file),
    directory: Directory.Cache,
  });
  try {
    await Share.share({ title: file.name, files: [uri] });
    return 'shared';
  } catch (err) {
    if (/cancel/i.test((err as Error).message)) return 'cancelled';
    throw err;
  }
}

export function vibrate(strong: boolean): void {
  Haptics.impact({ style: strong ? ImpactStyle.Medium : ImpactStyle.Light }).catch(() => {});
}

export function keepAwake(on: boolean): void {
  (on ? KeepAwake.keepAwake() : KeepAwake.allowSleep()).catch(() => {});
}

/** The file another app gave Recolle (share or "open with"), if one is waiting. */
export async function takeSharedFile(): Promise<File | undefined> {
  const { path, name, type } = await SharedFile.take();
  if (!path) return undefined;
  const blob = await (await fetch(Capacitor.convertFileSrc(path))).blob();
  return new File([blob], name || 'fichier', { type: type || blob.type });
}

/** Called when a file is shared to Recolle while it is already open. */
export function onSharedFile(cb: () => void): void {
  SharedFile.addListener('received', cb).catch(() => {});
}
