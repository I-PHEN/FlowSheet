'use client';

import { Component, type ReactNode } from 'react';

interface Props {
  sceneKey: unknown;
  children: ReactNode;
}

interface State {
  sceneKey: unknown;
  hasError: boolean;
}

export class ExplanationBoundary extends Component<Props, State> {
  state: State = { sceneKey: this.props.sceneKey, hasError: false };

  static getDerivedStateFromError(): Partial<State> {
    return { hasError: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.sceneKey === state.sceneKey ? null : { sceneKey: props.sceneKey, hasError: false };
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}
