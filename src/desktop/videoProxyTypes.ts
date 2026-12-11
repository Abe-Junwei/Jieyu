export type DesktopVideoProxyAction =
  'status' | 'generate' | 'cancel' | 'activate' | 'locate' | 'remove';
export type DesktopVideoProxyState =
  | { kind: 'unavailable' }
  | { kind: 'idle'; filename: string }
  | { kind: 'working'; filename: string; progress: number }
  | { kind: 'ready'; filename: string; canRemove?: boolean }
  | {
      kind: 'active';
      filename: string;
      url: string;
      originalProblem?: 'missing' | 'damaged';
      locateFailed?: true;
      canRemove?: boolean;
    }
  | { kind: 'failed'; filename: string };

export type DesktopVideoExchangeContent = 'annotations' | 'original' | 'proxy';
