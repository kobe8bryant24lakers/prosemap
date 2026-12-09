import { t } from './i18n';
import type { SessionLink } from './collaboration-address';

export type HostNetwork = { name: string; address: string };
export type HostStatus = { running: boolean; origin: string; previousOrigin?: string; message?: string; rooms: { id: string; title: string }[] };
type Request = { action: 'networks' | 'status' | 'stop' } | { action: 'start'; address: string; consent: true }
  | { action: 'create'; address: string; consent: true; room: string; title: string; markdown: string } | { action: 'open'; room: string };

export const stopHostMessage = '停止后，本机所有房间的成员都会断开。已保存的正文和附件会保留，请先等待未同步的修改保存。';
let running = false;
const listeners = new Set<() => void>();
export const localHostRunning = () => running;
export function subscribeLocalHost(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export async function desktopHost(request: { action: 'networks' }): Promise<HostNetwork[]>;
export async function desktopHost(request: Extract<Request, { action: 'create' | 'open' }>): Promise<SessionLink>;
export async function desktopHost(request: { action: 'status' | 'stop' } | Extract<Request, { action: 'start' }>): Promise<HostStatus>;
export async function desktopHost(request: Request) {
  const { invoke } = await import('@tauri-apps/api/core');
  try {
    const result = await invoke<HostStatus | SessionLink | HostNetwork[]>('desktop_host', { request });
    if (!Array.isArray(result)) {
      const next = 'running' in result ? result.running : true;
      if (next !== running) {
        running = next;
        for (const listener of listeners) listener();
      }
    }
    return result;
  } catch (cause) {
    const messages: Record<string,string> = {
      'host-package': '安装包缺少本机协作组件，请重新安装完整桌面版。',
      'host-timeout': '本机协作服务响应超时。请稍后重试，已保存的房间可从“启动并恢复房间”打开。',
      network: '没有可用的局域网地址。请连接可信的 Wi-Fi 或以太网后刷新。',
      room: '无法打开本机房间，请刷新房间列表。',
      storage: '无法访问本机协作数据，请检查当前账户的数据目录权限。',
      'rooms-in-use': '本机房间数据正被占用。如果另一个 ProseMap 正在使用这些房间，请先退出那个应用，再重试。',
      'already-running': '本机服务已在另一网络运行。请先停止服务，再切换网络。',
      'text-limit': '共享正文不能超过 10 MiB（UTF-8）。',
    };
    throw new Error(t(messages[String(cause)] ?? '本机协作服务未能完成操作。请检查网络、可用磁盘空间以及是否有另一个 ProseMap 正在使用这些房间。'));
  }
}
