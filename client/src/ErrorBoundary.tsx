// ErrorBoundary — the last line of defence against a blank page.
//
// React removes the whole tree when a component throws during render or
// in an effect and no boundary catches it. This site once shipped with no
// boundary at all, so a single failure inside the 3D truck viewer (the
// heaviest, most device-dependent code on the page) could blank the
// ENTIRE site in webviews where WebGL behaves differently — the owner
// saw a pure white screen while other browsers rendered fine.
//
// Two boundaries now exist:
//  - one in main.tsx around the whole app, with a branded reload
//    fallback, so the page can never come up pure white;
//  - one in App.tsx around the lazy-loaded 3D viewer, with the plain
//    navy stage as fallback, so a truck failure costs only the truck.

import { Component, type ReactNode } from "react";

type ErrorBoundaryProps = {
  fallback: ReactNode;
  children: ReactNode;
};

type ErrorBoundaryState = {
  hasError: boolean;
};

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: unknown) {
    console.error("ErrorBoundary caught an error:", error);
  }

  override render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}
