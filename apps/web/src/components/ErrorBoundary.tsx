import { Component, ReactNode } from 'react';
import { Button, Notice } from './ui';

/**
 * Jaring pengaman: galat render di satu halaman tidak lagi mengosongkan seluruh aplikasi (layar hitam/putih).
 * Pasang dengan `key` = path agar pindah halaman mereset kondisi galat.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('[ErrorBoundary]', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <Notice
        tone="error"
        title="Halaman ini mengalami galat"
        action={
          <Button variant="secondary" onClick={() => this.setState({ error: null })}>
            Coba lagi
          </Button>
        }
      >
        Muat ulang halaman bila masalah berlanjut. Menu lain tetap bisa dipakai.
      </Notice>
    );
  }
}
