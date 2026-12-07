import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected render error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            height: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#0B0E14',
            color: '#E6EDF3',
            padding: 24,
          }}
        >
          <div
            style={{
              maxWidth: 460,
              background: '#131822',
              border: '1px solid rgba(248, 113, 113, 0.45)',
              borderRadius: 12,
              padding: 20,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#f87171', fontWeight: 700, fontSize: 15 }}>
              <AlertTriangle size={18} /> UI Render Error Recovered
            </div>
            <p style={{ fontSize: 12.5, color: '#94a3b8', margin: '10px 0 14px', wordBreak: 'break-word' }}>
              {this.state.message}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="btn-gold"
            >
              <RotateCcw size={14} /> Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
